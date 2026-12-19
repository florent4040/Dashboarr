// Unified NZBHydra2 search across both of Hydra's external mounts.
//
// Hydra's /api never selects torznab indexers, so a search covering usenet AND
// torrent indexers needs two requests: /api for newznab and /torznab/api for
// torznab. Each endpoint pages on its own offset and the results are merged
// into one de-duplicated list. One endpoint failing does not sink the search:
// its error rides on the page and surfaces as a partial failure. Only when
// every endpoint called for a page fails is the first raw error thrown, so the
// error banner still shows the HTTP details.
import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
} from "@tanstack/react-query";
import { searchNzbhydra2Page } from "@/services/nzbhydra2-api";
import { useInstanceTarget } from "@/hooks/use-instance-target";
import { hydraItemKey, type buildHydraServerParams } from "@/lib/nzbhydra2-search-filters";
import type { HydraEndpointPlan } from "@/lib/nzbhydra2-indexer-selection";
import type { HydraEndpointQuery } from "@/lib/nzbhydra2-media";
import type { Nzbhydra2SearchItem } from "@/lib/types";

export type HydraEndpointId = "usenet" | "torrent";

export interface HydraEndpointPage {
  items: Nzbhydra2SearchItem[];
  // Set when this endpoint failed on this page.
  error?: string;
}

export interface HydraUnifiedPage {
  usenet?: HydraEndpointPage;
  torrent?: HydraEndpointPage;
}

// Offset to (re)read, per endpoint. An absent key means "do not call it".
export type HydraUnifiedParam = { usenet?: number; torrent?: number };

export interface HydraEndpointFailure {
  endpoint: HydraEndpointId;
  message: string;
}

export interface HydraUnifiedResult {
  items: Nzbhydra2SearchItem[];
  failures: HydraEndpointFailure[];
}

export interface HydraUnifiedParams {
  query: HydraEndpointQuery;
  cat?: string;
  plan: HydraEndpointPlan;
  server: ReturnType<typeof buildHydraServerParams>;
  // Computed by the screen (text long enough, or a suggestion with ids).
  enabled: boolean;
}

export const HYDRA_UNIFIED_PAGE_SIZE = 100;

const ENDPOINTS: readonly HydraEndpointId[] = ["usenet", "torrent"];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function fetchHydraUnifiedPage(
  params: HydraUnifiedParams,
  param: HydraUnifiedParam,
  instanceId: string | undefined,
  signal?: AbortSignal,
): Promise<HydraUnifiedPage> {
  const { query: q, cat, plan, server } = params;
  const called = ENDPOINTS.filter((endpoint) => param[endpoint] !== undefined);
  const settled = await Promise.allSettled(
    called.map((endpoint) =>
      searchNzbhydra2Page(
        {
          query: q.query,
          type: q.type,
          imdbid: q.imdbid,
          tmdbid: q.tmdbid,
          tvdbid: q.tvdbid,
          tvmazeid: q.tvmazeid,
          rid: q.rid,
          season: q.season,
          ep: q.ep,
          cat,
          indexers: plan[endpoint]?.indexers,
          offset: param[endpoint],
          limit: HYDRA_UNIFIED_PAGE_SIZE,
          ...server,
          ...(endpoint === "torrent" ? { torrent: true } : {}),
        },
        instanceId,
        signal,
      ),
    ),
  );

  if (settled.length > 0 && settled.every((r) => r.status === "rejected")) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }

  const page: HydraUnifiedPage = {};
  called.forEach((endpoint, i) => {
    const result = settled[i];
    page[endpoint] =
      result.status === "fulfilled"
        ? { items: result.value.items }
        : { items: [], error: errorMessage(result.reason) };
  });
  return page;
}

/**
 * Usenet then torrent, page by page, keeping the first occurrence of each
 * indexer + guid/id key (keyless items are always kept). One failure per
 * endpoint, carrying its latest message.
 */
export function flattenHydraUnifiedPages(
  pages: readonly HydraUnifiedPage[],
): HydraUnifiedResult {
  const seen = new Set<string>();
  const items: Nzbhydra2SearchItem[] = [];
  const failures = new Map<HydraEndpointId, string>();
  for (const page of pages) {
    for (const endpoint of ENDPOINTS) {
      const part = page[endpoint];
      if (!part) continue;
      if (part.error !== undefined) failures.set(endpoint, part.error);
      for (const item of part.items) {
        const key = hydraItemKey(item);
        if (key) {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        items.push(item);
      }
    }
  }
  return {
    items,
    failures: Array.from(failures, ([endpoint, message]) => ({ endpoint, message })),
  };
}

/**
 * Per endpoint: a full, error-free last page continues at the raw count of
 * items loaded from that endpoint (not de-duplicated, like
 * nextHydraSearchOffset). Undefined when no endpoint has more.
 */
export function nextHydraUnifiedParam(
  last: HydraUnifiedPage,
  all: readonly HydraUnifiedPage[],
): HydraUnifiedParam | undefined {
  const next: HydraUnifiedParam = {};
  let more = false;
  for (const endpoint of ENDPOINTS) {
    const part = last[endpoint];
    if (!part || part.error !== undefined || part.items.length < HYDRA_UNIFIED_PAGE_SIZE) {
      continue;
    }
    next[endpoint] = all.reduce((sum, page) => sum + (page[endpoint]?.items.length ?? 0), 0);
    more = true;
  }
  return more ? next : undefined;
}

export function useNzbhydra2UnifiedSearch(
  params: HydraUnifiedParams,
  instanceId?: string,
): UseInfiniteQueryResult<HydraUnifiedResult, Error> {
  const { instanceId: id, enabled } = useInstanceTarget("nzbhydra2", instanceId);
  const { query, cat, plan, server } = params;
  const initialPageParam: HydraUnifiedParam = {
    ...(plan.usenet !== null ? { usenet: 0 } : {}),
    ...(plan.torrent !== null ? { torrent: 0 } : {}),
  };
  return useInfiniteQuery({
    queryKey: ["nzbhydra2", id, "unifiedSearch", query, cat, plan, server],
    queryFn: ({ pageParam, signal }) =>
      fetchHydraUnifiedPage(params, pageParam, id ?? undefined, signal),
    initialPageParam,
    getNextPageParam: nextHydraUnifiedParam,
    select: (data: InfiniteData<HydraUnifiedPage, HydraUnifiedParam>) =>
      flattenHydraUnifiedPages(data.pages),
    enabled:
      enabled && !!id && params.enabled && (plan.usenet !== null || plan.torrent !== null),
    staleTime: 60_000,
    gcTime: 300_000,
    retry: false,
  });
}
