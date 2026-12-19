import { serviceRequest } from "@/lib/http-client";
import { parseSafeConfig, parseUserInfos } from "@/lib/nzbhydra2-safe-config";
import type { HydraSafeConfig } from "@/lib/nzbhydra2-safe-config";
import { parseAutocomplete } from "@/lib/nzbhydra2-media";
import type { HydraMediaKind, HydraMediaSuggestion } from "@/lib/nzbhydra2-media";

// NZBHydra2 /internalapi reads used by the native search screen.
//   - GET only. Spring's CSRF check applies to unsafe methods (POST/PUT/DELETE),
//     so these calls need no XSRF token and no session handshake.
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
