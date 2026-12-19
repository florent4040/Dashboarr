// Recent NZBHydra2 searches: dedup key, most-recent-first list capped at
// MAX_RECENT_SEARCHES, display labels and a defensive parser for storage.

import type { HydraSearchMode } from "@/lib/nzbhydra2-indexer-selection";
import type { HydraMediaKind, HydraMediaSuggestion } from "@/lib/nzbhydra2-media";

export const MAX_RECENT_SEARCHES = 15;

export interface HydraRecentSearchInput {
  text: string;
  mode: HydraSearchMode;
  catId?: string;
  catName?: string;
  subName?: string;
  indexers: string[];
  minSizeMb?: number;
  maxSizeMb?: number;
  minAgeDays?: number;
  maxAgeDays?: number;
  media?: { kind: HydraMediaKind; suggestion: HydraMediaSuggestion };
  season?: number;
  episode?: string;
  additionalTerms?: string;
}

export interface HydraRecentSearch extends HydraRecentSearchInput {
  id: string;
  savedAt: number;
}

const MODES: readonly HydraSearchMode[] = ["all", "usenet", "torrent"];
const MODE_LABELS: Record<HydraSearchMode, string> = {
  all: "All",
  usenet: "Usenet",
  torrent: "Torrent",
};
const ID_KEYS = ["imdbId", "tmdbId", "tvdbId", "tvmazeId", "tvrageId"] as const;

function norm(s: string | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

/** Dedup key built from the normalized search fields. */
export function recentSearchId(input: HydraRecentSearchInput): string {
  const s = input.media?.suggestion;
  return JSON.stringify([
    norm(input.text),
    input.mode,
    input.catId ?? "",
    [...input.indexers].sort(),
    input.minSizeMb ?? null,
    input.maxSizeMb ?? null,
    input.minAgeDays ?? null,
    input.maxAgeDays ?? null,
    input.media
      ? [input.media.kind, norm(s?.title), s?.year ?? null, ...ID_KEYS.map((k) => s?.[k] ?? "")]
      : null,
    input.season ?? null,
    norm(input.episode),
    norm(input.additionalTerms),
  ]);
}

/** Same search moves to the top; the list never exceeds MAX_RECENT_SEARCHES. */
export function pushRecentSearch(
  list: readonly HydraRecentSearch[],
  input: HydraRecentSearchInput,
  nowMs: number,
): HydraRecentSearch[] {
  const id = recentSearchId(input);
  const entry: HydraRecentSearch = { ...input, indexers: [...input.indexers], id, savedAt: nowMs };
  return [entry, ...list.filter((r) => r.id !== id)].slice(0, MAX_RECENT_SEARCHES);
}

export function recentSearchLabel(r: HydraRecentSearch): string {
  const s = r.media?.suggestion;
  if (s?.title) return s.year !== undefined ? `${s.title} (${s.year})` : s.title;
  return r.text.trim();
}

/** e.g. "All · Movies HD · 3 indexers · S1E5"; absent parts are omitted. */
export function recentSearchSummary(r: HydraRecentSearch): string {
  const parts: string[] = [MODE_LABELS[r.mode]];
  if (r.catName) parts.push(r.catName);
  if (r.subName && r.subName !== r.catName) parts.push(r.subName);
  const n = r.indexers.length;
  if (n > 0) parts.push(n === 1 ? "1 indexer" : `${n} indexers`);
  const episode = r.episode?.trim();
  const se = `${r.season !== undefined ? `S${r.season}` : ""}${episode ? `E${episode}` : ""}`;
  if (se) parts.push(se);
  return parts.join(" · ");
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function optString(v: unknown): string | undefined {
  return typeof v === "string" && v !== "" ? v : undefined;
}

function optNumber(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function parseSuggestion(raw: unknown): HydraMediaSuggestion | undefined {
  if (!isObj(raw)) return undefined;
  const title = optString(raw.title);
  if (!title) return undefined;
  const out: HydraMediaSuggestion = { title };
  if (typeof raw.year === "number" && Number.isInteger(raw.year)) out.year = raw.year;
  const poster = optString(raw.posterUrl);
  if (poster && /^https?:\/\//i.test(poster)) out.posterUrl = poster;
  for (const k of ID_KEYS) {
    const id = optString(raw[k]);
    if (id) out[k] = id;
  }
  return out;
}

function parseEntry(raw: unknown): HydraRecentSearch | undefined {
  if (!isObj(raw)) return undefined;
  const { text, mode, savedAt, indexers } = raw;
  if (typeof text !== "string") return undefined;
  if (typeof mode !== "string" || !(MODES as readonly string[]).includes(mode)) return undefined;
  const at = optNumber(savedAt);
  if (at === undefined || !Array.isArray(indexers)) return undefined;

  const input: HydraRecentSearchInput = {
    text,
    mode: mode as HydraSearchMode,
    indexers: indexers.filter((n): n is string => typeof n === "string" && n !== ""),
  };
  const catId = optString(raw.catId);
  if (catId) input.catId = catId;
  const catName = optString(raw.catName);
  if (catName) input.catName = catName;
  const subName = optString(raw.subName);
  if (subName) input.subName = subName;
  for (const k of ["minSizeMb", "maxSizeMb", "minAgeDays", "maxAgeDays", "season"] as const) {
    const n = optNumber(raw[k]);
    if (n !== undefined) input[k] = n;
  }
  const episode = optString(raw.episode);
  if (episode) input.episode = episode;
  const additionalTerms = optString(raw.additionalTerms);
  if (additionalTerms) input.additionalTerms = additionalTerms;
  if (isObj(raw.media) && (raw.media.kind === "movie" || raw.media.kind === "tv")) {
    const suggestion = parseSuggestion(raw.media.suggestion);
    if (suggestion) input.media = { kind: raw.media.kind, suggestion };
  }
  if (!input.text.trim() && !input.media) return undefined;
  return { ...input, id: recentSearchId(input), savedAt: at };
}

/** Defensive: invalid entries and duplicate ids dropped, capped at MAX_RECENT_SEARCHES. */
export function parseRecentSearches(raw: unknown): HydraRecentSearch[] {
  if (!Array.isArray(raw)) return [];
  const out: HydraRecentSearch[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const entry = parseEntry(item);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    out.push(entry);
    if (out.length === MAX_RECENT_SEARCHES) break;
  }
  return out;
}
