import type { HydraRow } from "@/lib/nzbhydra2-search-filters";
import { copyableLinks, invertRows, splitByProtocol } from "@/lib/nzbhydra2-selection";

function row(partial: Partial<HydraRow> & { id: string }): HydraRow {
  return { title: partial.id, indexer: "Geek", sizeBytes: 1, ...partial };
}

const nzbA = row({ id: "a", downloadUrl: "https://hydra/getnzb/a" });
const nzbNoLink = row({ id: "b" });
const torMagnet = row({
  id: "c",
  torrent: true,
  magnetUrl: "magnet:?xt=c",
  downloadUrl: "https://hydra/gettorrent/c",
});
const torFile = row({ id: "d", torrent: true, downloadUrl: "https://hydra/gettorrent/d" });
const torNoLink = row({ id: "e", torrent: true, magnetUrl: "" });

describe("splitByProtocol", () => {
  it("splits mixed NZB and torrent rows, keeping order", () => {
    const { usenet, torrent } = splitByProtocol([torMagnet, nzbA, torFile, nzbNoLink]);
    expect(usenet.map((r) => r.id)).toEqual(["a", "b"]);
    expect(torrent.map((r) => r.id)).toEqual(["c", "d"]);
  });

  it("handles an empty list", () => {
    expect(splitByProtocol([])).toEqual({ usenet: [], torrent: [] });
  });
});

describe("copyableLinks", () => {
  it("uses magnet first for torrents and download URL for NZBs", () => {
    expect(copyableLinks([nzbA, torMagnet, torFile])).toEqual([
      "https://hydra/getnzb/a",
      "magnet:?xt=c",
      "https://hydra/gettorrent/d",
    ]);
  });

  it("skips rows without a link", () => {
    expect(copyableLinks([nzbNoLink, torNoLink, nzbA])).toEqual(["https://hydra/getnzb/a"]);
  });

  it("never uses a magnet link for a usenet row", () => {
    expect(copyableLinks([row({ id: "x", magnetUrl: "magnet:?xt=x" })])).toEqual([]);
  });
});

describe("invertRows", () => {
  it("returns visible rows that are not selected", () => {
    const selected = new Set(["a", "d"]);
    const out = invertRows([nzbA, nzbNoLink, torMagnet, torFile], (r) => selected.has(r.id));
    expect(out.map((r) => r.id)).toEqual(["b", "c"]);
  });

  it("returns everything when nothing is selected and nothing when all are", () => {
    const visible = [nzbA, torFile];
    expect(invertRows(visible, () => false)).toEqual(visible);
    expect(invertRows(visible, () => true)).toEqual([]);
  });
});
