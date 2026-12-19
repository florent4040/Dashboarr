import {
  flattenCategoryIds,
  parseHydraCategories,
  type HydraCategoryNode,
} from "@/lib/nzbhydra2-categories";
import type { Nzbhydra2Caps } from "@/lib/types";

describe("parseHydraCategories", () => {
  it("reads the JVM '@attributes' spelling with subcats", () => {
    const caps: Nzbhydra2Caps = {
      categories: {
        category: [
          {
            "@attributes": { id: "2000", name: "Movies" },
            subcat: [
              { "@attributes": { id: "2040", name: "Movies HD" } },
              { "@attributes": { id: 2045, name: "Movies UHD" } },
            ],
          },
          { "@attributes": { id: "5000", name: "TV" } },
        ],
      },
    };
    expect(parseHydraCategories(caps)).toEqual([
      {
        id: "2000",
        name: "Movies",
        children: [
          { id: "2040", name: "Movies HD", children: [] },
          { id: "2045", name: "Movies UHD", children: [] },
        ],
      },
      { id: "5000", name: "TV", children: [] },
    ]);
  });

  it("reads the native-build 'attributes' spelling and numeric ids", () => {
    const caps: Nzbhydra2Caps = {
      categories: {
        category: [
          {
            attributes: { id: 7000, name: "Other" },
            subcat: [{ attributes: { id: 7010, name: "Misc" } }],
          },
        ],
      },
    };
    expect(parseHydraCategories(caps)).toEqual([
      {
        id: "7000",
        name: "Other",
        children: [{ id: "7010", name: "Misc", children: [] }],
      },
    ]);
  });

  it("accepts a single category object and a single subcat object", () => {
    const caps = {
      categories: {
        category: {
          attributes: { id: "3000", name: "Audio" },
          subcat: { "@attributes": { id: "3010", name: "MP3" } },
        },
      },
    } as unknown as Nzbhydra2Caps;
    expect(parseHydraCategories(caps)).toEqual([
      {
        id: "3000",
        name: "Audio",
        children: [{ id: "3010", name: "MP3", children: [] }],
      },
    ]);
  });

  it("drops nodes without a name or id", () => {
    const caps: Nzbhydra2Caps = {
      categories: {
        category: [
          { attributes: { id: "1000" } },
          { attributes: { name: "No id" } },
          {
            attributes: { id: "4000", name: "PC" },
            subcat: [{ attributes: { id: "4010" } }, "junk", null],
          },
          null,
          42,
        ],
      },
    };
    expect(parseHydraCategories(caps)).toEqual([
      { id: "4000", name: "PC", children: [] },
    ]);
  });

  it("keeps Hydra's subcats as-is when they carry the parent id", () => {
    const tree = parseHydraCategories({
      categories: {
        category: [
          {
            "@attributes": { id: "2000", name: "Movies" },
            subcat: [
              { "@attributes": { id: "2000", name: "Movies HD" } },
              { "@attributes": { id: "2000", name: "Movies UHD" } },
            ],
          },
        ],
      },
    });
    expect(tree).toEqual([
      {
        id: "2000",
        name: "Movies",
        children: [
          { id: "2000", name: "Movies HD", children: [] },
          { id: "2000", name: "Movies UHD", children: [] },
        ],
      },
    ]);
  });

  it("returns [] for undefined or empty caps", () => {
    expect(parseHydraCategories(undefined)).toEqual([]);
    expect(parseHydraCategories({})).toEqual([]);
    expect(parseHydraCategories({ categories: {} })).toEqual([]);
    expect(parseHydraCategories({ categories: { category: [] } })).toEqual([]);
  });
});

describe("flattenCategoryIds", () => {
  it("lists the node id then its children's ids", () => {
    const node: HydraCategoryNode = {
      id: "1000",
      name: "Console",
      children: [
        { id: "1010", name: "NDS", children: [] },
        { id: "1020", name: "PSP", children: [] },
      ],
    };
    expect(flattenCategoryIds(node)).toEqual(["1000", "1010", "1020"]);
  });

  it("returns just the id for a leaf", () => {
    expect(flattenCategoryIds({ id: "5040", name: "TV HD", children: [] })).toEqual([
      "5040",
    ]);
  });
});
