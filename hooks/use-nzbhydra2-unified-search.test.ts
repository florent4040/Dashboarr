jest.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: jest.fn(),
}));
jest.mock("@/services/nzbhydra2-api", () => ({
  searchNzbhydra2Page: jest.fn(),
}));
jest.mock("@/hooks/use-instance-target", () => ({
  useInstanceTarget: (_kind: string, instanceId: string) => ({ instanceId, enabled: true }),
}));

import { useInfiniteQuery } from "@tanstack/react-query";
import { searchNzbhydra2Page } from "@/services/nzbhydra2-api";
import type { HydraEndpointPlan } from "@/lib/nzbhydra2-indexer-selection";
import type { Nzbhydra2SearchItem } from "@/lib/types";
import {
  fetchHydraUnifiedPage,
  flattenHydraUnifiedPages,
  nextHydraUnifiedParam,
  useNzbhydra2UnifiedSearch,
  type HydraUnifiedPage,
  type HydraUnifiedParam,
  type HydraUnifiedParams,
} from "./use-nzbhydra2-unified-search";

const search = jest.mocked(searchNzbhydra2Page);

function items(n: number, prefix: string): Nzbhydra2SearchItem[] {
  return Array.from({ length: n }, (_, i) => ({ guid: `${prefix}${i}` }));
}

function params(plan: HydraEndpointPlan, enabled = true): HydraUnifiedParams {
  return {
    query: { type: "tvsearch", query: "", tvdbid: "123", season: 1, ep: "5-7" },
    cat: "5000",
    plan,
    server: { minsize: 10 },
    enabled,
  };
}

const BOTH: HydraEndpointPlan = { usenet: { indexers: ["NZBGeek"] }, torrent: { indexers: ["Nyaa"] } };

beforeEach(() => {
  search.mockReset();
});

describe("fetchHydraUnifiedPage", () => {
  const signal = new AbortController().signal;

  it("calls /api only for a usenet-only plan, without the torrent flag", async () => {
    search.mockResolvedValue({ items: items(2, "u"), offset: 0 });
    const page = await fetchHydraUnifiedPage(
      params({ usenet: { indexers: ["NZBGeek"] }, torrent: null }),
      { usenet: 0 },
      "hydra-1",
      signal,
    );
    expect(search).toHaveBeenCalledTimes(1);
    const args = search.mock.calls[0][0];
    expect(args).not.toHaveProperty("torrent");
    expect(args).toEqual({
      query: "",
      type: "tvsearch",
      tvdbid: "123",
      season: 1,
      ep: "5-7",
      cat: "5000",
      indexers: ["NZBGeek"],
      offset: 0,
      limit: 100,
      minsize: 10,
    });
    expect(search.mock.calls[0][1]).toBe("hydra-1");
    expect(search.mock.calls[0][2]).toBe(signal);
    expect(page).toEqual({ usenet: { items: items(2, "u") } });
  });

  it("calls /torznab/api only for a torrent-only plan", async () => {
    search.mockResolvedValue({ items: items(1, "t"), offset: 0 });
    const page = await fetchHydraUnifiedPage(
      params({ usenet: null, torrent: {} }),
      { torrent: 100 },
      "hydra-1",
    );
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][0]).toEqual(
      expect.objectContaining({ torrent: true, offset: 100, indexers: undefined }),
    );
    expect(page).toEqual({ torrent: { items: items(1, "t") } });
  });

  it("calls both endpoints in parallel with their own indexers and offsets", async () => {
    const resolvers: Array<() => void> = [];
    search.mockImplementation(
      (args) =>
        new Promise((resolve) => {
          resolvers.push(() =>
            resolve({ items: items(1, args.torrent ? "t" : "u"), offset: 0 }),
          );
        }),
    );
    const pending = fetchHydraUnifiedPage(params(BOTH), { usenet: 200, torrent: 100 }, "hydra-1");
    // Both requests are in flight before either resolves.
    expect(search).toHaveBeenCalledTimes(2);
    resolvers.forEach((r) => r());
    const page = await pending;
    expect(search.mock.calls[0][0]).toEqual(
      expect.objectContaining({ indexers: ["NZBGeek"], offset: 200 }),
    );
    expect(search.mock.calls[0][0]).not.toHaveProperty("torrent");
    expect(search.mock.calls[1][0]).toEqual(
      expect.objectContaining({ indexers: ["Nyaa"], offset: 100, torrent: true }),
    );
    expect(page).toEqual({ usenet: { items: items(1, "u") }, torrent: { items: items(1, "t") } });
  });

  it("keeps a single endpoint failure on the page instead of throwing", async () => {
    search.mockImplementation(async (args) => {
      if (args.torrent) throw new Error("HTTP 500");
      return { items: items(1, "u"), offset: 0 };
    });
    const page = await fetchHydraUnifiedPage(params(BOTH), { usenet: 0, torrent: 0 }, "hydra-1");
    expect(page).toEqual({
      usenet: { items: items(1, "u") },
      torrent: { items: [], error: "HTTP 500" },
    });
    expect(flattenHydraUnifiedPages([page]).failures).toEqual([
      { endpoint: "torrent", message: "HTTP 500" },
    ]);
  });

  it("throws the first raw error when every endpoint fails", async () => {
    const first = new Error("usenet down");
    search.mockImplementation(async (args) => {
      throw args.torrent ? new Error("torrent down") : first;
    });
    await expect(
      fetchHydraUnifiedPage(params(BOTH), { usenet: 0, torrent: 0 }, "hydra-1"),
    ).rejects.toBe(first);
  });

  it("stringifies non-Error rejections", async () => {
    search.mockImplementation(async (args) => {
      if (args.torrent) throw "boom";
      return { items: [], offset: 0 };
    });
    const page = await fetchHydraUnifiedPage(params(BOTH), { usenet: 0, torrent: 0 }, "hydra-1");
    expect(page.torrent).toEqual({ items: [], error: "boom" });
  });
});

