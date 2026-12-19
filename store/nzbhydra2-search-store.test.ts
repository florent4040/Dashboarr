// Storage is replaced by an in-memory map so the store can be exercised
// without the native AsyncStorage / SecureStore modules.
jest.mock("@/store/storage", () => {
  const mem = new Map<string, unknown>();
  return {
    getJSON: jest.fn((key: string) => mem.get(key)),
    setJSON: jest.fn((key: string, value: unknown) => {
      mem.set(key, value);
    }),
    __mem: mem,
  };
});

import { useNzbhydra2SearchStore } from "./nzbhydra2-search-store";
import * as storage from "@/store/storage";
import { DEFAULT_HYDRA_DISPLAY_OPTIONS } from "@/lib/nzbhydra2-display-options";
import {
  MAX_RECENT_SEARCHES,
  type HydraRecentSearchInput,
} from "@/lib/nzbhydra2-recent-searches";

const DISPLAY_KEY = "ui.nzbhydra2.display";
const RECENTS_KEY = "ui.nzbhydra2.recents";

const mem = (storage as unknown as { __mem: Map<string, unknown> }).__mem;
const setJSONMock = storage.setJSON as jest.Mock;

function input(text: string): HydraRecentSearchInput {
  return { text, mode: "all", indexers: [] };
}

beforeEach(() => {
  mem.clear();
  setJSONMock.mockClear();
  useNzbhydra2SearchStore.setState({
    display: { ...DEFAULT_HYDRA_DISPLAY_OPTIONS },
    recents: [],
  });
});

describe("nzbhydra2 search store", () => {
  it("hydrates both keys and falls back to defaults", () => {
    mem.set(DISPLAY_KEY, { compactRows: true, groupTitles: "yes" });
    useNzbhydra2SearchStore.getState().hydrate();
    const { display, recents } = useNzbhydra2SearchStore.getState();
    expect(display).toEqual({
      ...DEFAULT_HYDRA_DISPLAY_OPTIONS,
      compactRows: true,
    });
    expect(recents).toEqual([]);
  });

  it("hydrate is idempotent", () => {
    mem.set(DISPLAY_KEY, { compactRows: true });
    useNzbhydra2SearchStore.getState().addRecent(input("dune"), 1000);
    useNzbhydra2SearchStore.getState().hydrate();
    const first = useNzbhydra2SearchStore.getState();
    useNzbhydra2SearchStore.getState().hydrate();
    const second = useNzbhydra2SearchStore.getState();
    expect(second.display).toEqual(first.display);
    expect(second.recents).toEqual(first.recents);
    expect(second.recents).toHaveLength(1);
  });

  it("setDisplay merges the patch and persists", () => {
    useNzbhydra2SearchStore.getState().setDisplay({ expandGroups: true });
    const expected = { ...DEFAULT_HYDRA_DISPLAY_OPTIONS, expandGroups: true };
    expect(useNzbhydra2SearchStore.getState().display).toEqual(expected);
    expect(setJSONMock).toHaveBeenCalledWith(DISPLAY_KEY, expected);
  });

  it("resetDisplay restores and persists the defaults", () => {
    useNzbhydra2SearchStore.getState().setDisplay({ compactRows: true });
    useNzbhydra2SearchStore.getState().resetDisplay();
    expect(useNzbhydra2SearchStore.getState().display).toEqual(
      DEFAULT_HYDRA_DISPLAY_OPTIONS,
    );
    expect(mem.get(DISPLAY_KEY)).toEqual(DEFAULT_HYDRA_DISPLAY_OPTIONS);
  });

  it("addRecent dedupes, puts the newest first and persists", () => {
    const store = useNzbhydra2SearchStore.getState();
    store.addRecent(input("dune"), 1000);
    store.addRecent(input("alien"), 2000);
    useNzbhydra2SearchStore.getState().addRecent(input("Dune "), 3000);
    const { recents } = useNzbhydra2SearchStore.getState();
    expect(recents).toHaveLength(2);
    expect(recents[0].savedAt).toBe(3000);
    expect(recents[1].text).toBe("alien");
    expect(mem.get(RECENTS_KEY)).toEqual(recents);
  });

  it("addRecent caps the list", () => {
    for (let i = 0; i < MAX_RECENT_SEARCHES + 5; i++) {
      useNzbhydra2SearchStore.getState().addRecent(input(`q${i}`), i);
    }
    const { recents } = useNzbhydra2SearchStore.getState();
    expect(recents).toHaveLength(MAX_RECENT_SEARCHES);
    expect(recents[0].text).toBe(`q${MAX_RECENT_SEARCHES + 4}`);
  });

  it("clearRecents empties the list and writes []", () => {
    useNzbhydra2SearchStore.getState().addRecent(input("dune"), 1000);
    useNzbhydra2SearchStore.getState().clearRecents();
    expect(useNzbhydra2SearchStore.getState().recents).toEqual([]);
    expect(setJSONMock).toHaveBeenLastCalledWith(RECENTS_KEY, []);
  });
});
