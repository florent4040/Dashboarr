import { hydraHolder } from "@/lib/nzbhydra2-normalize";
import type { Nzbhydra2Caps } from "@/lib/types";

/**
 * One newznab category from `t=caps` (`<category id name>` with its
 * `<subcat id name>` children), flattened out of the untyped JSON.
 */
export interface HydraCategoryNode {
  id: string;
  name: string;
  children: HydraCategoryNode[];
}

type AttrBag = { "@attributes"?: unknown; attributes?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A one-element XML list can be collapsed to a bare object by the JSON
 * serializer, so accept either an array or a single object.
 */
function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return isRecord(value) ? [value] : [];
}

function readId(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim().length > 0) return value.trim();
  return undefined;
}

function readName(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

/** id + name of one node, under either attribute spelling; undefined if unusable. */
function readNode(raw: unknown): { id: string; name: string } | undefined {
  if (!isRecord(raw)) return undefined;
  const attrs = hydraHolder<unknown>(raw as AttrBag);
  if (!isRecord(attrs)) return undefined;
  const id = readId(attrs.id);
  const name = readName(attrs.name);
  if (id === undefined || name === undefined) return undefined;
  return { id, name };
}

/** The category tree from a caps response; nodes without an id or name are dropped. */
export function parseHydraCategories(
  caps: Nzbhydra2Caps | undefined,
): HydraCategoryNode[] {
  const out: HydraCategoryNode[] = [];
  for (const rawCat of asList(caps?.categories?.category)) {
    const cat = readNode(rawCat);
    if (!cat) continue;
    const children: HydraCategoryNode[] = [];
    const rawSubs = isRecord(rawCat) ? rawCat.subcat : undefined;
    for (const rawSub of asList(rawSubs)) {
      const sub = readNode(rawSub);
      if (sub) children.push({ ...sub, children: [] });
    }
    out.push({ ...cat, children });
  }
  return out;
}

/** The node's id followed by every descendant id, for a `cat=` parameter. */
export function flattenCategoryIds(node: HydraCategoryNode): string[] {
  const ids = [node.id];
  for (const child of node.children) ids.push(...flattenCategoryIds(child));
  return ids;
}
