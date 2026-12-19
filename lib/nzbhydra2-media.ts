// NZBHydra2 media search helpers: category-to-media mapping, autocomplete
// parsing (MediaInfoTO), movie/tvsearch query building and constraint chips.
import type { HydraClientFilters } from "@/lib/nzbhydra2-search-filters";

export type HydraMediaKind = "movie" | "tv";

// Structurally a subset of Nzbhydra2SearchType (services/nzbhydra2-api.ts).
export type HydraSearchType = "search" | "tvsearch" | "movie";

export interface HydraMediaSuggestion {
  title: string;
  year?: number;
  // Absolute http(s) URL only; relative proxied "cache/..." paths are dropped.
  posterUrl?: string;
  imdbId?: string;
  tmdbId?: string;
  tvdbId?: string;
  tvmazeId?: string;
  tvrageId?: string;
}

const ID_KEYS = ["imdbId", "tmdbId", "tvdbId", "tvmazeId", "tvrageId"] as const;

export function mediaKindForCatId(
  catId: string | undefined,
): HydraMediaKind | undefined {
  if (catId === undefined) return undefined;
  const first = catId.split(",")[0]?.trim() ?? "";
  if (!/^\d+$/.test(first)) return undefined;
  const n = Number(first);
  if (n >= 2000 && n <= 2999) return "movie";
  if (n >= 5000 && n <= 5999) return "tv";
  return undefined;
}

export function hasMediaIds(s: HydraMediaSuggestion | undefined): boolean {
  if (!s) return false;
  return ID_KEYS.some((k) => !!s[k]);
}

function toIdString(v: unknown): string | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v === "string") {
    const t = v.trim();
    return t ? t : undefined;
  }
  return undefined;
}

export function parseAutocomplete(raw: unknown): HydraMediaSuggestion[] {
  if (!Array.isArray(raw)) return [];
  const out: HydraMediaSuggestion[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const rec = entry as Record<string, unknown>;
    const title = typeof rec.title === "string" ? rec.title.trim() : "";
    if (!title) continue;
    const s: HydraMediaSuggestion = { title };
    if (typeof rec.year === "number" && Number.isInteger(rec.year)) {
      s.year = rec.year;
    }
    if (
      typeof rec.posterUrl === "string" &&
      /^https?:\/\//i.test(rec.posterUrl.trim())
    ) {
      s.posterUrl = rec.posterUrl.trim();
    }
    for (const k of ID_KEYS) {
      const id = toIdString(rec[k]);
      if (id) s[k] = id;
    }
    out.push(s);
  }
  return out;
}

export interface HydraEndpointQuery {
  type: HydraSearchType;
  // "" for an id-based search (the service omits q).
  query: string;
  imdbid?: string;
  tmdbid?: string;
  tvdbid?: string;
  tvmazeid?: string;
  // tvrageId
  rid?: string;
  season?: number;
  ep?: string;
}

export function buildMediaQuery(input: {
  text: string;
  kind?: HydraMediaKind;
  suggestion?: HydraMediaSuggestion;
  season?: number;
  episode?: string;
}): HydraEndpointQuery {
  const { text, kind, suggestion, season, episode } = input;
  if (!kind) return { type: "search", query: text.trim() };

  const q: HydraEndpointQuery = {
    type: kind === "movie" ? "movie" : "tvsearch",
    query: text.trim(),
  };
  if (suggestion && hasMediaIds(suggestion)) {
    q.query = "";
    if (suggestion.imdbId) q.imdbid = suggestion.imdbId;
    if (suggestion.tmdbId) q.tmdbid = suggestion.tmdbId;
    if (suggestion.tvdbId) q.tvdbid = suggestion.tvdbId;
    if (suggestion.tvmazeId) q.tvmazeid = suggestion.tvmazeId;
    if (suggestion.tvrageId) q.rid = suggestion.tvrageId;
  }
  if (kind === "tv") {
    if (season !== undefined) q.season = season;
    const ep = episode?.trim();
    if (ep) q.ep = ep;
  }
  return q;
}

export function parseSeason(text: string): number | undefined {
  const t = text.trim();
  return /^\d+$/.test(t) ? Number(t) : undefined;
}

export function mergeIncludeWords(
  include: string,
  additionalTerms: string,
): string {
  return `${include.trim()} ${additionalTerms.trim()}`.trim();
}

export type HydraConstraintKey = "title" | "season" | "episode" | "age" | "size";

export interface HydraConstraintChip {
  key: HydraConstraintKey;
  label: string;
}

function rangeLabel(
  prefix: string,
  min: number | undefined,
  max: number | undefined,
  unit: string,
): string | undefined {
  if (min !== undefined && max !== undefined) {
    return `${prefix} ${min}–${max} ${unit}`;
  }
  if (min !== undefined) return `${prefix} ≥ ${min} ${unit}`;
  if (max !== undefined) return `${prefix} ≤ ${max} ${unit}`;
  return undefined;
}

export function buildConstraintChips(input: {
  kind?: HydraMediaKind;
  suggestion?: HydraMediaSuggestion;
  season?: number;
  episode?: string;
  filters: Pick<
    HydraClientFilters,
    "minAgeDays" | "maxAgeDays" | "minSizeMb" | "maxSizeMb"
  >;
}): HydraConstraintChip[] {
  const { kind, suggestion, season, episode, filters } = input;
  const chips: HydraConstraintChip[] = [];
  if (suggestion) {
    chips.push({
      key: "title",
      label:
        suggestion.year !== undefined
          ? `${suggestion.title} (${suggestion.year})`
          : suggestion.title,
    });
  }
  if (kind === "tv") {
    if (season !== undefined) chips.push({ key: "season", label: `S${season}` });
    const ep = episode?.trim();
    if (ep) chips.push({ key: "episode", label: `E${ep}` });
  }
  const age = rangeLabel("Age", filters.minAgeDays, filters.maxAgeDays, "d");
  if (age) chips.push({ key: "age", label: age });
  const size = rangeLabel("Size", filters.minSizeMb, filters.maxSizeMb, "MB");
  if (size) chips.push({ key: "size", label: size });
  return chips;
}
