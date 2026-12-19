// Display options for the native NZBHydra2 search results (grouping, row
// density, extra columns). Pure: parsed defensively from persisted storage.

export interface HydraDisplayOptions {
  groupEpisodes: boolean;
  groupTitles: boolean;
  groupAcrossProtocols: boolean;
  expandGroups: boolean;
  compactRows: boolean;
  highlightRecent: boolean;
  showCategory: boolean;
  showDetails: boolean;
}

export const DEFAULT_HYDRA_DISPLAY_OPTIONS: HydraDisplayOptions = {
  groupEpisodes: true,
  groupTitles: true,
  groupAcrossProtocols: false,
  expandGroups: false,
  compactRows: false,
  highlightRecent: false,
  showCategory: true,
  showDetails: true,
};

const KEYS = Object.keys(DEFAULT_HYDRA_DISPLAY_OPTIONS) as (keyof HydraDisplayOptions)[];

/** Defaults for every missing or non-boolean field; never throws. */
export function parseDisplayOptions(raw: unknown): HydraDisplayOptions {
  const out: HydraDisplayOptions = { ...DEFAULT_HYDRA_DISPLAY_OPTIONS };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const key of KEYS) {
    const value = src[key];
    if (typeof value === "boolean") out[key] = value;
  }
  return out;
}
