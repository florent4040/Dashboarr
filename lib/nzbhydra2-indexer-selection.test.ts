import {
  applySelectionAction,
  eligibleIndexers,
  indexerGroupMembers,
  indexerGroupNames,
  planEndpoints,
  preselectedNames,
  protocolCounts,
  sameSelection,
  sanitizeSelection,
} from "@/lib/nzbhydra2-indexer-selection";
import type { HydraSafeIndexer } from "@/lib/nzbhydra2-safe-config";

function indexer(
  name: string,
  over: Partial<HydraSafeIndexer> = {},
): HydraSafeIndexer {
  return {
    name,
    preselect: false,
    showOnSearch: true,
    groupNames: [],
    categories: [],
    searchModuleType: "NEWZNAB",
    protocol: "usenet",
    ...over,
  };
}

const ALL: HydraSafeIndexer[] = [
  indexer("Gamma", { preselect: true, groupNames: ["French", "Main"] }),
  indexer("alpha", { categories: ["Movies"], groupNames: ["Main"] }),
  indexer("Beta", {
    searchModuleType: "TORZNAB",
    protocol: "torrent",
    preselect: true,
    groupNames: ["French", ""],
  }),
  indexer("Hidden", { showOnSearch: false, preselect: true }),
  indexer("TvOnly", { categories: ["TV"] }),
];

describe("eligibleIndexers", () => {
  it("keeps visible indexers for 'All', undefined or empty, sorted by name", () => {
    const expected = ["alpha", "Beta", "Gamma", "TvOnly"];
    for (const cat of [undefined, "", "All", "all", "ALL"]) {
      expect(eligibleIndexers(ALL, cat).map((i) => i.name)).toEqual(expected);
    }
  });

  it("matches restricted categories case-insensitively", () => {
    expect(eligibleIndexers(ALL, "movies").map((i) => i.name)).toEqual([
      "alpha",
      "Beta",
      "Gamma",
    ]);
    expect(eligibleIndexers(ALL, "TV").map((i) => i.name)).toEqual([
      "Beta",
      "Gamma",
      "TvOnly",
    ]);
  });

  it("drops indexers hidden from search", () => {
    expect(eligibleIndexers(ALL, "All").some((i) => i.name === "Hidden")).toBe(
      false,
    );
  });

  it("does not mutate the input", () => {
    const copy = [...ALL];
    eligibleIndexers(ALL, "All");
    expect(ALL).toEqual(copy);
  });
});

describe("preselectedNames", () => {
  it("returns preselected names in eligible order", () => {
    const eligible = eligibleIndexers(ALL, "All");
    expect(preselectedNames(eligible)).toEqual(["Beta", "Gamma"]);
  });
});

describe("indexer groups", () => {
  const eligible = eligibleIndexers(ALL, "All");

  it("unions group names, sorted, without empties", () => {
    expect(indexerGroupNames(eligible)).toEqual(["French", "Main"]);
  });

  it("only uses eligible indexers", () => {
    expect(indexerGroupNames(eligibleIndexers(ALL, "TV"))).toEqual([
      "French",
      "Main",
    ]);
    expect(indexerGroupNames([indexer("x", { groupNames: [""] })])).toEqual([]);
  });

  it("lists members in eligible order", () => {
    expect(indexerGroupMembers(eligible, "Main")).toEqual(["alpha", "Gamma"]);
    expect(indexerGroupMembers(eligible, "French")).toEqual(["Beta", "Gamma"]);
    expect(indexerGroupMembers(eligible, "Nope")).toEqual([]);
  });
});

