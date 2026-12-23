import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react-native";
import { Icon } from "@/components/ui/icon";
import { ActionSheet, type ActionSheetAction } from "@/components/ui/action-sheet";
import { ConfirmModal } from "@/components/common/confirm-modal";
import { toast, toastError } from "@/components/ui/toast";
import {
  Nzbhydra2DownloaderSend,
  type HydraSendRequest,
} from "@/components/indexers/nzbhydra2-downloader-send";
import { useNzbhydra2SafeConfig } from "@/hooks/use-nzbhydra2-config";
import { useModalFlow } from "@/hooks/use-modal-flow";
import { sabnzbdAdapter } from "@/lib/usenet-adapters/sabnzbd";
import { nzbgetAdapter } from "@/lib/usenet-adapters/nzbget";
import { useUsenetTargets, type UsenetTarget } from "@/hooks/use-usenet-targets";
import { ICON } from "@/lib/constants";
import {
  hydraResultId,
  type HydraDownloader,
  type HydraSendItem,
} from "@/lib/nzbhydra2-downloader";
import { sendNzbDirect } from "@/lib/nzbhydra2-nzb-upload";
import type { HydraRow } from "@/lib/nzbhydra2-search-filters";

// Where a batch can go: one of Hydra's own downloaders, or a Usenet client of
// the app.
type BatchTarget =
  | { kind: "hydra"; label: string; downloader: HydraDownloader }
  | { kind: "client"; label: string; client: UsenetTarget };

// A confirmed client batch. The links are snapshotted at confirm time so a parent
// re-render (new selection, cleared rows) can't change what is being sent.
interface PendingBatch {
  target: UsenetTarget;
  items: { url: string | undefined; title: string }[];
}

type BatchSteps = {
  pick: void;
  confirm: BatchTarget;
};

interface Nzbhydra2BatchGrabProps {
  rows: HydraRow[] | null;
  onClose: () => void;
  onDone: () => void;
}

function toSendRequest(downloader: HydraDownloader, rows: readonly HydraRow[]): HydraSendRequest {
  const items: HydraSendItem[] = [];
  for (const row of rows) {
    const id = hydraResultId(row.downloadUrl);
    if (id !== undefined) items.push({ id, category: row.category });
  }
  return { downloader, items, skipped: rows.length - items.length };
}

// Multi-select send of NZBHydra2 results to one destination. Same transports
// as nzbhydra2-grab-flow.tsx, but the destination sheet chains into a confirm,
// so both modals are useModalFlow steps (CLAUDE.md, issue #83).
export function Nzbhydra2BatchGrab({ rows, onClose, onDone }: Nzbhydra2BatchGrabProps) {
  const clients = useUsenetTargets();
  const downloaders = useNzbhydra2SafeConfig().data?.downloaders ?? [];
  const flow = useModalFlow<BatchSteps>();
  const [pending, setPending] = useState<PendingBatch | null>(null);
  const [hydraRequest, setHydraRequest] = useState<HydraSendRequest | null>(null);
  // Set when the user moves forward from a step (picked a client / confirmed),
  // read in that step's onClosed: a step closed without advancing is a cancel.
  const advancedRef = useRef(false);
  const rowsRef = useRef<HydraRow[]>([]);

  // Same rebind rule as grab-flow: all hooks unconditionally, bound to the
  // picked instance, and ABOVE the effect so useMutation's option update lands
  // before we call mutate. `pending` stays set for the whole loop so the
  // binding can't fall back to the active instance mid-batch.
  const sabAdd = sabnzbdAdapter.useAddUrl(
    pending?.target.client === "sabnzbd" ? pending.target.instanceId : undefined,
  );
  const nzbgetAdd = nzbgetAdapter.useAddUrl(
    pending?.target.client === "nzbget" ? pending.target.instanceId : undefined,
  );
  const sabAddFile = sabnzbdAdapter.useAddFile(
    pending?.target.client === "sabnzbd" ? pending.target.instanceId : undefined,
  );
  const nzbgetAddFile = nzbgetAdapter.useAddFile(
    pending?.target.client === "nzbget" ? pending.target.instanceId : undefined,
  );

  // Hydra's downloaders first, only when at least one row can go through them.
  function targetsFor(list: readonly HydraRow[]): BatchTarget[] {
    const viaHydra = list.some((r) => hydraResultId(r.downloadUrl) !== undefined);
    return [
      ...(viaHydra ? downloaders : []).map(
        (d): BatchTarget => ({ kind: "hydra", label: d.name, downloader: d }),
      ),
      ...clients.map((c): BatchTarget => ({ kind: "client", label: c.label, client: c })),
    ];
  }

  useEffect(() => {
    if (!rows) return;
    // The running batch clears `rows` when it ends.
    if (pending || hydraRequest) {
      toast("A batch is already being sent", "info");
      return;
    }
    rowsRef.current = rows;
    advancedRef.current = false;
    const available = targetsFor(rows);
    if (available.length === 1) flow.open("confirm", available[0]);
    else flow.open("pick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  useEffect(() => {
    if (!pending) return;
    const { target, items } = pending;
    const isSab = target.client === "sabnzbd";
    const addUrl = (isSab ? sabAdd : nzbgetAdd).mutateAsync;
    const addFile = (isSab ? sabAddFile : nzbgetAddFile).mutateAsync;
    let cancelled = false;
    (async () => {
      let sent = 0;
      let failed = 0;
      let lastError: unknown;
      // Sequential on purpose: one request at a time per client.
      for (const { url, title } of items) {
        if (cancelled) return;
        if (!url) {
          failed += 1;
          continue;
        }
        try {
          await sendNzbDirect({ url, title, addUrl, addFile });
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

  const targets = targetsFor(rowsRef.current);
  const hasHydra = targets.some((t) => t.kind === "hydra");
  const actions: ActionSheetAction[] = targets.map((t) => ({
    label: `Send to ${t.label}`,
    subtitle:
      t.kind === "hydra" ? "Via NZBHydra2" : hasHydra ? "Directly from the app" : undefined,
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
            ? `${count} releases\nNo Usenet client attached to this workspace`
            : `${count} releases`
        }
        actions={actions}
      />
      <ConfirmModal
        {...flow.bind("confirm")}
        onClosed={closedHandler}
        icon={Download}
        title={confirmTarget ? `Send ${count} releases to ${confirmTarget.label}?` : ""}
        message={
          confirmTarget?.kind === "hydra"
            ? "NZBHydra2 sends them to its downloader. This can take a while."
            : "Each NZB is sent one at a time."
        }
        confirmLabel="Send"
        onConfirm={() => {
          if (!confirmTarget) return;
          advancedRef.current = true;
          if (confirmTarget.kind === "hydra") {
            // May open the category sheet: only once the confirm is gone.
            const request = toSendRequest(confirmTarget.downloader, rowsRef.current);
            flow.whenClear(() => setHydraRequest(request));
            return;
          }
          flow.close();
          setPending({
            target: confirmTarget.client,
            items: rowsRef.current.map((r) => ({
              url: r.downloadUrl || undefined,
              title: r.title,
            })),
          });
        }}
      />
      <Nzbhydra2DownloaderSend
        request={hydraRequest}
        onDone={(sent) => {
          setHydraRequest(null);
          if (sent) onDone();
          else onClose();
        }}
      />
    </>
  );
}
