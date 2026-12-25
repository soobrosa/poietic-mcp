/**
 * Parser for the design content returned by `poietic extract -o -`.
 *
 * The extract document is design content, not a command result. Its
 * `format_version` is the design content contract; `parseDesign` accepts only
 * the format this server was written for. Command-result envelopes are parsed
 * separately in `result.ts`.
 *
 * The document contains object content only. Composite selection and design
 * metadata come from a separate `info --json` command.
 */

export interface TypedAttribute {
  value: unknown;
  type: string;
}

interface RawExtractObject {
  object_id?: string | number;
  version_id?: string | number;
  type?: string;
  topology?: string;
  attributes?: Record<string, TypedAttribute>;
  references?: (string | number)[];
}

interface RawExtract {
  format_version: string;
  metamodel?: string;
  objects?: RawExtractObject[];
}

/** Metadata from `info --json` that gives the extract its design context. */
export interface DesignInfo {
  compositeId: string | null;
  compositeVersionId: string | null;
  mainCompositeId: string | null;
  roots: DesignRoot[];
  undoDepth: number;
  redoDepth: number;
}

export interface DesignRoot {
  name: string;
  compositeId: string;
}

export interface NormalNode {
  id: string;
  type: string;
  name: string | null;
  attributes: Record<string, unknown>;
}

export interface NormalEdge {
  id: string;
  type: string;
  origin: string;
  target: string;
  attributes: Record<string, unknown>;
}

export interface NormalDesign {
  formatVersion: string;
  metamodel: string;
  compositeId: string | null;
  compositeVersionId: string | null;
  mainCompositeId: string | null;
  roots: DesignRoot[];
  undoDepth: number;
  redoDepth: number;
  nodes: NormalNode[];
  edges: NormalEdge[];
  unstructured: NormalNode[];
}

/**
 * Design content version understood by this parser.
 *
 * Contract note: command-result schema 1 and design content 0.3.0 are both
 * consumed by this server. The current policy is that a design-format change
 * is reviewed together with the tool's command schema, because foreign
 * consumers must not silently see a changed content shape. The tool/core
 * sources carry the corresponding reminder; update both sides when either
 * version changes.
 */
export const SUPPORTED_DESIGN_FORMAT_VERSION = "0.3.0";

function stringValue(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return null;
}

function plainAttributes(attrs: Record<string, TypedAttribute> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!attrs) return out;
  for (const [key, typed] of Object.entries(attrs)) {
    out[key] = typed?.value;
  }
  return out;
}

function nameOf(attributes: Record<string, unknown>): string | null {
  const name = attributes.name;
  return typeof name === "string" ? name : null;
}

/** Numeric-aware comparison for string object IDs. */
export function compareIds(a: string, b: string): number {
  const numericA = /^-?\d+$/.test(a) ? Number(a) : null;
  const numericB = /^-?\d+$/.test(b) ? Number(b) : null;
  if (numericA !== null && numericB !== null) return numericA - numericB;
  return a.localeCompare(b);
}

/** Normalize the `info` design_info payload. */
export function parseDesignInfo(data: Record<string, unknown>): DesignInfo {
  const rootsValue = data.roots;
  const roots: DesignRoot[] = [];
  if (rootsValue && typeof rootsValue === "object" && !Array.isArray(rootsValue)) {
    for (const [name, value] of Object.entries(rootsValue)) {
      const compositeId = stringValue(value);
      if (compositeId !== null) roots.push({ name, compositeId });
    }
    roots.sort((a, b) => a.name.localeCompare(b.name));
  }

  return {
    compositeId: stringValue(data.composite_id),
    compositeVersionId: stringValue(data.composite_version_id),
    mainCompositeId: stringValue(data.main_composite_id),
    roots,
    undoDepth: typeof data.undoable_points_count === "number" ? data.undoable_points_count : 0,
    redoDepth: typeof data.redoable_points_count === "number" ? data.redoable_points_count : 0,
  };
}

export function emptyDesignInfo(): DesignInfo {
  return {
    compositeId: null,
    compositeVersionId: null,
    mainCompositeId: null,
    roots: [],
    undoDepth: 0,
    redoDepth: 0,
  };
}

export function parseDesign(json: string, info: DesignInfo = emptyDesignInfo()): NormalDesign {
  const raw = JSON.parse(json) as RawExtract;

  if (raw.format_version !== SUPPORTED_DESIGN_FORMAT_VERSION) {
    throw new Error(
      `Unsupported design content format ${String(raw.format_version)}; ` +
        `this server supports ${SUPPORTED_DESIGN_FORMAT_VERSION}.`,
    );
  }

  const nodes: NormalNode[] = [];
  const edges: NormalEdge[] = [];
  const unstructured: NormalNode[] = [];

  for (const object of raw.objects ?? []) {
    const id = stringValue(object.object_id);
    if (id === null) continue;
    const type = object.type ?? "(unknown)";
    const attributes = plainAttributes(object.attributes);
    const topology = object.topology ?? "unstructured";

    if (topology === "edge" && object.references && object.references.length >= 2) {
      const origin = stringValue(object.references[0]);
      const target = stringValue(object.references[1]);
      if (origin !== null && target !== null) {
        edges.push({ id, type, origin, target, attributes });
        continue;
      }
    }

    if (topology === "node") {
      nodes.push({ id, type, name: nameOf(attributes), attributes });
    } else {
      unstructured.push({ id, type, name: nameOf(attributes), attributes });
    }
  }

  nodes.sort((a, b) => compareIds(a.id, b.id));
  edges.sort((a, b) => compareIds(a.id, b.id));
  unstructured.sort((a, b) => compareIds(a.id, b.id));

  return {
    formatVersion: raw.format_version,
    metamodel: raw.metamodel ?? "",
    compositeId: info.compositeId,
    compositeVersionId: info.compositeVersionId,
    mainCompositeId: info.mainCompositeId,
    roots: info.roots,
    undoDepth: info.undoDepth,
    redoDepth: info.redoDepth,
    nodes,
    edges,
    unstructured,
  };
}

/** Find the newest edge of the given type between two nodes. */
export function findEdge(
  design: NormalDesign,
  type: string,
  originId: string,
  targetId: string,
): NormalEdge | undefined {
  return design.edges
    .filter((e) => e.type === type && e.origin === originId && e.target === targetId)
    .sort((a, b) => compareIds(b.id, a.id))[0];
}

/** Resolve a node by object ID or exact name. Returns undefined if absent or ambiguous. */
export function resolveNode(design: NormalDesign, ref: string | number): NormalNode | undefined {
  const reference = String(ref);
  if (/^\d+$/.test(reference)) {
    return design.nodes.find((n) => n.id === reference);
  }
  const matches = design.nodes.filter((n) => n.name === reference);
  // Duplicate names resolve arbitrarily upstream; refuse ambiguity.
  return matches.length === 1 ? matches[0] : undefined;
}