describe("applySelectionAction", () => {
  const eligible = eligibleIndexers(ALL, "All");

  it("inverts within eligible indexers", () => {
    expect(
      applySelectionAction(eligible, ["Gamma", "Hidden"], { kind: "invert" }),
    ).toEqual(["alpha", "Beta", "TvOnly"]);
  });

  it("resets to the preselection", () => {
    expect(
      applySelectionAction(eligible, ["alpha"], { kind: "reset" }),
    ).toEqual(["Beta", "Gamma"]);
  });

  it("selects all and none", () => {
    expect(applySelectionAction(eligible, [], { kind: "all" })).toEqual([
      "alpha",
      "Beta",
      "Gamma",
      "TvOnly",
    ]);
    expect(applySelectionAction(eligible, ["alpha"], { kind: "none" })).toEqual(
      [],
    );
  });

  it("selects by protocol", () => {
    expect(applySelectionAction(eligible, [], { kind: "usenet" })).toEqual([
      "alpha",
      "Gamma",
      "TvOnly",
    ]);
    expect(
      applySelectionAction(eligible, ["alpha"], { kind: "torznab" }),
    ).toEqual(["Beta"]);
  });

  it("replaces the selection with a group's members", () => {
    expect(
      applySelectionAction(eligible, ["TvOnly", "alpha"], {
        kind: "group",
        group: "French",
      }),
    ).toEqual(["Beta", "Gamma"]);
  });
});

describe("sameSelection", () => {
  it("compares as sets", () => {
    expect(sameSelection(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameSelection(["a", "a", "b"], ["b", "a"])).toBe(true);
    expect(sameSelection(["a"], ["a", "b"])).toBe(false);
    expect(sameSelection(["a", "c"], ["a", "b"])).toBe(false);
    expect(sameSelection([], [])).toBe(true);
  });
});

describe("sanitizeSelection", () => {
  it("keeps only eligible names, in eligible order", () => {
    const eligible = eligibleIndexers(ALL, "Movies");
    expect(
      sanitizeSelection(eligible, ["TvOnly", "Gamma", "Unknown", "alpha"]),
    ).toEqual(["alpha", "Gamma"]);
  });
});

describe("protocolCounts", () => {
  it("counts usenet and torrent indexers", () => {
    expect(protocolCounts(eligibleIndexers(ALL, "All"))).toEqual({
      usenet: 3,
      torrent: 1,
    });
    expect(protocolCounts([])).toEqual({ usenet: 0, torrent: 0 });
  });
});

describe("planEndpoints", () => {
  it("splits the selection by protocol in mode all", () => {
    expect(
      planEndpoints({
        mode: "all",
        selected: ["Gamma", "Beta", "alpha"],
        indexers: ALL,
      }),
    ).toEqual({
      usenet: { indexers: ["Gamma", "alpha"] },
      torrent: { indexers: ["Beta"] },
    });
  });

  it("skips an endpoint the mode excludes", () => {
    expect(
      planEndpoints({
        mode: "usenet",
        selected: ["Gamma", "Beta"],
        indexers: ALL,
      }),
    ).toEqual({ usenet: { indexers: ["Gamma"] }, torrent: null });
    expect(
      planEndpoints({
        mode: "torrent",
        selected: ["Gamma", "Beta"],
        indexers: ALL,
      }),
    ).toEqual({ usenet: null, torrent: { indexers: ["Beta"] } });
  });

  it("calls nothing when the mode and selection do not overlap", () => {
    expect(
      planEndpoints({ mode: "usenet", selected: ["Beta"], indexers: ALL }),
    ).toEqual({ usenet: null, torrent: null });
  });

  it("ignores unknown names and an empty selection", () => {
    expect(
      planEndpoints({ mode: "all", selected: ["Unknown"], indexers: ALL }),
    ).toEqual({ usenet: null, torrent: null });
    expect(planEndpoints({ mode: "all", selected: [], indexers: ALL })).toEqual(
      {
        usenet: null,
        torrent: null,
      },
    );
  });

  it("falls back to the previous behaviour without config", () => {
    expect(
      planEndpoints({ mode: "all", selected: [], indexers: undefined }),
    ).toEqual({ usenet: {}, torrent: {} });
    expect(
      planEndpoints({ mode: "all", selected: ["X", "Y"], indexers: undefined }),
    ).toEqual({
      usenet: { indexers: ["X", "Y"] },
      torrent: { indexers: ["X", "Y"] },
    });
    expect(
      planEndpoints({ mode: "torrent", selected: ["X"], indexers: undefined }),
    ).toEqual({ usenet: null, torrent: { indexers: ["X"] } });
    expect(
      planEndpoints({ mode: "usenet", selected: [], indexers: undefined }),
    ).toEqual({ usenet: {}, torrent: null });
  });
});
