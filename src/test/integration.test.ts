/**
 * Integration test: build the README bank-account model end to end through
 * the runner layer (the same layer the MCP tools call), then simulate and
 * assert the account grows at 2% per step. Also covers undo/redo and the
 * fingerprint guard.
 *
 * Requires the `poietic` binary (POIETIC_BIN or ~/.swiftpm/bin/poietic).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { PoieticRunner } from "../poietic.js";
import { FingerprintConflictError } from "../errors.js";

const haveBinary = await fs
  .access(process.env.POIETIC_BIN ?? path.join(os.homedir(), ".swiftpm", "bin", "poietic"))
  .then(() => true, () => false);

async function makeRunner(): Promise<{ runner: PoieticRunner; scratch: string }> {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "poietic-mcp-test-"));
  const runner = new PoieticRunner({ workspace: scratch });
  return { runner, scratch };
}

test("v0.9 model end to end: spaced names, timing options, and RK4", { skip: haveBinary ? false : "poietic binary not installed" }, async () => {
  const { runner, scratch } = await makeRunner();
  const designPath = path.join(scratch, "bank.poietic");

  // Create and bind.
  await runner.run(["new"], { design: designPath, create: true });
  await runner.useDesign(designPath);

  // Build the README model.
  const stock = await runner.run(["edit", "add", "Stock", "name=account balance", "formula=100"], { design: designPath, write: true });
  assert.equal(stock.code, 0);
  const aux = await runner.run(["edit", "add", "Auxiliary", "name=interest rate", "formula=0.02"], { design: designPath, write: true });
  assert.equal(aux.code, 0);
  const flow = await runner.run(["edit", "add", "FlowRate", "name=interest flow", "formula={account balance} * {interest rate}"], { design: designPath, write: true });
  assert.equal(flow.code, 0);

  const stockId = /Created node (\d+)/.exec(stock.stderr)![1];
  const auxId = /Created node (\d+)/.exec(aux.stderr)![1];
  const flowId = /Created node (\d+)/.exec(flow.stderr)![1];

  // Flow edge from the FlowRate into the Stock.
  const flowEdge = await runner.run(["edit", "connect", "Flow", flowId, stockId], { design: designPath, write: true });
  assert.equal(flowEdge.code, 0);
  // Parameter edge from the Auxiliary into the FlowRate.
  const paramEdge = await runner.run(["edit", "connect", "Parameter", auxId, flowId], { design: designPath, write: true });
  assert.equal(paramEdge.code, 0);

  // Parameter edge for the stock reference in the formula.
  const auto = await runner.run(["edit", "auto-parameters", "-v"], { design: designPath, write: true });
  assert.equal(auto.code, 0);

  const validate = await runner.run(["validate"], { design: designPath });
  assert.equal(validate.code, 0, `validate failed: ${validate.stderr}`);

  // Simulate through t=10 with the fixed RK4 solver and v0.9 timing names.
  const run = await runner.run([
    "run", "-f", "csv", "-o", "-",
    "--start-time", "0",
    "--final-time", "10",
    "--time-step", "1",
    "--solver", "rk4",
    "--name-format", "display",
  ], { design: designPath });
  assert.equal(run.code, 0, `run failed: ${run.stderr}`);
  const lines = run.stdout.trim().split("\n");
  const columns = lines[0].split(",");
  const accountCol = columns.indexOf("account balance");
  assert.ok(accountCol >= 0);
  const last = lines[lines.length - 1].split(",").map(Number);
  assert.ok(Math.abs(last[accountCol] - 122.140) < 0.01, `account after 10 time units: ${last[accountCol]}`);

  // Undo removes the last transaction; redo restores it.
  const undo = await runner.run(["edit", "undo"], { design: designPath, write: true });
  assert.equal(undo.code, 0);
  const redo = await runner.run(["edit", "redo"], { design: designPath, write: true });
  assert.equal(redo.code, 0);
});

test("fingerprint guard refuses writes after external modification", { skip: haveBinary ? false : "poietic binary not installed" }, async () => {
  const { runner, scratch } = await makeRunner();
  const designPath = path.join(scratch, "guard.poietic");
  await runner.run(["new"], { design: designPath, create: true });
  await runner.useDesign(designPath);

  // External change (as if the playground saved the file): a valid design,
  // not produced by this session.
  const otherPath = path.join(scratch, "other.poietic");
  await runner.run(["new"], { design: otherPath, create: true });
  await runner.run(["edit", "add", "Stock", "name=external", "formula=1"], { design: otherPath, write: true });
  await fs.copyFile(otherPath, designPath);

  await assert.rejects(
    () => runner.run(["edit", "add", "Stock", "name=x", "formula=0"], { design: designPath, write: true }),
    FingerprintConflictError,
  );

  // Re-binding refreshes the baseline and unblocks writes.
  await runner.useDesign(designPath);
  const add = await runner.run(["edit", "add", "Stock", "name=x", "formula=0"], { design: designPath, write: true });
  assert.equal(add.code, 0, add.stderr);
});

test("path allowlist rejects designs outside the workspace", async () => {
  const { runner } = await makeRunner();
  await assert.rejects(
    () => runner.useDesign("/etc/hosts"),
    (err: Error) => /outside the allowed workspace/.test(err.message),
  );
});
