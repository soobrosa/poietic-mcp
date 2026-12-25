/**
 * MCP tool-layer smoke coverage for the v0.12 structured surface: metamodel
 * JSON, inspect outline, arrange, file-mode run, diagram output, extract and
 * import. Requires the built server and a poietic-tool v0.12+ binary.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { spawnServer } from "./rpc.mjs";

const execFileP = promisify(execFile);
const BIN = process.env.POIETIC_BIN ?? path.join(process.env.HOME ?? "", ".swiftpm", "bin", "poietic");
const version = await execFileP(BIN, ["--version"]).then(
  ({ stdout }) => stdout.trim(),
  () => "",
);
const skip = version === ""
  ? "poietic binary not installed"
  : /^0\.(?:[0-9]|1[01])(?:\.|$)/.test(version)
    ? "requires poietic-tool v0.12+"
    : false;

test("v0.12 tool surface: metamodel, inspect, arrange, run file, diagrams, extract/import", { skip }, async (t) => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "poietic-mcp-tools-"));
  const designPath = path.join(workspace, "design.poietic");
  const csvPath = path.join(workspace, "result.csv");
  const svgPath = path.join(workspace, "diagram.svg");
  const dotPath = path.join(workspace, "diagram.dot");
  const extractPath = path.join(workspace, "fragment.poietic");
  const server = spawnServer(workspace);
  await t.after(async () => {
    server.close();
    await fs.rm(workspace, { recursive: true, force: true });
  });
  await server.start();
  const { call, rpc } = server;

  await call("poietic_new_design", { path: designPath });
  await call("poietic_add_node", { type: "Stock", attributes: { name: "account", formula: "100" } });
  await call("poietic_add_node", { type: "Auxiliary", attributes: { name: "rate", formula: "0.02" } });
  await call("poietic_add_node", { type: "FlowRate", attributes: { name: "interest", formula: "account * rate" } });
  await call("poietic_connect", { type: "Flow", origin: "interest", target: "account" });
  await call("poietic_connect", { type: "Parameter", origin: "rate", target: "interest" });
  await call("poietic_auto_parameters", {});

  // The metamodel and features commands take no design; this also checks that
  // the runner does not append -d to them.
  const metamodel = await call("poietic_metamodel", { type: "Stock" });
  assert.equal(metamodel.kind, "object_type");
  assert.equal(metamodel.data.name, "Stock");

  const inspect = await call("poietic_inspect", { ref: "account" });
  assert.equal(inspect.kind, "objects");
  assert.ok(Array.isArray(inspect.data.sections));
  assert.equal(inspect.data.sections[0].title, "Object");

  const arranged = await call("poietic_arrange", { mode: "circle" });
  assert.equal(arranged.arranged, "circle");
  assert.equal(arranged.count, 3);

  const run = await call("poietic_run", { finalTime: 2, timeStep: 1, outputPath: csvPath });
  assert.equal(run.csvPath, csvPath);
  const csv = await fs.readFile(csvPath, "utf8");
  assert.match(csv.split("\n")[0], /time/);
  assert.ok(run.summary.some((item) => item.variable === "account"));

  const svg = await call("poietic_export_svg", { outputPath: svgPath });
  assert.equal(svg.svgPath, svgPath);
  assert.match(await fs.readFile(svgPath, "utf8"), /<svg/);

  const dot = await call("poietic_write_dot", { outputPath: dotPath, labels: ["name"] });
  assert.equal(dot.dotPath, dotPath);
  assert.match(await fs.readFile(dotPath, "utf8"), /digraph/);

  const dotResult = await rpc("tools/call", { name: "poietic_write_dot", arguments: {} });
  assert.equal(dotResult.result.isError, undefined);
  assert.match(dotResult.result.content[0].text, /digraph/);

  const extracted = await call("poietic_extract", { outputPath: extractPath });
  assert.equal(extracted.extracted, extractPath);
  assert.match(await fs.readFile(extractPath, "utf8"), /0.3.0/);

  // Import into a fresh design.
  const secondPath = path.join(workspace, "second.poietic");
  await call("poietic_new_design", { path: secondPath });
  const imported = await call("poietic_import", { file: extractPath });
  assert.ok(imported.compositeVersionId);
  const design = await call("poietic_get_design", {});
  assert.equal(design.nodes.length, 3);

  const features = await rpc("resources/read", { uri: "poietic://features" });
  assert.match(features.result.contents[0].text, /"operators"/);
});
