import {
  hydraAttr,
  hydraBytes,
  hydraHolder,
  hydraTorrentInfo,
} from "@/lib/nzbhydra2-normalize";
import type { Nzbhydra2SearchItem } from "@/lib/types";

// Pure client-side filtering, sorting and duplicate grouping for the native
// NZBHydra2 search tab. No React Native, no store: everything here works on
// plain rows so it stays unit-testable (lib/nzbhydra2-search-filters.test.ts).
//
// Fallback rule: a newznab attr that the upstream indexer did not send
// (grabs, poster, group, password) is `undefined` on the row, and a filter on
// that attr never excludes such a row — indexers differ in what they emit.

export interface HydraRow {
  id: string;
  title: string;
  indexer: string;
  category?: string;
  sizeBytes: number;
  ageDays?: number;
  grabs?: number;
  group?: string;
  poster?: string;
  password?: boolean;
  downloadUrl?: string;
  infoUrl?: string;
  pubMs?: number;
  // Torznab results only (see hydraTorrentInfo); absent on usenet rows.
  torrent?: boolean;
  seeders?: number;
  leechers?: number;
  magnetUrl?: string;
  // Optional newznab attrs; each key is only present when the indexer sent it.
  // Hydra emits one `language` attr per value, so every entry is collected.
  language?: string[];
  showtitle?: string;
  season?: string;
  episode?: string;
}

export interface HydraClientFilters {
  include: string;
  exclude: string;
  group: string;
  poster: string;
  indexers: string[];
  category: string;
  password: "any" | "yes" | "no";
  minGrabs?: number;
  minSizeMb?: number;
  maxSizeMb?: number;
  minAgeDays?: number;
  maxAgeDays?: number;
}

export type HydraSortKey =
  | "age"
  | "size"
  | "title"
  | "grabs"
  | "indexer"
  | "category"
  | "details";

export interface HydraSort {
  key: HydraSortKey;
  descending: boolean;
}

export interface HydraGroup {
  key: string;
  head: HydraRow;
  members: HydraRow[];
  count: number;
}

export const EMPTY_HYDRA_FILTERS: HydraClientFilters = {
  include: "",
  exclude: "",
  group: "",
  poster: "",
  indexers: [],
  category: "",
  password: "any",
};

const DAY_MS = 86_400_000;
const MB = 1024 * 1024;
const HTTP_URL = /^https?:\/\//i;
const DUPLICATE_SIZE_TOLERANCE = 0.02;

