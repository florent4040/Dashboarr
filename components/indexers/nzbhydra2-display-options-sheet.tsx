import { View } from "react-native";
import { RotateCcw } from "lucide-react-native";
import { BottomSheet, SheetTitleRow } from "@/components/ui/bottom-sheet";
import { Toggle } from "@/components/ui/toggle";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { lightHaptic } from "@/lib/haptics";
import { ICON } from "@/lib/constants";
import type { HydraDisplayOptions } from "@/lib/nzbhydra2-display-options";

// Display options for the native NZBHydra2 search results. Every toggle applies
// live through onChange. It never opens another modal: a plain BottomSheet
// owned by plain useState in the caller.

type OptionKey = keyof HydraDisplayOptions;

const OPTIONS: readonly { key: OptionKey; label: string }[] = [
  { key: "groupEpisodes", label: "Group TV episodes" },
  { key: "groupTitles", label: "Group same titles" },
  { key: "groupAcrossProtocols", label: "Group torrent and Usenet results" },
  { key: "expandGroups", label: "Expand groups by default" },
  { key: "compactRows", label: "Compact rows" },
  { key: "highlightRecent", label: "Highlight recent (3 days)" },
  { key: "showCategory", label: "Show category" },
  { key: "showDetails", label: "Show grabs / seeders" },
];

export function Nzbhydra2DisplayOptionsSheet({
  visible,
  onClose,
  options,
  onChange,
  onReset,
}: {
  visible: boolean;
  onClose: () => void;
  options: HydraDisplayOptions;
  onChange: (patch: Partial<HydraDisplayOptions>) => void;
  onReset: () => void;
}): React.JSX.Element {
  const grouping = options.groupEpisodes || options.groupTitles;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      header={<SheetTitleRow title="Display options" onClose={onClose} />}
      footer={
        <Button
          label="Reset"
          variant="outline"
          size="lg"
          onPress={() => {
            lightHaptic();
            onReset();
          }}
          icon={<Icon icon={RotateCcw} size={ICON.SM} color="#d4d4d8" />}
        />
      }
    >
      <View className="mb-2">
        {OPTIONS.map((opt) =>
          opt.key === "groupAcrossProtocols" && !grouping ? null : (
            <Toggle
              key={opt.key}
              label={opt.label}
              value={options[opt.key]}
              onValueChange={(value) => onChange({ [opt.key]: value })}
            />
          ),
        )}
      </View>
    </BottomSheet>
  );
}
