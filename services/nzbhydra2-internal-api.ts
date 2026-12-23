import { serviceRequest } from "@/lib/http-client";
import { parseSafeConfig, parseUserInfos } from "@/lib/nzbhydra2-safe-config";
import type { HydraSafeConfig } from "@/lib/nzbhydra2-safe-config";
import { parseAutocomplete } from "@/lib/nzbhydra2-media";
import type { HydraMediaKind, HydraMediaSuggestion } from "@/lib/nzbhydra2-media";
import { buildAddNzbsBody, parseAddNzbsResponse } from "@/lib/nzbhydra2-downloader";
import type { HydraDownloader, HydraSendItem, HydraSendResult } from "@/lib/nzbhydra2-downloader";
import { randomHex } from "@/lib/random";

// NZBHydra2 /internalapi calls used by the native search screen, plus the
// API-key download link of a result (getHydraNzb).
//   - Reads are GET. Spring's CSRF check applies to unsafe methods only
//     (POST/PUT/DELETE), so they need no XSRF token and no session handshake.
//   - sendToHydraDownloader is the one PUT: see there for its CSRF token.
//   - /internalapi does not accept the API key (http-client still appends
//     ?apikey=, which Hydra ignores). They answer when the instance has no auth,
//     or auth without restrictSearch (anonymous users get ROLE_USER), or when
//     the instance's Basic credentials are sent by http-client.
//   - Fallback: /internalapi/userinfos is public and embeds safeConfig, so it is
//     tried first; /internalapi/config/safe second. When neither yields a usable
//     config (401/403, HTML from a proxy, network error, demo mode, abort),
//     getSafeConfig returns null and the screen keeps its config-free search.
// Per-instance routing: an optional `instanceId`; omitted means the active one.

const INTERNAL_TIMEOUT = 20_000;
// Hydra downloads every NZB from its indexer before it answers.
const SEND_TIMEOUT = 120_000;
const NZB_TIMEOUT = 60_000;

const LOGIN_REQUIRED =
  "NZBHydra2 requires a login to use its own downloaders. " +
  "Send directly to SABnzbd or NZBGet instead.";

function internalGet(
  path: string,
  instanceId: string | undefined,
  signal: AbortSignal | undefined,
  params?: Record<string, string>,
): Promise<unknown> {
  return serviceRequest<unknown>("nzbhydra2", path, {
    params,
    headers: { Accept: "application/json" },
    timeout: INTERNAL_TIMEOUT,
    instanceId,
    signal,
  });
}

/** A JSON body served with a non-JSON content type arrives as a string. */
function decodeBody(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

async function tryRead(
  path: string,
  parse: (raw: unknown) => HydraSafeConfig | undefined,
  instanceId: string | undefined,
  signal: AbortSignal | undefined,
): Promise<HydraSafeConfig | undefined> {
  try {
    return parse(decodeBody(await internalGet(path, instanceId, signal)));
  } catch {
    return undefined;
  }
}

/** Hydra's safe config (categories, indexers, quick filters), or null. Never throws. */
export async function getSafeConfig(
  instanceId?: string,
  signal?: AbortSignal,
): Promise<HydraSafeConfig | null> {
  const fromUserInfos = await tryRead("/internalapi/userinfos", parseUserInfos, instanceId, signal);
  if (fromUserInfos) return fromUserInfos;
  if (signal?.aborted) return null;
  const fromSafe = await tryRead("/internalapi/config/safe", parseSafeConfig, instanceId, signal);
  return fromSafe ?? null;
}

/** Title suggestions from Hydra's media-info provider. HTTP errors propagate. */
export async function getAutocomplete(
  kind: HydraMediaKind,
  input: string,
  instanceId?: string,
  signal?: AbortSignal,
): Promise<HydraMediaSuggestion[]> {
  const type = kind === "movie" ? "MOVIE" : "TV";
  const body = await internalGet(`/internalapi/autocomplete/${type}`, instanceId, signal, { input });
  return parseAutocomplete(decodeBody(body));
}

/**
 * Hydra's own 401/403. An auth proxy's login page carries the same statuses but
 * already has its own actionable message, so it is left alone.
 */
function isLoginRequired(err: unknown): boolean {
  if (!(err instanceof Error) || err.name === "AuthProxyResponseError") return false;
  const status = (err as Error & { status?: unknown }).status;
  return status === 401 || status === 403;
}

async function withLoginHint<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (isLoginRequired(err)) throw new Error(LOGIN_REQUIRED, { cause: err });
    throw err;
  }
}

/** The categories a downloader configured in Hydra offers. Errors propagate. */
export async function getHydraDownloaderCategories(
  name: string,
  instanceId?: string,
): Promise<string[]> {
  const path = `/internalapi/downloader/${encodeURIComponent(name)}/categories`;
  const body = decodeBody(await withLoginHint(internalGet(path, instanceId, undefined)));
  if (!Array.isArray(body)) throw new Error("Unexpected answer from NZBHydra2");
  return body.filter((c): c is string => typeof c === "string" && c.trim().length > 0);
}

/** Has Hydra send results to one of its downloaders. A null category means none. */
export async function sendToHydraDownloader(
  d: HydraDownloader,
  items: readonly HydraSendItem[],
  category: string | null,
  instanceId?: string,
): Promise<HydraSendResult> {
  // Hydra's CSRF check only compares this cookie with this header and keeps no
  // token of its own, so the client may pick one. `credentials: "omit"` keeps
  // the iOS cookie jar from replacing the Cookie header.
  const token = randomHex(16);
  const body = await withLoginHint(
    serviceRequest<unknown>("nzbhydra2", "/internalapi/downloader/addNzbs", {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Cookie: `HYDRA-XSRF-TOKEN=${token}`,
        "X-XSRF-TOKEN": token,
      },
      credentials: "omit",
      body: JSON.stringify(buildAddNzbsBody(d, items, category)),
      timeout: SEND_TIMEOUT,
      instanceId,
    }),
  );
  return parseAddNzbsResponse(decodeBody(body));
}

/** The NZB of a search result, as XML text. */
export async function getHydraNzb(id: string, instanceId?: string): Promise<string> {
  const body = await serviceRequest<unknown>("nzbhydra2", `/getnzb/api/${id}`, {
    timeout: NZB_TIMEOUT,
    instanceId,
    // Hydra may redirect to the indexer, whose content type can be anything.
    allowTextBody: true,
  });
  // Hydra reports some failures as an <error> document with a 200.
  if (typeof body !== "string" || !body.includes("<nzb")) {
    throw new Error("NZBHydra2 did not return an NZB file");
  }
  return body;
}
