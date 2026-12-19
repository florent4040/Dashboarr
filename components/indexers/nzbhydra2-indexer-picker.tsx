import { View, Text, Pressable, ScrollView } from "react-native";
import { Square, SquareCheck } from "lucide-react-native";
import { SectionLabel } from "@/components/ui/section-label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { lightHaptic } from "@/lib/haptics";
import {
  hydraColorCss,
  type HydraSafeIndexer,
} from "@/lib/nzbhydra2-safe-config";
import {
  applySelectionAction,
  indexerGroupMembers,
  indexerGroupNames,
  protocolCounts,
  sameSelection,
  sanitizeSelection,
  type HydraSelectionAction,
} from "@/lib/nzbhydra2-indexer-selection";

// Indexer selection for the NZBHydra2 search, mirroring the desktop UI's
// "More selection options" menu, indexer groups and per-indexer boxes.
export function Nzbhydra2IndexerPicker({
  eligible,
  selected,
  onChange,
  preselected,
  showGroupsSeparately,
}: {
  eligible: HydraSafeIndexer[];
  selected: string[];
  onChange: (names: string[]) => void;
  preselected: string[];
  showGroupsSeparately: boolean;
}) {
  const counts = protocolCounts(eligible);
  const groups = indexerGroupNames(eligible);
  const selectedSet = new Set(selected);

  const apply = (action: HydraSelectionAction) => {
    lightHaptic();
    onChange(applySelectionAction(eligible, selected, action));
  };

  const resetToPreselection = () => {
    lightHaptic();
    onChange(sanitizeSelection(eligible, preselected));
  };

  const toggle = (name: string) => {
    lightHaptic();
    const next = selectedSet.has(name)
      ? selected.filter((n) => n !== name)
      : [...selected, name];
    onChange(sanitizeSelection(eligible, next));
  };

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        className="mb-3 grow-0 shrink-0"
      >
        <Button
          label="Invert selection"
          size="sm"
          variant="outline"
          onPress={() => apply({ kind: "invert" })}
        />
        <Button
          label="Reset to preselection"
          size="sm"
          variant="outline"
          onPress={resetToPreselection}
        />
        <Button
          label="Select all"
          size="sm"
          variant="outline"
          onPress={() => apply({ kind: "all" })}
        />
        <Button
          label="Deselect all"
          size="sm"
          variant="outline"
          onPress={() => apply({ kind: "none" })}
        />
        {counts.usenet > 0 ? (
          <Button
            label="Select all usenet"
            size="sm"
            variant="outline"
            onPress={() => apply({ kind: "usenet" })}
          />
        ) : null}
        {counts.torrent > 0 ? (
          <Button
            label="Select all torznab"
            size="sm"
            variant="outline"
            onPress={() => apply({ kind: "torznab" })}
          />
        ) : null}
      </ScrollView>

      {groups.length > 0 ? (
        <View className="mb-3">
          <SectionLabel>
            {showGroupsSeparately ? "Groups" : "Indexer groups"}
          </SectionLabel>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2"
            className="grow-0 shrink-0"
          >
            {groups.map((group) => (
              <Button
                key={group}
                label={group}
                size="sm"
                variant={
                  sameSelection(selected, indexerGroupMembers(eligible, group))
                    ? "primary"
                    : "outline"
                }
                onPress={() => apply({ kind: "group", group })}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {eligible.map((indexer) => {
        const checked = selectedSet.has(indexer.name);
        const dot = hydraColorCss(indexer.color);
        return (
          <Pressable
            key={indexer.name}
            onPress={() => toggle(indexer.name)}
            className="flex-row items-center gap-3 py-2 active:opacity-70"
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={indexer.name}
          >
            <Icon
              icon={checked ? SquareCheck : Square}
              size={18}
              color={checked ? "#3b82f6" : "#71717a"}
            />
            {dot !== undefined ? (
              <View
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: dot }}
              />
            ) : null}
            <Text className="text-zinc-200 text-sm flex-1" numberOfLines={1}>
              {indexer.name}
            </Text>
            <Badge
              label={indexer.protocol === "torrent" ? "Torrent" : "NZB"}
              variant={indexer.protocol === "torrent" ? "info" : "default"}
            />
          </Pressable>
        );
      })}

      {selected.length === 0 ? (
        <Text className="text-zinc-500 text-xs mt-1 ml-1">
          No indexer selected: searching is disabled.
        </Text>
      ) : null}
    </View>
  );
}
