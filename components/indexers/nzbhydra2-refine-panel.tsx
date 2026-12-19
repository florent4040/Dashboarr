import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Square, SquareCheck } from "lucide-react-native";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { FilterChip } from "@/components/ui/filter-chip";
import { SectionLabel } from "@/components/ui/section-label";
import { Icon } from "@/components/ui/icon";
import { useThemeColor } from "@/hooks/use-theme-color";
import { lightHaptic } from "@/lib/haptics";
import { ICON } from "@/lib/constants";
import type { HydraRow } from "@/lib/nzbhydra2-search-filters";
import type { HydraProtocol } from "@/lib/nzbhydra2-safe-config";
import {
  quickFilterGroups,
  type HydraQuickFilter,
} from "@/lib/nzbhydra2-quick-filters";
import {
  countActiveRefine,
  countValues,
  languageOptions,
  refineAction,
  rowProtocol,
  toggleRefineValue,
  type HydraCount,
  type HydraRefineState,
} from "@/lib/nzbhydra2-refine";

// "Refine" card of the native NZBHydra2 search: quick filter buttons, type,
// language, category and indexer multi-selects. Every edit applies live via
// onChange; options and counts come from the loaded rows (before refine).

type RefineAction = "all" | "none" | "invert";

const PROTOCOL_OPTIONS: readonly { value: HydraProtocol; label: string }[] = [
  { value: "usenet", label: "NZB" },
  { value: "torrent", label: "Torrent" },
];

const ACTIONS: readonly { value: RefineAction; label: string }[] = [
  { value: "all", label: "All" },
  { value: "none", label: "None" },
  { value: "invert", label: "Invert" },
];

