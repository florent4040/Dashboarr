import type { Nzbhydra2SearchType } from "@/services/nzbhydra2-api";
import {
  buildConstraintChips,
  buildMediaQuery,
  hasMediaIds,
  mediaKindForCatId,
  mergeIncludeWords,
  parseAutocomplete,
  parseSeason,
  type HydraSearchType,
} from "./nzbhydra2-media";

// Compile-time check: HydraSearchType must stay assignable to the service type.
const assignable: Nzbhydra2SearchType = "movie" as HydraSearchType;

describe("mediaKindForCatId", () => {
  it("maps category id ranges", () => {
    expect(assignable).toBe("movie");
    expect(mediaKindForCatId("1999")).toBeUndefined();
    expect(mediaKindForCatId("2000")).toBe("movie");
    expect(mediaKindForCatId("2999")).toBe("movie");
    expect(mediaKindForCatId("3000")).toBeUndefined();
    expect(mediaKindForCatId("5000")).toBe("tv");
    expect(mediaKindForCatId("5999")).toBe("tv");
    expect(mediaKindForCatId("6000")).toBeUndefined();
    expect(mediaKindForCatId("2000,5000")).toBe("movie");
    expect(mediaKindForCatId("5030,2000")).toBe("tv");
    expect(mediaKindForCatId(undefined)).toBeUndefined();
    expect(mediaKindForCatId("")).toBeUndefined();
    expect(mediaKindForCatId("abc")).toBeUndefined();
  });
});

describe("parseAutocomplete", () => {
  it("returns [] for non-arrays", () => {
    expect(parseAutocomplete(null)).toEqual([]);
    expect(parseAutocomplete({ title: "x" })).toEqual([]);
    expect(parseAutocomplete(undefined)).toEqual([]);
  });

  it("normalises MediaInfoTO entries", () => {
    const out = parseAutocomplete([
      {
        title: "Dune",
        year: 2021,
        imdbId: "tt1160419",
        tmdbId: 438631,
        tvdbId: null,
        tvmazeId: "",
        tvrageId: null,
        posterUrl: "https://image.tmdb.org/t/p/w92/a.jpg",
      },
      { title: "Relative", year: 2020.5, posterUrl: "cache/abc?sig=1" },
      { title: "", imdbId: "tt1" },
      { title: null },
      null,
      "x",
    ]);
    expect(out).toEqual([
      {
        title: "Dune",
        year: 2021,
        imdbId: "tt1160419",
        tmdbId: "438631",
        posterUrl: "https://image.tmdb.org/t/p/w92/a.jpg",
      },
      { title: "Relative" },
    ]);
  });
});

describe("hasMediaIds", () => {
  it("detects any id", () => {
    expect(hasMediaIds(undefined)).toBe(false);
    expect(hasMediaIds({ title: "a" })).toBe(false);
    expect(hasMediaIds({ title: "a", tvrageId: "9" })).toBe(true);
  });
});

describe("buildMediaQuery", () => {
  it("movie with ids", () => {
    expect(
      buildMediaQuery({
        text: "Dune",
        kind: "movie",
        suggestion: { title: "Dune", imdbId: "tt1", tmdbId: "2" },
        season: 1,
        episode: "3",
      }),
    ).toEqual({ type: "movie", query: "", imdbid: "tt1", tmdbid: "2" });
  });

  it("tv with ids, season and episode range", () => {
    expect(
      buildMediaQuery({
        text: "Show",
        kind: "tv",
        suggestion: {
          title: "Show",
          tvdbId: "10",
          tvmazeId: "11",
          tvrageId: "12",
          imdbId: "tt3",
        },
        season: 2,
        episode: " 5-7 ",
      }),
    ).toEqual({
      type: "tvsearch",
      query: "",
      imdbid: "tt3",
      tvdbid: "10",
      tvmazeid: "11",
      rid: "12",
      season: 2,
      ep: "5-7",
    });
  });

  it("tv without ids keeps q and season, drops empty episode", () => {
    expect(
      buildMediaQuery({
        text: "  Show  ",
        kind: "tv",
        suggestion: { title: "Show" },
        season: 1,
        episode: "  ",
      }),
    ).toEqual({ type: "tvsearch", query: "Show", season: 1 });
  });

  it("non-media falls back to plain search", () => {
    expect(
      buildMediaQuery({
        text: " ubuntu ",
        suggestion: { title: "x", imdbId: "tt1" },
        season: 1,
      }),
    ).toEqual({ type: "search", query: "ubuntu" });
  });
});

describe("parseSeason", () => {
  it("accepts digits only", () => {
    expect(parseSeason(" 3 ")).toBe(3);
    expect(parseSeason("03")).toBe(3);
    expect(parseSeason("")).toBeUndefined();
    expect(parseSeason("1a")).toBeUndefined();
    expect(parseSeason("-1")).toBeUndefined();
  });
});

describe("mergeIncludeWords", () => {
  it("joins with a space and trims", () => {
    expect(mergeIncludeWords("1080p", "x265")).toBe("1080p x265");
    expect(mergeIncludeWords("", " x265 ")).toBe("x265");
    expect(mergeIncludeWords(" 1080p ", "")).toBe("1080p");
    expect(mergeIncludeWords("", "")).toBe("");
  });
});

describe("buildConstraintChips", () => {
  it("returns no chips without constraints", () => {
    expect(buildConstraintChips({ filters: {} })).toEqual([]);
  });

  it("builds title, season, episode, age and size chips", () => {
    expect(
      buildConstraintChips({
        kind: "tv",
        suggestion: { title: "Show", year: 2020 },
        season: 1,
        episode: "5",
        filters: { minAgeDays: 3, maxAgeDays: 10, minSizeMb: 500, maxSizeMb: 2000 },
      }),
    ).toEqual([
      { key: "title", label: "Show (2020)" },
      { key: "season", label: "S1" },
      { key: "episode", label: "E5" },
      { key: "age", label: "Age 3–10 d" },
      { key: "size", label: "Size 500–2000 MB" },
    ]);
  });

  it("handles open-ended ranges and titles without year", () => {
    expect(
      buildConstraintChips({
        kind: "movie",
        suggestion: { title: "Dune" },
        season: 1,
        filters: { minAgeDays: 3, maxSizeMb: 2000 },
      }),
    ).toEqual([
      { key: "title", label: "Dune" },
      { key: "age", label: "Age ≥ 3 d" },
      { key: "size", label: "Size ≤ 2000 MB" },
    ]);
    expect(
      buildConstraintChips({ filters: { maxAgeDays: 10, minSizeMb: 500 } }),
    ).toEqual([
      { key: "age", label: "Age ≤ 10 d" },
      { key: "size", label: "Size ≥ 500 MB" },
    ]);
  });
});
