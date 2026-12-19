import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react-native";
import { Icon } from "@/components/ui/icon";
import { ActionSheet, type ActionSheetAction } from "@/components/ui/action-sheet";
import { ConfirmModal } from "@/components/common/confirm-modal";
import { toast, toastError } from "@/components/ui/toast";
import { useModalFlow } from "@/hooks/use-modal-flow";
import { qbittorrentTorrentAdapter } from "@/lib/torrent-adapters/qbittorrent";
import { rtorrentTorrentAdapter } from "@/lib/torrent-adapters/rtorrent";
import { transmissionTorrentAdapter } from "@/lib/torrent-adapters/transmission";
import { delugeTorrentAdapter } from "@/lib/torrent-adapters/deluge";
import { useTorrentTargets, type TorrentTarget } from "@/hooks/use-torrent-targets";
import { ICON } from "@/lib/constants";
import type { HydraRow } from "@/lib/nzbhydra2-search-filters";

// A confirmed batch. The URIs are snapshotted at confirm time so a parent
// re-render (new selection, cleared rows) can't change what is being sent.
interface PendingBatch {
  target: TorrentTarget;
  uris: (string | undefined)[];
}

type BatchSteps = {
  pick: void;
  confirm: TorrentTarget;
};

interface Nzbhydra2TorrentBatchGrabProps {
  rows: HydraRow[] | null;
  onClose: () => void;
  onDone: () => void;
}

// Multi-select send of NZBHydra2 Torznab results to one torrent client. Same
// transport as jackett-grab-flow.tsx (client-side TorrentAdapter.useAddTorrent,
// magnet first, else the Hydra-proxied .torrent link) and same modal chain as
// nzbhydra2-batch-grab.tsx: the destination sheet chains into a confirm, so
// both modals are useModalFlow steps (CLAUDE.md, issue #83).
export function Nzbhydra2TorrentBatchGrab({
  rows,
  onClose,
  onDone,
}: Nzbhydra2TorrentBatchGrabProps) {
  const targets = useTorrentTargets();
  const flow = useModalFlow<BatchSteps>();
  const [pending, setPending] = useState<PendingBatch | null>(null);
  // Set when the user moves forward from a step (picked a client / confirmed),
  // read in that step's onClosed: a step closed without advancing is a cancel.
  const advancedRef = useRef(false);
  const rowsRef = useRef<HydraRow[]>([]);

  // Same rebind rule as jackett-grab-flow: every hook unconditionally in fixed
  // order, bound to the picked instance, and ABOVE the effect so useMutation's
  // option update lands before we call mutate. `pending` stays set for the
  // whole loop so the binding can't fall back to the active instance mid-batch.
  const qbAdd = qbittorrentTorrentAdapter.useAddTorrent(
    pending?.target.client === "qbittorrent" ? pending.target.instanceId : undefined,
  );
  const rtAdd = rtorrentTorrentAdapter.useAddTorrent(
    pending?.target.client === "rtorrent" ? pending.target.instanceId : undefined,
  );
  const trAdd = transmissionTorrentAdapter.useAddTorrent(
    pending?.target.client === "transmission" ? pending.target.instanceId : undefined,
  );
  const dgAdd = delugeTorrentAdapter.useAddTorrent(
    pending?.target.client === "deluge" ? pending.target.instanceId : undefined,
  );

  useEffect(() => {
    if (!rows) return;
    rowsRef.current = rows;
    advancedRef.current = false;
    if (targets.length === 1) flow.open("confirm", targets[0]);
    else flow.open("pick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  useEffect(() => {
    if (!pending) return;
    const { target, uris } = pending;
    const send =
      target.client === "qbittorrent"
        ? qbAdd.mutateAsync
        : target.client === "rtorrent"
          ? rtAdd.mutateAsync
          : target.client === "transmission"
            ? trAdd.mutateAsync
            : dgAdd.mutateAsync;
    let cancelled = false;
    (async () => {
      let sent = 0;
      let failed = 0;
      let lastError: unknown;
      // Sequential on purpose: one request at a time per client.
      for (const uri of uris) {
        if (cancelled) return;
        if (!uri) {
          failed += 1;
          continue;
        }
        try {
          await send({ uri });
          sent += 1;
        } catch (err) {
          failed += 1;
          lastError = err;
        }
      }
      if (cancelled) return;
      const summary = `${sent} sent to ${target.label} / ${failed} failed`;
      if (failed === 0) toast(summary);
      else if (lastError !== undefined) toastError(summary, lastError, () => summary);
      else toast(summary, "error");
      setPending(null);
      onDone();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  function closedHandler() {
    const advanced = advancedRef.current;
    advancedRef.current = false;
    flow.onClosed();
    if (!advanced) onClose();
  }

  const actions: ActionSheetAction[] = targets.map((t) => ({
    label: `Send to ${t.label}`,
    icon: <Icon icon={Download} size={ICON.SM} color="#a1a1aa" />,
    onPress: () => {
      advancedRef.current = true;
      flow.open("confirm", t);
    },
  }));

  const count = rowsRef.current.length;
  const confirmTarget = flow.payload("confirm");

  return (
    <>
      <ActionSheet
        {...flow.bind("pick")}
        onClosed={closedHandler}
        title="Grab Releases"
        subtitle={
          targets.length === 0
            ? `${count} releases\nNo torrent client attached to this workspace`
            : `${count} releases`
        }
        actions={actions}
      />
      <ConfirmModal
        {...flow.bind("confirm")}
        onClosed={closedHandler}
        icon={Download}
        title={confirmTarget ? `Send ${count} releases to ${confirmTarget.label}?` : ""}
        message="Each torrent link is sent one at a time."
        confirmLabel="Send"
        onConfirm={() => {
          if (!confirmTarget) return;
          advancedRef.current = true;
          flow.close();
          setPending({
            target: confirmTarget,
            // Magnet first (no reachability constraint), else the .torrent link.
            uris: rowsRef.current.map((r) => r.magnetUrl || r.downloadUrl || undefined),
          });
        }}
      />
    </>
  );
}