function attrNumber(item: Nzbhydra2SearchItem, name: string): number | undefined {
  const raw = hydraAttr(item, name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

// Mirrors upstream Newznab.java: a numeric value > 0 or any non-numeric value
// marks the release as passworded. Explicit "no"/"false" stay unprotected.
function parsePassword(raw: string | undefined): boolean | undefined {
  const value = raw?.trim().toLowerCase();
  if (!value) return undefined;
  if (/^[+-]?\d+$/.test(value)) return Number(value) > 0;
  if (value === "no" || value === "false") return false;
  return true;
}

/** Every non-empty value of a repeated newznab attr, trimmed, in item order. */
function attrValues(item: Nzbhydra2SearchItem, name: string): string[] {
  const out: string[] = [];
  for (const entry of item.attr ?? []) {
    const attrs = hydraHolder(entry);
    if (!attrs || attrs.name !== name) continue;
    const raw = attrs.value;
    const value =
      typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
    if (value.length > 0) out.push(value);
  }
  return out;
}

/**
 * Identity of one search result across loaded pages: guid (falling back to id)
 * paired with the indexer name, because a bare guid can repeat across indexers
 * (same pairing as nzbhydra2ToUnified). Undefined when there is neither guid nor id.
 */
export function hydraItemKey(item: Nzbhydra2SearchItem): string | undefined {
  const id = item.guid || item.id;
  return id ? `${hydraAttr(item, "hydraIndexerName") ?? ""}:${id}` : undefined;
}

export function toHydraRow(
  item: Nzbhydra2SearchItem,
  nowMs: number = Date.now(),
): HydraRow {
  const downloadUrl = item.link || hydraHolder(item.enclosure)?.url || undefined;
  const infoUrl = [item.comments, item.guid].find(
    (u): u is string => typeof u === "string" && HTTP_URL.test(u),
  );

  // pubDate is RFC 822 ("Mon, 15 Dec 2026 10:00:00 +0000"), which Date.parse reads.
  const parsed = item.pubDate ? Date.parse(item.pubDate) : NaN;
  const pubMs = Number.isFinite(parsed) ? parsed : undefined;
  const ageDays =
    pubMs === undefined ? undefined : Math.max(0, Math.floor((nowMs - pubMs) / DAY_MS));

  // Torrent fields are only set on torznab rows, so usenet rows keep their
  // exact shape.
  const t = hydraTorrentInfo(item);
  const torrentFields: Pick<HydraRow, "torrent" | "seeders" | "leechers" | "magnetUrl"> =
    t.torrent
      ? {
          torrent: true,
          ...(t.seeders !== undefined && { seeders: t.seeders }),
          ...(t.leechers !== undefined && { leechers: t.leechers }),
          ...(t.magnetUrl !== undefined && { magnetUrl: t.magnetUrl }),
        }
      : {};

  // Optional attrs, also spread conditionally so rows without them keep
  // their exact shape.
  const language = attrValues(item, "language");
  const showtitle = hydraAttr(item, "showtitle");
  const season = hydraAttr(item, "season");
  const episode = hydraAttr(item, "episode");
  const extraFields: Pick<HydraRow, "language" | "showtitle" | "season" | "episode"> = {
    ...(language.length > 0 && { language }),
    ...(showtitle !== undefined && { showtitle }),
    ...(season !== undefined && { season }),
    ...(episode !== undefined && { episode }),
  };

  return {
    id: item.guid || item.id || downloadUrl || item.title || "",
    title: item.title ?? "Unknown release",
    indexer: hydraAttr(item, "hydraIndexerName") ?? "NZBHydra2",
    category: item.category || undefined,
    sizeBytes:
      hydraBytes(hydraHolder(item.enclosure)?.length) ||
      hydraBytes(hydraAttr(item, "size")),
    ageDays,
    grabs: attrNumber(item, "grabs"),
    group: hydraAttr(item, "group"),
    poster: hydraAttr(item, "poster"),
    password: parsePassword(hydraAttr(item, "password")),
    downloadUrl,
    infoUrl,
    pubMs,
    ...torrentFields,
    ...extraFields,
  };
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function isSet(n: number | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

export function applyHydraFilters(
  rows: HydraRow[],
  f: HydraClientFilters,
): HydraRow[] {
  const include = words(f.include);
  const exclude = words(f.exclude);
  const group = f.group.trim().toLowerCase();
  const poster = f.poster.trim().toLowerCase();
  const category = f.category.trim().toLowerCase();
  const indexers = new Set(f.indexers);

  return rows.filter((row) => {
    const title = row.title.toLowerCase();
    if (!include.every((w) => title.includes(w))) return false;
    if (exclude.some((w) => title.includes(w))) return false;

    if (group && row.group !== undefined && !row.group.toLowerCase().includes(group)) {
      return false;
    }
    if (poster && row.poster !== undefined && !row.poster.toLowerCase().includes(poster)) {
      return false;
    }
    if (indexers.size > 0 && !indexers.has(row.indexer)) return false;
    if (category && row.category !== undefined && row.category.toLowerCase() !== category) {
      return false;
    }
    if (f.password !== "any" && row.password !== undefined) {
      if (row.password !== (f.password === "yes")) return false;
    }

    if (isSet(f.minGrabs) && row.grabs !== undefined && row.grabs < f.minGrabs) {
      return false;
    }

    // sizeBytes 0 means "unknown" (hydraBytes): never excluded by size.
    if (row.sizeBytes > 0) {
      if (isSet(f.minSizeMb) && row.sizeBytes < f.minSizeMb * MB) return false;
      if (isSet(f.maxSizeMb) && row.sizeBytes > f.maxSizeMb * MB) return false;
    }

    if (row.ageDays !== undefined) {
      if (isSet(f.minAgeDays) && row.ageDays < f.minAgeDays) return false;
      if (isSet(f.maxAgeDays) && row.ageDays > f.maxAgeDays) return false;
    }
    return true;
  });
}

function sortValue(row: HydraRow, key: HydraSortKey): number | string | undefined {
  switch (key) {
    case "age":
      return row.ageDays;
    case "size":
      return row.sizeBytes > 0 ? row.sizeBytes : undefined;
    case "title":
      return row.title.toLowerCase();
    case "grabs":
      return row.grabs;
    case "indexer":
      return row.indexer.toLowerCase();
    case "category":
      return row.category?.toLowerCase();
    case "details":
      return row.seeders ?? row.grabs;
  }
}

/** Stable sort; rows missing the sort value always go last. */
export function sortHydraRows(rows: HydraRow[], s: HydraSort): HydraRow[] {
  const dir = s.descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, s.key);
    const vb = sortValue(b, s.key);
    if (va === undefined && vb === undefined) return 0;
    if (va === undefined) return 1;
    if (vb === undefined) return -1;
    if (va < vb) return -dir;
    if (va > vb) return dir;
    return 0;
  });
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f]+/g, " ")
    .trim();
}

function sameSize(a: number, b: number): boolean {
  if (a === b) return true;
  if (a <= 0 || b <= 0) return false;
  return Math.abs(a - b) <= DUPLICATE_SIZE_TOLERANCE * Math.max(a, b);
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

/**
 * Same normalized title and a size within ±2 % of the group's first member.
 * Groups keep the order of their first appearance; members keep input order.
 */
export function groupDuplicates(rows: HydraRow[]): HydraGroup[] {
  const groups: { title: string; size: number; group: HydraGroup }[] = [];
  for (const row of rows) {
    const title = normalizeTitle(row.title);
    const found = groups.find((g) => g.title === title && sameSize(g.size, row.sizeBytes));
    if (found) {
      found.group.members.push(row);
      found.group.count = found.group.members.length;
      if (beats(row, found.group.head)) found.group.head = row;
    } else {
      groups.push({
        title,
        size: row.sizeBytes,
        group: { key: `${title}|${row.sizeBytes}`, head: row, members: [row], count: 1 },
      });
    }
  }
  return groups.map((g) => g.group);
}

/** Newznab minsize/maxsize (MB) and minage/maxage (days) for the server query. */
export function buildHydraServerParams(f: HydraClientFilters): {
  minsize?: number;
  maxsize?: number;
  minage?: number;
  maxage?: number;
} {
  const out: { minsize?: number; maxsize?: number; minage?: number; maxage?: number } = {};
  if (isSet(f.minSizeMb) && f.minSizeMb > 0) out.minsize = Math.floor(f.minSizeMb);
  if (isSet(f.maxSizeMb) && f.maxSizeMb > 0) out.maxsize = Math.ceil(f.maxSizeMb);
  if (isSet(f.minAgeDays) && f.minAgeDays > 0) out.minage = Math.floor(f.minAgeDays);
  if (isSet(f.maxAgeDays) && f.maxAgeDays > 0) out.maxage = Math.ceil(f.maxAgeDays);
  return out;
}
