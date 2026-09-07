/**
 * Testcase: rebuild the "Capital" model (Meadows, Thinking in Systems,
 * fig. 42-45) from scratch through the MCP tools, then assert that the
 * rebuilt design is valid and that its simulation reproduces the original
 * committed fixture (fixtures/originals/Capital.poietic) variable by
 * variable.
 *
 * Skips when the `poietic` binary is not installed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { spawnServer } from "./rpc.mjs";

const execFileP = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ORIGINAL = path.join(REPO_ROOT, "fixtures/originals/Capital.poietic");
const BIN = process.env.POIETIC_BIN ?? path.join(process.env.HOME ?? "", ".swiftpm", "bin", "poietic");

const haveBinary = await execFileP(BIN, ["--help"]).then(() => true, () => false);
const skip = haveBinary ? false : "poietic binary not installed";

test("rebuild Capital model through MCP tools and reproduce the original simulation", { skip }, async (t) => {
  const workspace = REPO_ROOT; // original fixture must be readable through the allowlist
  const outPath = path.join(REPO_ROOT, "fixtures/work", `Capital-built-${process.pid}-${Date.now()}.poietic`);
  await t.after(async () => {
    await fs.rm(outPath, { force: true });
  });

  const server = spawnServer(workspace);
  await t.after(() => Promise.resolve(server.close()));
  await server.start();
  const { call } = server;

  // --- fresh design + metadata -------------------------------------------
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.rm(outPath, { force: true });
  await call("poietic_new_design", { path: outPath });

  await call("poietic_add_node", {
    type: "DesignInfo",
    attributes: {
      title: "Economic capital with its reinforcing growth loop constrained by a renewable resource",
      author: "Stefan Urbanek",
      license: "Creative Commons Attribution-ShareAlike 4.0 International License",
    },
  });
  await call("poietic_add_node", {
    type: "Simulation",
    attributes: {
      start_time: 0,
      time_step: 1,
      final_time: 200,
      solver_type: "euler",
      flow_scaling: "outflow_first",
    },
  });
  await call("poietic_add_node", {
    type: "BibliographicalReference",
    attributes: { author: "Donella Meadows", book_pages: "Figure 42-45", title: "Thinking in Systems" },
  });

  // --- stocks -------------------------------------------------------------
  await call("poietic_add_node", { type: "Stock", attributes: { name: "resource", formula: "1000" } });
  await call("poietic_add_node", { type: "Stock", attributes: { name: "capital", formula: "5" } });

  // --- auxiliaries ----------------------------------------------------------
  await call("poietic_add_node", {
    type: "Auxiliary", attributes: { name: "profit", formula: "(price * harvest) - capital" },
  });
  await call("poietic_add_node", {
    type: "Auxiliary", attributes: { name: "growth_goal", formula: "capital * 0.1" },
  });
  await call("poietic_add_node", {
    type: "Auxiliary", attributes: { name: "capital_lifetime", formula: "20" },
  });

  // --- flow rates -------------------------------------------------------------
  for (const [name, formula] of [
    ["regeneration", "resource * regeneration_rate"],
    ["harvest", "capital * yield"],
    ["depreciation", "capital / capital_lifetime"],
    ["investment", "min(profit, growth_goal)"],
  ]) {
    await call("poietic_add_node", { type: "FlowRate", attributes: { name, formula } });
  }

  // --- graphical functions ----------------------------------------------------
  const yieldPoints = [[0,0.01],[50,0.01],[100,0.02],[150,0.03],[200,0.04],[250,0.06],[300,0.08],[350,0.12],[400,0.17],[450,0.23],[500,0.31],[550,0.4],[600,0.5],[650,0.6],[700,0.69],[750,0.77],[800,0.83],[850,0.88],[900,0.92],[950,0.94],[1000,0.96]];
  const pricePoints = [[0,10],[0.1,7.12],[0.2,5.33],[0.3,4.14],[0.4,3.3],[0.5,2.7],[0.6,2.25],[0.7,1.9],[0.8,1.63],[0.9,1.41],[1,1.23]];
  const regenPoints = [[0,0],[50,0.01],[100,0.01],[150,0.03],[200,0.07],[250,0.12],[300,0.21],[350,0.3],[400,0.4],[450,0.47],[500,0.5],[550,0.47],[600,0.4],[650,0.3],[700,0.21],[750,0.12],[800,0.07],[850,0.03],[900,0.01],[950,0.01],[1000,0]];

  for (const [name, points] of [["yield", yieldPoints], ["price", pricePoints], ["regeneration_rate", regenPoints]]) {
    await call("poietic_add_node", {
      type: "GraphicalFunction",
      attributes: { name, interpolation_method: "step", graphical_function_points: points },
    });
  }

  // --- flow edges (origin -> target = direction of material flow) --------------
  for (const [origin, target] of [
    ["regeneration", "resource"], ["resource", "harvest"],
    ["capital", "depreciation"], ["investment", "capital"],
  ]) {
    await call("poietic_connect", { type: "Flow", origin, target });
  }

  // --- parameter edges (exactly as in the original) ---------------------------
  for (const [origin, target] of [
    ["resource", "yield"], ["yield", "price"], ["resource", "regeneration_rate"],
    ["profit", "investment"], ["growth_goal", "investment"],
    ["capital", "harvest"], ["yield", "harvest"],
    ["resource", "regeneration"], ["regeneration_rate", "regeneration"],
    ["capital", "depreciation"], ["capital_lifetime", "depreciation"],
    ["capital", "growth_goal"],
    ["price", "profit"], ["harvest", "profit"], ["capital", "profit"],
  ]) {
    await call("poietic_connect", { type: "Parameter", origin, target });
  }

  // --- charts -------------------------------------------------------------------
  for (const [chart, series] of [["harvest_chart", "harvest"], ["capital_chart", "capital"], ["resource_chart", "resource"]]) {
    await call("poietic_add_node", { type: "Chart", attributes: { name: chart } });
    await call("poietic_connect", { type: "ChartSeries", origin: chart, target: series });
  }

  // --- the rebuilt design must be valid -----------------------------------------
  const validation = await call("poietic_validate", {});
  assert.deepEqual(validation.issues, [], "rebuilt design has validation issues");
  assert.equal(validation.ok, true);

  const design = await call("poietic_get_design", {});
  assert.equal(design.nodes.length, 15);
  assert.equal(design.edges.length, 22);

  // --- and its simulation must reproduce the original, variable by variable ------
  const builtRun = await call("poietic_run", { finalTime: 200, sampleRows: 1000 });
  const originalRun = await runCsv(BIN, ORIGINAL);

  assert.equal(builtRun.rows.length, originalRun.rows.length);
  const built = seriesByName(builtRun.columns, builtRun.rows);
  const original = seriesByName(originalRun.columns, originalRun.rows);
  for (const [name, values] of Object.entries(original)) {
    assert.ok(name in built, `built simulation is missing variable ${name}`);
    for (let i = 0; i < values.length; i++) {
      if (Math.abs(values[i] - built[name][i]) > 1e-9) {
        assert.fail(`variable ${name} diverges at step ${i}: ${values[i]} vs ${built[name][i]}`);
      }
    }
  }
});

// ---------------------------------------------------------------- helpers

async function runCsv(bin, designPath) {
  const { stdout } = await execFileP(bin, ["run", "-f", "csv", "-o", "-", "-d", designPath]);
  const lines = stdout.trim().split("\n");
  const columns = lines[0].split(",").map((c) => c.trim());
  const rows = lines.slice(1).map((l) => l.split(",").map(Number));
  return { columns, rows };
}

function seriesByName(columns, rows) {
  const out = {};
  columns.forEach((name, col) => {
    // Skip time bookkeeping and flow_adjusted_<id> diagnostics, whose object
    // IDs legitimately differ between builds.
    if (name === "simulation_step" || name === "time" || name === "time_delta") return;
    if (name.startsWith("flow_adjusted_")) return;
    out[name] = rows.map((r) => r[col]);
  });
  return out;
}
