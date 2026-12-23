import { useEffect, useRef, useState } from "react";
import { ActivityIndicator } from "react-native";
import { Folder, FolderX } from "lucide-react-native";
import { useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/ui/icon";
import { ActionSheet, type ActionSheetAction } from "@/components/ui/action-sheet";
import { toast, toastError } from "@/components/ui/toast";
import { useThemeColor } from "@/hooks/use-theme-color";
import { ICON } from "@/lib/constants";
import type { HydraDownloader, HydraSendItem } from "@/lib/nzbhydra2-downloader";
import {
  getHydraDownloaderCategories,
  sendToHydraDownloader,
} from "@/services/nzbhydra2-internal-api";

export interface HydraSendRequest {
  downloader: HydraDownloader;
  items: HydraSendItem[];
  /** Selected rows without a usable result id, reported as failed. */
  skipped?: number;
}

type SheetOutcome =
  | { kind: "cancelled" }
  | { kind: "picked"; category: string | null }
  | { kind: "failed"; error: unknown };

// Sends results through one of NZBHydra2's own downloaders, like the web UI: at
// once with the downloader's default category, otherwise after asking for one.
// The category sheet opens immediately and fills in when the list arrives, so
// it can never pop up over a modal the user opened during the request. The
// caller must therefore set `request` only while no modal is on screen.
// `onDone` fires once per request object (`sent` = something was added).
export function Nzbhydra2DownloaderSend({
  request,
  instanceId,
  onDone,
}: {
  request: HydraSendRequest | null;
  instanceId?: string;
  onDone: (sent: boolean) => void;
}) {
  const tc = useThemeColor();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<HydraSendRequest | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [categories, setCategories] = useState<string[] | null>(null);

  const mounted = useRef(true);
  const handled = useRef<HydraSendRequest | null>(null);
  // How the open sheet ended, read once it is fully gone: ActionSheet calls
  // onClose before the action's onPress, so a pick overwrites "cancelled".
  const outcome = useRef<SheetOutcome | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function finish(sent: boolean) {
    if (mounted.current) onDoneRef.current(sent);
  }

  // One request per release: Hydra only answers once it has processed every NZB
  // of a request, so a big one would time out here while Hydra goes on, and a
  // retry would then send duplicates.
  async function send(req: HydraSendRequest, category: string | null) {
    const { name } = req.downloader;
    const total = req.items.length + (req.skipped ?? 0);
    let added = 0;
    let lastMessage: string | undefined;
    let stopped: { error: unknown } | undefined;
    for (const item of req.items) {
      if (!mounted.current) break;
      try {
        const result = await sendToHydraDownloader(req.downloader, [item], category, instanceId);
        if (result.successful && result.added > 0) added += result.added;
        else lastMessage = result.message ?? lastMessage;
      } catch (err) {
        // Hydra may be unreachable: don't run into the same timeout for the rest.
        stopped = { error: err };
        break;
      }
    }

    const failed = Math.max(0, total - added);
    const summary = `${added} sent to ${name} / ${failed} failed`;
    if (stopped) {
      if (total === 1) toastError(`Failed to send to ${name}`, stopped.error);
      else toastError(summary, stopped.error, (message) => `${summary}: ${message}`);
    } else if (total === 1) {
      if (added > 0) toast(`Sent to ${name}`);
      else toast(lastMessage ?? `Failed to send to ${name}`, "error");
    } else if (failed > 0) {
      toast(lastMessage ? `${summary}: ${lastMessage}` : summary, "error");
    } else {
      toast(summary);
    }
    if (added > 0) {
      void queryClient.invalidateQueries({ queryKey: ["sabnzbd"] });
      void queryClient.invalidateQueries({ queryKey: ["nzbget"] });
    }
    finish(added > 0);
  }

  function askCategory(req: HydraSendRequest) {
    outcome.current = null;
    setCategories(null);
    setAsking(req);
    setSheetOpen(true);
  }

  // Fetches from an effect, not from askCategory: the sheet's own effect (child
  // effects run first) has then already queued its mount, so even an immediate
  // rejection closes a mounted sheet and reaches onClosed. Closing in the same
  // batch as opening would never mount it, and onDone would never fire.
  useEffect(() => {
    if (!asking) return;
    let stale = false;
    getHydraDownloaderCategories(asking.downloader.name, instanceId).then(
      (list) => {
        if (!stale) setCategories(list);
      },
      (err: unknown) => {
        // Too late to matter once the user picked "No category" or cancelled.
        if (stale || outcome.current) return;
        outcome.current = { kind: "failed", error: err };
        setSheetOpen(false);
      },
    );
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);

  useEffect(() => {
    if (!request || handled.current === request) return;
    handled.current = request;
    if (request.items.length === 0) {
      toast("NZBHydra2 can't send these releases: no result id in their links", "error");
      finish(false);
    } else if (request.downloader.defaultCategory) {
      void send(request, request.downloader.defaultCategory);
    } else {
      askCategory(request);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  function handleClosed() {
    const req = asking;
    const end = outcome.current;
    if (!req) return;
    setAsking(null);
    if (end?.kind === "picked") {
      void send(req, end.category);
      return;
    }
    if (end?.kind === "failed") {
      toastError(`Couldn't load the categories of ${req.downloader.name}`, end.error);
    }
    finish(false);
  }

  const pick = (category: string | null) => () => {
    outcome.current = { kind: "picked", category };
  };
  const actions: ActionSheetAction[] = [
    {
      label: "No category",
      icon: <Icon icon={FolderX} size={ICON.SM} color="#a1a1aa" />,
      onPress: pick(null),
    },
  ];
  if (categories === null) {
    actions.push({
      label: "Loading categories…",
      icon: <ActivityIndicator size="small" color={tc("#a1a1aa")} />,
      disabled: true,
      onPress: () => {},
    });
  } else {
    for (const category of categories) {
      actions.push({
        label: category,
        icon: <Icon icon={Folder} size={ICON.SM} color="#a1a1aa" />,
        onPress: pick(category),
      });
    }
  }

  const count = asking ? asking.items.length + (asking.skipped ?? 0) : 0;

  return (
    <ActionSheet
      visible={sheetOpen}
      onClose={() => {
        outcome.current ??= { kind: "cancelled" };
        setSheetOpen(false);
      }}
      onClosed={handleClosed}
      title={asking ? `Send to ${asking.downloader.name}` : undefined}
      subtitle={count > 1 ? `${count} releases · pick a category` : "Pick a category"}
      actions={actions}
    />
  );
}
