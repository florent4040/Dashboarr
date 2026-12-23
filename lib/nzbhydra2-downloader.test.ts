import {
  buildAddNzbsBody,
  hydraResultId,
  parseAddNzbsResponse,
  parseHydraDownloaders,
  safeNzbFileName,
} from "@/lib/nzbhydra2-downloader";

describe("parseHydraDownloaders", () => {
  it("keeps the enabled downloaders in order, with their default category", () => {
    expect(
      parseHydraDownloaders({
        downloaders: [
          { name: "SABnzbd", enabled: true, defaultCategory: null },
          { name: "Off", enabled: false, defaultCategory: "tv" },
          { name: "NZBGet", enabled: true, defaultCategory: "movies" },
          { name: "Empty", enabled: true, defaultCategory: "" },
        ],
      }),
    ).toEqual([
      { name: "SABnzbd" },
      { name: "NZBGet", defaultCategory: "movies" },
      { name: "Empty" },
    ]);
  });

  it("drops malformed entries", () => {
    expect(
      parseHydraDownloaders({
        downloaders: [null, 3, "x", { enabled: true }, { name: "", enabled: true }, { name: "A" }],
      }),
    ).toEqual([]);
  });

  it.each([[undefined], [null], ["<html>"], [[]], [{}], [{ downloaders: "x" }]])(
    "returns an empty list for %p",
    (raw) => {
      expect(parseHydraDownloaders(raw)).toEqual([]);
    },
  );
});

describe("hydraResultId", () => {
  it.each([
    ["http://host:5076/getnzb/api/123?apikey=k", "123"],
    ["https://host/hydra/getnzb/api/-4567890123456789012?apikey=k", "-4567890123456789012"],
    ["https://host/a/b/getnzb/api/12.-34", "12.-34"],
    ["https://host/getnzb/api/9/#x", "9"],
  ])("reads the id of %s", (url, id) => {
    expect(hydraResultId(url)).toBe(id);
  });

  it.each([
    [undefined],
    [""],
    ["magnet:?xt=urn:btih:abc"],
    ["http://host/gettorrent/api/123?apikey=k"],
    ["http://host/getnzb/user/123"],
    ["http://host/getnzb/api/abc"],
    ["http://host/getnzb/api/123/more"],
    ["http://host/go?to=/getnzb/api/123"],
  ])("ignores %s", (url) => {
    expect(hydraResultId(url)).toBeUndefined();
  });
});

describe("buildAddNzbsBody", () => {
  it("keeps ids as strings and fills both categories", () => {
    expect(
      buildAddNzbsBody(
        { name: "SABnzbd" },
        [{ id: "-4567890123456789012", category: "TV HD" }, { id: "7" }],
        "tv",
      ),
    ).toEqual({
      downloaderName: "SABnzbd",
      category: "tv",
      searchResults: [
        {
          searchResultId: "-4567890123456789012",
          originalCategory: "N/A",
          mappedCategory: "TV HD",
        },
        { searchResultId: "7", originalCategory: "N/A", mappedCategory: "" },
      ],
    });
  });

  it("sends null for no category", () => {
    expect(buildAddNzbsBody({ name: "S" }, [], null).category).toBeNull();
  });
});

describe("parseAddNzbsResponse", () => {
  it("counts the added ids", () => {
    expect(
      parseAddNzbsResponse({
        successful: true,
        message: null,
        addedIds: [1, 2],
        missedIds: [],
        invalidIds: [],
      }),
    ).toEqual({ successful: true, added: 2 });
  });

  it("keeps the message and accepts null ids", () => {
    expect(
      parseAddNzbsResponse({ successful: false, message: "Refused", addedIds: null }),
    ).toEqual({ successful: false, message: "Refused", added: 0 });
  });

  it.each([[undefined], [null], ["<html>"], [[]], [{}], [{ successful: "true" }]])(
    "throws on %p",
    (raw) => {
      expect(() => parseAddNzbsResponse(raw)).toThrow("Unexpected answer from NZBHydra2");
    },
  );
});

describe("safeNzbFileName", () => {
  it.each([
    ["Show.S01E01.1080p", "Show.S01E01.1080p.nzb"],
    ["Show.nzb", "Show.nzb"],
    ["Fate/Zero \\ 01", "Fate-Zero - 01.nzb"],
    ["../../etc", "-..-etc.nzb"],
    ["a\u0000b\nc", "abc.nzb"],
    ["  .hidden. ", "hidden.nzb"],
    ["", "upload.nzb"],
    ["...", "upload.nzb"],
  ])("turns %j into %s", (title, name) => {
    expect(safeNzbFileName(title)).toBe(name);
  });

  it("caps the length without splitting a character", () => {
    expect(safeNzbFileName("a".repeat(300))).toBe(`${"a".repeat(200)}.nzb`);
    const name = safeNzbFileName("a".repeat(199) + "😀😀");
    expect(name).toBe(`${"a".repeat(199)}😀.nzb`);
  });
});
