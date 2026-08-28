/**
 * Parsers for `poietic export -o -` JSON output.
 *
 * Export is the single read path: never parse `list` or `show`.
 * The export JSON contains every snapshot ever created (each edit derives a
 * new plane), so normalization keeps only the snapshots referenced by the
 * current plane (from `system_references`), then splits nodes / edges /
 * unstructured by topology.
 */

export interface TypedAttribute {
  value: unknown;
  type: string;
}

interface RawSnapshot {
  object_id: number;
  snapshot_id: number;
  type: string;
  topology: string;
  attributes: Record<string, TypedAttribute>;
  references?: number[];
}

interface RawPlane {
  id: number;
  snapshots: number[];
  name?: string;
}

interface RawDesign {
  format_version: string;
  metamodel: string;
  snapshots: RawSnapshot[];
  planes?: RawPlane[];
  system_references?: { type: string; id: number; name: string }[];
  system_lists?: { name: string; item_type: string; ids: number[] }[];
}

export interface NormalNode {
  id: number;
  type: string;
  name: string | null;
  attributes: Record<string, unknown>;
}

export interface NormalEdge {
  id: number;
  type: string;
  origin: number;
  target: number;
  attributes: Record<string, unknown>;
}

export interface NormalDesign {
  formatVersion: string;
  metamodel: string;
  planeId: number | null;
  undoDepth: number;
  redoDepth: number;
  nodes: NormalNode[];
  edges: NormalEdge[];
  unstructured: NormalNode[];
}

function plainAttributes(attrs: Record<string, TypedAttribute> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!attrs) return out;
  for (const [key, typed] of Object.entries(attrs)) {
    out[key] = typed?.value;
  }
  return out;
}

export function parseDesign(json: string): NormalDesign {
  const raw = JSON.parse(json) as RawDesign;

  // Current plane: the `current_plane` system reference.
  const currentRef = raw.system_references?.find((r) => r.type === "plane" && r.name === "current_plane");
  const planeId = currentRef?.id ?? null;
  const plane = raw.planes?.find((p) => p.id === planeId);
  const currentSnapshotIds = new Set(plane?.snapshots ?? []);

  // Fall back: if we cannot determine the current plane, keep the latest
  // snapshot per object (highest snapshot_id).
  const kept: RawSnapshot[] = [];
  if (currentSnapshotIds.size > 0) {
    for (const snap of raw.snapshots) {
      if (currentSnapshotIds.has(snap.snapshot_id)) kept.push(snap);
    }
  } else {
    const latest = new Map<number, RawSnapshot>();
    for (const snap of raw.snapshots) {
      const prev = latest.get(snap.object_id);
      if (!prev || prev.snapshot_id < snap.snapshot_id) latest.set(snap.object_id, snap);
    }
    kept.push(...latest.values());
  }

  const nodes: NormalNode[] = [];
  const edges: NormalEdge[] = [];
  const unstructured: NormalNode[] = [];

  for (const snap of kept) {
    if (snap.topology === "node") {
      nodes.push({
        id: snap.object_id,
        type: snap.type,
        name: (snap.attributes["name"]?.value as string) ?? null,
        attributes: plainAttributes(snap.attributes),
      });
    } else if (snap.topology === "edge" && snap.references && snap.references.length >= 2) {
      edges.push({
        id: snap.object_id,
        type: snap.type,
        origin: snap.references[0],
        target: snap.references[1],
        attributes: plainAttributes(snap.attributes),
      });
    } else {
      unstructured.push({
        id: snap.object_id,
        type: snap.type,
        name: (snap.attributes["name"]?.value as string) ?? null,
        attributes: plainAttributes(snap.attributes),
      });
    }
  }

  nodes.sort((a, b) => a.id - b.id);
  edges.sort((a, b) => a.id - b.id);

  const undo = raw.system_lists?.find((l) => l.name === "undo")?.ids ?? [];
  const redo = raw.system_lists?.find((l) => l.name === "redo")?.ids ?? [];

  return {
    formatVersion: raw.format_version,
    metamodel: raw.metamodel,
    planeId,
    undoDepth: undo.length,
    redoDepth: redo.length,
    nodes,
    edges,
    unstructured,
  };
}

/** Find the newest edge of the given type between two nodes. */
export function findEdge(
  design: NormalDesign,
  type: string,
  originId: number,
  targetId: number,
): NormalEdge | undefined {
  return design.edges
    .filter((e) => e.type === type && e.origin === originId && e.target === targetId)
    .sort((a, b) => b.id - a.id)[0];
}

/** Resolve a node by numeric ID or exact unique name. Returns undefined if not found or ambiguous. */
export function resolveNode(
  design: NormalDesign,
  ref: string | number,
): NormalNode | undefined {
  if (typeof ref === "number" || /^\d+$/.test(String(ref))) {
    const id = Number(ref);
    return design.nodes.find((n) => n.id === id);
  }
  const name = String(ref);
  const matches = design.nodes.filter((n) => n.name === name);
  // Duplicate names resolve arbitrarily upstream; refuse ambiguity.
  return matches.length === 1 ? matches[0] : undefined;
}