export function Nzbhydra2RefinePanel({
  rows,
  refine,
  onChange,
  quickFilters,
  indexerColors,
}: {
  rows: HydraRow[];
  refine: HydraRefineState;
  onChange: (r: HydraRefineState) => void;
  quickFilters: HydraQuickFilter[];
  indexerColors: Record<string, string>;
}) {
  const groups = useMemo(() => quickFilterGroups(quickFilters), [quickFilters]);
  const hasBothProtocols = useMemo(() => {
    let usenet = false;
    let torrent = false;
    for (const row of rows) {
      if (rowProtocol(row) === "torrent") torrent = true;
      else usenet = true;
      if (usenet && torrent) return true;
    }
    return false;
  }, [rows]);
  const languages = useMemo(() => languageOptions(rows), [rows]);
  const categoryCounts = useMemo(
    () => countValues(rows, (r) => r.category),
    [rows],
  );
  const indexerCounts = useMemo(
    () => countValues(rows, (r) => r.indexer),
    [rows],
  );

  const showQuick = groups.length > 0;
  const showCategory = categoryCounts.length > 0;
  const showIndexer = indexerCounts.length > 0;
  if (
    !showQuick &&
    !hasBothProtocols &&
    languages.length === 0 &&
    !showCategory &&
    !showIndexer
  ) {
    return null;
  }

  const active = countActiveRefine(refine);

  const toggleQuick = (key: string) => {
    lightHaptic();
    const quickKeys = refine.quickKeys.includes(key)
      ? refine.quickKeys.filter((k) => k !== key)
      : [...refine.quickKeys, key];
    onChange({ ...refine, quickKeys });
  };

  const toggleProtocol = (value: HydraProtocol) => {
    lightHaptic();
    onChange({ ...refine, protocol: refine.protocol === value ? null : value });
  };

  const isLanguageSelected = (lang: string) =>
    refine.languages.some((l) => l.toLowerCase() === lang.toLowerCase());

  const toggleLanguage = (lang: string) => {
    lightHaptic();
    const lower = lang.toLowerCase();
    const next = isLanguageSelected(lang)
      ? refine.languages.filter((l) => l.toLowerCase() !== lower)
      : [...refine.languages, lang];
    onChange({ ...refine, languages: next });
  };

  const categoryOptions = categoryCounts.map((c) => c.value);
  const indexerOptions = indexerCounts.map((c) => c.value);

  return (
    <CollapsibleCard
      title="Refine"
      accessibilityLabel="Refine results"
      className="mb-3"
      right={
        active > 0 ? (
          <Text className="text-primary text-xs font-medium">
            {active} active
          </Text>
        ) : null
      }
    >
      <View className="mt-3">
        {groups.map((block) => (
          <View key={block.group ?? "__ungrouped"} className="mb-4">
            <SectionLabel>{block.group ?? "Quick filters"}</SectionLabel>
            <ChipRow>
              {block.filters.map((filter) => (
                <FilterChip
                  key={filter.key}
                  label={filter.label}
                  selected={refine.quickKeys.includes(filter.key)}
                  onPress={() => toggleQuick(filter.key)}
                />
              ))}
            </ChipRow>
          </View>
        ))}

        {hasBothProtocols ? (
          <View className="mb-4">
            <SectionLabel>Type</SectionLabel>
            <ChipRow>
              {PROTOCOL_OPTIONS.map((opt) => (
                <FilterChip
                  key={opt.value}
                  label={opt.label}
                  selected={refine.protocol === opt.value}
                  onPress={() => toggleProtocol(opt.value)}
                />
              ))}
            </ChipRow>
          </View>
        ) : null}

        {languages.length > 0 ? (
          <View className="mb-4">
            <SectionLabel>Language</SectionLabel>
            <ChipRow>
              {languages.map((lang) => (
                <FilterChip
                  key={lang}
                  label={lang}
                  selected={isLanguageSelected(lang)}
                  onPress={() => toggleLanguage(lang)}
                />
              ))}
            </ChipRow>
          </View>
        ) : null}

        {showCategory ? (
          <CheckList
            label="Category"
            counts={categoryCounts}
            selection={refine.categories}
            onToggle={(value) => {
              lightHaptic();
              onChange({
                ...refine,
                categories: toggleRefineValue(
                  categoryOptions,
                  refine.categories,
                  value,
                ),
              });
            }}
            onAction={(action) => {
              lightHaptic();
              onChange({
                ...refine,
                categories: refineAction(
                  categoryOptions,
                  refine.categories,
                  action,
                ),
              });
            }}
          />
        ) : null}

        {showIndexer ? (
          <CheckList
            label="Indexer"
            counts={indexerCounts}
            selection={refine.indexers}
            colors={indexerColors}
            onToggle={(value) => {
              lightHaptic();
              onChange({
                ...refine,
                indexers: toggleRefineValue(
                  indexerOptions,
                  refine.indexers,
                  value,
                ),
              });
            }}
            onAction={(action) => {
              lightHaptic();
              onChange({
                ...refine,
                indexers: refineAction(indexerOptions, refine.indexers, action),
              });
            }}
          />
        ) : null}
      </View>
    </CollapsibleCard>
  );
}

function CheckList({
  label,
  counts,
  selection,
  colors,
  onToggle,
  onAction,
}: {
  label: string;
  counts: HydraCount[];
  selection: string[] | null;
  colors?: Record<string, string>;
  onToggle: (value: string) => void;
  onAction: (action: RefineAction) => void;
}) {
  const tc = useThemeColor();
  return (
    <View className="mb-4">
      <View className="flex-row items-center justify-between">
        <SectionLabel>{label}</SectionLabel>
        <View className="flex-row gap-3 mb-2">
          {ACTIONS.map((action) => (
            <Pressable
              key={action.value}
              onPress={() => onAction(action.value)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`${action.label} ${label.toLowerCase()}`}
              className="active:opacity-70"
            >
              <Text className="text-red-400 text-xs font-medium">
                {action.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {counts.map(({ value, count }) => {
        const checked = selection === null || selection.includes(value);
        const color = colors?.[value];
        return (
          <Pressable
            key={value}
            onPress={() => onToggle(value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={value}
            className="flex-row items-center gap-2.5 py-2 active:opacity-70"
          >
            <Icon
              icon={checked ? SquareCheck : Square}
              size={ICON.SM}
              color={checked ? "#f87171" : "#71717a"}
            />
            {color ? (
              <View
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: tc(color) }}
              />
            ) : null}
            <Text
              className="flex-1 text-zinc-200 text-sm"
              numberOfLines={1}
            >
              {value}
            </Text>
            <Text className="text-zinc-500 text-xs">{count}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerClassName="gap-2"
    >
      {children}
    </ScrollView>
  );
}
