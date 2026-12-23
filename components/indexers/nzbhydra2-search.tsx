import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import {
  Nzbhydra2DownloaderSend,
  type HydraSendRequest,
} from "@/components/indexers/nzbhydra2-downloader-send";
import { Nzbhydra2GrabFlow } from "@/components/indexers/nzbhydra2-grab-flow";
import { Nzbhydra2TorrentBatchGrab } from "@/components/indexers/nzbhydra2-torrent-batch-grab";
import { Nzbhydra2IndexerPicker } from "@/components/indexers/nzbhydra2-indexer-picker";
import {
  Nzbhydra2ConstraintChips,
  Nzbhydra2MediaFields,
  Nzbhydra2SuggestionList,
} from "@/components/indexers/nzbhydra2-media-input";
import { Nzbhydra2RefinePanel } from "@/components/indexers/nzbhydra2-refine-panel";
import { Nzbhydra2DisplayOptionsSheet } from "@/components/indexers/nzbhydra2-display-options-sheet";
import { Nzbhydra2RecentSearches } from "@/components/indexers/nzbhydra2-recent-searches";
import { Nzbhydra2SelectionBar } from "@/components/indexers/nzbhydra2-selection-bar";
import { JackettGrabFlow } from "@/components/indexers/jackett-grab-flow";
import { SegmentedControl, type SegmentOption } from "@/components/ui/segmented-control";
import type { SearchScope } from "@/components/indexers/release-search";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useMultiSelect } from "@/hooks/use-multi-select";
import { useNzbhydra2Caps, useNzbhydra2IndexerStatuses } from "@/hooks/use-nzbhydra2";
import {
  useNzbhydra2Autocomplete,
  useNzbhydra2SafeConfig,
} from "@/hooks/use-nzbhydra2-config";
import { useNzbhydra2UnifiedSearch } from "@/hooks/use-nzbhydra2-unified-search";
import { useNzbhydra2SearchStore } from "@/store/nzbhydra2-search-store";
import { useConfigStore } from "@/store/config-store";
import { lightHaptic } from "@/lib/haptics";
import { isStatsApiGated } from "@/lib/nzbhydra2-normalize";
import { parseHydraCategories } from "@/lib/nzbhydra2-categories";
import {
  EMPTY_HYDRA_FILTERS,
  applyHydraFilters,
  buildHydraServerParams,
  sortHydraRows,
  toHydraRow,
  type HydraClientFilters,
  type HydraGroup,
  type HydraRow,
  type HydraSort,
} from "@/lib/nzbhydra2-search-filters";
import { hydraResultId } from "@/lib/nzbhydra2-downloader";
import { hydraColorCss } from "@/lib/nzbhydra2-safe-config";
import {
  eligibleIndexers,
  planEndpoints,
  preselectedNames,
  sameSelection,
  sanitizeSelection,
  type HydraSearchMode,
} from "@/lib/nzbhydra2-indexer-selection";
import {
  parseQuickFilters,
  preselectedQuickKeys,
} from "@/lib/nzbhydra2-quick-filters";
import {
  applyHydraRefine,
  initialRefine,
  type HydraRefineState,
} from "@/lib/nzbhydra2-refine";
import { groupHydraRows } from "@/lib/nzbhydra2-grouping";
import {
  buildConstraintChips,
  buildMediaQuery,
  hasMediaIds,
  mediaKindForCatId,
  mergeIncludeWords,
  parseSeason,
  type HydraConstraintKey,
  type HydraMediaSuggestion,
} from "@/lib/nzbhydra2-media";
import type {
  HydraRecentSearch,
  HydraRecentSearchInput,
} from "@/lib/nzbhydra2-recent-searches";
import { invertRows } from "@/lib/nzbhydra2-selection";
import {
  nzbhydra2IndexerAdapter,
  nzbhydra2ToUnified,
} from "@/lib/indexer-adapters/nzbhydra2";
import type { UnifiedRelease } from "@/lib/indexer-adapter";
import type { Nzbhydra2SearchItem } from "@/lib/types";

