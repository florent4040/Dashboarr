import type { HydraRow } from "@/lib/nzbhydra2-search-filters";
import type { HydraProtocol } from "@/lib/nzbhydra2-safe-config";
import {
  matchesQuickFilters,
  type HydraQuickFilter,
} from "@/lib/nzbhydra2-quick-filters";

// "Refine" state of the native NZBHydra2 results (quick filter chips, type,
// language, category and indexer multi-selects), kept apart from
// HydraClientFilters. Pure and unit-tested (lib/nzbhydra2-refine.test.ts).
//
// Dimensions are ANDed. A missing category never excludes a row (fork rule);
// a missing language does once a language is selected (same as Hydra's UI).

export interface HydraRefineState {
  quickKeys: string[];
  protocol: HydraProtocol | null;
  languages: string[];
  categories: string[] | null;
  indexers: string[] | null;
}

export const EMPTY_HYDRA_REFINE: HydraRefineState = {
  quickKeys: [],
  protocol: null,
  languages: [],
  categories: null,
  indexers: null,
};

export function initialRefine(
  preselectedKeys: readonly string[],
): HydraRefineState {
  return { ...EMPTY_HYDRA_REFINE, quickKeys: [...preselectedKeys] };
}

export function countActiveRefine(r: HydraRefineState): number {
  let n = 0;
  if (r.quickKeys.length > 0) n += 1;
  if (r.protocol !== null) n += 1;
  if (r.languages.length > 0) n += 1;
  if (r.categories !== null) n += 1;
  if (r.indexers !== null) n += 1;
  return n;
}

export function rowProtocol(row: HydraRow): HydraProtocol {
  return row.torrent ? "torrent" : "usenet";
}

function inSelection(
  value: string | undefined,
  selection: ReadonlySet<string>,
): boolean {
  return value === undefined || selection.has(value);
}

export function applyHydraRefine(
  rows: HydraRow[],
  r: HydraRefineState,
  quick: readonly HydraQuickFilter[],
): HydraRow[] {
  if (r.categories?.length === 0 || r.indexers?.length === 0) return [];
  const keys = new Set(r.quickKeys);
  const activeQuick = quick.filter((f) => keys.has(f.key));
  const languages = new Set(r.languages.map((l) => l.toLowerCase()));
  const categories = r.categories ? new Set(r.categories) : undefined;
  const indexers = r.indexers ? new Set(r.indexers) : undefined;

  return rows.filter((row) => {
    if (activeQuick.length > 0 && !matchesQuickFilters(row.title, activeQuick)) {
      return false;
    }
    if (r.protocol !== null && rowProtocol(row) !== r.protocol) return false;
    if (
      languages.size > 0 &&
      !(row.language ?? []).some((l) => languages.has(l.toLowerCase()))
    ) {
      return false;
    }
    if (categories && !inSelection(row.category, categories)) return false;
    if (indexers && !inSelection(row.indexer, indexers)) return false;
    return true;
  });
}

export interface HydraCount {
  value: string;
  count: number;
}

export function countValues(
  rows: readonly HydraRow[],
  pick: (row: HydraRow) => string | undefined,
): HydraCount[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = pick(row);
    if (value === undefined || value === "") continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value));
}

export function languageOptions(rows: readonly HydraRow[]): string[] {
  const seen = new Map<string, string>();
  for (const row of rows) {
    for (const lang of row.language ?? []) {
      const lower = lang.toLowerCase();
      if (!seen.has(lower)) seen.set(lower, lang);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

// A selection that covers every option is stored as null ("all").
function normalizeSelection(
  options: readonly string[],
  selected: readonly string[],
): string[] | null {
  const set = new Set(selected);
  if (options.length > 0 && options.every((o) => set.has(o))) return null;
  return [...selected];
}

export function toggleRefineValue(
  options: readonly string[],
  current: string[] | null,
  value: string,
): string[] | null {
  const base = current ?? [...options];
  const next = base.includes(value)
    ? base.filter((v) => v !== value)
    : [...base, value];
  return normalizeSelection(options, next);
}

export function refineAction(
  options: readonly string[],
  current: string[] | null,
  action: "all" | "none" | "invert",
): string[] | null {
  if (action === "all") return null;
  if (action === "none") return [];
  if (current === null) return [];
  const selected = new Set(current);
  return normalizeSelection(
    options,
    options.filter((o) => !selected.has(o)),
  );
}
