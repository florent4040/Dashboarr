import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { RotateCcw } from "lucide-react-native";
import { BottomSheet, SheetTitleRow } from "@/components/ui/bottom-sheet";
import { SegmentedControl, type SegmentOption } from "@/components/ui/segmented-control";
import { FilterChip } from "@/components/ui/filter-chip";
import { TextInput } from "@/components/ui/text-input";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { lightHaptic } from "@/lib/haptics";
import { ICON } from "@/lib/constants";
import {
  EMPTY_HYDRA_FILTERS,
  type HydraClientFilters,
  type HydraSort,
  type HydraSortKey,
} from "@/lib/nzbhydra2-search-filters";

// Filter + sort sheet for the native NZBHydra2 search. Everything applies live
// (onChange on every edit) so results update behind the sheet. It never opens
// another modal: a plain BottomSheet owned by plain useState in the caller.

type NumericField = "minSizeMb" | "maxSizeMb" | "minAgeDays" | "maxAgeDays" | "minGrabs";
type Drafts = Record<NumericField, string>;
type DirectionKey = "desc" | "asc";

const NUMERIC_FIELDS: readonly NumericField[] = [
  "minSizeMb",
  "maxSizeMb",
  "minAgeDays",
  "maxAgeDays",
  "minGrabs",
];

const SORT_OPTIONS: readonly { key: HydraSortKey; label: string }[] = [
  { key: "age", label: "Age" },
  { key: "size", label: "Size" },
  { key: "title", label: "Title" },
  { key: "grabs", label: "Grabs" },
  { key: "indexer", label: "Indexer" },
  { key: "category", label: "Category" },
  { key: "details", label: "Details" },
];

const DIRECTION_OPTIONS: readonly SegmentOption<DirectionKey>[] = [
  { value: "desc", label: "Descending" },
  { value: "asc", label: "Ascending" },
];

