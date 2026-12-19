jest.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: jest.fn(),
  useQuery: jest.fn(),
}));
jest.mock("@/services/nzbhydra2-api", () => ({
  searchNzbhydra2Page: jest.fn(async () => ({ items: [], offset: 0 })),
}));
jest.mock("@/hooks/use-instance-target", () => ({
  useInstanceTarget: (_kind: string, instanceId: string) => ({ instanceId, enabled: true }),
}));
jest.mock("@/hooks/use-service-query", () => ({}));
jest.mock("@/lib/constants", () => ({ POLLING_INTERVALS: {} }));

import { useInfiniteQuery } from "@tanstack/react-query";
import { searchNzbhydra2Page } from "@/services/nzbhydra2-api";
import type { Nzbhydra2SearchItem } from "@/lib/types";
import {
  flattenHydraSearchPages,
  nextHydraSearchOffset,
  useNzbhydra2SearchPages,
} from "./use-nzbhydra2";

type Page = { items: Nzbhydra2SearchItem[]; offset: number; total?: number };

function page(n: number, prefix: string, offset = 0): Page {
  return {
    items: Array.from({ length: n }, (_, i) => ({ guid: `${prefix}${i}` })),
    offset,
  };
}

function options(query = "dune", enabled = true, torrent?: boolean) {
  useNzbhydra2SearchPages(
    { query, cat: "2000", indexers: ["a"], server: { minsize: 10 }, enabled, torrent },
    "hydra-1",
  );
  return jest.mocked(useInfiniteQuery).mock.calls.at(-1)![0] as unknown as {
    queryKey: unknown[];
    queryFn: (ctx: { pageParam: number; signal: AbortSignal }) => Promise<Page>;
    enabled: boolean;
    initialPageParam: number;
  };
}

it("counts loaded items locally for the next offset, ignoring the echoed offset", () => {
  const first = page(100, "a", 0);
  const second = page(100, "b", 0);
  expect(nextHydraSearchOffset(first, [first])).toBe(100);
  expect(nextHydraSearchOffset(second, [first, second])).toBe(200);
  const short = page(40, "c", 999);
  expect(nextHydraSearchOffset(short, [first, short])).toBeUndefined();
});

it("flattens pages and drops duplicate guid/id, keeping keyless items", () => {
  const out = flattenHydraSearchPages([
    { items: [{ guid: "x" }, { id: "y" }, { title: "no key" }], offset: 0 },
    { items: [{ guid: "x" }, { id: "y" }, { title: "no key" }, { guid: "z" }], offset: 3 },
  ]);
  expect(out.map((i) => i.guid ?? i.id ?? i.title)).toEqual(["x", "y", "no key", "no key", "z"]);
});

it("keeps the same guid from two indexers but drops it when one indexer repeats it", () => {
  const from = (indexer: string): Nzbhydra2SearchItem => ({
    guid: "abc",
    attr: [{ "@attributes": { name: "hydraIndexerName", value: indexer } }],
  });
  const twoIndexers = flattenHydraSearchPages([
    { items: [from("NZBGeek"), from("DrunkenSlug")], offset: 0 },
  ]);
  expect(twoIndexers).toHaveLength(2);
  const samePageTwice = flattenHydraSearchPages([
    { items: [from("NZBGeek")], offset: 0 },
    { items: [from("NZBGeek")], offset: 1 },
  ]);
  expect(samePageTwice).toHaveLength(1);
});

it("passes offset, limit 100, server filters and the abort signal", async () => {
  const signal = new AbortController().signal;
  const opts = options();
  expect(opts.initialPageParam).toBe(0);
  await opts.queryFn({ pageParam: 200, signal });
  expect(searchNzbhydra2Page).toHaveBeenCalledWith(
    { query: "dune", cat: "2000", indexers: ["a"], offset: 200, limit: 100, minsize: 10 },
    "hydra-1",
    signal,
  );
  expect(opts.queryKey).toEqual([
    "nzbhydra2", "hydra-1", "searchPages", "dune", "2000", ["a"], { minsize: 10 }, false,
  ]);
});

it("forwards torrent to the search and keys the cache on it", async () => {
  const signal = new AbortController().signal;
  const opts = options("dune", true, true);
  await opts.queryFn({ pageParam: 0, signal });
  expect(searchNzbhydra2Page).toHaveBeenLastCalledWith(
    expect.objectContaining({ query: "dune", torrent: true }),
    "hydra-1",
    signal,
  );
  expect(opts.queryKey.at(-1)).toBe(true);
});

it("stays idle for queries under two characters or when disabled", () => {
  expect(options(" d ").enabled).toBe(false);
  expect(options("dune", false).enabled).toBe(false);
  expect(options("du").enabled).toBe(true);
});
