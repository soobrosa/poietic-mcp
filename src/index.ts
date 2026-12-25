#!/usr/bin/env node
/**
 * poietic-mcp: an MCP server that lets an agent read, edit, validate and
 * simulate Poietic Stock and Flow designs by driving the `poietic` CLI.
 *
 * The design file is the integration point: the agent edits it through this
 * server; a human works on the same file in Poietic Playground.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { PoieticRunner } from "./poietic.js";
import { registerReadTools } from "./tools/reads.js";
import { registerWriteTools } from "./tools/writes.js";
import { registerSimulateTools } from "./tools/simulate.js";
import { registerExchangeTools } from "./tools/exchange.js";
import { registerResources } from "./resources.js";
import { registerPrompts } from "./prompts.js";

const runner = new PoieticRunner();
const server = new McpServer({
  name: "poietic-mcp",
  version: "0.1.0",
});

registerReadTools(server, runner);
registerWriteTools(server, runner);
registerSimulateTools(server, runner);
registerExchangeTools(server, runner);
registerResources(server, runner);
registerPrompts(server);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdio transport: never log to stdout.
  const version = await runner.getVersion();
  process.stderr.write(
    `poietic-mcp running (poietic binary: ${runner.bin}` +
      (version ? `, version: ${version}` : ", version: unknown (needs poietic-tool v0.12+)") +
      `, workspace: ${runner.workspace})\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`poietic-mcp failed to start: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
