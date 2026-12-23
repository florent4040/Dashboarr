// Mock the http client entirely: every call goes through serviceRequest, and
// mocking the module also keeps the config-store / AsyncStorage chain out.
jest.mock("@/lib/http-client", () => ({ serviceRequest: jest.fn() }));

import { serviceRequest } from "@/lib/http-client";
import {
  getAutocomplete,
  getHydraDownloaderCategories,
  getHydraNzb,
  getSafeConfig,
  sendToHydraDownloader,
} from "@/services/nzbhydra2-internal-api";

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

function httpError(status: number, name = "HttpError"): Error {
  return Object.assign(new Error(`HTTP ${status}`), { status, name });
}

describe("getHydraDownloaderCategories", () => {
  it("encodes the downloader name and keeps usable categories", async () => {
    mockRequest.mockResolvedValueOnce(["movies", "", null, "tv"]);
    await expect(getHydraDownloaderCategories("My SAB/1", "inst-1")).resolves.toEqual([
      "movies",
      "tv",
    ]);
    expect(call().path).toBe("/internalapi/downloader/My%20SAB%2F1/categories");
    expect(call().options.instanceId).toBe("inst-1");
  });

  it("throws on an unexpected body", async () => {
    mockRequest.mockResolvedValueOnce({ error: "x" });
    await expect(getHydraDownloaderCategories("S")).rejects.toThrow("Unexpected answer");
  });

  it("explains a refused login", async () => {
    mockRequest.mockRejectedValueOnce(httpError(401));
    await expect(getHydraDownloaderCategories("S")).rejects.toThrow("requires a login");
  });
});

describe("sendToHydraDownloader", () => {
  const ITEMS = [{ id: "-4567890123456789012", category: "TV HD" }];

  it("puts the request with the same CSRF token in the cookie and the header", async () => {
    mockRequest.mockResolvedValueOnce({ successful: true, message: null, addedIds: [1] });
    await expect(
      sendToHydraDownloader({ name: "SABnzbd" }, ITEMS, "tv", "inst-1"),
    ).resolves.toEqual({ successful: true, added: 1 });
    const { path, options } = call();
    expect(path).toBe("/internalapi/downloader/addNzbs");
    expect(options.method).toBe("PUT");
    expect(options.credentials).toBe("omit");
    expect(options.timeout).toBe(120_000);
    expect(options.instanceId).toBe("inst-1");
    const token = options.headers["X-XSRF-TOKEN"];
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(options.headers.Cookie).toBe(`HYDRA-XSRF-TOKEN=${token}`);
    expect(JSON.parse(options.body)).toEqual({
      downloaderName: "SABnzbd",
      category: "tv",
      searchResults: [
        {
          searchResultId: "-4567890123456789012",
          originalCategory: "N/A",
          mappedCategory: "TV HD",
        },
      ],
    });
  });

  it.each([401, 403])("explains a %i", async (status) => {
    mockRequest.mockRejectedValueOnce(httpError(status));
    await expect(sendToHydraDownloader({ name: "S" }, ITEMS, null)).rejects.toThrow(
      "requires a login",
    );
  });

  it("lets other errors through, an auth proxy's 401 included", async () => {
    const proxy = httpError(401, "AuthProxyResponseError");
    mockRequest.mockRejectedValueOnce(proxy);
    await expect(sendToHydraDownloader({ name: "S" }, ITEMS, null)).rejects.toBe(proxy);
    const gateway = httpError(502);
    mockRequest.mockRejectedValueOnce(gateway);
    await expect(sendToHydraDownloader({ name: "S" }, ITEMS, null)).rejects.toBe(gateway);
  });

  it("throws on an unexpected body", async () => {
    await expect(sendToHydraDownloader({ name: "S" }, ITEMS, null)).rejects.toThrow(
      "Unexpected answer from NZBHydra2",
    );
  });
});

describe("getHydraNzb", () => {
  it("returns the NZB text", async () => {
    const nzb = '<?xml version="1.0"?><nzb xmlns="x"></nzb>';
    mockRequest.mockResolvedValueOnce(nzb);
    await expect(getHydraNzb("123", "inst-1")).resolves.toBe(nzb);
    expect(call().path).toBe("/getnzb/api/123");
    expect(call().options.instanceId).toBe("inst-1");
  });

  it.each([['<error code="300" description="gone"/>'], [undefined], [{ a: 1 }]])(
    "throws on %p",
    async (body) => {
      mockRequest.mockResolvedValueOnce(body);
      await expect(getHydraNzb("123")).rejects.toThrow("did not return an NZB");
    },
  );
});
