jest.mock("@tanstack/react-query", () => ({
  useQuery: jest.fn(),
}));
jest.mock("@/services/nzbhydra2-internal-api", () => ({
  getSafeConfig: jest.fn(async () => null),
  getAutocomplete: jest.fn(async () => []),
}));
jest.mock("@/hooks/use-instance-target", () => ({
  useInstanceTarget: (_kind: string, instanceId: string) => ({ instanceId, enabled: true }),
}));

import { useQuery } from "@tanstack/react-query";
import { getAutocomplete, getSafeConfig } from "@/services/nzbhydra2-internal-api";
import type { HydraMediaKind } from "@/lib/nzbhydra2-media";
import { useNzbhydra2Autocomplete, useNzbhydra2SafeConfig } from "./use-nzbhydra2-config";

interface CapturedOptions {
  queryKey: unknown[];
  queryFn: (ctx: { signal: AbortSignal }) => Promise<unknown>;
  enabled: boolean;
  staleTime: number;
  gcTime?: number;
  retry: number;
}

function lastOptions(): CapturedOptions {
  return jest.mocked(useQuery).mock.calls.at(-1)![0] as unknown as CapturedOptions;
}

function autocomplete(kind: HydraMediaKind | undefined, input: string, enabled = true) {
  useNzbhydra2Autocomplete({ kind, input, enabled }, "hydra-1");
  return lastOptions();
}

beforeEach(() => jest.clearAllMocks());

it("keys the safe config per instance and passes the abort signal", async () => {
  useNzbhydra2SafeConfig("hydra-1");
  const opts = lastOptions();
  expect(opts.queryKey).toEqual(["nzbhydra2", "hydra-1", "safeConfig"]);
  expect(opts.enabled).toBe(true);
  expect(opts.staleTime).toBe(300_000);
  expect(opts.gcTime).toBe(600_000);
  expect(opts.retry).toBe(0);
  const signal = new AbortController().signal;
  await opts.queryFn({ signal });
  expect(getSafeConfig).toHaveBeenCalledWith("hydra-1", signal);
});

it("keys autocomplete on kind and trimmed input and calls the service", async () => {
  const opts = autocomplete("tv", "  dune ");
  expect(opts.queryKey).toEqual(["nzbhydra2", "hydra-1", "autocomplete", "tv", "dune"]);
  expect(opts.enabled).toBe(true);
  expect(opts.staleTime).toBe(600_000);
  expect(opts.retry).toBe(0);
  const signal = new AbortController().signal;
  await opts.queryFn({ signal });
  expect(getAutocomplete).toHaveBeenCalledWith("tv", "dune", "hydra-1", signal);
});

it("stays idle under two characters, without a kind, or when disabled", () => {
  expect(autocomplete("movie", " d ").enabled).toBe(false);
  expect(autocomplete(undefined, "dune").enabled).toBe(false);
  expect(autocomplete("movie", "dune", false).enabled).toBe(false);
  expect(autocomplete("movie", "du").enabled).toBe(true);
});

it("never calls the service without a kind", async () => {
  const opts = autocomplete(undefined, "dune");
  await expect(opts.queryFn({ signal: new AbortController().signal })).resolves.toEqual([]);
  expect(getAutocomplete).not.toHaveBeenCalled();
});
