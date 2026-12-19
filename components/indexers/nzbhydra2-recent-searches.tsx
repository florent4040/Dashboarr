import { View, Text, Pressable } from "react-native";
import { ArrowUpLeft, History } from "lucide-react-native";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { lightHaptic } from "@/lib/haptics";
import {
  recentSearchLabel,
  recentSearchSummary,
  type HydraRecentSearch,
} from "@/lib/nzbhydra2-recent-searches";

// Local history of NZBHydra2 searches, folded by default. Tapping a row runs
// the search again; the trailing icon only fills the form. "Clear" wipes the
// local list without a confirm: it is a convenience history, not user data.
export function Nzbhydra2RecentSearches({
  items,
  onRun,
  onFill,
  onClear,
}: {
  items: HydraRecentSearch[];
  onRun: (r: HydraRecentSearch) => void;
  onFill: (r: HydraRecentSearch) => void;
  onClear: () => void;
}) {
  if (items.length === 0) return null;

  return (
    <CollapsibleCard
      accessibilityLabel="Recent searches"
      title={
        <View className="flex-1">
          <Text className="text-zinc-200 text-sm font-medium">
            Recent searches
          </Text>
          <Text className="text-zinc-500 text-xs" numberOfLines={1}>
            {items.length} saved
          </Text>
        </View>
      }
      right={
        <Button
          label="Clear"
          size="sm"
          variant="outline"
          onPress={() => {
            lightHaptic();
            onClear();
          }}
        />
      }
    >
      <View className="mt-2">
        {items.map((r) => {
          const label = recentSearchLabel(r);
          return (
            <View key={r.id} className="flex-row items-center gap-2">
              <Pressable
                onPress={() => {
                  lightHaptic();
                  onRun(r);
                }}
                className="flex-row items-center flex-1 gap-3 py-2 active:opacity-70"
                accessibilityRole="button"
                accessibilityLabel={`Search again: ${label}`}
              >
                <Icon icon={History} size={16} color="#71717a" />
                <View className="flex-1">
                  <Text className="text-zinc-200 text-sm" numberOfLines={1}>
                    {label}
                  </Text>
                  <Text className="text-zinc-500 text-xs" numberOfLines={1}>
                    {recentSearchSummary(r)}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => {
                  lightHaptic();
                  onFill(r);
                }}
                hitSlop={8}
                className="p-2 active:opacity-70"
                accessibilityRole="button"
                accessibilityLabel={`Fill search form: ${label}`}
              >
                <Icon icon={ArrowUpLeft} size={16} color="#a1a1aa" />
              </Pressable>
            </View>
          );
        })}
      </View>
    </CollapsibleCard>
  );
}
