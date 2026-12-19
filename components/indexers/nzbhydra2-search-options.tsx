import { useState, type ReactNode } from "react";
import { View, Text, Pressable } from "react-native";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Square,
  SquareCheck,
} from "lucide-react-native";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { SectionLabel } from "@/components/ui/section-label";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { lightHaptic } from "@/lib/haptics";
import type { HydraCategoryNode } from "@/lib/nzbhydra2-categories";

// NZBHydra2's caps give every subcat the PARENT's id (CapsGenerator.java), so
// the server `cat=` is always the top-level id; a sub-category is identified
// by its name and narrowed client-side against the item's category name.

/** Parent whose id is the selected `cat=` value, so its sub-category starts visible. */
function parentsOf(
  selected: string | undefined,
  selectedSub: string | undefined,
): Set<string> {
  return selected !== undefined && selectedSub !== undefined
    ? new Set([selected])
    : new Set();
}

// Search scope for the NZBHydra2 tab: newznab category (from caps) and the
// indexers to query. Folded by default so the results keep the screen; the
// header always states the current scope. An empty `selectedIndexers` means
// every indexer, so "None" is kept local (all boxes unticked) while the
// search still falls back to every indexer until one is ticked.
export function Nzbhydra2SearchOptions({
  tree,
  selectedCat,
  selectedSub,
  onCat,
  indexerNames,
  selectedIndexers,
  onIndexers,
  indexersGated,
  indexerSection,
  indexerSummary,
}: {
  tree: HydraCategoryNode[];
  selectedCat: string | undefined;
  selectedSub: string | undefined;
  onCat: (ids: string | undefined, subName?: string) => void;
  indexerNames: string[] | undefined;
  selectedIndexers: string[];
  onIndexers: (n: string[]) => void;
  indexersGated: boolean;
  /** Replaces the whole built-in "Indexers" block when provided. */
  indexerSection?: ReactNode;
  /** Replaces the indexer part of the header subtitle. */
  indexerSummary?: string;
}) {
  const [expandedCats, setExpandedCats] = useState<Set<string>>(() =>
    parentsOf(selectedCat, selectedSub),
  );
  const [noneState, setNoneState] = useState(false);

  const names = indexerNames ?? [];
  const showIndexers = !indexersGated && names.length > 0;
  const none = noneState && selectedIndexers.length === 0;

  const catLabel =
    selectedCat === undefined
      ? "All categories"
      : (selectedSub ??
        tree.find((n) => n.id === selectedCat)?.name ??
        "Custom category");

  let indexerLabel = "all indexers";
  if (showIndexers) {
    const count = none
      ? 0
      : selectedIndexers.length === 0
        ? names.length
        : selectedIndexers.filter((n) => names.includes(n)).length;
    indexerLabel = `${count} indexer${count === 1 ? "" : "s"}`;
  }

  const isChecked = (name: string) =>
    !none &&
    (selectedIndexers.length === 0 || selectedIndexers.includes(name));

  const toggleIndexer = (name: string) => {
    lightHaptic();
    const current = names.filter(isChecked);
    const next = isChecked(name)
      ? current.filter((n) => n !== name)
      : [...current, name];
    if (next.length === 0) {
      // Nothing ticked: the search falls back to every indexer.
      setNoneState(true);
      onIndexers([]);
      return;
    }
    setNoneState(false);
    onIndexers(next.length === names.length ? [] : next);
  };

  const selectCat = (ids: string | undefined, subName?: string) => {
    lightHaptic();
    onCat(ids, subName);
  };

  const toggleExpanded = (id: string) => {
    setExpandedCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <CollapsibleCard
      accessibilityLabel="Search options"
      title={
        <View className="flex-1">
          <Text className="text-zinc-200 text-sm font-medium">
            Search options
          </Text>
          <Text className="text-zinc-500 text-xs" numberOfLines={1}>
            {catLabel} · {indexerSummary ?? indexerLabel}
          </Text>
        </View>
      }
    >
      {tree.length > 0 ? (
        <View className="mt-3">
          <SectionLabel>Categories</SectionLabel>
          <CategoryRow
            label="All"
            selected={selectedCat === undefined}
            onPress={() => selectCat(undefined)}
          />
          {tree.map((node) => {
            const open = expandedCats.has(node.id);
            return (
              <View key={node.id}>
                <CategoryRow
                  label={node.name}
                  selected={selectedCat === node.id && selectedSub === undefined}
                  onPress={() => selectCat(node.id)}
                  expandable={node.children.length > 0}
                  expanded={open}
                  onToggleExpand={() => toggleExpanded(node.id)}
                />
                {open
                  ? node.children.map((child) => (
                      <CategoryRow
                        key={child.name}
                        label={child.name}
                        selected={selectedCat === node.id && selectedSub === child.name}
                        onPress={() => selectCat(node.id, child.name)}
                        indent
                      />
                    ))
                  : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {indexerSection !== undefined ? (
        indexerSection
      ) : showIndexers ? (
        <View className="mt-3">
          <View className="flex-row items-center justify-between mb-1">
            <SectionLabel>Indexers</SectionLabel>
            <View className="flex-row gap-2">
              <Button
                label="All"
                size="sm"
                variant="outline"
                onPress={() => {
                  setNoneState(false);
                  onIndexers([]);
                }}
              />
              <Button
                label="None"
                size="sm"
                variant="outline"
                onPress={() => {
                  setNoneState(true);
                  onIndexers([]);
                }}
              />
            </View>
          </View>
          {none ? (
            <Text className="text-zinc-500 text-xs mb-1 ml-1">
              None ticked: the search covers every indexer.
            </Text>
          ) : null}
          {names.map((name) => {
            const checked = isChecked(name);
            return (
              <Pressable
                key={name}
                onPress={() => toggleIndexer(name)}
                className="flex-row items-center gap-3 py-2 active:opacity-70"
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={name}
              >
                <Icon
                  icon={checked ? SquareCheck : Square}
                  size={18}
                  color={checked ? "#3b82f6" : "#71717a"}
                />
                <Text
                  className="text-zinc-200 text-sm flex-1"
                  numberOfLines={1}
                >
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </CollapsibleCard>
  );
}

function CategoryRow({
  label,
  selected,
  onPress,
  indent = false,
  expandable = false,
  expanded = false,
  onToggleExpand,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  indent?: boolean;
  expandable?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
}) {
  return (
    <View className={`flex-row items-center ${indent ? "pl-8" : ""}`}>
      {expandable ? (
        <Pressable
          onPress={onToggleExpand}
          hitSlop={6}
          className="w-6 items-center py-2 active:opacity-70"
          accessibilityRole="button"
          accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${label}`}
          accessibilityState={{ expanded }}
        >
          <Icon
            icon={expanded ? ChevronDown : ChevronRight}
            size={16}
            color="#71717a"
          />
        </Pressable>
      ) : indent ? null : (
        <View className="w-6" />
      )}
      <Pressable
        onPress={onPress}
        className="flex-row items-center flex-1 gap-2 py-2 pl-2 active:opacity-70"
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
      >
        <Text
          className={`text-sm flex-1 ${
            selected ? "text-blue-400 font-medium" : "text-zinc-200"
          }`}
          numberOfLines={1}
        >
          {label}
        </Text>
        {selected ? <Icon icon={Check} size={16} color="#3b82f6" /> : null}
      </Pressable>
    </View>
  );
}
