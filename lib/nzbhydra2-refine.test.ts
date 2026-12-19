import type { HydraQuickFilter } from "@/lib/nzbhydra2-quick-filters";
import {
  EMPTY_HYDRA_REFINE,
  applyHydraRefine,
  countActiveRefine,
  countValues,
  initialRefine,
  languageOptions,
  refineAction,
  rowProtocol,
  toggleRefineValue,
  type HydraRefineState,
} from "@/lib/nzbhydra2-refine";
import type { HydraRow } from "@/lib/nzbhydra2-search-filters";

const MB = 1024 * 1024;

function row(partial: Partial<HydraRow> & { id: string }): HydraRow {
  return { title: partial.id, indexer: "Geek", sizeBytes: 1000 * MB, ...partial };
}

function refine(partial: Partial<HydraRefineState>): HydraRefineState {
  return { ...EMPTY_HYDRA_REFINE, ...partial };
}

function quick(
  id: string,
  terms: string[],
  group?: string,
): HydraQuickFilter {
  return {
    key: `custom|${id}`,
    id,
    label: group ? id.slice(group.length + 1) : id,
    ...(group ? { group } : {}),
    terms,
  };
}

const ids = (rows: HydraRow[]) => rows.map((r) => r.id);

const ROWS: HydraRow[] = [
  row({
    id: "a",
    title: "Movie.2024.1080p.WEB-DL",
    indexer: "Geek",
    category: "Movies HD",
    language: ["English", "German"],
  }),
  row({
    id: "b",
    title: "Movie.2024.2160p.WEB-DL",
    indexer: "Ninja",
    category: "Movies UHD",
    language: ["French"],
  }),
  row({
    id: "c",
    title: "Movie.2024.1080p.BluRay",
    indexer: "Tracker",
    category: "Movies HD",
    torrent: true,
    seeders: 4,
  }),
  row({ id: "d", title: "Movie.2024.720p.HDTV", indexer: "Geek" }),
];

describe("initialRefine / countActiveRefine", () => {
  it("starts empty apart from the preselected quick keys", () => {
    expect(initialRefine([])).toEqual(EMPTY_HYDRA_REFINE);
    expect(initialRefine(["custom|WEB"])).toEqual({
      ...EMPTY_HYDRA_REFINE,
      quickKeys: ["custom|WEB"],
    });
  });

  it("counts one per modified dimension", () => {
    expect(countActiveRefine(EMPTY_HYDRA_REFINE)).toBe(0);
    expect(
      countActiveRefine(refine({ quickKeys: ["custom|a", "custom|b"] })),
    ).toBe(1);
    expect(
      countActiveRefine({
        quickKeys: ["custom|a"],
        protocol: "usenet",
        languages: ["English", "French"],
        categories: [],
        indexers: ["Geek"],
      }),
    ).toBe(5);
  });
});

describe("rowProtocol", () => {
  it("maps torrent rows to torrent, everything else to usenet", () => {
    expect(rowProtocol(ROWS[2])).toBe("torrent");
    expect(rowProtocol(ROWS[0])).toBe("usenet");
  });
});

