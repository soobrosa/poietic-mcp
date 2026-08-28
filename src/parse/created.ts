/**
 * Parsers for creation confirmations on stderr.
 *
 * Observed (Phase 0):
 * - `edit add`:  `Created node 4 in plane 2`
 * - `edit connect`: `Created edge PoieticCore.TransientObject` (broken
 *   ObjectID description; the numeric ID is NOT recoverable here - use
 *   export-based matching instead). A numeric form is matched in case a
 *   future build fixes it.
 * - `edit auto-parameters -v`:
 *     `Connected parameter account (4) to interest (10), edge: 29`
 *     `Disconnected parameter account (4) from rate (7), edge: 33`
 */

export interface CreatedNode {
  objectId: number;
  planeId: number;
}

const CREATED_NODE = /^Created node (\d+) in plane (\d+)\s*$/m;
const CREATED_EDGE = /^Created edge (\d+)\s*$/m;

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

export function parseCreatedEdge(stderr: string): number | null {
  const m = CREATED_EDGE.exec(stderr);
  return m ? Number(m[1]) : null;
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