describe("flattenHydraUnifiedPages", () => {
  it("orders usenet before torrent and drops cross-endpoint duplicates", () => {
    const out = flattenHydraUnifiedPages([
      {
        usenet: { items: [{ guid: "a" }, { title: "no key" }] },
        torrent: { items: [{ guid: "a" }, { guid: "b" }, { title: "no key" }] },
      },
      { torrent: { items: [{ guid: "b" }, { guid: "c" }] } },
    ]);
    expect(out.items.map((i) => i.guid ?? i.title)).toEqual(["a", "no key", "b", "no key", "c"]);
    expect(out.failures).toEqual([]);
  });

  it("reports one failure per endpoint with the latest message", () => {
    const out = flattenHydraUnifiedPages([
      { usenet: { items: [], error: "first" }, torrent: { items: [] } },
      { usenet: { items: [], error: "second" }, torrent: { items: [], error: "t" } },
    ]);
    expect(out.failures).toEqual([
      { endpoint: "usenet", message: "second" },
      { endpoint: "torrent", message: "t" },
    ]);
  });
});

describe("nextHydraUnifiedParam", () => {
  it("continues only the endpoint whose last page was full", () => {
    const page: HydraUnifiedPage = {
      usenet: { items: items(100, "u") },
      torrent: { items: items(40, "t") },
    };
    expect(nextHydraUnifiedParam(page, [page])).toEqual({ usenet: 100 });
  });

  it("ends when every page is short", () => {
    const page: HydraUnifiedPage = { usenet: { items: items(99, "u") } };
    expect(nextHydraUnifiedParam(page, [page])).toBeUndefined();
  });

  it("stops an endpoint that errored", () => {
    const page: HydraUnifiedPage = {
      usenet: { items: items(100, "u") },
      torrent: { items: [], error: "down" },
    };
    expect(nextHydraUnifiedParam(page, [page])).toEqual({ usenet: 100 });
    const onlyError: HydraUnifiedPage = { torrent: { items: [], error: "down" } };
    expect(nextHydraUnifiedParam(onlyError, [onlyError])).toBeUndefined();
  });

  it("sums raw per-endpoint counts across pages", () => {
    const first: HydraUnifiedPage = {
      usenet: { items: items(100, "u") },
      torrent: { items: items(100, "t") },
    };
    const second: HydraUnifiedPage = {
      usenet: { items: items(100, "u") },
      torrent: { items: items(100, "t") },
    };
    expect(nextHydraUnifiedParam(second, [first, second])).toEqual({ usenet: 200, torrent: 200 });
    const third: HydraUnifiedPage = { usenet: { items: items(100, "v") } };
    expect(nextHydraUnifiedParam(third, [first, second, third])).toEqual({ usenet: 300 });
  });
});

describe("useNzbhydra2UnifiedSearch", () => {
  function options(p: HydraUnifiedParams) {
    useNzbhydra2UnifiedSearch(p, "hydra-1");
    return jest.mocked(useInfiniteQuery).mock.calls.at(-1)![0] as unknown as {
      queryKey: unknown[];
      queryFn: (ctx: { pageParam: HydraUnifiedParam; signal: AbortSignal }) => Promise<HydraUnifiedPage>;
      enabled: boolean;
      initialPageParam: HydraUnifiedParam;
      staleTime: number;
      gcTime: number;
      retry: boolean;
    };
  }

  it("starts every planned endpoint at offset 0 and keys the cache on the plan", () => {
    const p = params(BOTH);
    const opts = options(p);
    expect(opts.initialPageParam).toEqual({ usenet: 0, torrent: 0 });
    expect(opts.queryKey).toEqual([
      "nzbhydra2", "hydra-1", "unifiedSearch", p.query, "5000", BOTH, { minsize: 10 },
    ]);
    expect(opts.enabled).toBe(true);
    expect(opts.staleTime).toBe(60_000);
    expect(opts.gcTime).toBe(300_000);
    expect(opts.retry).toBe(false);
    expect(options(params({ usenet: {}, torrent: null })).initialPageParam).toEqual({ usenet: 0 });
    expect(options(params({ usenet: null, torrent: {} })).initialPageParam).toEqual({ torrent: 0 });
  });

  it("stays idle when the plan calls no endpoint or the screen disables it", () => {
    expect(options(params({ usenet: null, torrent: null })).enabled).toBe(false);
    expect(options(params(BOTH, false)).enabled).toBe(false);
  });

  it("passes the page param and abort signal to the fetch", async () => {
    search.mockResolvedValue({ items: [], offset: 0 });
    const signal = new AbortController().signal;
    const opts = options(params({ usenet: {}, torrent: null }));
    await opts.queryFn({ pageParam: { usenet: 300 }, signal });
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ offset: 300 }), "hydra-1", signal);
  });
});
