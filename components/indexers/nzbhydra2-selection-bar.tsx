import { useMemo, type JSX } from "react";
import { ScrollView } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Button } from "@/components/ui/button";
import { toast, toastError } from "@/components/ui/toast";
import { copyableLinks, splitByProtocol } from "@/lib/nzbhydra2-selection";
import type { HydraRow } from "@/lib/nzbhydra2-search-filters";

export function Nzbhydra2SelectionBar(props: {
  selectedRows: HydraRow[];
  onAll: () => void;
  onNone: () => void;
  onInvert: () => void;
  onCancel: () => void;
  onSendUsenet: (rows: HydraRow[]) => void;
  onSendTorrents: (rows: HydraRow[]) => void;
}): JSX.Element {
  const { selectedRows, onAll, onNone, onInvert, onCancel, onSendUsenet, onSendTorrents } =
    props;
  const { usenet, torrent } = useMemo(() => splitByProtocol(selectedRows), [selectedRows]);
  const links = useMemo(() => copyableLinks(selectedRows), [selectedRows]);

  const copyLinks = async () => {
    try {
      await Clipboard.setStringAsync(links.join("\n"));
      toast(`Copied ${links.length} ${links.length === 1 ? "link" : "links"}`);
    } catch (err) {
      toastError("Could not copy links", err);
    }
  };

  // Send NZB stays visible (disabled) on an empty selection so the bar never
  // loses its primary action; Send torrents only appears when relevant.
  const showUsenet = usenet.length > 0 || torrent.length === 0;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerClassName="items-center gap-2"
      className="mb-3 grow-0 shrink-0"
    >
      {showUsenet && (
        <Button
          label={`Send NZB (${usenet.length})`}
          size="sm"
          disabled={usenet.length === 0}
          onPress={() => onSendUsenet(usenet)}
        />
      )}
      {torrent.length > 0 && (
        <Button
          label={`Send torrents (${torrent.length})`}
          size="sm"
          onPress={() => onSendTorrents(torrent)}
        />
      )}
      <Button
        label="Copy links"
        size="sm"
        variant="outline"
        disabled={links.length === 0}
        onPress={() => void copyLinks()}
      />
      <Button label="All" size="sm" variant="outline" onPress={onAll} />
      <Button label="None" size="sm" variant="outline" onPress={onNone} />
      <Button label="Invert" size="sm" variant="outline" onPress={onInvert} />
      <Button label="Cancel" size="sm" variant="ghost" onPress={onCancel} />
    </ScrollView>
  );
}
