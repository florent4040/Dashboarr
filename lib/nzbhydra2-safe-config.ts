/**
 * Reader for NZBHydra2's `GET /internalapi/config/safe` (and the same
 * `safeConfig` block inside `GET /internalapi/userinfos`).
 *
 * API pitfalls:
 * - Nulls are serialized, not omitted (`minSizePreset`, `maxSizePreset`,
 *   `color`…): every field is read defensively and null becomes undefined.
 * - Sizes are in megabytes.
 * - A reverse proxy or an auth wall can answer with an HTML page (a string)
 *   instead of JSON, so anything that is not a plain object yields undefined.
 * - `indexers` lists every configured indexer, disabled ones included;
 *   `showOnSearch` says whether the internal search offers it.
 * - `customQuickFilterButtons` items are strings (`[Group:]Label=term,term`),
 *   not objects.
 * - Only `TORZNAB` indexers are torrent: torrent searches use TORZNAB alone,
 *   while NZB searches exclude only TORZNAB, so `TORBOX` goes through /api
 *   and counts as usenet.
 */

import { parseHydraDownloaders, type HydraDownloader } from "@/lib/nzbhydra2-downloader";

export type HydraProtocol = "usenet" | "torrent";

export interface HydraSafeCategory {
  name: string;
  /** BOOK | MOVIE | MUSIC | SEARCH | TVSEARCH, kept as a free string. */
  searchType: string;
  mayBeSelected: boolean;
  ignoreResultsFrom: string;
  /** Megabytes. */
  minSizePreset?: number;
  /** Megabytes. */
  maxSizePreset?: number;
}

export interface HydraSafeIndexer {
  name: string;
  preselect: boolean;
  showOnSearch: boolean;
  groupNames: string[];
  /** Hydra category names; empty means every category. */
  categories: string[];
  searchModuleType: string;
  protocol: HydraProtocol;
  color?: string;
}

export interface HydraSafeConfig {
  categories: HydraSafeCategory[];
  enableCategorySizes: boolean;
  defaultCategory: string;
  indexers: HydraSafeIndexer[];
  showQuickFilterButtons: boolean;
  customQuickFilterButtons: string[];
  preselectQuickFilterButtons: string[];
  showIndexerGroupsSeparately: boolean;
  /** Enabled downloaders configured in Hydra. */
  downloaders: HydraDownloader[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

/** Trimmed, non-empty, de-duplicated strings, in first-seen order. */
function readStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const s = readString(item);
    if (s !== undefined && !out.includes(s)) out.push(s);
  }
  return out;
}

/** "TORZNAB" (any case) is a torrent indexer; everything else, TORBOX included, is usenet. */
export function hydraProtocolOf(
  searchModuleType: string | undefined,
): HydraProtocol {
  const type = (searchModuleType ?? "").trim().toUpperCase();
  return type === "TORZNAB" ? "torrent" : "usenet";
}

function parseCategory(raw: unknown): HydraSafeCategory | undefined {
  if (!isRecord(raw)) return undefined;
  const name = readString(raw.name);
  if (name === undefined) return undefined;
  const category: HydraSafeCategory = {
    name,
    searchType: readString(raw.searchType) ?? "SEARCH",
    mayBeSelected: readBool(raw.mayBeSelected, true),
    ignoreResultsFrom: readString(raw.ignoreResultsFrom) ?? "NONE",
  };
  const min = readNumber(raw.minSizePreset);
  const max = readNumber(raw.maxSizePreset);
  if (min !== undefined) category.minSizePreset = min;
  if (max !== undefined) category.maxSizePreset = max;
  return category;
}

function parseIndexer(raw: unknown): HydraSafeIndexer | undefined {
  if (!isRecord(raw)) return undefined;
  const name = readString(raw.name);
  if (name === undefined) return undefined;
  const searchModuleType = readString(raw.searchModuleType) ?? "NEWZNAB";
  const indexer: HydraSafeIndexer = {
    name,
    preselect: readBool(raw.preselect, false),
    showOnSearch: readBool(raw.showOnSearch, true),
    groupNames: readStringList(raw.groupNames),
    categories: readStringList(raw.categories),
    searchModuleType,
    protocol: hydraProtocolOf(searchModuleType),
  };
  const color = readString(raw.color);
  if (color !== undefined) indexer.color = color;
  return indexer;
}

function collect<T>(
  value: unknown,
  parse: (raw: unknown) => T | undefined,
): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const raw of value) {
    const parsed = parse(raw);
    if (parsed !== undefined) out.push(parsed);
  }
  return out;
}

/** Non-empty strings only (quick-filter definitions keep their own spacing rules). */
function readNonEmptyStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string =>
      typeof item === "string" && item.trim().length > 0,
  );
}

/**
 * The safe config, or undefined when the payload is not one (HTML page,
 * array, primitive, or an object with neither `categoriesConfig` nor
 * `indexers`). Malformed categories / indexers are dropped one by one.
 */
export function parseSafeConfig(raw: unknown): HydraSafeConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const categoriesConfig = isRecord(raw.categoriesConfig)
    ? raw.categoriesConfig
    : undefined;
  if (categoriesConfig === undefined && !Array.isArray(raw.indexers)) {
    return undefined;
  }
  const searching = isRecord(raw.searching) ? raw.searching : {};
  return {
    categories: collect(categoriesConfig?.categories, parseCategory),
    enableCategorySizes: readBool(categoriesConfig?.enableCategorySizes, true),
    defaultCategory: readString(categoriesConfig?.defaultCategory) ?? "All",
    indexers: collect(raw.indexers, parseIndexer),
    showQuickFilterButtons: readBool(searching.showQuickFilterButtons, true),
    customQuickFilterButtons: readNonEmptyStrings(
      searching.customQuickFilterButtons,
    ),
    preselectQuickFilterButtons: readNonEmptyStrings(
      searching.preselectQuickFilterButtons,
    ),
    showIndexerGroupsSeparately: readBool(
      raw.showIndexerGroupsSeparately,
      false,
    ),
    downloaders: parseHydraDownloaders(raw.downloading),
  };
}

/** `/internalapi/userinfos` carries the same safe config under `safeConfig`. */
export function parseUserInfos(raw: unknown): HydraSafeConfig | undefined {
  if (!isRecord(raw)) return undefined;
  return parseSafeConfig(raw.safeConfig);
}

const CHANNEL = String.raw`\s*\d{1,3}(?:\.\d+)?%?\s*`;
const ALPHA = String.raw`\s*(?:\d+(?:\.\d+)?|\.\d+)%?\s*`;
const RGB_RE = new RegExp(
  String.raw`^rgb\(${CHANNEL},${CHANNEL},${CHANNEL}\)$`,
  "i",
);
const RGBA_RE = new RegExp(
  String.raw`^rgba\(${CHANNEL},${CHANNEL},${CHANNEL},${ALPHA}\)$`,
  "i",
);
const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * An indexer color safe to hand to a style prop: rgb(), rgba(), #rgb,
 * #rrggbb or #rrggbbaa. Anything else (named colors, url(), script) is
 * rejected.
 */
export function hydraColorCss(
  color: string | null | undefined,
): string | undefined {
  if (typeof color !== "string") return undefined;
  const value = color.trim();
  if (HEX_RE.test(value) || RGB_RE.test(value) || RGBA_RE.test(value)) {
    return value;
  }
  return undefined;
}