// "All" searches usenet (/api) and torrent (/torznab/api) indexers together.
const MODE_OPTIONS: readonly SegmentOption<HydraSearchMode>[] = [
  { value: "all", label: "All" },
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
  category: "Category",
  details: "Details",
};

const ENDPOINT_FAILURE_TITLES = {
  usenet: "Usenet search failed",
  torrent: "Torrent search failed",
} as const;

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

const NO_SHEET_VALUES: string[] = [];

// How long a search must stay unchanged before it joins the recent searches.
const RECENT_SETTLE_MS = 1500;

// Native NZBHydra2 search sub-tab: protocol mode, category and indexer scope
// (with the instance's indexer groups when its config is readable), movie/TV
// search by id, server-side size and age bounds, client-side filters, refine,
// sort and grouping, paging, recent searches and multi-select send. Same props
// as ReleaseSearch so the Indexers screen can swap it in for the nzbhydra2
// source only.
export function Nzbhydra2Search({
  scope,
  onClearScope,
}: {
  scope?: SearchScope | null;
  onClearScope?: () => void;
}) {
  useEffect(() => {
    useNzbhydra2SearchStore.getState().hydrate();
  }, []);
  const display = useNzbhydra2SearchStore((s) => s.display);
  const recents = useNzbhydra2SearchStore((s) => s.recents);
  const setDisplay = useNzbhydra2SearchStore((s) => s.setDisplay);
  const resetDisplay = useNzbhydra2SearchStore((s) => s.resetDisplay);
  const addRecent = useNzbhydra2SearchStore((s) => s.addRecent);
  const clearRecents = useNzbhydra2SearchStore((s) => s.clearRecents);
  const demoMode = useConfigStore((s) => s.demoMode);

  const [query, setQuery] = useState("");
  // True once the search was validated (return key, a picked suggestion or a
  // recent search run); typing clears it.
  const [submitted, setSubmitted] = useState(false);
  const [mode, setMode] = useState<HydraSearchMode>("all");
  const debouncedText = useDebouncedValue(query.trim(), 300);
  const searchText = submitted ? query.trim() : debouncedText;

  const [selectedCat, setSelectedCat] = useState<string | undefined>(undefined);
  // Hydra's caps give every subcat its PARENT's id (CapsGenerator), so a
  // sub-category is searched by the parent id and narrowed client-side by name.
  const [selectedSub, setSelectedSub] = useState<string | undefined>(undefined);

  const [selectedMedia, setSelectedMedia] = useState<HydraMediaSuggestion | undefined>(
    undefined,
  );
  const [season, setSeason] = useState("");
  const [episode, setEpisode] = useState("");
  const [additionalTerms, setAdditionalTerms] = useState("");
  const debouncedSeason = useDebouncedValue(season, 300);
  const debouncedEpisode = useDebouncedValue(episode, 300);

  // For NZBHydra2 the scope id is the indexer NAME (see nzbhydra2-indexer-list.tsx).
  const [selectedIndexers, setSelectedIndexers] = useState<string[]>(() =>
    scope ? [scope.id] : [],
  );
  // Whether the user changed the indexer selection by hand; until then the
  // instance's preselection applies.
  const indexersTouched = useRef(false);
  const scopeId = scope?.id;
  useEffect(() => {
    if (scopeId) setSelectedIndexers([scopeId]);
  }, [scopeId]);

  const [filters, setFilters] = useState<HydraClientFilters>(EMPTY_HYDRA_FILTERS);
  const [sort, setSort] = useState<HydraSort>(DEFAULT_SORT);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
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

  // null (config unreadable) falls back to the caps/stats behaviour.
  const configQuery = useNzbhydra2SafeConfig();
  const cfg = configQuery.data ?? undefined;
  const configUnavailable =
    !demoMode &&
    !configQuery.isFetching &&
    (configQuery.data === null || configQuery.isError);

  const catNameFor = useCallback(
    (ids: string | undefined, subName: string | undefined) =>
      subName ?? tree.find((n) => n.id === ids)?.name,
    [tree],
  );
  const selectedCatName = catNameFor(selectedCat, selectedSub);
  const kind = mediaKindForCatId(selectedCat);

  const eligible = useMemo(
    () => (cfg ? eligibleIndexers(cfg.indexers, selectedCatName) : []),
    [cfg, selectedCatName],
  );
  const preselected = useMemo(() => preselectedNames(eligible), [eligible]);

  // First config: the instance's preselection (or the scope) unless the user
  // already picked. Category change: drop what is no longer eligible.
  const configApplied = useRef(false);
  useEffect(() => {
    if (!cfg) return;
    if (!configApplied.current) {
      configApplied.current = true;
      if (!indexersTouched.current) {
        setSelectedIndexers(scopeId ? [scopeId] : preselected);
        return;
      }
    }
    setSelectedIndexers((prev) => {
      const clean = sanitizeSelection(eligible, prev);
      if (clean.length === 0 && !indexersTouched.current) return preselected;
      return sameSelection(clean, prev) ? prev : clean;
    });
    // scopeId is applied by its own effect; only config/category drive this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, eligible, preselected]);

  const indexerColors = useMemo(() => {
    const out: Record<string, string> = {};
    for (const indexer of cfg?.indexers ?? []) {
      const color = hydraColorCss(indexer.color);
      if (color) out[indexer.name] = color;
    }
    return out;
  }, [cfg]);

  const quickFilters = useMemo(
    () =>
      cfg && cfg.showQuickFilterButtons
        ? parseQuickFilters(cfg.customQuickFilterButtons)
        : [],
    [cfg],
  );

  const autocomplete = useNzbhydra2Autocomplete({
    kind,
    input: debouncedText,
    enabled: !selectedMedia && !!cfg,
  });
  const autocompleteUnavailable = !cfg || autocomplete.isError;
  const autoFire = !kind || autocompleteUnavailable;

  const endpointQuery = useMemo(
    () =>
      buildMediaQuery({
        text: searchText,
        kind,
        suggestion: selectedMedia,
        season: parseSeason(debouncedSeason),
        episode: debouncedEpisode,
      }),
    [searchText, kind, selectedMedia, debouncedSeason, debouncedEpisode],
  );
  const plan = useMemo(
    () => planEndpoints({ mode, selected: selectedIndexers, indexers: cfg?.indexers }),
    [mode, selectedIndexers, cfg],
  );
  const noIndexerSelected = !!cfg && plan.usenet === null && plan.torrent === null;
  const ready =
    (hasMediaIds(selectedMedia) && submitted) ||
    (searchText.length >= 2 && (autoFire || submitted));
  const active = ready && !noIndexerSelected;

  const search = useNzbhydra2UnifiedSearch({
    query: endpointQuery,
    cat: selectedCat,
    plan,
    server,
    enabled: ready,
  });
  const items = search.data?.items;
  // Without the config, "All" probes both endpoints: a lone failure is expected.
  const failures = cfg || mode !== "all" ? (search.data?.failures ?? []) : [];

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

  const [refine, setRefine] = useState<HydraRefineState>(() => initialRefine([]));

  const clientFilters = useMemo(
    () =>
      selectedMedia
        ? { ...filters, include: mergeIncludeWords(filters.include, additionalTerms) }
        : filters,
    [filters, selectedMedia, additionalTerms],
  );
  const filtered = useMemo(() => {
    const base = applyHydraFilters(rows, clientFilters);
    return selectedSub
      ? applyHydraFilters(base, { ...EMPTY_HYDRA_FILTERS, category: selectedSub })
      : base;
  }, [rows, clientFilters, selectedSub]);
  const sorted = useMemo(
    () => sortHydraRows(applyHydraRefine(filtered, refine, quickFilters), sort),
    [filtered, refine, quickFilters, sort],
  );

  const episodeRequested =
    kind === "tv" && (season.trim() !== "" || episode.trim() !== "");
  const groups = useMemo(
    () =>
      groupHydraRows(sorted, {
        groupEpisodes: display.groupEpisodes,
        groupTitles: display.groupTitles,
        groupAcrossProtocols: display.groupAcrossProtocols,
        episodeRequested,
      }),
    [sorted, display.groupEpisodes, display.groupTitles, display.groupAcrossProtocols, episodeRequested],
  );

  // Per-group inversion of display.expandGroups.
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const isExpanded = (key: string) => display.expandGroups !== toggled.has(key);
  const toggleExpanded = (key: string) => {
    lightHaptic();
    setToggled((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const select = useMultiSelect<HydraRow>(rowKey);
  const [selecting, setSelecting] = useState(false);
  const [batchUsenet, setBatchUsenet] = useState<HydraRow[] | null>(null);
  const [batchTorrent, setBatchTorrent] = useState<HydraRow[] | null>(null);
  const [pendingGrab, setPendingGrab] = useState<UnifiedRelease | null>(null);
  // Hydra category of the row behind pendingGrab (UnifiedRelease has none).
  const [grabCategory, setGrabCategory] = useState<string | undefined>(undefined);
  const [quickSend, setQuickSend] = useState<{
    key: string;
    request: HydraSendRequest;
  } | null>(null);

  const { clear } = select;
  const exitSelection = useCallback(() => {
    clear();
    setSelecting(false);
  }, [clear]);

  // A new query is a new result set: reset refine, selection and opened groups.
  // It is remembered as a recent search once it stays unchanged for a moment,
  // so the prefixes of a word being typed are not recorded.
  const queryKey = active
    ? JSON.stringify([endpointQuery, selectedCat, plan, server])
    : "";
  const settledKey = useDebouncedValue(queryKey, RECENT_SETTLE_MS);
  const latest = useRef({
    cfg,
    quickFilters,
    queryKey,
    recent: null as HydraRecentSearchInput | null,
  });
  latest.current = {
    cfg,
    quickFilters,
    queryKey,
    recent: active
      ? {
          text: searchText,
          mode,
          catId: selectedCat,
          catName: tree.find((n) => n.id === selectedCat)?.name,
          subName: selectedSub,
          indexers: selectedIndexers,
          minSizeMb: debouncedFilters.minSizeMb,
          maxSizeMb: debouncedFilters.maxSizeMb,
          minAgeDays: debouncedFilters.minAgeDays,
          maxAgeDays: debouncedFilters.maxAgeDays,
          media: kind && selectedMedia ? { kind, suggestion: selectedMedia } : undefined,
          season: kind === "tv" ? parseSeason(debouncedSeason) : undefined,
          episode: kind === "tv" && debouncedEpisode.trim() ? debouncedEpisode.trim() : undefined,
          additionalTerms:
            selectedMedia && additionalTerms.trim() ? additionalTerms.trim() : undefined,
        }
      : null,
  };
  useEffect(() => {
    exitSelection();
    setToggled(new Set());
    const snap = latest.current;
    setRefine(
      initialRefine(
        preselectedQuickKeys(snap.cfg?.preselectQuickFilterButtons ?? [], snap.quickFilters),
      ),
    );
  }, [queryKey, exitSelection]);
  useEffect(() => {
    const snap = latest.current;
    if (settledKey && settledKey === snap.queryKey && snap.recent) addRecent(snap.recent);
  }, [settledKey, addRecent]);

  // What is on screen: each group's head plus the members of opened groups.
  // Selection works on this, so "All" never picks hidden duplicates.
  const visibleRows = groups.flatMap((g) =>
    g.count > 1 && isExpanded(g.key)
      ? [g.head, ...g.members.filter((m) => m !== g.head)]
      : [g.head],
  );
  const selectedVisible = select.selectedItems(visibleRows);

  const handleQuery = (text: string) => {
    if (selectedMedia) setSelectedMedia(undefined);
    setSubmitted(false);
    setQuery(text);
  };

  const handleSubmit = () => {
    if (query.trim().length >= 2) setSubmitted(true);
  };

  const pickSuggestion = (s: HydraMediaSuggestion) => {
    lightHaptic();
    setSelectedMedia(s);
    setQuery(s.title);
    setSubmitted(true);
  };

  const handleCat = (ids: string | undefined, subName?: string) => {
    setSelectedCat(ids);
    setSelectedSub(subName);
    if (mediaKindForCatId(ids) !== kind) setSelectedMedia(undefined);
    // Hydra's per-category size presets, matched by name.
    if (cfg?.enableCategorySizes) {
      const name = catNameFor(ids, subName)?.toLowerCase();
      const match =
        name !== undefined
          ? cfg.categories.find((c) => c.name.toLowerCase() === name)
          : undefined;
      if (match) {
        setFilters((f) => ({
          ...f,
          minSizeMb: match.minSizePreset ?? undefined,
          maxSizeMb: match.maxSizePreset ?? undefined,
        }));
      }
    }
  };

  const openGrab = (row: HydraRow) => {
    setGrabCategory(row.category);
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

  const handlePress = (row: HydraRow) => {
    if (selecting) {
      lightHaptic();
      select.toggle(row);
      return;
    }
    openGrab(row);
  };

  // One tap like the web UI when the destination is obvious, else the sheet.
  const handleSend = (row: HydraRow) => {
    if (quickSend) return;
    lightHaptic();
    const id = row.torrent ? undefined : hydraResultId(row.downloadUrl);
    const downloader = cfg?.downloaders.length === 1 ? cfg.downloaders[0] : undefined;
    if (id !== undefined && downloader) {
      setQuickSend({
        key: rowKey(row),
        request: { downloader, items: [{ id, category: row.category }] },
      });
    } else {
      openGrab(row);
    }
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
    indexersTouched.current = true;
    setSelectedIndexers(names);
    if (scope) onClearScope?.();
  };

  const clearScope = () => {
    indexersTouched.current = false;
    setSelectedIndexers(cfg ? preselected : []);
    onClearScope?.();
  };

  const handleMode = (next: HydraSearchMode) => {
    if (next === mode) return;
    lightHaptic();
    setMode(next);
    exitSelection();
  };

  const removeConstraint = (key: HydraConstraintKey) => {
    lightHaptic();
    switch (key) {
      case "title":
        setSelectedMedia(undefined);
        setSubmitted(false);
        break;
      case "season":
        setSeason("");
        break;
      case "episode":
        setEpisode("");
        break;
      case "age":
        setFilters((f) => ({ ...f, minAgeDays: undefined, maxAgeDays: undefined }));
        break;
      case "size":
        setFilters((f) => ({ ...f, minSizeMb: undefined, maxSizeMb: undefined }));
        break;
    }
  };

  const applyRecent = (r: HydraRecentSearch, run: boolean) => {
    const node = r.catId !== undefined ? tree.find((n) => n.id === r.catId) : undefined;
    const sub =
      node && r.subName && node.children.some((c) => c.name === r.subName)
        ? r.subName
        : undefined;
    const catId = node ? r.catId : undefined;
    const media =
      r.media && mediaKindForCatId(catId) === r.media.kind ? r.media.suggestion : undefined;
    setQuery(media ? media.title : r.text);
    setMode(r.mode);
    setSelectedCat(catId);
    setSelectedSub(sub);
    setSelectedMedia(media);
    setSeason(r.season !== undefined ? String(r.season) : "");
    setEpisode(r.episode ?? "");
    setAdditionalTerms(r.additionalTerms ?? "");
    setFilters((f) => ({
      ...f,
      minSizeMb: r.minSizeMb,
      maxSizeMb: r.maxSizeMb,
      minAgeDays: r.minAgeDays,
      maxAgeDays: r.maxAgeDays,
    }));
    indexersTouched.current = true;
    setSelectedIndexers([...r.indexers]);
    if (scope) onClearScope?.();
    exitSelection();
    setSubmitted(run);
  };

  const activeFilters = countActiveFilters(filters);
  const sortChanged =
    sort.key !== DEFAULT_SORT.key || sort.descending !== DEFAULT_SORT.descending;
  const sortLabel = `${SORT_LABELS[sort.key]} ${sort.descending ? "↓" : "↑"}`;
  const filterSummary =
    activeFilters > 0 ? `Filters (${activeFilters}) · ${sortLabel}` : `Filters · ${sortLabel}`;

  const constraintChips = buildConstraintChips({
    kind,
    suggestion: selectedMedia,
    season: parseSeason(season),
    episode,
    filters,
  });

  const showSuggestions =
    !!kind && !!cfg && !selectedMedia && !submitted && query.trim().length >= 2;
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
        expanded={group ? isExpanded(group.key) : false}
        onPress={() => handlePress(row)}
        onLongPress={() => handleLongPress(row)}
        onToggleExpand={() => {
          if (group) toggleExpanded(group.key);
        }}
        showProtocolBadge={mode === "all"}
        indexerColor={indexerColors[row.indexer]}
        compact={display.compactRows}
        highlightRecent={display.highlightRecent}
        showCategory={display.showCategory}
        showDetails={display.showDetails}
        showInfoLink
        onSend={() => handleSend(row)}
        sending={quickSend?.key === rowKey(row)}
      />
    );
  };

  return (
    <View>
      <TextInput
        placeholder={
          kind ? "Title…" : scope ? `Search ${scope.name}…` : "Search NZBHydra2…"
        }
        value={query}
        onChangeText={handleQuery}
        onSubmitEditing={handleSubmit}
        returnKeyType="search"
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

      {showSuggestions && (
        <View className="mb-3">
          <Nzbhydra2SuggestionList
            suggestions={autocomplete.data ?? []}
            loading={autocomplete.isLoading}
            unavailable={autocompleteUnavailable}
            onPick={pickSuggestion}
          />
        </View>
      )}

      <SegmentedControl
        options={MODE_OPTIONS}
        value={mode}
        onChange={handleMode}
        className="mb-3"
      />

      {kind && (
        <View className="mb-3">
          <Nzbhydra2MediaFields
            kind={kind}
            season={season}
            episode={episode}
            additionalTerms={additionalTerms}
            onSeason={setSeason}
            onEpisode={setEpisode}
            onAdditionalTerms={setAdditionalTerms}
            hasSelection={!!selectedMedia}
          />
        </View>
      )}

      {constraintChips.length > 0 && (
        <View className="mb-3">
          <Nzbhydra2ConstraintChips chips={constraintChips} onRemove={removeConstraint} />
        </View>
      )}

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
          indexerSection={
            cfg ? (
              <Nzbhydra2IndexerPicker
                eligible={eligible}
                selected={selectedIndexers}
                onChange={handleIndexers}
                preselected={preselected}
                showGroupsSeparately={cfg.showIndexerGroupsSeparately}
              />
            ) : undefined
          }
          indexerSummary={
            cfg ? `${selectedIndexers.length} of ${eligible.length} indexers` : undefined
          }
        />
      </View>

      {configUnavailable && (
        <Pressable
          onPress={() => void configQuery.refetch()}
          accessibilityRole="button"
          className="mb-3 active:opacity-70"
        >
          <Text className="text-zinc-500 text-xs">
            Hydra config unavailable: groups and protocol filtering are disabled (auth
            required?). Tap to retry.
          </Text>
        </Pressable>
      )}

      <Nzbhydra2RecentSearches
        items={recents}
        onRun={(r) => applyRecent(r, true)}
        onFill={(r) => applyRecent(r, false)}
        onClear={clearRecents}
      />

      <View className="flex-row flex-wrap items-center gap-2 mb-4">
        <FilterSortButton
          summary={filterSummary}
          onPress={() => {
            lightHaptic();
            setSheetOpen(true);
          }}
          active={activeFilters > 0 || sortChanged}
        />
        <Button
          label="Display"
          size="sm"
          variant="outline"
          onPress={() => {
            lightHaptic();
            setDisplayOpen(true);
          }}
        />
      </View>

      <Nzbhydra2RefinePanel
        rows={filtered}
        refine={refine}
        onChange={setRefine}
        quickFilters={quickFilters}
        indexerColors={indexerColors}
      />

      {selecting && (
        <Nzbhydra2SelectionBar
          selectedRows={selectedVisible}
          onAll={() => select.selectAll(visibleRows)}
          onNone={select.clear}
          onInvert={() => select.selectAll(invertRows(visibleRows, select.isSelected))}
          onCancel={exitSelection}
          onSendUsenet={(r) => setBatchUsenet(r)}
          onSendTorrents={(r) => setBatchTorrent(r)}
        />
      )}

      {searchText.length < 2 && !hasMediaIds(selectedMedia) && (
        <EmptyState
          icon={<Icon icon={Search} size={28} color="#71717a" />}
          title="Search NZBHydra2"
          message="Type at least 2 characters to search your indexers."
        />
      )}

      {ready && noIndexerSelected && (
        <EmptyState title="No indexer selected for this search." />
      )}

      {active && search.isLoading && (
        <EmptyState
          icon={<SearchingIndicator />}
          iconClassName="mt-5 mb-8"
          title="Searching..."
          message="NZBHydra2 is querying your indexers."
        />
      )}

      {active && search.isError && (
        <View className="mb-3 gap-2">
          <ErrorBanner
            error={search.error}
            title={`Couldn't search ${scope?.name ?? nzbhydra2IndexerAdapter.displayName}`}
          />
          <Button label="Retry" variant="outline" size="sm" onPress={retry} className="self-start" />
        </View>
      )}

      {active &&
        failures.map((f) => (
          <View key={f.endpoint} className="mb-3">
            <ErrorBanner error={new Error(f.message)} title={ENDPOINT_FAILURE_TITLES[f.endpoint]} />
          </View>
        ))}

      {active && !search.isError && items && received === 0 && (
        <EmptyState title="No results" message={nzbhydra2IndexerAdapter.emptyResultsHint} />
      )}

      {active && received > 0 && sorted.length === 0 && (
        <EmptyState
          title="No results match your filters"
          message="Change or reset the filters to see the received results."
        />
      )}

      {active && received > 0 && (
        <Text className="text-zinc-500 text-xs mb-2">
          {sorted.length} shown / {received} received
        </Text>
      )}

      {active && groups.length > 0 && (
        <View className="gap-2">
          {groups.map((g) => (
            <View key={g.key} className="gap-2">
              {renderRow(g.head, g)}
              {g.count > 1 && isExpanded(g.key)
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

      {active && search.hasNextPage && (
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
        indexerNames={NO_SHEET_VALUES}
        categories={NO_SHEET_VALUES}
      />

      <Nzbhydra2DisplayOptionsSheet
        visible={displayOpen}
        onClose={() => setDisplayOpen(false)}
        options={display}
        onChange={setDisplay}
        onReset={resetDisplay}
      />

      <Nzbhydra2BatchGrab
        rows={batchUsenet}
        onClose={() => setBatchUsenet(null)}
        onDone={() => {
          setBatchUsenet(null);
          const rest = selectedVisible.filter((r) => r.torrent);
          if (rest.length > 0) select.selectAll(rest);
          else exitSelection();
        }}
      />

      <Nzbhydra2TorrentBatchGrab
        rows={batchTorrent}
        onClose={() => setBatchTorrent(null)}
        onDone={() => {
          setBatchTorrent(null);
          const rest = selectedVisible.filter((r) => !r.torrent);
          if (rest.length > 0) select.selectAll(rest);
          else exitSelection();
        }}
      />

      <Nzbhydra2GrabFlow
        release={pendingGrab?.protocol === "torrent" ? null : pendingGrab}
        category={grabCategory}
        onClose={() => setPendingGrab(null)}
      />
      <Nzbhydra2DownloaderSend
        request={quickSend?.request ?? null}
        onDone={() => setQuickSend(null)}
      />
      <JackettGrabFlow
        release={pendingGrab?.protocol === "torrent" ? pendingGrab : null}
        onClose={() => setPendingGrab(null)}
      />
    </View>
  );
}
