import {
  hydraColorCss,
  hydraProtocolOf,
  parseSafeConfig,
  parseUserInfos,
  type HydraSafeConfig,
} from "@/lib/nzbhydra2-safe-config";

const FULL_SAFE_CONFIG = {
  categoriesConfig: {
    enableCategorySizes: true,
    defaultCategory: "All",
    categories: [
      {
        mayBeSelected: true,
        name: "All",
        searchType: "SEARCH",
        ignoreResultsFrom: "NONE",
        preselect: false,
        maxSizePreset: null,
        minSizePreset: null,
      },
      {
        mayBeSelected: true,
        name: "Movies HD",
        searchType: "MOVIE",
        ignoreResultsFrom: "NONE",
        preselect: true,
        maxSizePreset: 90000,
        minSizePreset: 3000,
      },
      {
        mayBeSelected: true,
        name: "TV HD",
        searchType: "TVSEARCH",
        ignoreResultsFrom: "NONE",
        preselect: true,
        maxSizePreset: 12000,
        minSizePreset: 300,
      },
      {
        mayBeSelected: true,
        name: "Ebook",
        searchType: "BOOK",
        ignoreResultsFrom: "NONE",
        preselect: true,
        maxSizePreset: 100,
        minSizePreset: null,
      },
    ],
  },
  authType: "BASIC",
  dereferer: "",
  searching: {
    ignoreTemporarilyDisabled: false,
    coverSize: 128,
    maxAge: null,
    showQuickFilterButtons: true,
    alwaysShowQuickFilterButtons: false,
    customQuickFilterButtons: [
      "Source:WEB=/webrip|web-dl|webdl/",
      "Resolution:1080p=1080p",
      "Other:x265=x265",
    ],
    preselectQuickFilterButtons: [],
    showQualityIndicator: false,
    languagesToDisplay: [],
  },
  downloading: {
    saveTorrentsTo: null,
    saveNzbsTo: null,
    sendMagnetLinks: false,
    showDownloaderStatus: true,
    primaryDownloader: "SABnzbd",
    fileDownloadAccessType: "REDIRECT",
    downloaders: [
      {
        defaultCategory: null,
        downloadType: "NZB",
        enabled: true,
        iconCssClass: "sabnzbd",
        name: "SABnzbd",
        downloaderType: "SABNZBD",
      },
    ],
  },
  logging: { historyUserInfoType: "NONE" },
  notificationConfig: {
    displayNotifications: true,
    displayNotificationsMax: 5,
  },
  emby: { embyBaseUrl: "", embyApiKeySet: false },
  showNews: true,
  keepHistory: true,
  disableTour: false,
  indexerSelectionAsCheckboxes: false,
  showIndexerGroupsSeparately: false,
  resultsPageSize: 100,
  indexers: [
    {
      name: "MonIndexer",
      preselect: true,
      categories: [],
      showOnSearch: true,
      groupNames: [],
      enabledForSearchSource: "BOTH",
      searchModuleType: "NEWZNAB",
      color: null,
      vipExpirationDate: null,
    },
  ],
};

const FULL_EXPECTED: HydraSafeConfig = {
  categories: [
    {
      name: "All",
      searchType: "SEARCH",
      mayBeSelected: true,
      ignoreResultsFrom: "NONE",
    },
    {
      name: "Movies HD",
      searchType: "MOVIE",
      mayBeSelected: true,
      ignoreResultsFrom: "NONE",
      minSizePreset: 3000,
      maxSizePreset: 90000,
    },
    {
      name: "TV HD",
      searchType: "TVSEARCH",
      mayBeSelected: true,
      ignoreResultsFrom: "NONE",
      minSizePreset: 300,
      maxSizePreset: 12000,
    },
    {
      name: "Ebook",
      searchType: "BOOK",
      mayBeSelected: true,
      ignoreResultsFrom: "NONE",
      maxSizePreset: 100,
    },
  ],
  enableCategorySizes: true,
  defaultCategory: "All",
  indexers: [
    {
      name: "MonIndexer",
      preselect: true,
      showOnSearch: true,
      groupNames: [],
      categories: [],
      searchModuleType: "NEWZNAB",
      protocol: "usenet",
    },
  ],
  showQuickFilterButtons: true,
  customQuickFilterButtons: [
    "Source:WEB=/webrip|web-dl|webdl/",
    "Resolution:1080p=1080p",
    "Other:x265=x265",
  ],
  preselectQuickFilterButtons: [],
  showIndexerGroupsSeparately: false,
  downloaders: [{ name: "SABnzbd" }],
};

