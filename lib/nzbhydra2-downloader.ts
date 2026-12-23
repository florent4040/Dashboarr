/**
 * Sending results to the downloaders configured in NZBHydra2 itself, the way
 * its web UI does (`PUT /internalapi/downloader/addNzbs`).
 *
 * API pitfalls:
 * - A result id is a 64-bit number, so it is kept as a string: a JS number
 *   would silently lose its last digits. For the same reason only the count of
 *   `addedIds` is used, never the ids.
 * - `successful` says that Hydra reached the downloader, not that every NZB was
 *   added; a non-null `message` next to it reports a partial failure.
 * - `defaultCategory` is null or "" when the user set none.
 */

export interface HydraDownloader {
  /** Hydra looks a downloader up by its exact name, so it is never trimmed. */
  name: string;
  defaultCategory?: string;
}

export interface HydraSendItem {
  /** Search result id, see hydraResultId. */
  id: string;
  /** Hydra category name of the result. */
  category?: string;
}

export interface HydraSendResult {
  successful: boolean;
  message?: string;
  added: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** The enabled downloaders of the safe config's `downloading` block, in order. */
export function parseHydraDownloaders(downloading: unknown): HydraDownloader[] {
  if (!isRecord(downloading) || !Array.isArray(downloading.downloaders)) {
    return [];
  }
  const out: HydraDownloader[] = [];
  for (const raw of downloading.downloaders as unknown[]) {
    if (!isRecord(raw) || raw.enabled !== true || !isFilled(raw.name)) continue;
    const downloader: HydraDownloader = { name: raw.name };
    if (isFilled(raw.defaultCategory)) {
      downloader.defaultCategory = raw.defaultCategory;
    }
    out.push(downloader);
  }
  return out;
}

const RESULT_PATH_RE = /\/getnzb\/api\/(-?\d+(?:\.-?\d+)?)\/?$/;

/** The search result id carried by a Hydra NZB link; undefined for any other link. */
export function hydraResultId(url: string | undefined): string | undefined {
  const path = url?.split(/[?#]/)[0];
  return path?.match(RESULT_PATH_RE)?.[1];
}

/** Body of `addNzbs`. A null category means "no category". */
export function buildAddNzbsBody(
  d: HydraDownloader,
  items: readonly HydraSendItem[],
  category: string | null,
): Record<string, unknown> {
  return {
    downloaderName: d.name,
    category,
    searchResults: items.map((item) => ({
      searchResultId: item.id,
      // The indexer's own category is not in the API results. "N/A" is what
      // Hydra stores when it is unknown, and makes it use mappedCategory.
      originalCategory: "N/A",
      mappedCategory: item.category ?? "",
    })),
  };
}

export function parseAddNzbsResponse(raw: unknown): HydraSendResult {
  if (!isRecord(raw) || typeof raw.successful !== "boolean") {
    throw new Error("Unexpected answer from NZBHydra2");
  }
  const result: HydraSendResult = {
    successful: raw.successful,
    added: Array.isArray(raw.addedIds) ? raw.addedIds.length : 0,
  };
  if (isFilled(raw.message)) result.message = raw.message;
  return result;
}

/**
 * Filename for an uploaded NZB, which the download client also uses as the job
 * name. Same rules as safeTorrentFileName, except that a title is not a path:
 * a slash in it becomes "-" so that the whole title is kept.
 */
export function safeNzbFileName(title: string): string {
  const base = title
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "-")
    .trim()
    .replace(/\.nzb$/i, "")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  // Cut by code point: half an emoji would make the multipart encoder throw.
  const capped = Array.from(base).slice(0, 200).join("").replace(/[\s.]+$/g, "");
  return `${capped || "upload"}.nzb`;
}
