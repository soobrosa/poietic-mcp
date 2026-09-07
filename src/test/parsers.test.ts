/**
 * Parser unit tests against Phase 0 fixtures (recorded real CLI output).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { parseDesign, findEdge, resolveNode } from "../parse/design.js";
import { parseIssues } from "../parse/issues.js";
import { parseCreatedNode, parseCreatedEdge, parseAutoParameters } from "../parse/created.js";
import { parseRunCsv, sampleRows } from "../parse/csv.js";
import { parseVersionOutput } from "../poietic.js";

// Compiled tests live in dist/test/, so the repo root is two levels up.
const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../fixtures/raw");

function fixture(name: string): string {
  return readFileSync(path.join(FIXTURES, name), "utf8");
}

test("parseCreatedNode matches the real 'Created node' stderr", () => {
  const created = parseCreatedNode(fixture("04-add-stock.err"));
  assert.deepEqual(created, { objectId: 4, planeId: 2 });
});

test("parseCreatedNode returns null when no creation was reported", () => {
  assert.equal(parseCreatedNode(fixture("17-undo.err")), null);
});

test("parseVersionOutput reads release version lines and ignores usage errors", () => {
  assert.equal(parseVersionOutput("0.8\n"), "0.8");
  assert.equal(parseVersionOutput("0.8.1\n"), "0.8.1");
  assert.equal(parseVersionOutput("0.9\n"), "0.9");
  // Pre-v0.8: usage error on stderr, no digit-only line.
  assert.equal(parseVersionOutput("Error: Unknown option '--version'\nUsage: poietic <subcommand>\n"), null);
});

test("parseCreatedEdge matches the v0.8 'id in plane' form, bare IDs, and rejects the broken description", () => {
  assert.deepEqual(parseCreatedEdge("Created edge 42 in plane 2"), { edgeId: 42, planeId: 2 });
  assert.deepEqual(parseCreatedEdge("Created edge 42"), { edgeId: 42, planeId: null });
  // Pre-v0.8 builds printed the ObjectID type name instead of the numeric ID.
  assert.equal(parseCreatedEdge("Created edge PoieticCore.TransientObject"), null);
});

test("parseAutoParameters matches connected and disconnected edges", () => {
  const edges = parseAutoParameters(fixture("30-auto-params.err"));
  assert.equal(edges.length, 1);
  assert.deepEqual(edges[0], {
    kind: "connected",
    originName: "account",
    originId: 4,
    targetName: "interest",
    targetId: 10,
    edgeId: 29,
  });
  const removed = parseAutoParameters("Disconnected parameter account (4) from rate (7), edge: 33\nAdded 0 edges and removed 1 edges.");
  assert.equal(removed.length, 1);
  assert.deepEqual(removed[0], {
    kind: "disconnected",
    originName: "account",
    originId: 4,
    targetName: "rate",
    targetId: 7,
    edgeId: 33,
  });
});

test("parseIssues parses the real validate failure output", () => {
  const result = parseIssues(fixture("23-validate-broken.err"));
  assert.equal(result.ok, false);
  assert.equal(result.summary, "Simulation planning failed: 1 objects with errors");
  assert.equal(result.issues.length, 2);
  assert.deepEqual(result.issues[0], {
    objectId: 22,
    typeName: "Stock",
    name: "broken",
    severity: "error",
    message: "Parameter 'nonexistent' is unknown or not connected",
  });
  assert.equal(result.issues[1].message, "Formula error: Unknown variable 'nonexistent'");
});

test("parseIssues accepts the real validate success output", () => {
  const result = parseIssues(fixture("13-validate.err"));
  assert.equal(result.ok, true);
  assert.equal(result.issues.length, 0);
});

test("parseDesign normalizes the real export JSON to the current plane", () => {
  const design = parseDesign(fixture("12-export.out"));
  assert.equal(design.metamodel, "StockFlow");
  // The export fixture contains one plane's worth of objects only.
  assert.equal(design.nodes.length, 3);
  assert.equal(design.edges.length, 3);
  assert.deepEqual(
    design.nodes.map((n) => `${n.id}:${n.name}`),
    ["4:account", "7:rate", "10:interest"],
  );
  const flow = design.edges.find((e) => e.type === "Flow");
  assert.ok(flow);
  assert.deepEqual([flow.origin, flow.target], [10, 4]);
});

test("parseDesign keeps only current-plane snapshots (multi-history export)", () => {
  const design = parseDesign(
    JSON.stringify({
      format_version: "0.2.0",
      metamodel: "StockFlow",
      snapshots: [
        { object_id: 4, snapshot_id: 3, type: "Stock", topology: "node", attributes: { name: { value: "old", type: "string" } } },
        { object_id: 4, snapshot_id: 24, type: "Stock", topology: "node", attributes: { name: { value: "new", type: "string" } } },
      ],
      planes: [{ id: 27, snapshots: [24] }],
      system_references: [{ type: "plane", id: 27, name: "current_plane" }],
    }),
  );
  assert.equal(design.nodes.length, 1);
  assert.equal(design.nodes[0].name, "new");
});

test("resolveNode prefers IDs and refuses ambiguous names", () => {
  const design = parseDesign(fixture("12-export.out"));
  assert.equal(resolveNode(design, 7)?.name, "rate");
  assert.equal(resolveNode(design, "rate")?.id, 7);
  assert.equal(resolveNode(design, "nope"), undefined);
  assert.equal(resolveNode(design, "account")?.id, 4);
});

test("findEdge returns the newest matching edge", () => {
  const design = parseDesign(
    JSON.stringify({
      format_version: "0.2.0",
      metamodel: "StockFlow",
      snapshots: [
        { object_id: 13, snapshot_id: 12, type: "Flow", topology: "edge", attributes: {}, references: [10, 4] },
        { object_id: 29, snapshot_id: 28, type: "Flow", topology: "edge", attributes: {}, references: [10, 4] },
      ],
    }),
  );
  assert.equal(findEdge(design, "Flow", 10, 4)?.id, 29);
  assert.equal(findEdge(design, "Parameter", 10, 4), undefined);
});

test("parseRunCsv summarizes the real simulation output", () => {
  const csv = fixture("15-run.out");
  const run = parseRunCsv(csv);
  assert.equal(run.rows.length, 11); // steps 0..10 (CLI default --steps 10)
  assert.equal(run.columns[0], "simulation_step");
  const account = run.summary.find((s) => s.variable === "account");
  assert.ok(account);
  assert.equal(account.initial, 100);
  // 2% growth over 10 steps: 100 * 1.02^10 ~= 121.899.
  const accountCol = run.columns.indexOf("account");
  const last = run.rows[run.rows.length - 1][accountCol];
  assert.ok(Math.abs(account.final - 121.899) < 0.01, `final: ${account.final}`);
  assert.equal(account.final, last);
  assert.ok(account.max >= account.final);
  assert.ok(account.min <= account.initial);
});

test("parseRunCsv summarizes the v0.8 default output (no bookkeeping columns)", () => {
  const csv = "time,rate,account,interest\n0.0,0.02,100,2.0\n1.0,0.02,102,2.04\n";
  const run = parseRunCsv(csv);
  assert.deepEqual(run.columns, ["time", "rate", "account", "interest"]);
  const names = run.summary.map((s) => s.variable);
  assert.deepEqual(names, ["rate", "account", "interest"]);
  const account = run.summary.find((s) => s.variable === "account");
  assert.ok(account);
  assert.equal(account.initial, 100);
  assert.equal(account.final, 102);
});

test("sampleRows caps length and always includes first and last", () => {
  const rows = Array.from({ length: 100 }, (_, i) => [i]);
  const picked = sampleRows(rows, 10);
  assert.equal(picked.length, 10);
  assert.equal(picked[0][0], 0);
  assert.equal(picked[9][0], 99);
});