describe("parseSafeConfig", () => {
  it("reads a full safe config", () => {
    expect(parseSafeConfig(FULL_SAFE_CONFIG)).toEqual(FULL_EXPECTED);
  });

  it("turns serialized nulls into absent fields", () => {
    const parsed = parseSafeConfig(FULL_SAFE_CONFIG);
    const all = parsed?.categories[0];
    expect(all).toBeDefined();
    expect(all && "minSizePreset" in all).toBe(false);
    expect(all && "maxSizePreset" in all).toBe(false);
    const indexer = parsed?.indexers[0];
    expect(indexer && "color" in indexer).toBe(false);
  });

  it.each([
    ["an empty object", {}],
    ["an HTML page", "<html>"],
    ["an array", []],
    ["null", null],
    ["a number", 42],
    ["undefined", undefined],
  ])("returns undefined for %s", (_label, raw) => {
    expect(parseSafeConfig(raw)).toBeUndefined();
  });

  it("never throws on hostile shapes", () => {
    expect(() =>
      parseSafeConfig({
        categoriesConfig: { categories: "x" },
        indexers: [null, 3, "a"],
      }),
    ).not.toThrow();
  });

  it("applies defaults for missing fields", () => {
    expect(parseSafeConfig({ indexers: [{ name: "A" }] })).toEqual({
      categories: [],
      enableCategorySizes: true,
      defaultCategory: "All",
      indexers: [
        {
          name: "A",
          preselect: false,
          showOnSearch: true,
          groupNames: [],
          categories: [],
          searchModuleType: "NEWZNAB",
          protocol: "usenet",
        },
      ],
      showQuickFilterButtons: true,
      customQuickFilterButtons: [],
      preselectQuickFilterButtons: [],
      showIndexerGroupsSeparately: false,
      downloaders: [],
    });
  });

  it("accepts a config with categories but no indexers", () => {
    const parsed = parseSafeConfig({
      categoriesConfig: { categories: [{ name: "TV" }], defaultCategory: "TV" },
    });
    expect(parsed?.indexers).toEqual([]);
    expect(parsed?.defaultCategory).toBe("TV");
    expect(parsed?.categories).toEqual([
      {
        name: "TV",
        searchType: "SEARCH",
        mayBeSelected: true,
        ignoreResultsFrom: "NONE",
      },
    ]);
  });

  it("drops indexers and categories without a usable name", () => {
    const parsed = parseSafeConfig({
      categoriesConfig: {
        categories: [{ searchType: "MOVIE" }, { name: "" }, { name: "Audio" }],
      },
      indexers: [
        { preselect: true },
        { name: "  " },
        { name: 7 },
        { name: "Good" },
      ],
    });
    expect(parsed?.categories.map((c) => c.name)).toEqual(["Audio"]);
    expect(parsed?.indexers.map((i) => i.name)).toEqual(["Good"]);
  });

  it("cleans groupNames: trims, drops empties and duplicates", () => {
    const parsed = parseSafeConfig({
      indexers: [
        { name: "A", groupNames: [" HD ", "", "  ", "HD", "Anime", null, 3] },
      ],
    });
    expect(parsed?.indexers[0].groupNames).toEqual(["HD", "Anime"]);
  });

  it("keeps only non-empty quick filter strings", () => {
    const parsed = parseSafeConfig({
      indexers: [],
      searching: {
        showQuickFilterButtons: false,
        customQuickFilterButtons: ["Res:1080p=1080p", "", "  ", 5, null],
        preselectQuickFilterButtons: ["custom|Res:1080p", ""],
      },
      showIndexerGroupsSeparately: true,
    });
    expect(parsed?.showQuickFilterButtons).toBe(false);
    expect(parsed?.customQuickFilterButtons).toEqual(["Res:1080p=1080p"]);
    expect(parsed?.preselectQuickFilterButtons).toEqual(["custom|Res:1080p"]);
    expect(parsed?.showIndexerGroupsSeparately).toBe(true);
  });

  it("derives the protocol from the search module type", () => {
    const parsed = parseSafeConfig({
      indexers: [
        { name: "T", searchModuleType: "TORZNAB", color: "rgb(1,2,3)" },
        { name: "N", searchModuleType: "NEWZNAB" },
        { name: "K", searchModuleType: "NZBKING" },
      ],
    });
    expect(parsed?.indexers.map((i) => [i.name, i.protocol])).toEqual([
      ["T", "torrent"],
      ["N", "usenet"],
      ["K", "usenet"],
    ]);
    expect(parsed?.indexers[0].color).toBe("rgb(1,2,3)");
  });
});

describe("hydraProtocolOf", () => {
  it("maps torrent module types case-insensitively", () => {
    expect(hydraProtocolOf("TORZNAB")).toBe("torrent");
    expect(hydraProtocolOf("torznab")).toBe("torrent");
    expect(hydraProtocolOf("TORBOX")).toBe("usenet");
    expect(hydraProtocolOf("torbox")).toBe("usenet");
    expect(hydraProtocolOf("NEWZNAB")).toBe("usenet");
    expect(hydraProtocolOf("NZBKING")).toBe("usenet");
    expect(hydraProtocolOf(undefined)).toBe("usenet");
  });
});

describe("parseUserInfos", () => {
  it("reads the nested safeConfig", () => {
    expect(
      parseUserInfos({
        username: "u",
        maySeeSearch: true,
        safeConfig: FULL_SAFE_CONFIG,
      }),
    ).toEqual(FULL_EXPECTED);
  });

  it("returns undefined without safeConfig", () => {
    expect(
      parseUserInfos({ username: "u", maySeeSearch: true }),
    ).toBeUndefined();
    expect(parseUserInfos("<html>")).toBeUndefined();
    expect(parseUserInfos(null)).toBeUndefined();
  });
});

describe("hydraColorCss", () => {
  it.each([
    "rgb(1,2,3)",
    "rgba(255, 0, 0, 0.5)",
    "#abc",
    "#A1B2C3",
    "#a1b2c3d4",
  ])("accepts %s", (color) => {
    expect(hydraColorCss(color)).toBe(color);
  });

  it("trims surrounding spaces", () => {
    expect(hydraColorCss("  #abc ")).toBe("#abc");
  });

  it.each(["javascript:x", "red", "#abcd1", "url(x)", "rgb(1,2)", ""])(
    "rejects %s",
    (color) => {
      expect(hydraColorCss(color)).toBeUndefined();
    },
  );

  it("rejects null and undefined", () => {
    expect(hydraColorCss(null)).toBeUndefined();
    expect(hydraColorCss(undefined)).toBeUndefined();
  });
});
