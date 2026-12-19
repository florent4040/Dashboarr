import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { Film, X } from "lucide-react-native";
import { Icon } from "@/components/ui/icon";
import { TextInput } from "@/components/ui/text-input";
import { LibraryThumb } from "@/components/common/library-thumb";
import { useThemeColor } from "@/hooks/use-theme-color";
import type {
  HydraConstraintChip,
  HydraConstraintKey,
  HydraMediaKind,
  HydraMediaSuggestion,
} from "@/lib/nzbhydra2-media";

function suggestionKey(s: HydraMediaSuggestion, index: number): string {
  return (
    s.imdbId ??
    s.tmdbId ??
    s.tvdbId ??
    s.tvmazeId ??
    s.tvrageId ??
    `${s.title}-${s.year ?? ""}-${index}`
  );
}

export function Nzbhydra2SuggestionList({
  suggestions,
  loading,
  unavailable,
  onPick,
}: {
  suggestions: HydraMediaSuggestion[];
  loading: boolean;
  unavailable: boolean;
  onPick: (s: HydraMediaSuggestion) => void;
}) {
  const tc = useThemeColor();

  if (loading) {
    return (
      <View className="flex-row items-center gap-2 px-1 py-2">
        <ActivityIndicator size="small" color={tc("#a1a1aa")} />
        <Text className="text-zinc-400 text-sm">Searching…</Text>
      </View>
    );
  }

  if (unavailable) {
    return (
      <Text className="text-zinc-500 text-sm px-1 py-2">
        Suggestions unavailable: press search to use free text.
      </Text>
    );
  }

  if (suggestions.length === 0) return null;

  return (
    <View className="bg-surface border border-border rounded-xl overflow-hidden">
      {suggestions.map((s, index) => (
        <Pressable
          key={suggestionKey(s, index)}
          onPress={() => onPick(s)}
          accessibilityRole="button"
          accessibilityLabel={s.year ? `${s.title} (${s.year})` : s.title}
          className={`flex-row items-center gap-3 px-3 py-2 active:bg-surface-light ${
            index > 0 ? "border-t border-border" : ""
          }`}
        >
          <LibraryThumb src={s.posterUrl} fallback={Film} />
          <Text className="flex-1 text-zinc-100 text-sm" numberOfLines={2}>
            {s.title}
            {s.year ? (
              <Text className="text-zinc-500">{` (${s.year})`}</Text>
            ) : null}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Nzbhydra2MediaFields({
  kind,
  season,
  episode,
  additionalTerms,
  onSeason,
  onEpisode,
  onAdditionalTerms,
  hasSelection,
}: {
  kind: HydraMediaKind;
  season: string;
  episode: string;
  additionalTerms: string;
  onSeason: (v: string) => void;
  onEpisode: (v: string) => void;
  onAdditionalTerms: (v: string) => void;
  hasSelection: boolean;
}) {
  return (
    <View className="gap-3">
      {kind === "tv" ? (
        <View className="flex-row gap-3">
          <TextInput
            label="Season"
            placeholder="e.g. 1"
            keyboardType="number-pad"
            value={season}
            onChangeText={onSeason}
            containerClassName="flex-1"
          />
          <TextInput
            label="Episode"
            placeholder="e.g. 5"
            value={episode}
            onChangeText={onEpisode}
            containerClassName="flex-1"
          />
        </View>
      ) : null}
      <TextInput
        label="Additional filter terms"
        placeholder={hasSelection ? "e.g. 1080p" : "Pick a suggestion first"}
        value={additionalTerms}
        onChangeText={onAdditionalTerms}
        editable={hasSelection}
        className={hasSelection ? "" : "opacity-50"}
      />
    </View>
  );
}

export function Nzbhydra2ConstraintChips({
  chips,
  onRemove,
}: {
  chips: HydraConstraintChip[];
  onRemove: (key: HydraConstraintKey) => void;
}) {
  if (chips.length === 0) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2"
      className="grow-0 shrink-0"
    >
      {chips.map((chip) => (
        <Pressable
          key={chip.key}
          onPress={() => onRemove(chip.key)}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${chip.label}`}
          className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-light"
        >
          <Text className="text-zinc-300 text-sm">{chip.label}</Text>
          <Icon icon={X} size={14} color="#a1a1aa" />
        </Pressable>
      ))}
    </ScrollView>
  );
}
