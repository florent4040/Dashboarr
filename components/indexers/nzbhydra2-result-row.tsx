import { ActivityIndicator, View, Text, Pressable, Linking } from "react-native";
import { CheckCircle2, ChevronDown, ChevronUp, Circle, Download, Info } from "lucide-react-native";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { useThemeColor } from "@/hooks/use-theme-color";
import { formatBytes, formatReleaseAge } from "@/lib/utils";
import type { HydraGroup, HydraRow } from "@/lib/nzbhydra2-search-filters";

const HOUR_MS = 3_600_000;
const RECENT_DAYS = 3;
const HTTP_URL = /^https?:\/\//i;

function ageLabel(row: HydraRow): string | undefined {
  if (row.ageDays === undefined) return undefined;
  const ageHours =
    row.pubMs === undefined ? undefined : Math.max(0, (Date.now() - row.pubMs) / HOUR_MS);
  return formatReleaseAge(row.ageDays, ageHours);
}

// Dense NZBHydra2 result row (same visual pattern as ReleaseCard). A duplicate
// group head shows "×N" + a chevron; the parent renders the members itself
// (with this component, without `group`) when `expanded` is true.
export function Nzbhydra2ResultRow({
  row,
  group,
  selected,
  selecting,
  expanded,
  onPress,
  onLongPress,
  onToggleExpand,
  showProtocolBadge = false,
  indexerColor,
  compact = false,
  highlightRecent = false,
  showCategory = true,
  showDetails = true,
  showInfoLink = false,
  onSend,
  sending = false,
}: {
  row: HydraRow;
  group?: HydraGroup;
  selected: boolean;
  selecting: boolean;
  expanded: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onToggleExpand: () => void;
  /** "NZB"/"TOR" badge before the indexer name. */
  showProtocolBadge?: boolean;
  /** Dot drawn before the indexer name. */
  indexerColor?: string;
  /** Title on one line, uploader merged into the meta row, tighter padding. */
  compact?: boolean;
  /** Age text in the accent color when the release is at most 3 days old. */
  highlightRecent?: boolean;
  showCategory?: boolean;
  /** Grabs and S:/L: counts. */
  showDetails?: boolean;
  /** Info icon opening the indexer's details page (http(s) only). */
  showInfoLink?: boolean;
  /** Send button at the right of the title, hidden while selecting. */
  onSend?: () => void;
  sending?: boolean;
}) {
  const tc = useThemeColor();
  const age = ageLabel(row);
  const uploader = [row.group, row.poster].filter(Boolean).join(" · ");
  const source = [
    row.indexer,
    showCategory ? row.category : undefined,
    compact ? uploader : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const recent =
    highlightRecent && row.ageDays !== undefined && row.ageDays <= RECENT_DAYS;
  const infoUrl =
    showInfoLink && row.infoUrl !== undefined && HTTP_URL.test(row.infoUrl)
      ? row.infoUrl
      : undefined;
  const showSend = onSend !== undefined && !selecting;
  const groupCount = group && group.count > 1 ? group.count : undefined;

  return (
    <Card
      onPress={onPress}
      onLongPress={onLongPress}
      className={`${selected ? "border-primary" : ""}${compact ? " py-2 px-3" : ""}`}
      accessibilityState={selecting ? { selected } : undefined}
    >
      <View className="flex-row items-start">
        {selecting && (
          <View className="mr-2 mt-0.5">
            {selected ? (
              <Icon icon={CheckCircle2} size={18} color="#3b82f6" />
            ) : (
              <Icon icon={Circle} size={18} color="#71717a" />
            )}
          </View>
        )}
        <View className="flex-1 min-w-0">
          {infoUrl === undefined && !showSend ? (
            <Text className="text-zinc-200 text-sm" numberOfLines={compact ? 1 : 2}>
              {row.title}
            </Text>
          ) : (
            <View className="flex-row items-start gap-4">
              <Text className="text-zinc-200 text-sm flex-1 min-w-0" numberOfLines={compact ? 1 : 2}>
                {row.title}
              </Text>
              {infoUrl !== undefined && (
                <Pressable
                  onPress={() => void Linking.openURL(infoUrl).catch(() => undefined)}
                  hitSlop={8}
                  accessibilityRole="link"
                  accessibilityLabel="Open details page"
                  className="active:opacity-60"
                >
                  <Icon icon={Info} size={16} color="#a1a1aa" />
                </Pressable>
              )}
              {/* Never disabled: a disabled Pressable lets the tap reach the card. */}
              {showSend && (
                <Pressable
                  onPress={onSend}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Send"
                  accessibilityState={{ busy: sending }}
                  className="active:opacity-60"
                >
                  {sending ? (
                    <ActivityIndicator size="small" color={tc("#a1a1aa")} />
                  ) : (
                    <Icon icon={Download} size={18} color="#a1a1aa" />
                  )}
                </Pressable>
              )}
            </View>
          )}
          {/* Yoga: exactly one flex-1 min-w-0 child per meta row (see ReleaseCard, #314). */}
          <View className={`flex-row items-center gap-2 ${compact ? "mt-1" : "mt-1.5"}`}>
            {showProtocolBadge && <Badge label={row.torrent ? "TOR" : "NZB"} />}
            {indexerColor !== undefined && (
              <View
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: tc(indexerColor) }}
              />
            )}
            <Text className="text-zinc-500 text-xs flex-1 min-w-0" numberOfLines={1}>
              {source}
            </Text>
            {row.sizeBytes > 0 && (
              <Text className="text-zinc-500 text-xs">{formatBytes(row.sizeBytes)}</Text>
            )}
            {age !== undefined && (
              <Text className={`${recent ? "text-primary" : "text-zinc-500"} text-xs`}>{age}</Text>
            )}
            {showDetails && row.grabs !== undefined && (
              <Text className="text-zinc-500 text-xs">{row.grabs} grabs</Text>
            )}
            {/* Torznab rows only: same S:/L: format as ReleaseCard. */}
            {showDetails && row.torrent && row.seeders !== undefined && (
              <Text className="text-success text-xs">S:{row.seeders}</Text>
            )}
            {showDetails && row.torrent && row.seeders !== undefined && row.leechers !== undefined && (
              <Text className="text-danger text-xs">L:{row.leechers}</Text>
            )}
            {groupCount !== undefined && (
              <Pressable
                onPress={onToggleExpand}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                className="flex-row items-center gap-1 active:opacity-60"
              >
                <Badge label={`×${groupCount}`} />
                <Icon icon={expanded ? ChevronUp : ChevronDown} size={16} color="#a1a1aa" />
              </Pressable>
            )}
          </View>
          {!compact && uploader.length > 0 && (
            <Text className="text-zinc-500 text-xs mt-1" numberOfLines={1}>
              {uploader}
            </Text>
          )}
        </View>
      </View>
    </Card>
  );
}
