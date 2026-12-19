import {
  matchesQuickFilter,
  matchesQuickFilters,
  matchesQuickTerm,
  parseQuickFilter,
  parseQuickFilters,
  preselectedQuickKeys,
  quickFilterGroups,
  type HydraQuickFilter,
} from "@/lib/nzbhydra2-quick-filters";

const HYDRA_DEFAULTS = [
  "Source:CAM / TS=/cam|ts/",
  "Source:TV=hdtv",
  "Source:WEB=/webrip|web-dl|webdl/",
  "Source:DVD=dvd",
  "Source:Blu-Ray=/bluray|blu-ray/",
  "Resolution:480p=480p",
  "Resolution:720p=720p",
  "Resolution:1080p=1080p",
  "Resolution:2160p=2160p",
  "Other:3D=3d",
  "Other:x265=x265",
  "Other:HEVC=hevc",
];

function byId(filters: HydraQuickFilter[], id: string): HydraQuickFilter {
  const found = filters.find((f) => f.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

describe("parseQuickFilter", () => {
  it("parses the web client example", () => {
    expect(parseQuickFilter("Required=movie !cam,/web.*/")).toEqual({
      key: "custom|Required",
      id: "Required",
      label: "Required",
      terms: ["movie !cam", "/web.*/"],
    });
  });

  it("parses Hydra defaults with group, spaces and slashes in the id", () => {
    expect(parseQuickFilter("Source:CAM / TS=/cam|ts/")).toEqual({
      key: "custom|Source:CAM / TS",
      id: "Source:CAM / TS",
      label: "CAM / TS",
      group: "Source",
      terms: ["/cam|ts/"],
    });
    expect(parseQuickFilter("Resolution:1080p=1080p")).toEqual({
      key: "custom|Resolution:1080p",
      id: "Resolution:1080p",
      label: "1080p",
      group: "Resolution",
      terms: ["1080p"],
    });
  });

  it("trims id, group, label and terms and drops empty terms", () => {
    expect(parseQuickFilter(" Res : 720p = 720p , ,hd ")).toEqual({
      key: "custom|Res : 720p",
      id: "Res : 720p",
      label: "720p",
      group: "Res",
      terms: ["720p", "hd"],
    });
  });

  it("treats a leading colon as no group", () => {
    const f = parseQuickFilter(":x=a");
    expect(f?.group).toBeUndefined();
    expect(f?.label).toBe(":x");
  });

  it("rejects entries without '=', with '=' first, or without terms", () => {
    expect(parseQuickFilter("invalid")).toBeUndefined();
    expect(parseQuickFilter("=foo")).toBeUndefined();
    expect(parseQuickFilter("Empty= , ")).toBeUndefined();
    expect(parseQuickFilter("Group:=foo")).toBeUndefined();
  });
});

describe("parseQuickFilters", () => {
  it("keeps config order, skips invalid entries and duplicate keys", () => {
    const filters = parseQuickFilters(["B=b", "invalid", "A=a", "B=other"]);
    expect(filters.map((f) => f.id)).toEqual(["B", "A"]);
    expect(filters[0].terms).toEqual(["b"]);
  });
});

describe("quickFilterGroups", () => {
  it("sorts named groups by name and puts ungrouped last", () => {
    const groups = quickFilterGroups(
      parseQuickFilters(["Solo=x", ...HYDRA_DEFAULTS, "Other2=y"]),
    );
    expect(groups.map((g) => g.group)).toEqual([
      "Other",
      "Resolution",
      "Source",
      undefined,
    ]);
    expect(groups[3].filters.map((f) => f.id)).toEqual(["Solo", "Other2"]);
    expect(groups[1].filters.map((f) => f.label)).toEqual([
      "480p",
      "720p",
      "1080p",
      "2160p",
    ]);
  });

  it("returns no ungrouped block when every filter has a group", () => {
    expect(quickFilterGroups(parseQuickFilters(["G:a=a"]))).toEqual([
      { group: "G", filters: parseQuickFilters(["G:a=a"]) },
    ]);
  });
});

describe("matchesQuickTerm", () => {
  it("matches words as case-insensitive substrings, all required", () => {
    expect(matchesQuickTerm("Some.Movie.2020.1080p", "movie 1080P")).toBe(true);
    expect(matchesQuickTerm("Some.Movie.2020.720p", "movie 1080p")).toBe(false);
  });

  it("excludes words prefixed with '!' and ignores a lone '!'", () => {
    expect(matchesQuickTerm("Movie.CAM", "movie !cam")).toBe(false);
    expect(matchesQuickTerm("Movie.WEB", "movie !cam")).toBe(true);
    expect(matchesQuickTerm("Movie.WEB", "movie !")).toBe(true);
  });

  it("treats /…/ as a case-insensitive regex", () => {
    expect(matchesQuickTerm("Movie.WEBRip", "/webrip|web-dl/")).toBe(true);
    expect(matchesQuickTerm("Movie.BluRay", "/webrip|web-dl/")).toBe(false);
  });

  it("returns false for an invalid regex without throwing", () => {
    expect(() => matchesQuickTerm("anything", "/[/")).not.toThrow();
    expect(matchesQuickTerm("anything", "/[/")).toBe(false);
  });

  it("does not treat '//' as a regex", () => {
    expect(matchesQuickTerm("a//b", "//")).toBe(true);
    expect(matchesQuickTerm("ab", "//")).toBe(false);
  });
});

describe("matchesQuickFilter", () => {
  const required = parseQuickFilter("Required=movie !cam,/web.*/");
  if (!required) throw new Error("parse failed");

  it("requires every term", () => {
    expect(matchesQuickFilter("Movie.WEB-DL", required)).toBe(true);
    expect(matchesQuickFilter("Movie.BluRay", required)).toBe(false);
    expect(matchesQuickFilter("Movie.CAM.WEB", required)).toBe(false);
  });
});

describe("matchesQuickFilters", () => {
  const all = parseQuickFilters([
    ...HYDRA_DEFAULTS,
    "NoGroupA=a",
    "NoGroupB=b",
  ]);
  const web = byId(all, "Source:WEB");
  const bluray = byId(all, "Source:Blu-Ray");
  const p1080 = byId(all, "Resolution:1080p");
  const p2160 = byId(all, "Resolution:2160p");

  it("passes everything when nothing is active", () => {
    expect(matchesQuickFilters("whatever", [])).toBe(true);
  });

  it("ORs filters of the same group", () => {
    expect(matchesQuickFilters("Movie.WEBRip", [web, bluray])).toBe(true);
    expect(matchesQuickFilters("Movie.BluRay", [web, bluray])).toBe(true);
    expect(matchesQuickFilters("Movie.DVD", [web, bluray])).toBe(false);
  });

  it("ANDs distinct groups", () => {
    const active = [web, bluray, p1080, p2160];
    expect(matchesQuickFilters("Movie.1080p.WEB-DL", active)).toBe(true);
    expect(matchesQuickFilters("Movie.2160p.BluRay", active)).toBe(true);
    expect(matchesQuickFilters("Movie.720p.WEB-DL", active)).toBe(false);
    expect(matchesQuickFilters("Movie.1080p.DVD", active)).toBe(false);
  });

  it("treats each ungrouped filter as its own group (AND)", () => {
    const a = byId(all, "NoGroupA");
    const b = byId(all, "NoGroupB");
    expect(matchesQuickFilters("xab", [a, b])).toBe(true);
    expect(matchesQuickFilters("xa", [a, b])).toBe(false);
  });
});

describe("preselectedQuickKeys", () => {
  it("keeps only existing custom keys", () => {
    const filters = parseQuickFilters([
      "Required=movie !cam,/web.*/",
      "invalid",
    ]);
    expect(
      preselectedQuickKeys(
        ["source|web", "custom|Required", "custom|Missing"],
        filters,
      ),
    ).toEqual(["custom|Required"]);
  });
});
