// Mock the http client entirely: every call goes through serviceRequest, and
// mocking the module also keeps the config-store / AsyncStorage chain out.
jest.mock("@/lib/http-client", () => ({ serviceRequest: jest.fn() }));

import { serviceRequest } from "@/lib/http-client";
import { getAutocomplete, getSafeConfig } from "@/services/nzbhydra2-internal-api";

const mockRequest = serviceRequest as jest.Mock;

const SAFE = {
  categoriesConfig: {
    enableCategorySizes: true,
    defaultCategory: "All",
    categories: [
      {
        mayBeSelected: true,
        name: "All",
        searchType: "SEARCH",
        ignoreResultsFrom: "NONE",
        preselect: false,
        maxSizePreset: null,
        minSizePreset: null,
      },
    ],
  },
  searching: { showQuickFilterButtons: true, customQuickFilterButtons: [], preselectQuickFilterButtons: [] },
  showIndexerGroupsSeparately: false,
  indexers: [
    {
      name: "MyIndexer",
      preselect: true,
      categories: [],
      showOnSearch: true,
      groupNames: [],
      enabledForSearchSource: "BOTH",
      searchModuleType: "NEWZNAB",
      color: null,
      vipExpirationDate: null,
    },
  ],
};

function call(n = 0) {
  const [serviceId, path, options] = mockRequest.mock.calls[n];
  return { serviceId, path, options };
}

beforeEach(() => {
  mockRequest.mockReset();
  mockRequest.mockResolvedValue(undefined);
});

describe("getSafeConfig", () => {
  it("reads userinfos only when it carries a safeConfig", async () => {
    mockRequest.mockResolvedValueOnce({ username: null, safeConfig: SAFE });
    const config = await getSafeConfig("inst-1");
    expect(mockRequest).toHaveBeenCalledTimes(1);
    const { serviceId, path, options } = call();
    expect(serviceId).toBe("nzbhydra2");
    expect(path).toBe("/internalapi/userinfos");
    expect(options.headers).toEqual({ Accept: "application/json" });
    expect(options.timeout).toBe(20_000);
    expect(options.instanceId).toBe("inst-1");
    expect(options.method).toBeUndefined();
    expect(config?.indexers.map((i) => i.name)).toEqual(["MyIndexer"]);
  });

  it("falls back to /internalapi/config/safe when userinfos throws", async () => {
    mockRequest.mockRejectedValueOnce(new Error("401")).mockResolvedValueOnce(SAFE);
    const config = await getSafeConfig();
    expect(mockRequest).toHaveBeenCalledTimes(2);
    expect(call(1).path).toBe("/internalapi/config/safe");
    expect(config?.categories.map((c) => c.name)).toEqual(["All"]);
  });

  it("parses a JSON body delivered as a string", async () => {
    mockRequest.mockResolvedValueOnce(JSON.stringify({ safeConfig: SAFE }));
    const config = await getSafeConfig();
    expect(config?.indexers).toHaveLength(1);
  });

  it("returns null when both calls throw", async () => {
    mockRequest.mockRejectedValue(new Error("network"));
    await expect(getSafeConfig()).resolves.toBeNull();
    expect(mockRequest).toHaveBeenCalledTimes(2);
  });

  it("returns null on HTML bodies", async () => {
    mockRequest.mockResolvedValue("<html><body>login</body></html>");
    await expect(getSafeConfig()).resolves.toBeNull();
  });

  it("returns null in demo mode (undefined body)", async () => {
    await expect(getSafeConfig()).resolves.toBeNull();
    expect(mockRequest).toHaveBeenCalledTimes(2);
  });

  it("returns null without a second call once aborted", async () => {
    const controller = new AbortController();
    mockRequest.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(new Error("Aborted"));
    });
    await expect(getSafeConfig(undefined, controller.signal)).resolves.toBeNull();
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });
});

describe("getAutocomplete", () => {
  it("queries the TV route with the input and parses the list", async () => {
    mockRequest.mockResolvedValueOnce([
      {
        imdbId: null,
        tmdbId: null,
        tvmazeId: "123",
        tvrageId: null,
        tvdbId: "456",
        title: "Dune: Prophecy",
        year: 2024,
        posterUrl: null,
      },
    ]);
    const list = await getAutocomplete("tv", "dune", "inst-1");
    const { path, options } = call();
    expect(path).toBe("/internalapi/autocomplete/TV");
    expect(options.params).toEqual({ input: "dune" });
    expect(options.instanceId).toBe("inst-1");
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe("Dune: Prophecy");
  });

  it("uses the MOVIE route for movies", async () => {
    mockRequest.mockResolvedValueOnce([]);
    await expect(getAutocomplete("movie", "dune")).resolves.toEqual([]);
    expect(call().path).toBe("/internalapi/autocomplete/MOVIE");
  });

  it("lets HTTP errors propagate", async () => {
    mockRequest.mockRejectedValueOnce(new Error("401"));
    await expect(getAutocomplete("movie", "dune")).rejects.toThrow("401");
  });
});
