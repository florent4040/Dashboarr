import {
  EMPTY_HYDRA_FILTERS,
  applyHydraFilters,
  buildHydraServerParams,
  groupDuplicates,
  sortHydraRows,
  toHydraRow,
  type HydraClientFilters,
  type HydraRow,
} from "@/lib/nzbhydra2-search-filters";
import type { Nzbhydra2SearchItem } from "@/lib/types";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const DAY = 86_400_000;
const MB = 1024 * 1024;

function row(partial: Partial<HydraRow> & { id: string }): HydraRow {
  return { title: partial.id, indexer: "Geek", sizeBytes: 1000 * MB, ...partial };
}

function filters(partial: Partial<HydraClientFilters>): HydraClientFilters {
  return { ...EMPTY_HYDRA_FILTERS, ...partial };
}

describe("toHydraRow", () => {
  const item: Nzbhydra2SearchItem = {
    title: "Some.Movie.2024.1080p.WEB-DL-GRP",
    guid: "abc123",
    id: "ignored",
    link: "http://hydra/getnzb/api/1?apikey=x",
    pubDate: "Mon, 14 Dec 2026 12:00:00 +0000",
    comments: "https://indexer.example/details/1",
    category: "Movies HD",
    enclosure: { "@attributes": { length: "2147483648", url: "http://e" } },
    attr: [
      { "@attributes": { name: "hydraIndexerName", value: "NZBGeek" } },
      { attributes: { name: "grabs", value: "42" } },
      { attributes: { name: "group", value: "alt.binaries.hdtv" } },
      { attributes: { name: "poster", value: "bob@example" } },
      { attributes: { name: "password", value: "0" } },
    ],
  };

  it("maps attrs, size, links and RFC 822 pubDate", () => {
    const r = toHydraRow(item, NOW);
    expect(r).toEqual({
      id: "abc123",
      title: "Some.Movie.2024.1080p.WEB-DL-GRP",
      indexer: "NZBGeek",
      category: "Movies HD",
      sizeBytes: 2147483648,
      ageDays: 5,
      grabs: 42,
      group: "alt.binaries.hdtv",
      poster: "bob@example",
      password: false,
      downloadUrl: "http://hydra/getnzb/api/1?apikey=x",
      infoUrl: "https://indexer.example/details/1",
      pubMs: Date.parse("2026-12-14T12:00:00Z"),
    });
  });

  it("falls back to undefined when attrs are missing", () => {
    const r = toHydraRow({ title: "Bare", id: "7", attr: [] }, NOW);
    expect(r.id).toBe("7");
    expect(r.indexer).toBe("NZBHydra2");
    expect(r.sizeBytes).toBe(0);
    expect(r.ageDays).toBeUndefined();
    expect(r.pubMs).toBeUndefined();
    expect(r.grabs).toBeUndefined();
    expect(r.group).toBeUndefined();
    expect(r.poster).toBeUndefined();
    expect(r.password).toBeUndefined();
  });

  it("reads the enclosure length from the native-build attributes spelling", () => {
    const r = toHydraRow({ title: "x", enclosure: { attributes: { length: "1048576", url: "http://e" } } }, NOW);
    expect(r.sizeBytes).toBe(1048576);
    expect(r.downloadUrl).toBe("http://e");
  });

  it("uses the size attr when the enclosure has no length", () => {
    const r = toHydraRow({ title: "x", attr: [{ attributes: { name: "size", value: 500 } }] }, NOW);
    expect(r.sizeBytes).toBe(500);
  });

  it("ignores an unparseable pubDate and non-numeric grabs", () => {
    const r = toHydraRow(
      { title: "x", pubDate: "not a date", attr: [{ attributes: { name: "grabs", value: "n/a" } }] },
      NOW,
    );
    expect(r.ageDays).toBeUndefined();
    expect(r.grabs).toBeUndefined();
  });

  it.each([
    ["1", true],
    ["yes", true],
    ["YES", true],
    ["0", false],
    ["no", false],
    ["false", false],
    ["2", true],
    ["true", true],
    ["-1", false],
    ["", undefined],
  ])("reads password %s as %s", (value, expected) => {
    const r = toHydraRow({ title: "x", attr: [{ attributes: { name: "password", value } }] }, NOW);
    expect(r.password).toBe(expected);
  });
});

