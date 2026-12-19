import { groupHydraRows, type HydraGroupingOptions } from "@/lib/nzbhydra2-grouping";
import type { HydraRow } from "@/lib/nzbhydra2-search-filters";

const GB = 1024 ** 3;

function row(over: Partial<HydraRow> & { id: string }): HydraRow {
  return { title: "Some.Release", indexer: "idx", sizeBytes: GB, ...over };
}

const OPTS: HydraGroupingOptions = {
  groupEpisodes: true,
  groupTitles: true,
  groupAcrossProtocols: false,
  episodeRequested: false,
};

const ids = (rows: HydraRow[]) => rows.map((r) => r.id);

describe("groupHydraRows", () => {
  const ep = (id: string, title: string, category = "TV HD"): HydraRow =>
    row({ id, title, category, showtitle: "The Show", season: "1", episode: "02" });

  it("groups the same episode under different titles", () => {
    const groups = groupHydraRows(
      [ep("a", "The.Show.S01E02.720p"), ep("b", "The Show S01E02 1080p WEB")],
      OPTS,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].key).toBe("episode:theshow|1|2|nzb");
    expect(ids(groups[0].members)).toEqual(["a", "b"]);
    expect(groups[0].count).toBe(2);
  });

  it("does not group by episode when an episode was requested", () => {
    const groups = groupHydraRows(
      [ep("a", "The.Show.S01E02.720p"), ep("b", "The Show S01E02 1080p WEB")],
      { ...OPTS, episodeRequested: true },
    );
    expect(groups).toHaveLength(2);
  });

  it("does not group by episode when the option is off", () => {
    const groups = groupHydraRows(
      [ep("a", "The.Show.S01E02.720p"), ep("b", "The Show S01E02 1080p WEB")],
      { ...OPTS, groupEpisodes: false },
    );
    expect(groups).toHaveLength(2);
  });

  it("does not group by episode outside TV categories", () => {
    const groups = groupHydraRows(
      [ep("a", "The.Show.S01E02.720p", "Movies HD"), ep("b", "The Show S01E02 1080p", "Movies HD")],
      OPTS,
    );
    expect(groups).toHaveLength(2);
    expect(groups[0].key.startsWith("title:")).toBe(true);
  });

  it("needs showtitle, season and episode to group by episode", () => {
    const groups = groupHydraRows(
      [
        row({ id: "a", title: "A", category: "TV", showtitle: "Show", season: "1" }),
        row({ id: "b", title: "B", category: "TV", showtitle: "Show", season: "1" }),
      ],
      OPTS,
    );
    expect(groups).toHaveLength(2);
  });

  it("keeps NZB and torrent apart unless grouping across protocols", () => {
    const rows = [
      row({ id: "n", title: "Movie.2020.1080p" }),
      row({ id: "t", title: "Movie 2020 1080p", torrent: true }),
    ];
    const apart = groupHydraRows(rows, OPTS);
    expect(apart.map((g) => g.key)).toEqual([
      "title:movie20201080p|nzb",
      "title:movie20201080p|torrent",
    ]);
    const merged = groupHydraRows(rows, { ...OPTS, groupAcrossProtocols: true });
    expect(merged).toHaveLength(1);
    expect(merged[0].key).toBe("title:movie20201080p");
    expect(ids(merged[0].members)).toEqual(["n", "t"]);
  });

  it("ignores size when grouping same titles", () => {
    const groups = groupHydraRows(
      [
        row({ id: "a", title: "Movie-2020", sizeBytes: GB }),
        row({ id: "b", title: "movie_2020", sizeBytes: 5 * GB }),
      ],
      OPTS,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(2);
  });

  it("splits by size (±2 %) when same-title grouping is off", () => {
    const groups = groupHydraRows(
      [
        row({ id: "a", title: "Movie 2020", sizeBytes: 1000 }),
        row({ id: "b", title: "Movie.2020", sizeBytes: 1015 }),
        row({ id: "c", title: "Movie 2020", sizeBytes: 1100 }),
      ],
      { ...OPTS, groupTitles: false },
    );
    expect(groups.map((g) => ids(g.members))).toEqual([["a", "b"], ["c"]]);
    expect(groups.map((g) => g.key)).toEqual([
      "title:movie2020|1000|nzb",
      "title:movie2020|1100|nzb",
    ]);
  });

  it("heads a group with the most grabs, then the most recent", () => {
    const byGrabs = groupHydraRows(
      [
        row({ id: "a", grabs: 3, pubMs: 500 }),
        row({ id: "b", grabs: 9, pubMs: 100 }),
        row({ id: "c", pubMs: 900 }),
      ],
      OPTS,
    );
    expect(byGrabs[0].head.id).toBe("b");

    const byDate = groupHydraRows(
      [row({ id: "a", grabs: 2, pubMs: 100 }), row({ id: "b", grabs: 2, pubMs: 300 })],
      OPTS,
    );
    expect(byDate[0].head.id).toBe("b");
  });

  it("keeps first-appearance group order and input member order", () => {
    const groups = groupHydraRows(
      [
        row({ id: "1", title: "Beta" }),
        row({ id: "2", title: "Alpha" }),
        row({ id: "3", title: "beta" }),
        row({ id: "4", title: "ALPHA" }),
      ],
      OPTS,
    );
    expect(groups.map((g) => ids(g.members))).toEqual([
      ["1", "3"],
      ["2", "4"],
    ]);
    expect(new Set(groups.map((g) => g.key)).size).toBe(groups.length);
  });
});
