import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { Search, X } from "lucide-react-native";
import { Icon } from "@/components/ui/icon";
import { TextInput } from "@/components/ui/text-input";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { SearchingIndicator } from "@/components/ui/searching-indicator";
import { ErrorBanner } from "@/components/common/error-banner";
import { FilterSortButton } from "@/components/common/filter-sort-button";
import { Nzbhydra2SearchOptions } from "@/components/indexers/nzbhydra2-search-options";
import { Nzbhydra2SearchFiltersSheet } from "@/components/indexers/nzbhydra2-search-filters-sheet";
import { Nzbhydra2ResultRow } from "@/components/indexers/nzbhydra2-result-row";
import { Nzbhydra2BatchGrab } from "@/components/indexers/nzbhydra2-batch-grab";
import { Nzbhydra2GrabFlow } from "@/components/indexers/nzbhydra2-grab-flow";
import { Nzbhydra2TorrentBatchGrab } from "@/components/indexers/nzbhydra2-torrent-batch-grab";
import { JackettGrabFlow } from "@/components/indexers/jackett-grab-flow";
import { SegmentedControl, type SegmentOption } from "@/components/ui/segmented-control";
import type { SearchScope } from "@/components/indexers/release-search";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useMultiSelect } from "@/hooks/use-multi-select";
import {
  useNzbhydra2Caps,
  useNzbhydra2IndexerStatuses,
  useNzbhydra2SearchPages,
} from "@/hooks/use-nzbhydra2";
import { lightHaptic } from "@/lib/haptics";
import { isStatsApiGated } from "@/lib/nzbhydra2-normalize";
import { parseHydraCategories } from "@/lib/nzbhydra2-categories";
import {
  EMPTY_HYDRA_FILTERS,
  applyHydraFilters,
  buildHydraServerParams,
  groupDuplicates,
  sortHydraRows,
  toHydraRow,
  type HydraClientFilters,
  type HydraGroup,
  type HydraRow,
  type HydraSort,
} from "@/lib/nzbhydra2-search-filters";
import {
  nzbhydra2IndexerAdapter,
  nzbhydra2ToUnified,
} from "@/lib/indexer-adapters/nzbhydra2";
import type { UnifiedRelease } from "@/lib/indexer-adapter";
import type { Nzbhydra2SearchItem } from "@/lib/types";

type SearchMode = "usenet" | "torrent";

// Hydra serves its Torznab (torrent) indexers on a separate endpoint, so the
// two protocols are searched one at a time.
const MODE_OPTIONS: readonly SegmentOption<SearchMode>[] = [
  { value: "usenet", label: "Usenet" },
  { value: "torrent", label: "Torrent" },
];

// Age ascending = newest first; rows without a date go last.
const DEFAULT_SORT: HydraSort = { key: "age", descending: false };

const SORT_LABELS: Record<HydraSort["key"], string> = {
  age: "Age",
  size: "Size",
  title: "Title",
  grabs: "Grabs",
  indexer: "Indexer",
};

// Same composite key as nzbhydra2ToUnified: a bare guid can repeat across indexers.
function rowKey(row: HydraRow): string {
  return `${row.indexer}:${row.id}`;
}

function countActiveFilters(f: HydraClientFilters): number {
  let n = 0;
  if (f.include.trim()) n += 1;
  if (f.exclude.trim()) n += 1;
  if (f.group.trim()) n += 1;
  if (f.poster.trim()) n += 1;
  if (f.indexers.length > 0) n += 1;
  if (f.category.trim()) n += 1;
  if (f.password !== "any") n += 1;
  for (const v of [f.minGrabs, f.minSizeMb, f.maxSizeMb, f.minAgeDays, f.maxAgeDays]) {
    if (v !== undefined) n += 1;
  }
  return n;
}

function uniqueSorted(values: (string | undefined)[]): string[] {
  const set = new Set<string>();
  for (const v of values) if (v) set.add(v);
  return [...set].sort((a, b) => a.localeCompare(b));
}