const PASSWORD_OPTIONS: readonly SegmentOption<HydraClientFilters["password"]>[] = [
  { value: "any", label: "Any" },
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

function draftsFrom(filters: HydraClientFilters): Drafts {
  const out = {} as Drafts;
  for (const field of NUMERIC_FIELDS) {
    const v = filters[field];
    out[field] = v === undefined ? "" : String(v);
  }
  return out;
}

// Empty or invalid text clears the bound. Accepts a comma decimal separator
// (French keyboards).
function parseBound(text: string): number | undefined {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function Nzbhydra2SearchFiltersSheet({
  visible,
  onClose,
  filters,
  onChange,
  sort,
  onSortChange,
  indexerNames,
  categories,
}: {
  visible: boolean;
  onClose: () => void;
  filters: HydraClientFilters;
  onChange: (f: HydraClientFilters) => void;
  sort: HydraSort;
  onSortChange: (s: HydraSort) => void;
  indexerNames: string[];
  categories: string[];
}) {
  // Numeric inputs keep their raw text so a half-typed "1." or "2," isn't
  // rewritten under the cursor; the parsed value goes to onChange.
  const [drafts, setDrafts] = useState<Drafts>(() => draftsFrom(filters));

  // Reseed from the caller's filters each time the sheet opens.
  useEffect(() => {
    if (visible) setDrafts(draftsFrom(filters));
    // Only the open edge reseeds; live edits flow from the drafts.
  }, [visible]);

  const setText = (field: "include" | "exclude" | "group" | "poster", value: string) =>
    onChange({ ...filters, [field]: value });

  const setNumber = (field: NumericField, text: string) => {
    setDrafts((prev) => ({ ...prev, [field]: text }));
    onChange({ ...filters, [field]: parseBound(text) });
  };

  const toggleIndexer = (name: string) => {
    lightHaptic();
    const next = filters.indexers.includes(name)
      ? filters.indexers.filter((n) => n !== name)
      : [...filters.indexers, name];
    onChange({ ...filters, indexers: next });
  };

  const reset = () => {
    lightHaptic();
    setDrafts(draftsFrom(EMPTY_HYDRA_FILTERS));
    onChange(EMPTY_HYDRA_FILTERS);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      header={<SheetTitleRow title="Filter & sort" onClose={onClose} />}
      footer={
        <Button
          label="Reset"
          variant="outline"
          size="lg"
          onPress={reset}
          icon={<Icon icon={RotateCcw} size={ICON.SM} color="#d4d4d8" />}
        />
      }
    >
      <Section label="Sort by">
        <ChipRow>
          {SORT_OPTIONS.map((opt) => (
            <FilterChip
              key={opt.key}
              label={opt.label}
              selected={sort.key === opt.key}
              onPress={() => {
                if (sort.key === opt.key) return;
                lightHaptic();
                onSortChange({ ...sort, key: opt.key });
              }}
            />
          ))}
        </ChipRow>
        <SegmentedControl
          options={DIRECTION_OPTIONS}
          value={sort.descending ? "desc" : "asc"}
          onChange={(next) => {
            lightHaptic();
            onSortChange({ ...sort, descending: next === "desc" });
          }}
          className="mt-3"
        />
      </Section>

      <Section label="Title">
        <View className="gap-3">
          <TextInput
            label="Include words"
            placeholder="e.g. 1080p remux"
            value={filters.include}
            onChangeText={(t) => setText("include", t)}
          />
          <TextInput
            label="Exclude words"
            placeholder="e.g. cam ts"
            value={filters.exclude}
            onChangeText={(t) => setText("exclude", t)}
          />
        </View>
      </Section>

      <Section label="Release">
        <View className="gap-3">
          <TextInput
            label="Group"
            value={filters.group}
            onChangeText={(t) => setText("group", t)}
          />
          <TextInput
            label="Poster"
            value={filters.poster}
            onChangeText={(t) => setText("poster", t)}
          />
        </View>
      </Section>

      <Section label="Size (MB)">
        <View className="flex-row gap-3">
          <TextInput
            label="Min"
            placeholder="0"
            keyboardType="decimal-pad"
            value={drafts.minSizeMb}
            onChangeText={(t) => setNumber("minSizeMb", t)}
            containerClassName="flex-1"
          />
          <TextInput
            label="Max"
            placeholder="∞"
            keyboardType="decimal-pad"
            value={drafts.maxSizeMb}
            onChangeText={(t) => setNumber("maxSizeMb", t)}
            containerClassName="flex-1"
          />
        </View>
      </Section>

      <Section label="Age (days)">
        <View className="flex-row gap-3">
          <TextInput
            label="Min"
            placeholder="0"
            keyboardType="decimal-pad"
            value={drafts.minAgeDays}
            onChangeText={(t) => setNumber("minAgeDays", t)}
            containerClassName="flex-1"
          />
          <TextInput
            label="Max"
            placeholder="∞"
            keyboardType="decimal-pad"
            value={drafts.maxAgeDays}
            onChangeText={(t) => setNumber("maxAgeDays", t)}
            containerClassName="flex-1"
          />
        </View>
      </Section>

      <Section label="Grabs">
        <TextInput
          label="Minimum grabs"
          placeholder="0"
          keyboardType="number-pad"
          value={drafts.minGrabs}
          onChangeText={(t) => setNumber("minGrabs", t)}
        />
      </Section>

      <Section label="Password">
        <SegmentedControl
          options={PASSWORD_OPTIONS}
          value={filters.password}
          onChange={(next) => {
            lightHaptic();
            onChange({ ...filters, password: next });
          }}
        />
      </Section>

      {indexerNames.length > 0 ? (
        <Section label="Indexers">
          <ChipRow>
            <FilterChip
              label="All"
              selected={filters.indexers.length === 0}
              onPress={() => {
                if (filters.indexers.length === 0) return;
                lightHaptic();
                onChange({ ...filters, indexers: [] });
              }}
            />
            {indexerNames.map((name) => (
              <FilterChip
                key={name}
                label={name}
                selected={filters.indexers.includes(name)}
                onPress={() => toggleIndexer(name)}
              />
            ))}
          </ChipRow>
        </Section>
      ) : null}

      {categories.length > 0 ? (
        <Section label="Category">
          <ChipRow>
            <FilterChip
              label="All"
              selected={filters.category === ""}
              onPress={() => {
                if (filters.category === "") return;
                lightHaptic();
                onChange({ ...filters, category: "" });
              }}
            />
            {categories.map((cat) => (
              <FilterChip
                key={cat}
                label={cat}
                selected={filters.category === cat}
                onPress={() => {
                  if (filters.category === cat) return;
                  lightHaptic();
                  onChange({ ...filters, category: cat });
                }}
              />
            ))}
          </ChipRow>
        </Section>
      ) : null}
    </BottomSheet>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="mb-5">
      <Text className="text-zinc-500 text-xs font-bold uppercase tracking-widest mb-2">
        {label}
      </Text>
      {children}
    </View>
  );
}

function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerClassName="gap-2"
    >
      {children}
    </ScrollView>
  );
}
