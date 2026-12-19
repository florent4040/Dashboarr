/**
 * NZBHydra2 quick filter buttons (`searching.customQuickFilterButtons`),
 * parsed and matched the way the Hydra web client does it: entries are
 * `[Group:]Label=term,term`, every term of a button must match, selected
 * buttons of one group are OR-ed and distinct groups are AND-ed.
 */

export interface HydraQuickFilter {
  /** `custom|<id>`, the key Hydra stores in `preselectQuickFilterButtons`. */
  key: string;
  /** Everything left of the first "=", trimmed (e.g. "Source:WEB"). */
  id: string;
  /** The id without its "Group:" prefix, or the whole id when ungrouped. */
  label: string;
  /** Text before the first ":" when it is not at position 0, trimmed. */
  group?: string;
  /** Comma-separated terms, trimmed, empty ones dropped. */
  terms: string[];
}

export function parseQuickFilter(entry: string): HydraQuickFilter | undefined {
  const separator = entry.indexOf("=");
  if (separator <= 0) return undefined;
  const id = entry.slice(0, separator).trim();
  const groupSeparator = id.indexOf(":");
  const group =
    groupSeparator > 0 ? id.slice(0, groupSeparator).trim() : undefined;
  const label = group === undefined ? id : id.slice(groupSeparator + 1).trim();
  const terms = entry
    .slice(separator + 1)
    .split(",")
    .map((term) => term.trim())
    .filter((term) => term.length > 0);
  if (!label || terms.length === 0) return undefined;
  const filter: HydraQuickFilter = { key: `custom|${id}`, id, label, terms };
  if (group !== undefined) filter.group = group;
  return filter;
}

export function parseQuickFilters(
  entries: readonly string[],
): HydraQuickFilter[] {
  const seen = new Set<string>();
  const filters: HydraQuickFilter[] = [];
  for (const entry of entries) {
    const filter = parseQuickFilter(entry);
    if (!filter || seen.has(filter.key)) continue;
    seen.add(filter.key);
    filters.push(filter);
  }
  return filters;
}

/** Named groups sorted by name, then one ungrouped block last; config order inside. */
export function quickFilterGroups(
  filters: readonly HydraQuickFilter[],
): { group?: string; filters: HydraQuickFilter[] }[] {
  const named = new Map<string, HydraQuickFilter[]>();
  const ungrouped: HydraQuickFilter[] = [];
  for (const filter of filters) {
    if (filter.group === undefined) {
      ungrouped.push(filter);
      continue;
    }
    const bucket = named.get(filter.group);
    if (bucket) bucket.push(filter);
    else named.set(filter.group, [filter]);
  }
  const result: { group?: string; filters: HydraQuickFilter[] }[] = [
    ...named.entries(),
  ]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map(([group, bucket]) => ({ group, filters: bucket }));
  if (ungrouped.length > 0) result.push({ filters: ungrouped });
  return result;
}

export function matchesQuickTerm(title: string, term: string): boolean {
  if (term.startsWith("/") && term.endsWith("/") && term.length > 2) {
    try {
      return new RegExp(term.slice(1, -1), "i").test(title);
    } catch {
      return false;
    }
  }
  const haystack = title.toLowerCase();
  return term
    .split(/\s+/)
    .filter((word) => word.length > 0 && word !== "!")
    .every((word) =>
      word.startsWith("!")
        ? !haystack.includes(word.slice(1).toLowerCase())
        : haystack.includes(word.toLowerCase()),
    );
}

export function matchesQuickFilter(
  title: string,
  f: HydraQuickFilter,
): boolean {
  return f.terms.every((term) => matchesQuickTerm(title, term));
}

export function matchesQuickFilters(
  title: string,
  active: readonly HydraQuickFilter[],
): boolean {
  const buckets: HydraQuickFilter[][] = [];
  const byGroup = new Map<string, HydraQuickFilter[]>();
  for (const filter of active) {
    if (filter.group === undefined) {
      buckets.push([filter]);
      continue;
    }
    const bucket = byGroup.get(filter.group);
    if (bucket) {
      bucket.push(filter);
    } else {
      const created = [filter];
      byGroup.set(filter.group, created);
      buckets.push(created);
    }
  }
  return buckets.every((bucket) =>
    bucket.some((filter) => matchesQuickFilter(title, filter)),
  );
}

export function preselectedQuickKeys(
  preselect: readonly string[],
  filters: readonly HydraQuickFilter[],
): string[] {
  const available = new Set(filters.map((filter) => filter.key));
  return preselect.filter((key) => available.has(key));
}
