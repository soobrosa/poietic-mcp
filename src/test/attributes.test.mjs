/**
 * MCP surface: edge attributes and attribute unsetting.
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
const bin = process.env.POIETIC_BIN ?? path.join(process.env.HOME ?? "", ".swiftpm", "bin", "poietic");
const version = await execFileP(bin, ["--version"]).then(
  ({ stdout }) => stdout.trim(),
  () => "",
);
const skip = version === ""
  ? "poietic binary not installed"
  : /^0\.(?:[0-9]|1[01])(?:\.|$)/.test(version)
    ? "requires poietic-tool v0.12+"
    : false;

test("edge attributes can be created and unset", { skip }, async (t) => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "poietic-mcp-attributes-"));
  const designPath = path.join(scratch, "attributes.poietic");
  const server = spawnServer(scratch);
  await t.after(async () => {
    server.close();
    await fs.rm(scratch, { recursive: true, force: true });
  });
  await server.start();

  const stock = await server.call("poietic_new_design", { path: designPath })
    .then(() => server.call("poietic_add_node", {
      type: "Stock",
      attributes: { name: "account balance", formula: "0" },
    }));
  const flow = await server.call("poietic_add_node", {
    type: "FlowRate",
    attributes: { name: "deposit rate", formula: "10" },
  });
  const edge = await server.call("poietic_connect", {
    type: "Flow",
    origin: String(flow.objectId),
    target: String(stock.objectId),
    attributes: { z_index: 7 },
  });

  let design = await server.call("poietic_get_design", {});
  assert.equal(design.edges.find((item) => item.id === edge.edgeId)?.attributes.z_index, 7);

  const unset = await server.call("poietic_unset_attributes", {
    ref: String(edge.edgeId),
    attributes: ["z_index"],
  });
  assert.deepEqual(unset.removed, ["z_index"]);

  design = await server.call("poietic_get_design", {});
  assert.equal(design.edges.find((item) => item.id === edge.edgeId)?.attributes.z_index, 0);
});
