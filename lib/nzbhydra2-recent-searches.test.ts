import {
  MAX_RECENT_SEARCHES,
  parseRecentSearches,
  pushRecentSearch,
  recentSearchId,
  recentSearchLabel,
  recentSearchSummary,
  type HydraRecentSearch,
  type HydraRecentSearchInput,
} from "@/lib/nzbhydra2-recent-searches";

const base: HydraRecentSearchInput = { text: "Dune", mode: "all", indexers: [] };

describe("recentSearchId", () => {
  it("normalizes text case/whitespace and indexer order", () => {
    expect(recentSearchId({ ...base, text: "  DUNE " })).toBe(recentSearchId(base));
    expect(recentSearchId({ ...base, indexers: ["b", "a"] })).toBe(
      recentSearchId({ ...base, indexers: ["a", "b"] }),
    );
  });

  it("differs when a search field differs", () => {
    const id = recentSearchId(base);
    expect(recentSearchId({ ...base, mode: "usenet" })).not.toBe(id);
    expect(recentSearchId({ ...base, catId: "2000" })).not.toBe(id);
    expect(recentSearchId({ ...base, season: 1 })).not.toBe(id);
    expect(recentSearchId({ ...base, minSizeMb: 500 })).not.toBe(id);
    expect(
      recentSearchId({ ...base, media: { kind: "movie", suggestion: { title: "Dune", imdbId: "tt1" } } }),
    ).not.toBe(id);
  });

  it("does not mutate the input indexers", () => {
    const indexers = ["b", "a"];
    recentSearchId({ ...base, indexers });
    expect(indexers).toEqual(["b", "a"]);
  });
});

describe("pushRecentSearch", () => {
  it("puts the newest first and dedups by id", () => {
    let list: HydraRecentSearch[] = [];
    list = pushRecentSearch(list, base, 1);
    list = pushRecentSearch(list, { ...base, text: "Alien" }, 2);
    list = pushRecentSearch(list, { ...base, text: "dune" }, 3);
    expect(list.map((r) => [r.text, r.savedAt])).toEqual([
      ["dune", 3],
      ["Alien", 2],
    ]);
  });

  it("caps the list at 15", () => {
    let list: HydraRecentSearch[] = [];
    for (let i = 0; i < 20; i++) list = pushRecentSearch(list, { ...base, text: `q${i}` }, i);
    expect(MAX_RECENT_SEARCHES).toBe(15);
    expect(list).toHaveLength(15);
    expect(list[0].text).toBe("q19");
    expect(list[14].text).toBe("q5");
  });

  it("does not mutate the previous list", () => {
    const prev = pushRecentSearch([], base, 1);
    pushRecentSearch(prev, { ...base, text: "x" }, 2);
    expect(prev).toHaveLength(1);
  });
});

describe("labels", () => {
  const entry = (input: HydraRecentSearchInput): HydraRecentSearch =>
    pushRecentSearch([], input, 1)[0];

  it("prefers the media title with year, then the text", () => {
    expect(recentSearchLabel(entry({ ...base, text: " dune " }))).toBe("dune");
    expect(
      recentSearchLabel(
        entry({ ...base, text: "", media: { kind: "movie", suggestion: { title: "Dune", year: 2021 } } }),
      ),
    ).toBe("Dune (2021)");
    expect(
      recentSearchLabel(entry({ ...base, media: { kind: "tv", suggestion: { title: "Dark" } } })),
    ).toBe("Dark");
  });

  it("summarizes mode, category, indexers and episode", () => {
    expect(
      recentSearchSummary(
        entry({ ...base, catName: "Movies HD", indexers: ["a", "b", "c"], season: 1, episode: "5" }),
      ),
    ).toBe("All · Movies HD · 3 indexers · S1E5");
    expect(recentSearchSummary(entry({ ...base, mode: "usenet", indexers: ["a"] }))).toBe(
      "Usenet · 1 indexer",
    );
    expect(recentSearchSummary(entry({ ...base, mode: "torrent", season: 2 }))).toBe("Torrent · S2");
    expect(
      recentSearchSummary(entry({ ...base, catName: "TV", subName: "TV HD" })),
    ).toBe("All · TV · TV HD");
  });
});

describe("parseRecentSearches", () => {
  it.each([undefined, null, "x", 3, {}])("returns [] for %p", (raw) => {
    expect(parseRecentSearches(raw)).toEqual([]);
  });

  it("round-trips a pushed list", () => {
    let list: HydraRecentSearch[] = [];
    list = pushRecentSearch(
      list,
      {
        ...base,
        catId: "5000",
        catName: "TV",
        indexers: ["NZBgeek"],
        maxAgeDays: 10,
        media: { kind: "tv", suggestion: { title: "Dark", year: 2017, tvdbId: "334824" } },
        season: 1,
        episode: "5",
        additionalTerms: "1080p",
      },
      5,
    );
    list = pushRecentSearch(list, base, 6);
    expect(parseRecentSearches(JSON.parse(JSON.stringify(list)))).toEqual(list);
  });

  it("drops invalid entries and invalid optional fields", () => {
    const parsed = parseRecentSearches([
      null,
      { text: "a", mode: "bogus", indexers: [], savedAt: 1 },
      { text: "b", mode: "all", indexers: "x", savedAt: 1 },
      { text: "c", mode: "all", indexers: [], savedAt: "1" },
      { text: "   ", mode: "all", indexers: [], savedAt: 1 },
      {
        text: "ok",
        mode: "torrent",
        indexers: ["a", 3, ""],
        savedAt: 9,
        season: "1",
        catId: 2000,
        media: { kind: "movie", suggestion: { title: "", imdbId: "tt1" } },
        id: "forged",
      },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toEqual({
      text: "ok",
      mode: "torrent",
      indexers: ["a"],
      savedAt: 9,
      id: recentSearchId({ text: "ok", mode: "torrent", indexers: ["a"] }),
    });
  });

  it("sanitizes stored suggestions", () => {
    const [r] = parseRecentSearches([
      {
        text: "",
        mode: "all",
        indexers: [],
        savedAt: 1,
        media: {
          kind: "movie",
          suggestion: { title: "Dune", year: 2021.5, posterUrl: "cache/x.jpg", imdbId: "tt1", tmdbId: 5 },
        },
      },
    ]);
    expect(r.media).toEqual({ kind: "movie", suggestion: { title: "Dune", imdbId: "tt1" } });
  });

  it("dedups by id and caps at 15", () => {
    const raw = Array.from({ length: 20 }, (_, i) => ({
      text: `q${i % 18}`,
      mode: "all",
      indexers: [],
      savedAt: i,
    }));
    const parsed = parseRecentSearches(raw);
    expect(parsed).toHaveLength(15);
    expect(new Set(parsed.map((r) => r.id)).size).toBe(15);
    expect(parsed[0].text).toBe("q0");
  });
});
