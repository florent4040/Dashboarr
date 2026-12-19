import {
  type InfiniteData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import {
  buildHistoryRequest,
  getCaps,
  getDownloadHistory,
  getIndexerStatuses,
  getSearchHistory,
  getStats,
  searchNzbhydra2Page,
} from "@/services/nzbhydra2-api";
import { useInstanceTarget } from "@/hooks/use-instance-target";
import { useServiceQuery } from "@/hooks/use-service-query";
import { statsWindow } from "@/lib/nzbhydra2-normalize";
import { hydraItemKey, type buildHydraServerParams } from "@/lib/nzbhydra2-search-filters";
import { POLLING_INTERVALS } from "@/lib/constants";
import type {
  Nzbhydra2DownloadHistoryRow,
  Nzbhydra2HistoryPage,
  Nzbhydra2HistoryRequest,
  Nzbhydra2SearchHistoryRow,
  Nzbhydra2SearchItem,
  Nzbhydra2StatsRequest,
} from "@/lib/types";

// Fits useServiceQuery exactly: no extra cache-key dimension, a small payload,
// and it moves on NZBHydra2's own hit-counter and backoff cadence.
export function useNzbhydra2IndexerStatuses(instanceId?: string) {
  return useServiceQuery(
    "nzbhydra2",
    ["indexerStatuses"],
    getIndexerStatuses,
    POLLING_INTERVALS.serviceHealth,
    instanceId,
  );
}

// Direct useQuery rather than useServiceQuery: caps needs a long staleTime and
// NO polling (it is static per server version), neither of which the wrapper
// can express. It is also the only NZBHydra2 endpoint outside the
// auth.allowApiStats gate, so its success is what lets the sub-tabs say "the
// stats API is switched off" instead of "your API key is wrong".
export function useNzbhydra2Caps(instanceId?: string) {
  const { instanceId: id, enabled } = useInstanceTarget("nzbhydra2", instanceId);
  return useQuery({
    queryKey: ["nzbhydra2", id, "caps"],
    queryFn: () => getCaps(id ?? undefined),
    enabled: enabled && !!id,
    staleTime: 3_600_000,
    retry: 1,
  });
}

// The ONLY flags we render. Every extra flag is real server-side work and
// upstream aborts the whole calculation at 30 seconds. Deliberately absent:
// avgIndexerUniquenessScore (an extra per-search join for a number we don't
// show) and the per-hour/per-day histograms (they would need a chart primitive
// this screen doesn't have).
const STATS_FLAGS: Nzbhydra2StatsRequest = {
  includeDisabled: true,
  indexerApiAccessStats: true,
  avgResponseTimes: true,
  indexerDownloadShares: true,
  successfulDownloadsPerIndexer: true,
};

// Direct useQuery: the window belongs in the cache key, which useServiceQuery
// can't express (the useCleanuparrStats precedent). No refetchInterval — this
// is the most expensive call in the app and a 35s timeout under a 30s poll
// would overlap. It refreshes on pull-to-refresh, on a window change, and when
// stale.
export function useNzbhydra2Stats(days: number, instanceId?: string) {
  const { instanceId: id, enabled } = useInstanceTarget("nzbhydra2", instanceId);
  return useQuery({
    queryKey: ["nzbhydra2", id, "stats", days],
    // statsWindow() is called inside the queryFn, not in the key: the key is
    // the window LENGTH, so a re-render can't mint a new cache entry every
    // millisecond.
    queryFn: () =>
      getStats({ ...STATS_FLAGS, ...statsWindow(days) }, id ?? undefined),
    enabled: enabled && !!id,
    staleTime: 300_000,
    // A call that already ran for 35s and failed will not succeed on an
    // immediate retry, and three of them would pin the server for two minutes.
    retry: 0,
  });
}

export interface Nzbhydra2HistorySort {
  column: string;
  descending: boolean;
}

// One generic body behind two typed exports: the searches and downloads rows
// are different shapes, and a single hook returning a union would push
// narrowing into every consumer. Both are always MOUNTED (rules of hooks) but
// only the selected table is `enabled`, so toggling back is instant off cache.
function useHydraHistory<T>(
  table: "searches" | "downloads",
  fetcher: (
    request: Nzbhydra2HistoryRequest,
    instanceId?: string,
  ) => Promise<Nzbhydra2HistoryPage<T>>,
  sort: Nzbhydra2HistorySort,
  active: boolean,
  instanceId?: string,
) {
  const { instanceId: id, enabled } = useInstanceTarget("nzbhydra2", instanceId);
  return useInfiniteQuery({
    queryKey: [
      "nzbhydra2",
      id,
      "history",
      table,
      sort.column,
      sort.descending,
    ],
    queryFn: ({ pageParam }) =>
      fetcher(
        buildHistoryRequest({
          // ONE-based, matching HistoryRequest.
          page: pageParam,
          column: sort.column,
          descending: sort.descending,
        }),
        id ?? undefined,
      ),
    initialPageParam: 1,
    // Page<T>.number is ZERO-based while the request page is ONE-based, so the
    // next request page is number + 2. `last` is authoritative.
    getNextPageParam: (lastPage) =>
      lastPage.last ? undefined : lastPage.number + 2,
    enabled: enabled && !!id && active,
    staleTime: 30_000,
  });
}

export function useNzbhydra2SearchHistory(
  sort: Nzbhydra2HistorySort,
  active: boolean,
  instanceId?: string,
) {
  return useHydraHistory<Nzbhydra2SearchHistoryRow>(
    "searches",
    getSearchHistory,
    sort,
    active,
    instanceId,
  );
}

export function useNzbhydra2DownloadHistory(
  sort: Nzbhydra2HistorySort,
  active: boolean,
  instanceId?: string,
) {
  return useHydraHistory<Nzbhydra2DownloadHistoryRow>(
    "downloads",
    getDownloadHistory,
    sort,
    active,
    instanceId,
  );
}

const HYDRA_SEARCH_PAGE_SIZE = 100;

type HydraSearchPage = Awaited<ReturnType<typeof searchNzbhydra2Page>>;

/**
 * Flattens loaded search pages into one list, keeping the first occurrence of
 * each indexer + guid (falling back to id) pair. Items with neither guid nor id
 * are always kept: there is nothing reliable to compare them on.
 */
export function flattenHydraSearchPages(
  pages: readonly HydraSearchPage[],
): Nzbhydra2SearchItem[] {
  const seen = new Set<string>();
  const out: Nzbhydra2SearchItem[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      const key = hydraItemKey(item);
      if (key) {
        if (seen.has(key)) continue;
        seen.add(key);
      }
      out.push(item);
    }
  }
  return out;
}

