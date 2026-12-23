import { File, Paths } from "expo-file-system";
import { hydraResultId, safeNzbFileName } from "@/lib/nzbhydra2-downloader";
import { getHydraNzb } from "@/services/nzbhydra2-internal-api";

function discard(file: File): void {
  try {
    file.delete();
  } catch {
    // Never created or already gone.
  }
}

/** The NZB in a cache file, or undefined when the app can't get it. */
async function fetchToCache(
  id: string,
  hydraInstanceId: string | undefined,
): Promise<File | undefined> {
  let file: File | undefined;
  try {
    const nzb = await getHydraNzb(id, hydraInstanceId);
    file = new File(Paths.cache, `hydra-${id}.nzb`);
    file.create({ overwrite: true });
    await file.write(nzb);
    return file;
  } catch {
    if (file) discard(file);
    return undefined;
  }
}

/**
 * Sends one NZBHydra2 result straight to a Usenet client.
 *
 * Handing the link over makes the CLIENT download it from the address the phone
 * uses for NZBHydra2. When it can't reach that address the job dies later, yet
 * the client has already answered "ok". So the app fetches the NZB and uploads
 * it, and only hands the link over when it can't get the file itself. An upload
 * error is not retried with the link: the client may already have the job.
 */
export async function sendNzbDirect(args: {
  url: string;
  title: string;
  hydraInstanceId?: string;
  addUrl: (v: { url: string }) => Promise<unknown>;
  addFile: (v: { fileUri: string; fileName: string }) => Promise<unknown>;
}): Promise<void> {
  const id = hydraResultId(args.url);
  const file = id ? await fetchToCache(id, args.hydraInstanceId) : undefined;
  if (!file) {
    await args.addUrl({ url: args.url });
    return;
  }
  try {
    await args.addFile({ fileUri: file.uri, fileName: safeNzbFileName(args.title) });
  } finally {
    discard(file);
  }
}
