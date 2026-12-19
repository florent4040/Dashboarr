// Read-only NZBHydra2 internal-API queries behind the native search: the safe
// config (categories, indexers, quick filters) and the movie/TV autocomplete.
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useInstanceTarget } from "@/hooks/use-instance-target";
import { getAutocomplete, getSafeConfig } from "@/services/nzbhydra2-internal-api";
import type { HydraSafeConfig } from "@/lib/nzbhydra2-safe-config";
import type { HydraMediaKind, HydraMediaSuggestion } from "@/lib/nzbhydra2-media";

// getSafeConfig never throws: null means "no config available", and the screen
// falls back to its static category list. No retry, it already tries two
// endpoints.
export function useNzbhydra2SafeConfig(
  instanceId?: string,
): UseQueryResult<HydraSafeConfig | null> {
  const { instanceId: id, enabled } = useInstanceTarget("nzbhydra2", instanceId);
  return useQuery({
    queryKey: ["nzbhydra2", id, "safeConfig"],
    queryFn: ({ signal }) => getSafeConfig(id ?? undefined, signal),
    enabled: enabled && !!id,
    staleTime: 300_000,
    gcTime: 600_000,
    retry: 0,
  });
}

// `input` is debounced by the caller. An error here means "autocomplete
// unavailable": the caller then falls back to a plain text search.
export function useNzbhydra2Autocomplete(
  args: { kind: HydraMediaKind | undefined; input: string; enabled: boolean },
  instanceId?: string,
): UseQueryResult<HydraMediaSuggestion[]> {
  const { instanceId: id, enabled } = useInstanceTarget("nzbhydra2", instanceId);
  const { kind } = args;
  const input = args.input.trim();
  return useQuery({
    queryKey: ["nzbhydra2", id, "autocomplete", kind, input],
    queryFn: ({ signal }) =>
      kind ? getAutocomplete(kind, input, id ?? undefined, signal) : Promise.resolve([]),
    enabled: enabled && !!id && args.enabled && !!kind && input.length >= 2,
    staleTime: 600_000,
    retry: 0,
  });
}