// Native NZBHydra2 search sub-tab: category/indexer scope, server-side size and
// age bounds, client-side filters/sort, duplicate grouping, paging and
// multi-select send. Same props as ReleaseSearch so the Indexers screen can
// swap it in for the nzbhydra2 source only.
export function Nzbhydra2Search({
  scope,
  onClearScope,
}: {
  scope?: SearchScope | null;
  onClearScope?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<SearchMode>("usenet");
  const debounced = useDebouncedValue(query.trim(), 300);

  const [selectedCat, setSelectedCat] = useState<string | undefined>(undefined);
  // Hydra's caps give every subcat its PARENT's id (CapsGenerator), so a
  // sub-category is searched by the parent id and narrowed client-side by name.
  const [selectedSub, setSelectedSub] = useState<string | undefined>(undefined);
  const handleCat = (ids: string | undefined, subName?: string) => {
    setSelectedCat(ids);
    setSelectedSub(subName);
  };
  // For NZBHydra2 the scope id is the indexer NAME (see nzbhydra2-indexer-list.tsx).
  const [selectedIndexers, setSelectedIndexers] = useState<string[]>(() =>
    scope ? [scope.id] : [],
  );
  const scopeId = scope?.id;
  useEffect(() => {
    if (scopeId) setSelectedIndexers([scopeId]);
  }, [scopeId]);

  const [filters, setFilters] = useState<HydraClientFilters>(EMPTY_HYDRA_FILTERS);
  const [sort, setSort] = useState<HydraSort>(DEFAULT_SORT);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Size/age go to the server: debounce them so typing "1500" is one query.
  const debouncedFilters = useDebouncedValue(filters, 300);
  const server = useMemo(
    () => buildHydraServerParams(debouncedFilters),
    [debouncedFilters],
  );

  const caps = useNzbhydra2Caps();
  const statuses = useNzbhydra2IndexerStatuses();
  const tree = useMemo(() => parseHydraCategories(caps.data), [caps.data]);
  const indexerNames = useMemo(
    () => statuses.data?.map((s) => s.indexer),
    [statuses.data],
  );
  const indexersGated = statuses.isError && isStatsApiGated(statuses.error);

  const search = useNzbhydra2SearchPages({
    query: debounced,
    cat: selectedCat,
    indexers: selectedIndexers.length > 0 ? selectedIndexers : undefined,
    server,
    enabled: true,
    torrent: mode === "torrent",
  });
  const items = search.data;

  // Filter/sort/group keep the row objects, so the source item is found by identity.
  const { rows, itemByRow } = useMemo(() => {
    const now = Date.now();
    const map = new Map<HydraRow, Nzbhydra2SearchItem>();
    const out: HydraRow[] = [];
    for (const item of items ?? []) {
      const row = toHydraRow(item, now);
      map.set(row, item);
      out.push(row);
    }
    return { rows: out, itemByRow: map };
  }, [items]);

  const sorted = useMemo(() => {
    const filtered = applyHydraFilters(rows, filters);
    const scoped = selectedSub
      ? applyHydraFilters(filtered, { ...EMPTY_HYDRA_FILTERS, category: selectedSub })
      : filtered;
    return sortHydraRows(scoped, sort);
  }, [rows, filters, selectedSub, sort]);
  const groups = useMemo(() => groupDuplicates(sorted), [sorted]);

  const sheetIndexers = useMemo(() => uniqueSorted(rows.map((r) => r.indexer)), [rows]);
  const sheetCategories = useMemo(() => uniqueSorted(rows.map((r) => r.category)), [rows]);

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (key: string) => {
    lightHaptic();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const select = useMultiSelect<HydraRow>(rowKey);
  const [selecting, setSelecting] = useState(false);
  const [batchRows, setBatchRows] = useState<HydraRow[] | null>(null);
  const [pendingGrab, setPendingGrab] = useState<UnifiedRelease | null>(null);

  const { clear } = select;
  const exitSelection = useCallback(() => {
    clear();
    setSelecting(false);
  }, [clear]);

  // A new query (or protocol) is a new result set: drop selection and opened groups.
  useEffect(() => {
    exitSelection();
    setExpanded(new Set());
  }, [debounced, mode, exitSelection]);

  // What is on screen: each group's head plus the members of opened groups.
  // Selection works on this, so "All" never picks hidden duplicates.
  const visibleRows = useMemo(
    () =>
      groups.flatMap((g) =>
        g.count > 1 && expanded.has(g.key)
          ? [g.head, ...g.members.filter((m) => m !== g.head)]
          : [g.head],
      ),
    [groups, expanded],
  );
  const selectedVisible = select.selectedItems(visibleRows);

  const handlePress = (row: HydraRow) => {
    if (selecting) {
      lightHaptic();
      select.toggle(row);
      return;
    }
    const item = itemByRow.get(row);
    setPendingGrab(
      item
        ? nzbhydra2ToUnified(item)
        : {
            id: rowKey(row),
            title: row.title,
            indexer: row.indexer,
            sizeBytes: row.sizeBytes,
            protocol: row.torrent ? "torrent" : "usenet",
            downloadUrl: row.downloadUrl,
            infoUrl: row.infoUrl,
            magnetUrl: row.magnetUrl,
            seeders: row.seeders,
            leechers: row.leechers,
          },
    );
  };

  const handleLongPress = (row: HydraRow) => {
    lightHaptic();
    if (selecting) {
      select.toggle(row);
      return;
    }
    setSelecting(true);
    select.enter(row);
  };

  const handleIndexers = (names: string[]) => {
    setSelectedIndexers(names);
    if (scope) onClearScope?.();
  };

  const clearScope = () => {
    setSelectedIndexers([]);
    onClearScope?.();
  };

  // Categories and indexers differ per protocol, so a switch starts clean.
  const handleMode = (next: SearchMode) => {
    if (next === mode) return;
    lightHaptic();
    setMode(next);
    handleCat(undefined);
    clearScope();
    exitSelection();
    setBatchRows(null);
  };

  const activeFilters = countActiveFilters(filters);
  const sortChanged =
    sort.key !== DEFAULT_SORT.key || sort.descending !== DEFAULT_SORT.descending;
  const sortLabel = `${SORT_LABELS[sort.key]} ${sort.descending ? "↓" : "↑"}`;
  const filterSummary =
    activeFilters > 0 ? `Filters (${activeFilters}) · ${sortLabel}` : `Filters · ${sortLabel}`;

  const typed = debounced.length >= 2;
  const received = items?.length ?? 0;

  const retry = () => {
    if (search.isFetchNextPageError) void search.fetchNextPage();
    else void search.refetch();
  };

  const renderRow = (row: HydraRow, group?: HydraGroup) => {
    return (
      <Nzbhydra2ResultRow
        row={row}
        group={group}
        selected={selecting && select.isSelected(row)}
        selecting={selecting}
        expanded={group ? expanded.has(group.key) : false}
        onPress={() => handlePress(row)}
        onLongPress={() => handleLongPress(row)}
        onToggleExpand={() => {
          if (group) toggleExpanded(group.key);
        }}
      />
    );
  };

  return (
    <View>
      <TextInput
        placeholder={scope ? `Search ${scope.name}...` : "Search NZBHydra2..."}
        value={query}
        onChangeText={setQuery}
        autoFocus
        containerClassName="mb-4"
      />

      {scope && (
        <Pressable
          onPress={clearScope}
          hitSlop={6}
          className="flex-row items-center gap-1.5 self-start mb-4 px-3 py-1.5 rounded-full bg-primary/15 border border-primary/40 active:opacity-70"
        >
          <Text className="text-primary text-xs font-medium">Only {scope.name}</Text>
          <Icon icon={X} size={12} color="#3b82f6" />
        </Pressable>
      )}

      <SegmentedControl
        options={MODE_OPTIONS}
        value={mode}
        onChange={handleMode}
        className="mb-3"
      />

      <View className="mb-3">
        <Nzbhydra2SearchOptions
          tree={tree}
          selectedCat={selectedCat}
          selectedSub={selectedSub}
          onCat={handleCat}
          indexerNames={indexerNames}
          selectedIndexers={selectedIndexers}
          onIndexers={handleIndexers}
          indexersGated={indexersGated}
        />
      </View>

      <View className="mb-4">
        <FilterSortButton
          summary={filterSummary}
          onPress={() => {
            lightHaptic();
            setSheetOpen(true);
          }}
          active={activeFilters > 0 || sortChanged}
        />
      </View>

      {selecting && (
        <View className="flex-row flex-wrap items-center gap-2 mb-3">
          <Button
            label={`Send (${selectedVisible.length})`}
            size="sm"
            disabled={selectedVisible.length === 0}
            onPress={() => setBatchRows(selectedVisible)}
          />
          <Button
            label="All"
            size="sm"
            variant="outline"
            onPress={() => select.selectAll(visibleRows)}
          />
          <Button label="None" size="sm" variant="outline" onPress={select.clear} />
          <Button label="Cancel" size="sm" variant="ghost" onPress={exitSelection} />
        </View>
      )}

      {!typed && (
        <EmptyState
          icon={<Icon icon={Search} size={28} color="#71717a" />}
          title="Search NZBHydra2"
          message="Type at least 2 characters to search your indexers."
        />
      )}

      {typed && search.isLoading && (
        <EmptyState
          icon={<SearchingIndicator />}
          iconClassName="mt-5 mb-8"
          title="Searching..."
          message="NZBHydra2 is querying your indexers."
        />
      )}

      {typed && search.isError && (
        <View className="mb-3 gap-2">
          <ErrorBanner
            error={search.error}
            title={`Couldn't search ${scope?.name ?? nzbhydra2IndexerAdapter.displayName}`}
          />
          <Button label="Retry" variant="outline" size="sm" onPress={retry} className="self-start" />
        </View>
      )}

      {typed && !search.isError && items && received === 0 && (
        <EmptyState title="No results" message={nzbhydra2IndexerAdapter.emptyResultsHint} />
      )}

      {typed && received > 0 && sorted.length === 0 && (
        <EmptyState
          title="No results match your filters"
          message="Change or reset the filters to see the received results."
        />
      )}

      {typed && received > 0 && (
        <Text className="text-zinc-500 text-xs mb-2">
          {sorted.length} shown / {received} received
        </Text>
      )}

      {typed && groups.length > 0 && (
        <View className="gap-2">
          {groups.map((g) => (
            <View key={g.key} className="gap-2">
              {renderRow(g.head, g)}
              {g.count > 1 && expanded.has(g.key)
                ? g.members
                    .filter((m) => m !== g.head)
                    .map((m) => (
                      <View key={rowKey(m)} className="ml-4">
                        {renderRow(m)}
                      </View>
                    ))
                : null}
            </View>
          ))}
        </View>
      )}

      {typed && search.hasNextPage && (
        <Button
          label="Load more"
          variant="outline"
          onPress={() => void search.fetchNextPage()}
          loading={search.isFetchingNextPage}
          disabled={search.isFetchingNextPage}
          className="mt-4"
        />
      )}

      <Nzbhydra2SearchFiltersSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        onChange={setFilters}
        sort={sort}
        onSortChange={setSort}
        indexerNames={sheetIndexers}
        categories={sheetCategories}
      />

      <Nzbhydra2BatchGrab
        rows={mode === "usenet" ? batchRows : null}
        onClose={() => setBatchRows(null)}
        onDone={() => {
          setBatchRows(null);
          exitSelection();
        }}
      />

      <Nzbhydra2TorrentBatchGrab
        rows={mode === "torrent" ? batchRows : null}
        onClose={() => setBatchRows(null)}
        onDone={() => {
          setBatchRows(null);
          exitSelection();
        }}
      />

      <Nzbhydra2GrabFlow
        release={pendingGrab?.protocol === "torrent" ? null : pendingGrab}
        onClose={() => setPendingGrab(null)}
      />
      <JackettGrabFlow
        release={pendingGrab?.protocol === "torrent" ? pendingGrab : null}
        onClose={() => setPendingGrab(null)}
      />
    </View>
  );
}
