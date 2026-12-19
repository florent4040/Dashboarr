import type { HydraGroup, HydraRow } from "@/lib/nzbhydra2-search-filters";

// Result grouping for the native NZBHydra2 search, mirroring the web UI's
// "Group TV episodes", "Group same titles" and "Group torrent and Usenet
// results" display options. Pure: no React Native, no store.

export interface HydraGroupingOptions {
  groupEpisodes: boolean;
  groupTitles: boolean;
  groupAcrossProtocols: boolean;
  /** True when the search itself asked for a season or an episode. */
  episodeRequested: boolean;
}

// Same tolerance as groupDuplicates in lib/nzbhydra2-search-filters.ts.
const SIZE_TOLERANCE = 0.02;

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[\s._-]+/g, "");
}

function normalizeNumber(value: string): string {
  const trimmed = value.trim();
  const n = Number(trimmed);
  return trimmed !== "" && Number.isFinite(n) ? String(n) : trimmed.toLowerCase();
}

function sameSize(a: number, b: number): boolean {
  if (a === b) return true;
  if (a <= 0 || b <= 0) return false;
  return Math.abs(a - b) <= SIZE_TOLERANCE * Math.max(a, b);
}

/** True when `a` should head a group over `b`: more grabs, then more recent. */
function beats(a: HydraRow, b: HydraRow): boolean {
  const ga = a.grabs ?? -1;
  const gb = b.grabs ?? -1;
  if (ga !== gb) return ga > gb;
  const pa = a.pubMs ?? -Infinity;
  const pb = b.pubMs ?? -Infinity;
  return pa > pb;
}

function episodeKey(row: HydraRow, options: HydraGroupingOptions): string | undefined {
  if (!options.groupEpisodes || options.episodeRequested) return undefined;
  if (!row.category?.toLowerCase().includes("tv")) return undefined;
  const { showtitle, season, episode } = row;
  if (!showtitle?.trim() || !season?.trim() || !episode?.trim()) return undefined;
  return `episode:${normalizeText(showtitle)}|${normalizeNumber(season)}|${normalizeNumber(episode)}`;
}

/**
 * Groups rows by episode, by title, or by title and size (±2 %) depending on
 * the options. Groups keep the order of their first appearance; members keep
 * input order; the head has the most grabs, then the most recent date.
 */
export function groupHydraRows(rows: HydraRow[], options: HydraGroupingOptions): HydraGroup[] {
  const groups: HydraGroup[] = [];
  const byKey = new Map<string, HydraGroup>();
  // Size buckets per title base key, used when groupTitles is off.
  const sizeBuckets = new Map<string, { size: number; key: string }[]>();

  for (const row of rows) {
    const suffix = options.groupAcrossProtocols ? "" : row.torrent ? "|torrent" : "|nzb";
    let key = episodeKey(row, options);
    if (key === undefined) {
      const base = `title:${normalizeText(row.title)}${suffix}`;
      if (options.groupTitles) {
        key = base;
      } else {
        const buckets = sizeBuckets.get(base) ?? [];
        const bucket = buckets.find((b) => sameSize(b.size, row.sizeBytes));
        if (bucket) {
          key = bucket.key;
        } else {
          key = `title:${normalizeText(row.title)}|${row.sizeBytes}${suffix}`;
          buckets.push({ size: row.sizeBytes, key });
          sizeBuckets.set(base, buckets);
        }
      }
    } else {
      key += suffix;
    }

    const found = byKey.get(key);
    if (found) {
      found.members.push(row);
      found.count = found.members.length;
      if (beats(row, found.head)) found.head = row;
    } else {
      const group: HydraGroup = { key, head: row, members: [row], count: 1 };
      byKey.set(key, group);
      groups.push(group);
    }
  }
  return groups;
}
