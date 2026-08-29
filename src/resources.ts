/**
 * Resources: metamodel markdown, current design JSON, current diagram SVG.
 */
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { PoieticRunner } from "./poietic.js";
import { PoieticError } from "./errors.js";
import { parseDesign } from "./parse/design.js";

export function registerResources(server: McpServer, runner: PoieticRunner): void {
  server.registerResource(
    "poietic-metamodel",
    "poietic://metamodel",
    {
      title: "Poietic metamodel",
      description: "Full metamodel description (markdown) for the current design.",
      mimeType: "text/markdown",
    },
    async (_uri) => {
      const cached = runner.metamodel(undefined);
      if (cached) {
        return { contents: [{ uri: "poietic://metamodel", mimeType: "text/markdown", text: cached }] };
      }
      const markdown = await runner.runForStdout(["metamodel", "-f", "markdown"]);
      runner.cacheMetamodel(undefined, markdown);
      return { contents: [{ uri: "poietic://metamodel", mimeType: "text/markdown", text: markdown }] };
    },
  );

  server.registerResource(
    "poietic-builtins",
    "poietic://builtins",
    {
      title: "Poietic built-ins",
      description:
        "Formula operators, built-in functions and built-in variables accepted by the CLI " +
        "(poietic builtins; needs poietic-tool v0.8+). Cached per server run.",
      mimeType: "text/plain",
    },
    async (_uri) => {
      const cached = runner.builtinsCache;
      if (cached) {
        return { contents: [{ uri: "poietic://builtins", mimeType: "text/plain", text: cached }] };
      }
      const text = await runner.runForStdout(["builtins"]);
      runner.builtinsCache = text;
      return { contents: [{ uri: "poietic://builtins", mimeType: "text/plain", text }] };
    },
  );

  server.registerResource(
    "poietic-current-design",
    "poietic://design/current",
    {
      title: "Current Poietic design",
      description: "Normalized JSON of the current design: nodes, edges, unstructured objects.",
      mimeType: "application/json",
    },
    async (_uri) => {
      const designPath = runner.getCurrentDesign();
      if (!designPath) {
        throw new PoieticError("No design selected. Call poietic_use_design first (or set POIETIC_DESIGN).");
      }
      const json = await runner.runForStdout(["export", "-o", "-"], { design: designPath });
      return {
        contents: [{
          uri: "poietic://design/current",
          mimeType: "application/json",
          text: JSON.stringify(parseDesign(json), null, 2),
        }],
      };
    },
  );

  server.registerResource(
    "poietic-current-diagram",
    "poietic://design/current/diagram.svg",
    {
      title: "Current design diagram",
      description: "SVG diagram of the current plane.",
      mimeType: "image/svg+xml",
    },
    async (_uri) => {
      const designPath = runner.getCurrentDesign();
      if (!designPath) {
        throw new PoieticError("No design selected. Call poietic_use_design first (or set POIETIC_DESIGN).");
      }
      const tmp = path.join(os.tmpdir(), `poietic-mcp-${process.pid}.svg`);
      const result = await runner.run(["export-svg", "-o", tmp], { design: designPath });
      if (result.code !== 0) {
        throw new PoieticError(result.stderr.trim() || "poietic export-svg failed", {
          stderr: result.stderr,
          exitCode: result.code,
        });
      }
      const svg = await fs.readFile(tmp, "utf8");
      await fs.rm(tmp, { force: true });
      return {
        contents: [{
          uri: "poietic://design/current/diagram.svg",
          mimeType: "image/svg+xml",
          text: svg,
        }],
      };
    },
  );
}
