/**
 * Smoke test: drive the built server over stdio with JSON-RPC, like an MCP
 * client would. Run against a scratch design in a temp workspace.
 */
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";

import { spawnServer } from "./rpc.mjs";

const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "poietic-smoke-"));
const designPath = path.join(scratch, "smoke.poietic");

const server = spawnServer(scratch);
await server.start();
const { call, rpc } = server;

const tools = await rpc("tools/list", {});
console.log("TOOLS:", tools.result.tools.map((t) => t.name).join(", "));

console.log("new:", (await call("poietic_new_design", { path: designPath })).created ? "ok" : "FAIL");
const stock = await call("poietic_add_node", { type: "Stock", attributes: { name: "account balance", formula: "100" } });
console.log("add stock:", stock);
const aux = await call("poietic_add_node", { type: "Auxiliary", attributes: { name: "interest rate", formula: "0.02" } });
const flow = await call("poietic_add_node", { type: "FlowRate", attributes: { name: "interest", formula: "{account balance} * {interest rate}" } });
console.log("connect:", (await call("poietic_connect", { type: "Flow", origin: String(flow.objectId), target: String(stock.objectId) })).edgeId);
console.log("auto-params:", (await call("poietic_auto_parameters", {})).edges.length, "edges");
console.log("validate:", (await call("poietic_validate", {})).ok);
const run = await call("poietic_run", { finalTime: 5, solver: "rk4" });
console.log("run:", JSON.stringify(run.summary.find((s) => s.variable === "account balance")));
const design = await call("poietic_get_design", {});
console.log("design:", design.nodes.length, "nodes,", design.edges.length, "edges");

const prompts = await rpc("prompts/list", {});
console.log("PROMPTS:", prompts.result.prompts.map((p) => p.name).join(", "));
const resources = await rpc("resources/list", {});
console.log("RESOURCES:", resources.result.resources.map((r) => r.uri).join(", "));

server.close();
console.log("SMOKE OK");
