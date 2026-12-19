import { create } from "zustand";
import { getJSON, setJSON } from "@/store/storage";
import {
  DEFAULT_HYDRA_DISPLAY_OPTIONS,
  parseDisplayOptions,
  type HydraDisplayOptions,
} from "@/lib/nzbhydra2-display-options";
import {
  parseRecentSearches,
  pushRecentSearch,
  type HydraRecentSearch,
  type HydraRecentSearchInput,
} from "@/lib/nzbhydra2-recent-searches";

const DISPLAY_KEY = "ui.nzbhydra2.display";
const RECENTS_KEY = "ui.nzbhydra2.recents";

// NZBHydra2 search screen preferences: result display options and the list of
// recent searches. Persisted; not keyed per instance. hydrate() reads from the
// storage cache (populated at startup) and is safe to call repeatedly.
interface Nzbhydra2SearchStore {
  display: HydraDisplayOptions;
  recents: HydraRecentSearch[];
  hydrate: () => void;
  setDisplay: (patch: Partial<HydraDisplayOptions>) => void;
  resetDisplay: () => void;
  addRecent: (input: HydraRecentSearchInput, nowMs?: number) => void;
  clearRecents: () => void;
}

export const useNzbhydra2SearchStore = create<Nzbhydra2SearchStore>(
  (set, get) => ({
    display: { ...DEFAULT_HYDRA_DISPLAY_OPTIONS },
    recents: [],

    hydrate: () => {
      set({
        display: parseDisplayOptions(getJSON<unknown>(DISPLAY_KEY)),
        recents: parseRecentSearches(getJSON<unknown>(RECENTS_KEY)),
      });
    },

    setDisplay: (patch) => {
      const display = { ...get().display, ...patch };
      set({ display });
      setJSON(DISPLAY_KEY, display);
    },

    resetDisplay: () => {
      const display = { ...DEFAULT_HYDRA_DISPLAY_OPTIONS };
      set({ display });
      setJSON(DISPLAY_KEY, display);
    },

    addRecent: (input, nowMs = Date.now()) => {
      const recents = pushRecentSearch(get().recents, input, nowMs);
      set({ recents });
      setJSON(RECENTS_KEY, recents);
    },

    clearRecents: () => {
      set({ recents: [] });
      setJSON(RECENTS_KEY, []);
    },
  }),
);
