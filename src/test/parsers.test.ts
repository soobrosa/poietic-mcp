/**
 * Parser unit tests for the structured command result, design content 0.3.0
 * and simulation output.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseEnvelope, requireOkContent } from "../parse/result.js";
import { normalizeIssues } from "../parse/issues.js";
import { parseDesign, parseDesignInfo, findEdge, resolveNode } from "../parse/design.js";
import { parseRunCsv, parseSimulationColumns, sampleRows } from "../parse/csv.js";
import { parseVersionOutput } from "../poietic.js";
import { PoieticCommandError } from "../errors.js";

const EXTRACT = JSON.stringify({
  format_version: "0.3.0",
  metamodel: "StockFlow",
  objects: [
    {
      object_id: 4,
      version_id: 3,
      type: "Stock",
      topology: "node",
      attributes: {
        name: { type: "string", value: "account" },
        formula: { type: "string", value: "100" },
        position: { type: "point", value: [0, 0] },
      },
    },
    {
      object_id: 7,
      version_id: 6,
      type: "FlowRate",
      topology: "node",
      attributes: {
        name: { type: "string", value: "growth" },
        formula: { type: "string", value: "10" },
      },
    },
    {
      object_id: 10,
      version_id: 9,
      type: "Flow",
      topology: "edge",
      references: [7, 4],
      attributes: {},
    },
  ],
});

test("parseEnvelope accepts an ok result and requireOkContent returns its content", () => {
  const envelope = parseEnvelope(
    JSON.stringify({
      schema_version: 1,
      status: "ok",
      content: { kind: "edit_result", data: { object_id: "6", composite_version_id: "4" } },
      issues: [],
    }),
  );
  assert.equal(envelope.status, "ok");
  assert.deepEqual(requireOkContent(envelope).data, { object_id: "6", composite_version_id: "4" });
});

test("parseEnvelope keeps a validation result with content under status error", () => {
  const envelope = parseEnvelope(
    JSON.stringify({
      schema_version: 1,
      status: "error",
      content: { kind: "validation", data: { valid: false } },
      issues: [{
        identifier: "unknown_parameter",
        severity: "error",
        message: "Variable 'rate' is unknown or not connected",
        object: { id: "14", type: "FlowRate", name: "growth" },
        hints: ["Connect the parameter node 'rate'"],
        related_object_ids: [],
      }],
    }),
  );
  assert.equal(envelope.status, "error");
  assert.equal(envelope.content?.kind, "validation");
  assert.equal(envelope.issues.length, 1);
});

test("requireOkContent turns a command error into PoieticCommandError", () => {
  const envelope = parseEnvelope(JSON.stringify({
    schema_version: 1,
    status: "error",
    issues: [{
      identifier: "object_type.missing_trait_attribute",
      severity: "error",
      message: "Missing attribute 'name' required by trait 'Name'",
      object: { id: "6", type: "Stock" },
      hints: ["Consult the metamodel"],
      related_object_ids: [],
    }],
    error: {
      code: "metamodel_issues",
      message: "Design does not conform to the metamodel",
      hints: ["Review the design issues and correct the design."],
    },
  }));
  assert.throws(
    () => requireOkContent(envelope),
    (err: unknown) =>
      err instanceof PoieticCommandError &&
      err.cliError?.code === "metamodel_issues" &&
      err.issues.length === 1,
  );
});

test("parseEnvelope rejects non-JSON and unknown schema versions", () => {
  assert.throws(() => parseEnvelope("Error: Unknown option '--json'"), /did not return a structured JSON result/);
  assert.throws(
    () => parseEnvelope(JSON.stringify({ schema_version: 2, status: "ok", issues: [] })),
    /Unsupported poietic command-result schema version 2/,
  );
});

test("normalizeIssues maps the CLI issue shape to camelCase and keeps object references", () => {
  const issues = normalizeIssues([{
    identifier: "unknown_parameter",
    severity: "warning",
    message: "Variable 'x' is unknown",
    object: { id: "4", type: "FlowRate", name: "growth" },
    hints: ["wire it"],
    related_object_ids: ["7"],
  }]);
  assert.deepEqual(issues, [{
    identifier: "unknown_parameter",
    severity: "warning",
    message: "Variable 'x' is unknown",
    object: { id: "4", type: "FlowRate", name: "growth" },
    hints: ["wire it"],
    relatedObjectIds: ["7"],
  }]);
});

test("parseDesign normalizes extract content and design metadata", () => {
  const info = parseDesignInfo({
    composite_id: "2",
    composite_version_id: "12",
    main_composite_id: "2",
    roots: { main: "2" },
    undoable_points_count: 3,
    redoable_points_count: 1,
  });
  const design = parseDesign(EXTRACT, info);
  assert.equal(design.formatVersion, "0.3.0");
  assert.equal(design.metamodel, "StockFlow");
  assert.equal(design.compositeId, "2");
  assert.equal(design.compositeVersionId, "12");
  assert.deepEqual(design.roots, [{ name: "main", compositeId: "2" }]);
  assert.equal(design.undoDepth, 3);
  assert.equal(design.redoDepth, 1);
  assert.deepEqual(design.nodes.map((node) => `${node.id}:${node.name}`), ["4:account", "7:growth"]);
  assert.equal(design.edges.length, 1);
  assert.deepEqual([design.edges[0].origin, design.edges[0].target], ["7", "4"]);
  assert.deepEqual(design.nodes[0].attributes.position, [0, 0]);
});

test("parseDesign refuses an unsupported design content format", () => {
  assert.throws(
    () => parseDesign(JSON.stringify({ format_version: "0.4.0", objects: [] })),
    /Unsupported design content format 0.4.0/,
  );
});

test("resolveNode prefers IDs and refuses ambiguous names", () => {
  const design = parseDesign(EXTRACT);
  assert.equal(resolveNode(design, "7")?.name, "growth");
  assert.equal(resolveNode(design, "account")?.id, "4");
  assert.equal(resolveNode(design, "nope"), undefined);
});

test("findEdge returns the newest matching edge", () => {
  const design = parseDesign(EXTRACT);
  assert.equal(findEdge(design, "Flow", "7", "4")?.id, "10");
  assert.equal(findEdge(design, "Parameter", "7", "4"), undefined);
});

test("parseSimulationColumns summarizes inline structured columns", () => {
  const parsed = parseSimulationColumns([
    { name: "time", type: "double", values: [0, 1] },
    { name: "account", type: "double", values: [100, 110] },
  ]);
  assert.deepEqual(parsed.columns, ["time", "account"]);
  assert.deepEqual(parsed.rows, [[0, 100], [1, 110]]);
  assert.deepEqual(parsed.summary, [{
    variable: "account",
    initial: 100,
    final: 110,
    min: 100,
    max: 110,
  }]);
});

test("parseRunCsv summarizes CSV output", () => {
  const csv = "time,rate,account,interest\n0.0,0.02,100,2.0\n1.0,0.02,102,2.04\n";
  const run = parseRunCsv(csv);
  assert.deepEqual(run.columns, ["time", "rate", "account", "interest"]);
  const account = run.summary.find((item) => item.variable === "account");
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

test("parseVersionOutput reads release version lines and ignores usage errors", () => {
  assert.equal(parseVersionOutput("0.12.0\n"), "0.12.0");
  assert.equal(parseVersionOutput("0.8.1\n"), "0.8.1");
  assert.equal(parseVersionOutput("0.9\n"), "0.9");
  assert.equal(
    parseVersionOutput("Error: Unknown option '--version'\nUsage: poietic <subcommand>\n"),
    null,
  );
});