describe("applyHydraRefine", () => {
  it("keeps every row when nothing is refined", () => {
    expect(ids(applyHydraRefine(ROWS, EMPTY_HYDRA_REFINE, []))).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("applies active quick filters and ignores unknown keys", () => {
    const filters = [quick("1080p", ["1080p"]), quick("WEB", ["web"])];
    expect(
      ids(applyHydraRefine(ROWS, refine({ quickKeys: ["custom|1080p"] }), filters)),
    ).toEqual(["a", "c"]);
    expect(
      ids(applyHydraRefine(ROWS, refine({ quickKeys: ["custom|nope"] }), filters)),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("ORs quick filters of the same group and ANDs across groups", () => {
    const filters = [
      quick("Resolution:1080p", ["1080p"], "Resolution"),
      quick("Resolution:2160p", ["2160p"], "Resolution"),
      quick("Source:WEB", ["web"], "Source"),
    ];
    expect(
      ids(
        applyHydraRefine(
          ROWS,
          refine({
            quickKeys: ["custom|Resolution:1080p", "custom|Resolution:2160p"],
          }),
          filters,
        ),
      ),
    ).toEqual(["a", "b", "c"]);
    expect(
      ids(
        applyHydraRefine(
          ROWS,
          refine({
            quickKeys: [
              "custom|Resolution:1080p",
              "custom|Resolution:2160p",
              "custom|Source:WEB",
            ],
          }),
          filters,
        ),
      ),
    ).toEqual(["a", "b"]);
  });

  it("filters on protocol", () => {
    expect(ids(applyHydraRefine(ROWS, refine({ protocol: "torrent" }), []))).toEqual([
      "c",
    ]);
    expect(ids(applyHydraRefine(ROWS, refine({ protocol: "usenet" }), []))).toEqual([
      "a",
      "b",
      "d",
    ]);
  });

  it("keeps rows sharing a language (case-insensitive) and hides rows without one", () => {
    expect(
      ids(applyHydraRefine(ROWS, refine({ languages: ["german", "FRENCH"] }), [])),
    ).toEqual(["a", "b"]);
    expect(ids(applyHydraRefine(ROWS, refine({ languages: ["Italian"] }), []))).toEqual(
      [],
    );
  });

  it("filters on categories, keeping rows without a category", () => {
    expect(
      ids(applyHydraRefine(ROWS, refine({ categories: ["Movies HD"] }), [])),
    ).toEqual(["a", "c", "d"]);
    expect(ids(applyHydraRefine(ROWS, refine({ categories: [] }), []))).toEqual([]);
  });

  it("filters on indexers", () => {
    expect(
      ids(applyHydraRefine(ROWS, refine({ indexers: ["Geek", "Tracker"] }), [])),
    ).toEqual(["a", "c", "d"]);
    expect(ids(applyHydraRefine(ROWS, refine({ indexers: [] }), []))).toEqual([]);
  });

  it("ANDs every dimension", () => {
    const r: HydraRefineState = {
      quickKeys: ["custom|WEB"],
      protocol: "usenet",
      languages: ["english"],
      categories: ["Movies HD"],
      indexers: ["Geek"],
    };
    expect(ids(applyHydraRefine(ROWS, r, [quick("WEB", ["web"])]))).toEqual(["a"]);
    expect(
      ids(applyHydraRefine(ROWS, { ...r, indexers: ["Ninja"] }, [quick("WEB", ["web"])])),
    ).toEqual([]);
  });
});

describe("countValues / languageOptions", () => {
  it("counts distinct values sorted, skipping missing ones", () => {
    expect(countValues(ROWS, (r) => r.category)).toEqual([
      { value: "Movies HD", count: 2 },
      { value: "Movies UHD", count: 1 },
    ]);
    expect(countValues(ROWS, (r) => r.indexer)).toEqual([
      { value: "Geek", count: 2 },
      { value: "Ninja", count: 1 },
      { value: "Tracker", count: 1 },
    ]);
  });

  it("lists distinct languages sorted", () => {
    const rows = [
      ...ROWS,
      row({ id: "e", language: ["german", "Spanish"] }),
    ];
    expect(languageOptions(rows)).toEqual(["English", "French", "German", "Spanish"]);
    expect(languageOptions([])).toEqual([]);
  });
});

describe("toggleRefineValue / refineAction", () => {
  const OPTIONS = ["Geek", "Ninja", "Tracker"];

  it("unchecks a value from the implicit all", () => {
    expect(toggleRefineValue(OPTIONS, null, "Ninja")).toEqual(["Geek", "Tracker"]);
  });

  it("adds a value back and normalizes to null when all are checked", () => {
    expect(toggleRefineValue(OPTIONS, ["Geek"], "Ninja")).toEqual(["Geek", "Ninja"]);
    expect(toggleRefineValue(OPTIONS, ["Geek", "Tracker"], "Ninja")).toBeNull();
  });

  it("can uncheck everything", () => {
    expect(toggleRefineValue(OPTIONS, ["Geek"], "Geek")).toEqual([]);
  });

  it("selects all and none", () => {
    expect(refineAction(OPTIONS, ["Geek"], "all")).toBeNull();
    expect(refineAction(OPTIONS, null, "none")).toEqual([]);
  });

  it("inverts the current selection", () => {
    expect(refineAction(OPTIONS, ["Geek"], "invert")).toEqual(["Ninja", "Tracker"]);
    expect(refineAction(OPTIONS, null, "invert")).toEqual([]);
    expect(refineAction(OPTIONS, [], "invert")).toBeNull();
  });
});
