import type {
  HydraProtocol,
  HydraSafeIndexer,
} from "@/lib/nzbhydra2-safe-config";

/**
 * Indexer selection for the NZBHydra2 search, mirroring the desktop UI:
 * which indexers are eligible for a category, the "More selection options"
 * menu (invert, reset, all, none, usenet, torznab, indexer groups), and how a
 * selection maps onto the two search endpoints (/api and /torznab/api).
 */

export type HydraSearchMode = "all" | "usenet" | "torrent";

export type HydraSelectionAction =
  | { kind: "invert" }
  | { kind: "reset" }
  | { kind: "all" }
  | { kind: "none" }
  | { kind: "usenet" }
  | { kind: "torznab" }
  | { kind: "group"; group: string };

function isAllCategory(categoryName: string | undefined): boolean {
  return (
    categoryName === undefined ||
    categoryName === "" ||
    categoryName.toLowerCase() === "all"
  );
}

/**
 * Indexers shown for a category: hidden ones (`showOnSearch` false) are
 * dropped; an indexer with no category restriction matches every category.
 * Sorted by name.
 */
export function eligibleIndexers(
  indexers: readonly HydraSafeIndexer[],
  categoryName: string | undefined,
): HydraSafeIndexer[] {
  const anyCategory = isAllCategory(categoryName);
  const wanted = (categoryName ?? "").toLowerCase();
  return indexers
    .filter(
      (indexer) =>
        indexer.showOnSearch &&
        (anyCategory ||
          indexer.categories.length === 0 ||
          indexer.categories.some((c) => c.toLowerCase() === wanted)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function preselectedNames(
  eligible: readonly HydraSafeIndexer[],
): string[] {
  return eligible.filter((i) => i.preselect).map((i) => i.name);
}

/** Union of the eligible indexers' group names, sorted, empties skipped. */
export function indexerGroupNames(
  eligible: readonly HydraSafeIndexer[],
): string[] {
  const groups = new Set<string>();
  for (const indexer of eligible) {
    for (const group of indexer.groupNames) {
      if (group.length > 0) groups.add(group);
    }
  }
  return [...groups].sort((a, b) => a.localeCompare(b));
}

export function indexerGroupMembers(
  eligible: readonly HydraSafeIndexer[],
  group: string,
): string[] {
  return eligible
    .filter((i) => i.groupNames.includes(group))
    .map((i) => i.name);
}

function namesWithProtocol(
  eligible: readonly HydraSafeIndexer[],
  protocol: HydraProtocol,
): string[] {
  return eligible.filter((i) => i.protocol === protocol).map((i) => i.name);
}

/**
 * Applies a selection-menu action. A group replaces the whole selection with
 * its members, like the desktop UI. The result keeps the order of `eligible`
 * and never contains a name outside it.
 */
export function applySelectionAction(
  eligible: readonly HydraSafeIndexer[],
  current: readonly string[],
  action: HydraSelectionAction,
): string[] {
  switch (action.kind) {
    case "invert": {
      const selected = new Set(current);
      return eligible.filter((i) => !selected.has(i.name)).map((i) => i.name);
    }
    case "reset":
      return preselectedNames(eligible);
    case "all":
      return eligible.map((i) => i.name);
    case "none":
      return [];
    case "usenet":
      return namesWithProtocol(eligible, "usenet");
    case "torznab":
      return namesWithProtocol(eligible, "torrent");
    case "group":
      return indexerGroupMembers(eligible, action.group);
  }
}

/** Set equality: order and duplicates are ignored. */
export function sameSelection(
  a: readonly string[],
  b: readonly string[],
): boolean {
  const left = new Set(a);
  const right = new Set(b);
  if (left.size !== right.size) return false;
  for (const name of left) {
    if (!right.has(name)) return false;
  }
  return true;
}

/** Keeps only the eligible names, in the order of `eligible`. */
export function sanitizeSelection(
  eligible: readonly HydraSafeIndexer[],
  names: readonly string[],
): string[] {
  const wanted = new Set(names);
  return eligible.filter((i) => wanted.has(i.name)).map((i) => i.name);
}

export function protocolCounts(eligible: readonly HydraSafeIndexer[]): {
  usenet: number;
  torrent: number;
} {
  let usenet = 0;
  let torrent = 0;
  for (const indexer of eligible) {
    if (indexer.protocol === "torrent") torrent += 1;
    else usenet += 1;
  }
  return { usenet, torrent };
}

export interface HydraEndpointPlan {
  /** `null` = do not call /api. */
  usenet: { indexers?: string[] } | null;
  /** `null` = do not call /torznab/api. */
  torrent: { indexers?: string[] } | null;
}

/**
 * Decides which endpoints a search hits and with which indexers. With the
 * instance config, each endpoint only gets the selected indexers of its own
 * protocol (unknown names dropped). Without it (`indexers` undefined), the
 * selection is sent as-is to every endpoint the mode allows, and an empty
 * selection means "all indexers", as before.
 */
export function planEndpoints(args: {
  mode: HydraSearchMode;
  selected: readonly string[];
  indexers: readonly HydraSafeIndexer[] | undefined;
}): HydraEndpointPlan {
  const { mode, selected, indexers } = args;
  const wantUsenet = mode !== "torrent";
  const wantTorrent = mode !== "usenet";

  if (indexers === undefined) {
    const entry = (): { indexers?: string[] } =>
      selected.length > 0 ? { indexers: [...selected] } : {};
    return {
      usenet: wantUsenet ? entry() : null,
      torrent: wantTorrent ? entry() : null,
    };
  }

  const protocolByName = new Map<string, HydraProtocol>();
  for (const indexer of indexers)
    protocolByName.set(indexer.name, indexer.protocol);

  const pick = (protocol: HydraProtocol): { indexers: string[] } | null => {
    const names = [
      ...new Set(selected.filter((n) => protocolByName.get(n) === protocol)),
    ];
    return names.length > 0 ? { indexers: names } : null;
  };

  return {
    usenet: wantUsenet ? pick("usenet") : null,
    torrent: wantTorrent ? pick("torrent") : null,
  };
}
