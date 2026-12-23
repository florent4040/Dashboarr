const mockCreate = jest.fn();
const mockWrite = jest.fn();
const mockDelete = jest.fn();

jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  File: class {
    uri: string;
    create = mockCreate;
    write = mockWrite;
    delete = mockDelete;
    constructor(dir: string, name: string) {
      this.uri = `${dir}/${name}`;
    }
  },
}));
jest.mock("@/services/nzbhydra2-internal-api", () => ({ getHydraNzb: jest.fn() }));

import { sendNzbDirect } from "@/lib/nzbhydra2-nzb-upload";
import { getHydraNzb } from "@/services/nzbhydra2-internal-api";

const mockGetNzb = getHydraNzb as jest.Mock;
const addUrl = jest.fn();
const addFile = jest.fn();
const URL_123 = "http://hydra:5076/getnzb/api/123?apikey=k";

function send(url = URL_123) {
  return sendNzbDirect({ url, title: "My/Show", hydraInstanceId: "inst-1", addUrl, addFile });
}

beforeEach(() => {
  jest.resetAllMocks();
  mockGetNzb.mockResolvedValue("<nzb/>");
  mockWrite.mockResolvedValue(undefined);
  addUrl.mockResolvedValue(undefined);
  addFile.mockResolvedValue(undefined);
});

it("uploads the fetched NZB, then deletes the cache file", async () => {
  addFile.mockImplementation(async () => {
    expect(mockDelete).not.toHaveBeenCalled();
  });
  await send();
  expect(mockGetNzb).toHaveBeenCalledWith("123", "inst-1");
  expect(mockCreate).toHaveBeenCalledWith({ overwrite: true });
  expect(mockWrite).toHaveBeenCalledWith("<nzb/>");
  expect(addFile).toHaveBeenCalledWith({
    fileUri: "file:///cache/hydra-123.nzb",
    fileName: "My-Show.nzb",
  });
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(addUrl).not.toHaveBeenCalled();
});

it("hands the link over when the NZB can't be fetched", async () => {
  mockGetNzb.mockRejectedValue(new Error("offline"));
  await send();
  expect(addUrl).toHaveBeenCalledWith({ url: URL_123 });
  expect(addFile).not.toHaveBeenCalled();
});

it("hands the link over when the cache file can't be written", async () => {
  mockWrite.mockRejectedValue(new Error("disk full"));
  await send();
  expect(addUrl).toHaveBeenCalledTimes(1);
  expect(addFile).not.toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledTimes(1);
});

it("hands over a link that is not a Hydra NZB link without fetching it", async () => {
  await send("https://indexer/get/abc");
  expect(mockGetNzb).not.toHaveBeenCalled();
  expect(addUrl).toHaveBeenCalledWith({ url: "https://indexer/get/abc" });
});

it("propagates an upload error without sending the link too", async () => {
  addFile.mockRejectedValue(new Error("refused"));
  await expect(send()).rejects.toThrow("refused");
  expect(addUrl).not.toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledTimes(1);
});

it("ignores a failing cleanup", async () => {
  mockDelete.mockImplementation(() => {
    throw new Error("gone");
  });
  await expect(send()).resolves.toBeUndefined();
});
