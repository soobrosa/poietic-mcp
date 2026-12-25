/**
 * Experiment: feed the book's textual description of the fishing-economy
 * model (Meadows, ch. 2, Figures 42-45) through the MCP prompt and tools,
 * building the model from prose alone - no diagram, no copied numbers.
 * The graphical-function curves are designed from the text's qualitative
 * statements; only the quantities the text states explicitly (capital
 * lifetime 20, 5 percent growth goal, initial stocks) are used as given.
 */
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { spawnServer } from "./rpc.mjs";

const execFileP = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BIN = process.env.POIETIC_BIN ?? path.join(process.env.HOME ?? "", ".swiftpm", "bin", "poietic");

// The description an agent would be given - the book's own prose.
const DESCRIPTION = `A fishing economy: economic capital (fishing boats) with its reinforcing
growth loop constrained by a renewable resource (fish). The lifetime of
capital is 20 years and the industry will grow, if it can, at 5 percent per
year. As the resource gets scarce it costs more, in terms of capital, to
harvest it - bigger boats, sonar, longer nets - so the yield of harvest per
unit of capital falls as the fish population falls. Profit is income minus
cost: income is the price of fish times the amount harvested, and price rises
as fish get scarcer. The regeneration rate of the fish is not constant but
depends on fish density: if the fish are very dense their reproduction rate
is near zero, limited by available food and habitat; if the population falls
a bit, it can regenerate at a faster and faster rate; at some point
reproduction reaches its maximum; if the population is further depleted, it
breeds slower and slower, because the fish can't find each other. Depending
on the strength of these feedbacks, the system can settle into a sustainable
equilibrium, oscillate around one, or overshoot and collapse.`;

const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "poietic-from-desc-"));
const outPath = path.join(workspace, "fishing.poietic");
const server = spawnServer(workspace);
await server.start();
const { call, rpc, close } = server;

