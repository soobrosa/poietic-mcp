/**
 * Parsers for creation confirmations on stderr.
 *
 * Observed (Phase 0):
 * - `edit add`:  `Created node 4 in plane 2`
 * - `edit connect`: poietic-tool builds up to v0.7 printed a broken ObjectID
 *   description (`Created edge PoieticCore.TransientObject`); the numeric ID
 *   was recovered from an export instead. v0.8+ (a4492c6) prints the correct
 *   ID: `Created edge 29 in plane 2`. Both forms are matched.
 * - `edit auto-parameters -v`:
 *     `Connected parameter account (4) to interest (10), edge: 29`
 *     `Disconnected parameter account (4) from rate (7), edge: 33`
 */

export interface CreatedNode {
  objectId: number;
  planeId: number;
}

const CREATED_NODE = /^Created node (\d+) in plane (\d+)\s*$/m;
// v0.8+: `Created edge 29 in plane 2`; older builds: `Created edge 29` (rare -
// most old builds printed the broken `PoieticCore.TransientObject` form).
const CREATED_EDGE = /^Created edge (\d+)(?: in plane (\d+))?\s*$/m;

const AUTO_CONNECTED =
  /^Connected parameter\s+(.+?)\s+\((\d+)\)\s+to\s+(.+?)\s+\((\d+)\),\s+edge:\s+(\d+)\s*$/gm;
const AUTO_DISCONNECTED =
  /^Disconnected parameter\s+(.+?)\s+\((\d+)\)\s+from\s+(.+?)\s+\((\d+)\),\s+edge:\s+(\d+)\s*$/gm;

export interface AutoParameterEdge {
  kind: "connected" | "disconnected";
  originName: string;
  originId: number;
  targetName: string;
  targetId: number;
  edgeId: number;
}

export function parseCreatedNode(stderr: string): CreatedNode | null {
  const m = CREATED_NODE.exec(stderr);
  if (!m) return null;
  return { objectId: Number(m[1]), planeId: Number(m[2]) };
}

export function parseCreatedEdge(stderr: string): { edgeId: number; planeId: number | null } | null {
  const m = CREATED_EDGE.exec(stderr);
  if (!m) return null;
  return { edgeId: Number(m[1]), planeId: m[2] !== undefined ? Number(m[2]) : null };
}

export function parseAutoParameters(stderr: string): AutoParameterEdge[] {
  const results: AutoParameterEdge[] = [];
  for (const m of stderr.matchAll(AUTO_CONNECTED)) {
    results.push({
      kind: "connected",
      originName: m[1],
      originId: Number(m[2]),
      targetName: m[3],
      targetId: Number(m[4]),
      edgeId: Number(m[5]),
    });
  }
  for (const m of stderr.matchAll(AUTO_DISCONNECTED)) {
    results.push({
      kind: "disconnected",
      originName: m[1],
      originId: Number(m[2]),
      targetName: m[3],
      targetId: Number(m[4]),
      edgeId: Number(m[5]),
    });
  }
  return results;
}