describe("toHydraRow torrent fields", () => {
  it("adds swarm fields and the magnet link on a torznab row", () => {
    const r = toHydraRow(
      {
        title: "x",
        guid: "t1",
        enclosure: { "@attributes": { url: "http://e", type: "application/x-bittorrent" } },
        attr: [
          { "@attributes": { name: "hydraIndexerName", value: "MyTracker" } },
          { "@attributes": { name: "seeders", value: "15" } },
          { "@attributes": { name: "peers", value: "18" } },
          { "@attributes": { name: "grabs", value: "100" } },
          { "@attributes": { name: "magneturl", value: "magnet:?xt=urn:btih:abc" } },
        ],
      },
      NOW,
    );
    expect(r).toMatchObject({
      indexer: "MyTracker",
      grabs: 100,
      torrent: true,
      seeders: 15,
      leechers: 3,
      magnetUrl: "magnet:?xt=urn:btih:abc",
    });
  });

  it("omits absent torrent attrs instead of setting them to undefined", () => {
    const r = toHydraRow(
      { title: "x", enclosure: { attributes: { type: "application/x-bittorrent" } } },
      NOW,
    );
    expect(r.torrent).toBe(true);
    expect("seeders" in r).toBe(false);
    expect("leechers" in r).toBe(false);
    expect("magnetUrl" in r).toBe(false);
  });

  it("leaves usenet rows without any torrent key", () => {
    const r = toHydraRow(
      {
        title: "x",
        enclosure: { "@attributes": { url: "http://e", type: "application/x-nzb" } },
        attr: [{ "@attributes": { name: "seeders", value: "5" } }],
      },
      NOW,
    );
    for (const key of ["torrent", "seeders", "leechers", "magnetUrl"]) {
      expect(key in r).toBe(false);
    }
  });
});

describe("applyHydraFilters", () => {
  const rows: HydraRow[] = [
    row({ id: "a", title: "Movie.2024.1080p.x264-GRP", grabs: 10, group: "alt.binaries.hdtv", poster: "bob", password: false, ageDays: 2, category: "Movies HD", sizeBytes: 2000 * MB }),
    row({ id: "b", title: "Movie.2024.2160p.HDR-OTHER", indexer: "Other", grabs: 1, password: true, ageDays: 30, sizeBytes: 20000 * MB }),
    row({ id: "c", title: "Movie 2024 1080p CAM", sizeBytes: 0 }),
  ];
  const ids = (f: Partial<HydraClientFilters>) =>
    applyHydraFilters(rows, filters(f)).map((r) => r.id);

  it("passes everything with empty filters", () => {
    expect(ids({})).toEqual(["a", "b", "c"]);
  });

  it("include needs every word, case-insensitively", () => {
    expect(ids({ include: "MOVIE 1080p" })).toEqual(["a", "c"]);
    expect(ids({ include: "1080p x264" })).toEqual(["a"]);
  });

  it("exclude drops a title containing any word", () => {
    expect(ids({ exclude: "cam hdr" })).toEqual(["a"]);
  });

  it("never excludes a row whose attr is missing", () => {
    expect(ids({ group: "hdtv" })).toEqual(["a", "b", "c"]);
    expect(ids({ group: "nomatch" })).toEqual(["b", "c"]);
    expect(ids({ poster: "alice" })).toEqual(["b", "c"]);
    expect(ids({ minGrabs: 5 })).toEqual(["a", "c"]);
    expect(ids({ password: "no" })).toEqual(["a", "c"]);
    expect(ids({ password: "yes" })).toEqual(["b", "c"]);
    expect(ids({ category: "movies hd" })).toEqual(["a", "b", "c"]);
    expect(ids({ category: "TV" })).toEqual(["b", "c"]);
  });

  it("filters by indexer list", () => {
    expect(ids({ indexers: ["Other"] })).toEqual(["b"]);
  });

  it("filters by size in MB, unknown size kept", () => {
    expect(ids({ minSizeMb: 5000 })).toEqual(["b", "c"]);
    expect(ids({ maxSizeMb: 5000 })).toEqual(["a", "c"]);
  });

  it("filters by age in days, unknown age kept", () => {
    expect(ids({ maxAgeDays: 7 })).toEqual(["a", "c"]);
    expect(ids({ minAgeDays: 7 })).toEqual(["b", "c"]);
  });
});

