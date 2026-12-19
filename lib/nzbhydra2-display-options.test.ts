import {
  DEFAULT_HYDRA_DISPLAY_OPTIONS,
  parseDisplayOptions,
} from "@/lib/nzbhydra2-display-options";

describe("parseDisplayOptions", () => {
  it("has the documented defaults", () => {
    expect(DEFAULT_HYDRA_DISPLAY_OPTIONS).toEqual({
      groupEpisodes: true,
      groupTitles: true,
      groupAcrossProtocols: false,
      expandGroups: false,
      compactRows: false,
      highlightRecent: false,
      showCategory: true,
      showDetails: true,
    });
  });

  it.each([undefined, null, 42, "x", [true], true])("returns defaults for %p", (raw) => {
    expect(parseDisplayOptions(raw)).toEqual(DEFAULT_HYDRA_DISPLAY_OPTIONS);
  });

  it("keeps booleans and replaces invalid fields with defaults", () => {
    const parsed = parseDisplayOptions({
      groupEpisodes: false,
      compactRows: true,
      showCategory: "no",
      highlightRecent: 1,
      unknown: true,
    });
    expect(parsed).toEqual({
      ...DEFAULT_HYDRA_DISPLAY_OPTIONS,
      groupEpisodes: false,
      compactRows: true,
    });
    expect(parsed).not.toHaveProperty("unknown");
  });

  it("returns a fresh object", () => {
    const parsed = parseDisplayOptions(undefined);
    parsed.compactRows = true;
    expect(DEFAULT_HYDRA_DISPLAY_OPTIONS.compactRows).toBe(false);
  });
});