try {
  // --- 1. get the recipe through the MCP prompt ---------------------------
  const prompt = await rpc("prompts/get", {
    name: "build_stock_and_flow_model",
    arguments: { subject: DESCRIPTION },
  });
  const recipe = prompt.result.messages[0].content.text;
  console.log("=== PROMPT RETURNED BY MCP (recipe) ===");
  console.log(recipe.split("\n").slice(0, 6).join("\n"));
  console.log("... (workflow, node roles, edge semantics, formula syntax, rules)\n");

  // --- 2. follow the recipe: structure from prose -------------------------
  await call("poietic_new_design", { path: outPath });

  // Stocks. The text gives no explicit initial values; choose a small fleet
  // and a full fishery.
  await call("poietic_add_node", { type: "Stock", attributes: { name: "capital", formula: "5" } });
  await call("poietic_add_node", { type: "Stock", attributes: { name: "resource", formula: "1000" } });

  // Auxiliaries: lifetime is stated (20 years); profit is stated (income
  // minus cost; with operating cost per unit capital normalized to 1).
  // The "5 percent per year" growth goal is a NET rate, so the gross
  // investment goal must cover depreciation (5%) plus growth (5%) = 10%.
  // Reading it as 5% gross makes investment exactly cancel depreciation and
  // the fleet never grows.
  await call("poietic_add_node", { type: "Auxiliary", attributes: { name: "growth_goal", formula: "capital * 0.10" } });
  await call("poietic_add_node", { type: "Auxiliary", attributes: { name: "capital_lifetime", formula: "20" } });
  await call("poietic_add_node", { type: "Auxiliary", attributes: { name: "profit", formula: "price * harvest - capital" } });

  // Flow rates, each named in the text.
  await call("poietic_add_node", { type: "FlowRate", attributes: { name: "investment", formula: "min(profit, growth_goal)" } });
  await call("poietic_add_node", { type: "FlowRate", attributes: { name: "depreciation", formula: "capital / capital_lifetime" } });
  await call("poietic_add_node", { type: "FlowRate", attributes: { name: "harvest", formula: "capital * yield" } });
  await call("poietic_add_node", { type: "FlowRate", attributes: { name: "regeneration", formula: "resource * regeneration_rate" } });

  // Graphical functions - the only part the text describes qualitatively.
  // Curves designed from the prose statements:
  //   yield: falls as fish get scarce (harder to harvest).
  const yieldPoints = [[0, 0.01], [300, 0.06], [600, 0.25], [800, 0.5], [1000, 0.96]];
  //   price: rises as fish get scarcer.
  const pricePoints = [[0, 10], [300, 5], [600, 2.2], [800, 1.6], [1000, 1.2]];
  //   regeneration rate: zero when crowded, rises as population falls,
  //   peaks at intermediate density, falls toward zero when very scarce.
  const regenPoints = [[0, 0], [150, 0.2], [400, 0.5], [700, 0.35], [900, 0.08], [1000, 0.02]];

  for (const [name, points] of [["yield", yieldPoints], ["price", pricePoints], ["regeneration_rate", regenPoints]]) {
    await call("poietic_add_node", {
      type: "GraphicalFunction",
      attributes: { name, interpolation_method: "step", graphical_function_points: points },
    });
  }

  // Flow edges, direction of material flow.
  for (const [origin, target] of [
    ["investment", "capital"], ["capital", "depreciation"],
    ["resource", "harvest"], ["regeneration", "resource"],
  ]) {
    await call("poietic_connect", { type: "Flow", origin, target });
  }

  // Recipe step 5: wire parameters automatically.
  const auto = await call("poietic_auto_parameters", {});
  console.log("auto-parameters:", auto.added, "added,", auto.removed, "removed,", auto.missingUnnamed, "missing unnamed");

  // --- recovery loop: auto-parameters does not wire graphical functions -----
  // (discovered by this experiment). Interpret the issues and connect
  // explicitly, as an agent following the recipe would have to.
  let validation = await call("poietic_validate", {});
  let round = 0;
  while (!validation.ok && round < 5) {
    round++;
    const design = await call("poietic_get_design", {});
    const byName = new Map(design.nodes.filter((n) => n.name).map((n) => [n.name, n]));
    const connected = [];
    for (const issue of validation.issues) {
      const unknown = /Unknown variable '(.+?)'/.exec(issue.message);
      const target = design.nodes.find((n) => n.id === issue.object?.id);
      if (unknown && target && byName.has(unknown[1])) {
        const src = byName.get(unknown[1]);
        const already = design.edges.some((e) => e.type === "Parameter"
          && design.nodes.find((n) => n.id === e.origin)?.name === src.name
          && design.nodes.find((n) => n.id === e.target)?.name === target.name);
        if (!already) {
          await call("poietic_connect", { type: "Parameter", origin: src.name, target: target.name });
          connected.push(`${src.name} -> ${target.name}`);
        }
      } else if (issue.message.includes("Missing required parameter connection") && target?.type === "GraphicalFunction") {
        // In this model every graphical function reads the resource stock.
        const resource = byName.get("resource");
        const already = design.edges.some((e) => e.type === "Parameter"
          && design.nodes.find((n) => n.id === e.origin)?.name === resource.name
          && design.nodes.find((n) => n.id === e.target)?.name === target.name);
        if (!already) {
          await call("poietic_connect", { type: "Parameter", origin: resource.name, target: target.name });
          connected.push(`${resource.name} -> ${target.name} (GF input)`);
        }
      }
    }
    console.log(`recovery round ${round}: connected ${connected.length ? connected.join(", ") : "nothing new"}`);
    validation = await call("poietic_validate", {});
  }
  console.log("validate ok:", validation.ok, JSON.stringify(validation.issues));
  if (!validation.ok) process.exit(1);

  const run = await call("poietic_run", { finalTime: 200, sampleRows: 11 });
  const byName = Object.fromEntries(run.summary.map((s) => [s.variable, s]));
  console.log("\n=== FROM-DESCRIPTION MODEL, 200 steps ===");
  for (const v of ["capital", "resource", "harvest", "profit", "investment"]) {
    const s = byName[v];
    console.log(`${v.padEnd(12)} initial=${s.initial.toFixed(2)} final=${s.final.toFixed(2)} min=${s.min.toFixed(2)} max=${s.max.toFixed(2)}`);
  }
  console.log("\nlast 5 sample rows (capital, resource):");
  const cCol = run.columns.indexOf("capital");
  const rCol = run.columns.indexOf("resource");
  for (const row of run.rows.slice(-5)) {
    console.log(`  step=${row[0]} capital=${row[cCol].toFixed(1)} resource=${row[rCol].toFixed(1)}`);
  }

  // --- 4. compare with the original model's behavior ----------------------
  const { stdout } = await execFileP(BIN, ["run", "-f", "csv", "-o", "-", "-d",
    path.join(REPO_ROOT, "fixtures/originals/Capital.poietic")]);
  const lines = stdout.trim().split("\n").slice(1).map((l) => l.split(",").map(Number));
  const cols = stdout.trim().split("\n")[0].split(",");
  const oc = cols.indexOf("capital"), or_ = cols.indexOf("resource");
  const origCap = lines.map((r) => r[oc]);
  const origRes = lines.map((r) => r[or_]);
  const peaks = origCap.filter((v, i) => i > 10 && i < origCap.length - 1 && v > origCap[i - 1] && v > origCap[i + 1]).length;
  console.log("\n=== ORIGINAL MODEL (fixture), 200 steps ===");
  console.log(`capital: initial=${origCap[0]} final=${origCap[origCap.length - 1].toFixed(1)} max=${Math.max(...origCap).toFixed(1)} local-maxima=${peaks} (oscillates: ${peaks > 2})`);
  console.log(`resource: initial=${origRes[0]} final=${origRes[origRes.length - 1].toFixed(1)} min=${Math.min(...origRes).toFixed(1)}`);
} finally {
  close();
}