describe("sortHydraRows", () => {
  const rows: HydraRow[] = [
    row({ id: "a", title: "beta", indexer: "Zed", ageDays: 5, grabs: 3, sizeBytes: 300 }),
    row({ id: "b", title: "Alpha", indexer: "amy", ageDays: 1, sizeBytes: 0 }),
    row({ id: "c", title: "gamma", indexer: "Bob", grabs: 9, sizeBytes: 100 }),
  ];
  const order = (key: "age" | "size" | "title" | "grabs" | "indexer", descending: boolean) =>
    sortHydraRows(rows, { key, descending }).map((r) => r.id);

  it("sorts each key both ways, missing values last", () => {
    expect(order("age", false)).toEqual(["b", "a", "c"]);
    expect(order("age", true)).toEqual(["a", "b", "c"]);
    expect(order("size", false)).toEqual(["c", "a", "b"]);
    expect(order("size", true)).toEqual(["a", "c", "b"]);
    expect(order("title", false)).toEqual(["b", "a", "c"]);
    expect(order("grabs", true)).toEqual(["c", "a", "b"]);
    expect(order("indexer", false)).toEqual(["b", "c", "a"]);
  });

  it("does not mutate its input", () => {
    sortHydraRows(rows, { key: "title", descending: true });
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
});

describe("groupDuplicates", () => {
  it("groups same normalized title within ±2 % size, in input order", () => {
    const rows: HydraRow[] = [
      row({ id: "1", title: "Movie.2024.1080p-GRP", sizeBytes: 1000, grabs: 2, pubMs: NOW - 5 * DAY }),
      row({ id: "2", title: "Other.Release", sizeBytes: 1000 }),
      row({ id: "3", title: "movie 2024 1080p grp", sizeBytes: 1015, grabs: 7 }),
      row({ id: "4", title: "Movie_2024_1080p_GRP", sizeBytes: 1100, grabs: 50 }),
    ];
    const groups = groupDuplicates(rows);
    expect(groups.map((g) => g.members.map((m) => m.id))).toEqual([["1", "3"], ["2"], ["4"]]);
    expect(groups[0].head.id).toBe("3");
    expect(groups[0].count).toBe(2);
    expect(groups[0].key).toBe("movie 2024 1080p grp|1000");
  });

  it("breaks a grabs tie with the most recent row", () => {
    const groups = groupDuplicates([
      row({ id: "old", title: "Same", grabs: 3, pubMs: NOW - 9 * DAY }),
      row({ id: "new", title: "Same", grabs: 3, pubMs: NOW - DAY }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].head.id).toBe("new");
  });

  it("prefers a row with grabs over one without", () => {
    const groups = groupDuplicates([
      row({ id: "x", title: "Same", pubMs: NOW }),
      row({ id: "y", title: "Same", grabs: 0, pubMs: NOW - DAY }),
    ]);
    expect(groups[0].head.id).toBe("y");
  });
});

describe("buildHydraServerParams", () => {
  it("returns nothing for empty filters", () => {
    expect(buildHydraServerParams(EMPTY_HYDRA_FILTERS)).toEqual({});
  });

  it("maps MB and days, widening fractional bounds", () => {
    expect(
      buildHydraServerParams(
        filters({ minSizeMb: 100.7, maxSizeMb: 4000.2, minAgeDays: 1.5, maxAgeDays: 30.1 }),
      ),
    ).toEqual({ minsize: 100, maxsize: 4001, minage: 1, maxage: 31 });
  });

  it("drops zero, negative and non-finite values", () => {
    expect(
      buildHydraServerParams(filters({ minSizeMb: 0, maxSizeMb: -1, maxAgeDays: Number.NaN })),
    ).toEqual({});
  });
});

describe("toHydraRow optional attrs", () => {
  const base: Nzbhydra2SearchItem = {
    title: "Show.S01E02.1080p",
    guid: "g1",
    attr: [{ "@attributes": { name: "hydraIndexerName", value: "Geek" } }],
  };

  it("collects every language attr, trimmed, skipping empty values", () => {
    const r = toHydraRow(
      {
        ...base,
        attr: [
          ...(base.attr ?? []),
          { "@attributes": { name: "language", value: " English " } },
          { attributes: { name: "language", value: "" } },
          { attributes: { name: "language", value: "German" } },
        ],
      },
      NOW,
    );
    expect(r.language).toEqual(["English", "German"]);
  });

  it("adds no optional keys when the attrs are missing", () => {
    const r = toHydraRow(base, NOW);
    expect("language" in r).toBe(false);
    expect("showtitle" in r).toBe(false);
    expect("season" in r).toBe(false);
    expect("episode" in r).toBe(false);
  });

  it("reads showtitle, season and episode", () => {
    const r = toHydraRow(
      {
        ...base,
        attr: [
          ...(base.attr ?? []),
          { attributes: { name: "showtitle", value: "Show" } },
          { attributes: { name: "season", value: "S01" } },
          { "@attributes": { name: "episode", value: 2 } },
        ],
      },
      NOW,
    );
    expect(r.showtitle).toBe("Show");
    expect(r.season).toBe("S01");
    expect(r.episode).toBe("2");
  });
});

describe("sortHydraRows category and details", () => {
  const ids = (rows: HydraRow[]): string[] => rows.map((r) => r.id);

  it("sorts by category case-insensitively, missing last", () => {
    const rows = [
      row({ id: "none" }),
      row({ id: "tv", category: "tv HD" }),
      row({ id: "movies", category: "Movies HD" }),
    ];
    expect(ids(sortHydraRows(rows, { key: "category", descending: false }))).toEqual([
      "movies",
      "tv",
      "none",
    ]);
    expect(ids(sortHydraRows(rows, { key: "category", descending: true }))).toEqual([
      "tv",
      "movies",
      "none",
    ]);
  });

  it("sorts by details with seeders over grabs, missing last", () => {
    const rows = [
      row({ id: "none" }),
      row({ id: "grabs", grabs: 50 }),
      row({ id: "seeds", seeders: 10, grabs: 500 }),
    ];
    expect(ids(sortHydraRows(rows, { key: "details", descending: true }))).toEqual([
      "grabs",
      "seeds",
      "none",
    ]);
    expect(ids(sortHydraRows(rows, { key: "details", descending: false }))).toEqual([
      "seeds",
      "grabs",
      "none",
    ]);
  });
});
