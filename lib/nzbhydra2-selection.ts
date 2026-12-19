// Multi-selection helpers for NZBHydra2 search results: split by protocol,
// collect copyable links, invert the visible selection. Pure.

import type { HydraRow } from "@/lib/nzbhydra2-search-filters";

export function splitByProtocol(rows: readonly HydraRow[]): {
  usenet: HydraRow[];
  torrent: HydraRow[];
} {
  const usenet: HydraRow[] = [];
  const torrent: HydraRow[] = [];
  for (const row of rows) (row.torrent ? torrent : usenet).push(row);
  return { usenet, torrent };
}

/** Torrent rows prefer the magnet link; rows without any link are skipped. */
export function copyableLinks(rows: readonly HydraRow[]): string[] {
  const links: string[] = [];
  for (const row of rows) {
    const link = row.torrent ? row.magnetUrl || row.downloadUrl : row.downloadUrl;
    if (link) links.push(link);
  }
  return links;
}

/** Visible rows that are not currently selected. */
export function invertRows(
  visible: readonly HydraRow[],
  isSelected: (row: HydraRow) => boolean,
): HydraRow[] {
  return visible.filter((row) => !isSelected(row));
}
