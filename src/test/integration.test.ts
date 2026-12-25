/**
 * Integration test: build the README bank-account model end to end through
 * the runner layer (the same layer the MCP tools call), then simulate and
 * assert the account grows at 2% per step. Also covers structured validation
 * errors, composite selection, undo/redo and the fingerprint guard.
 *
 * Requires a poietic-tool v0.12+ binary (POIETIC_BIN or ~/.swiftpm/bin/poietic).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { PoieticRunner } from "../poietic.js";
import { FingerprintConflictError } from "../errors.js";
import { requireOkContent } from "../parse/result.js";
import { parseSimulationColumns, type SimulationContent } from "../parse/csv.js";

const haveBinary = await fs
  .access(process.env.POIETIC_BIN ?? path.join(os.homedir(), ".swiftpm", "bin", "poietic"))
  .then(() => true, () => false);

async function makeRunner(): Promise<{ runner: PoieticRunner; scratch: string }> {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "poietic-mcp-test-"));
  const runner = new PoieticRunner({ workspace: scratch });
  return { runner, scratch };
}

test("v0.12 model end to end: spaced names, timing options, RK4, undo/redo", { skip: haveBinary ? false : "poietic binary not installed" }, async () => {
  const { runner, scratch } = await makeRunner();
  const designPath = path.join(scratch, "bank.poietic");

  // Create and bind.
  requireOkContent(await runner.runJson(["new"], { design: designPath, create: true }));
  await runner.useDesign(designPath);

  // Build the README model.
  const stock = requireOkContent(
    await runner.runJson<{ object_id: string }>(
      ["edit", "add", "Stock", "name=account balance", "formula=100"],
      { design: designPath, write: true },
    ),
  );
  const aux = requireOkContent(
    await runner.runJson<{ object_id: string }>(
      ["edit", "add", "Auxiliary", "name=interest rate", "formula=0.02"],
      { design: designPath, write: true },
    ),
  );
  const flow = requireOkContent(
    await runner.runJson<{ object_id: string }>(
      ["edit", "add", "FlowRate", "name=interest flow", "formula={account balance} * {interest rate}"],
      { design: designPath, write: true },
    ),
  );

  // Flow edge from the FlowRate into the Stock.
  requireOkContent(await runner.runJson(
    ["edit", "connect", "Flow", flow.data.object_id, stock.data.object_id],
    { design: designPath, write: true },
  ));
  // Parameter edge from the Auxiliary into the FlowRate.
  requireOkContent(await runner.runJson(
    ["edit", "connect", "Parameter", aux.data.object_id, flow.data.object_id],
    { design: designPath, write: true },
  ));

  const auto = requireOkContent(
    await runner.runJson<{ added: number; removed: number }>(
      ["edit", "auto-parameters"],
      { design: designPath, write: true },
    ),
  );
  assert.ok(auto.data.added >= 1);

  const validation = await runner.runJson<{ valid: boolean }>(["validate"], { design: designPath });
  assert.equal(validation.status, "ok");
  assert.equal(requireOkContent(validation).data.valid, true);

  // Simulate through t=10 with the fixed RK4 solver.
  const run = await runner.runJson<SimulationContent>([
    "run", "--inline-result",
    "--start-time", "0",
    "--final-time", "10",
    "--time-step", "1",
    "--solver", "rk4",
    "--name-format", "display",
  ], { design: designPath });
  const parsed = parseSimulationColumns(requireOkContent(run).data.columns);
  const accountCol = parsed.columns.indexOf("account balance");
  assert.ok(accountCol >= 0);
  const last = parsed.rows[parsed.rows.length - 1][accountCol];
  assert.ok(Math.abs(last - 122.140) < 0.01, `account after 10 time units: ${last}`);

  // Undo removes the last transaction; redo restores it.
  const undo = await runner.runJson<{ action: string }>(["edit", "undo"], {
    design: designPath,
    write: true,
  });
  assert.equal(requireOkContent(undo).data.action, "undo");
  const redo = await runner.runJson<{ action: string }>(["edit", "redo"], {
    design: designPath,
    write: true,
  });
  assert.equal(requireOkContent(redo).data.action, "redo");
});

test("invalid validation is a complete error-status result with issues", { skip: haveBinary ? false : "poietic binary not installed" }, async () => {
  const { runner, scratch } = await makeRunner();
  const designPath = path.join(scratch, "broken.poietic");
  requireOkContent(await runner.runJson(["new"], { design: designPath, create: true }));
  await runner.useDesign(designPath);
  requireOkContent(await runner.runJson(
    ["edit", "add", "Stock", "name=broken", "formula=nonexistent"],
    { design: designPath, write: true },
  ));

  const validation = await runner.runJson<{ valid: boolean }>(["validate"], { design: designPath });
  assert.equal(validation.status, "error");
  assert.equal(validation.content?.kind, "validation");
  assert.equal((validation.content?.data as { valid: boolean }).valid, false);
  assert.ok(validation.issues.length > 0);
  assert.ok(validation.issues.every((issue) => issue.severity === "error" || issue.severity === "warning"));
});

test("composite selection reads and edits a non-main composite", { skip: haveBinary ? false : "poietic binary not installed" }, async () => {
  const { runner, scratch } = await makeRunner();
  const designPath = path.join(scratch, "composites.poietic");
  requireOkContent(await runner.runJson(["new"], { design: designPath, create: true }));
  await runner.useDesign(designPath);
  requireOkContent(await runner.runJson(
    ["edit", "add", "Stock", "name=main_stock", "formula=1"],
    { design: designPath, write: true },
  ));

  const created = requireOkContent(
    await runner.runJson<{ composite_id: string; version_id: string }>(
      ["edit", "create-composite"],
      { design: designPath, write: true },
    ),
  );
  requireOkContent(await runner.runJson(
    ["edit", "add", "Auxiliary", "name=second", "formula=1", "--composite", created.data.composite_id],
    { design: designPath, write: true },
  ));

  const listed = await runner.runJson<{ nodes: { name?: string }[]; edges: unknown[] }>(
    ["list", "objects", "--composite", created.data.composite_id],
    { design: designPath },
  );
  const objects = requireOkContent(listed).data;
  assert.deepEqual(objects.nodes.map((node) => node.name), ["second"]);

  const validation = await runner.runJson<{ valid: boolean }>(
    ["validate", "--composite", created.data.composite_id],
    { design: designPath },
  );
  assert.equal(validation.status, "ok");
  assert.equal(requireOkContent(validation).data.valid, true);
});

test("fingerprint guard refuses writes after external modification", { skip: haveBinary ? false : "poietic binary not installed" }, async () => {
  const { runner, scratch } = await makeRunner();
  const designPath = path.join(scratch, "guard.poietic");
  requireOkContent(await runner.runJson(["new"], { design: designPath, create: true }));
  await runner.useDesign(designPath);

  // External change (as if the playground saved the file): a valid design,
  // not produced by this session.
  const otherPath = path.join(scratch, "other.poietic");
  requireOkContent(await runner.runJson(["new"], { design: otherPath, create: true }));
  requireOkContent(await runner.runJson(
    ["edit", "add", "Stock", "name=external", "formula=1"],
    { design: otherPath, write: true },
  ));
  await fs.copyFile(otherPath, designPath);

  await assert.rejects(
    () => runner.runJson(
      ["edit", "add", "Stock", "name=x", "formula=0"],
      { design: designPath, write: true },
    ),
    FingerprintConflictError,
  );

  // Re-binding refreshes the baseline and unblocks writes.
  await runner.useDesign(designPath);
  requireOkContent(await runner.runJson(
    ["edit", "add", "Stock", "name=x", "formula=0"],
    { design: designPath, write: true },
  ));
});

test("path allowlist rejects designs outside the workspace", async () => {
  const { runner } = await makeRunner();
  await assert.rejects(
    () => runner.useDesign("/etc/hosts"),
    (err: Error) => /outside the allowed workspace/.test(err.message),
  );
});
