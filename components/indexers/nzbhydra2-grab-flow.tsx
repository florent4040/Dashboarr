import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { Download, ExternalLink } from "lucide-react-native";
import { Icon } from "@/components/ui/icon";
import { ActionSheet, type ActionSheetAction } from "@/components/ui/action-sheet";
import { toast, toastError } from "@/components/ui/toast";
import {
  Nzbhydra2DownloaderSend,
  type HydraSendRequest,
} from "@/components/indexers/nzbhydra2-downloader-send";
import { useNzbhydra2SafeConfig } from "@/hooks/use-nzbhydra2-config";
import { hydraResultId } from "@/lib/nzbhydra2-downloader";
import { sendNzbDirect } from "@/lib/nzbhydra2-nzb-upload";
import { sabnzbdAdapter } from "@/lib/usenet-adapters/sabnzbd";
import { nzbgetAdapter } from "@/lib/usenet-adapters/nzbget";
import {
  useUsenetTargets,
  USENET_CLIENT_LABELS,
  type UsenetClientId,
} from "@/hooks/use-usenet-targets";
import { ICON } from "@/lib/constants";
import type { GrabFlowProps } from "@/lib/indexer-adapter";

// A grab the user has picked a destination for. The url/title are captured at
// press time because the ActionSheet clears `release` as it closes.
interface PendingSend {
  client: UsenetClientId;
  instanceId: string;
  url: string;
  title: string;
}

interface Nzbhydra2GrabFlowProps extends GrabFlowProps {
  /** Hydra category name of the release, passed on to Hydra's downloader. */
  category?: string;
}

// NZBHydra2 grab, two ways. "Via NZBHydra2" asks Hydra to send the result to
// one of its own downloaders (/internalapi, like the web UI; needs a readable
// config). "Directly from the app" hands the NZB to one of the user's Usenet
// clients through the unified UsenetAdapter. The destination sheet doubles as
// the confirmation (explicit target labels). A direct send opens no second
// modal; a Hydra send may ask for a category in its own sheet, so its request
// is only issued from this sheet's onClosed.
export function Nzbhydra2GrabFlow({
  release,
  onClose,
  instanceId,
  category,
}: Nzbhydra2GrabFlowProps) {
  const targets = useUsenetTargets();
  const downloaders = useNzbhydra2SafeConfig(instanceId).data?.downloaders ?? [];
  const [pending, setPending] = useState<PendingSend | null>(null);
  const [hydraRequest, setHydraRequest] = useState<HydraSendRequest | null>(null);
  const pickedHydra = useRef<HydraSendRequest | null>(null);

  // The add hooks are called unconditionally in fixed order (rules of
  // hooks); each binds the picked instance only when its kind is the selected
  // destination. Keep them ABOVE the effect: useMutation applies new options in
  // its own effect and effects fire in hook order, so this ordering is what
  // guarantees the rebind lands before we mutate.
  const sabAdd = sabnzbdAdapter.useAddUrl(
    pending?.client === "sabnzbd" ? pending.instanceId : undefined,
  );
  const nzbgetAdd = nzbgetAdapter.useAddUrl(
    pending?.client === "nzbget" ? pending.instanceId : undefined,
  );
  const sabAddFile = sabnzbdAdapter.useAddFile(
    pending?.client === "sabnzbd" ? pending.instanceId : undefined,
  );
  const nzbgetAddFile = nzbgetAdapter.useAddFile(
    pending?.client === "nzbget" ? pending.instanceId : undefined,
  );

  // The mutation fires from the effect AFTER the render that re-bound the
  // instanceId, so it always targets the picked instance — no
  // set-active-instance-then-mutate race. Two clients instead of four doesn't
  // change this: the hazard is the instanceId hook argument, and it bites just
  // as hard with one kind and two instances. `pending` stays set until the send
  // ends: clearing it earlier would rebind the hooks to the active instance
  // while the NZB is still being fetched.
  useEffect(() => {
    if (!pending) return;
    const isSab = pending.client === "sabnzbd";
    const label = USENET_CLIENT_LABELS[pending.client];
    void (async () => {
      try {
        await sendNzbDirect({
          url: pending.url,
          title: pending.title,
          hydraInstanceId: instanceId,
          addUrl: (isSab ? sabAdd : nzbgetAdd).mutateAsync,
          addFile: (isSab ? sabAddFile : nzbgetAddFile).mutateAsync,
        });
        toast(`Sent to ${label}`);
      } catch (err) {
        toastError(`Failed to send to ${label}`, err);
      }
      setPending(null);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  // Direct sends upload the NZB fetched by the app. Only when the app can't get
  // it is the self-authenticating link (<hydraBaseUrl>/getnzb/api/<id>?apikey=…)
  // handed over; SABnzbd/NZBGet then fetch it THEMSELVES and must be able to
  // reach the NZBHydra2 host named in that link.
  const url = release?.downloadUrl || undefined;

  const resultId = hydraResultId(url);
  const viaHydra = resultId !== undefined && downloaders.length > 0;

  const actions: ActionSheetAction[] = [];
  if (resultId !== undefined) {
    for (const downloader of downloaders) {
      actions.push({
        label: `Send to ${downloader.name}`,
        subtitle: "Via NZBHydra2",
        icon: <Icon icon={Download} size={ICON.SM} color="#a1a1aa" />,
        onPress: () => {
          pickedHydra.current = { downloader, items: [{ id: resultId, category }] };
        },
      });
    }
  }
  if (release && url) {
    const { title } = release;
    for (const t of targets) {
      actions.push({
        label: `Send to ${t.label}`,
        subtitle: pending
          ? "Another release is being sent"
          : viaHydra
            ? "Directly from the app"
            : undefined,
        // A second send would rebind the hooks under the running one.
        disabled: pending !== null,
        icon: <Icon icon={Download} size={ICON.SM} color="#a1a1aa" />,
        onPress: () =>
          setPending({ client: t.client, instanceId: t.instanceId, url, title }),
      });
    }
  }
  if (release?.infoUrl) {
    const infoUrl = release.infoUrl;
    actions.push({
      label: "Open details page",
      icon: <Icon icon={ExternalLink} size={ICON.SM} color="#a1a1aa" />,
      onPress: () => {
        Linking.openURL(infoUrl).catch(() => {});
      },
    });
  }

  const noTargets = url !== undefined && targets.length === 0 && !viaHydra;

  return (
    <>
      <ActionSheet
        visible={release !== null}
        onClose={onClose}
        onClosed={() => {
          const picked = pickedHydra.current;
          pickedHydra.current = null;
          if (picked) setHydraRequest(picked);
        }}
        title="Grab Release"
        subtitle={
          release
            ? noTargets
              ? `${release.title}\nNo Usenet client attached to this workspace`
              : release.title
            : undefined
        }
        actions={actions}
      />
      <Nzbhydra2DownloaderSend
        request={hydraRequest}
        instanceId={instanceId}
        onDone={() => setHydraRequest(null)}
      />
    </>
  );
}