/**
 * Next offset = number of items already loaded, counted locally. Hydra's echoed
 * channel.response.offset is not trusted. A short page means the end.
 */
export function nextHydraSearchOffset(
  lastPage: HydraSearchPage,
  allPages: readonly HydraSearchPage[],
): number | undefined {
  if (lastPage.items.length < HYDRA_SEARCH_PAGE_SIZE) return undefined;
  return allPages.reduce((sum, page) => sum + page.items.length, 0);
}

// Offset-paged newznab search for the native NZBHydra2 search tab. `select`
// hands the screen a flat, de-duplicated list; the raw pages stay in the cache
// so getNextPageParam still sees every page.
export function useNzbhydra2SearchPages(
  params: {
    query: string;
    cat?: string;
    indexers?: string[];
    server: ReturnType<typeof buildHydraServerParams>;
    enabled: boolean;
    // Search the torznab mount instead of the newznab one.
    torrent?: boolean;
  },
  instanceId?: string,
) {
  const { instanceId: id, enabled } = useInstanceTarget("nzbhydra2", instanceId);
  const { query, cat, indexers, server, torrent } = params;
  return useInfiniteQuery({
    queryKey: ["nzbhydra2", id, "searchPages", query, cat, indexers, server, torrent ?? false],
    queryFn: ({ pageParam, signal }) =>
      searchNzbhydra2Page(
        {
          query,
          cat,
          indexers,
          offset: pageParam,
          limit: HYDRA_SEARCH_PAGE_SIZE,
          ...server,
          torrent,
        },
        id ?? undefined,
        signal,
      ),
    initialPageParam: 0,
    getNextPageParam: nextHydraSearchOffset,
    select: (data: InfiniteData<HydraSearchPage, number>) =>
      flattenHydraSearchPages(data.pages),
    enabled: enabled && !!id && params.enabled && query.trim().length >= 2,
    staleTime: 60_000,
    gcTime: 300_000,
    retry: false,
  });
}
