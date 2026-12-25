/**
 * Resources: metamodel, features, current design and current diagram.
 */
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { PoieticRunner } from "./poietic.js";
import { PoieticError } from "./errors.js";
import { requireOkContent } from "./parse/result.js";
import { readDesign } from "./tools/reads.js";

export function registerResources(server: McpServer, runner: PoieticRunner): void {
  server.registerResource(
    "poietic-metamodel",
    "poietic://metamodel",
    {
      title: "Poietic metamodel",
      description: "Full metamodel as structured JSON, including types, traits, attributes and edge rules.",
      mimeType: "application/json",
    },
    async (_uri) => {
      const cached = runner.metamodel(undefined);
      if (cached) {
        return {
          contents: [{
            uri: "poietic://metamodel",
            mimeType: "application/json",
            text: JSON.stringify(cached, null, 2),
          }],
        };
      }
      const envelope = await runner.runJson<unknown>(["metamodel"], { design: null });
      const content = requireOkContent(envelope, "poietic metamodel");
      runner.cacheMetamodel(undefined, content);
      return {
        contents: [{
          uri: "poietic://metamodel",
          mimeType: "application/json",
          text: JSON.stringify(content, null, 2),
        }],
      };
    },
  );

  server.registerResource(
    "poietic-features",
    "poietic://features",
    {
      title: "Poietic features",
      description:
        "Expression operators, built-in functions and built-in simulation variables as structured JSON. " +
        "Cached per server run.",
      mimeType: "application/json",
    },
    async (_uri) => {
      const cached = runner.featuresCache;
      if (cached) {
        return {
          contents: [{ uri: "poietic://features", mimeType: "application/json", text: cached }],
        };
      }
      const envelope = await runner.runJson<unknown>(["features"], { design: null });
      const content = requireOkContent(envelope, "poietic features");
      const text = JSON.stringify(content, null, 2);
      runner.featuresCache = text;
      return {
        contents: [{ uri: "poietic://features", mimeType: "application/json", text }],
      };
    },
  );

  server.registerResource(
    "poietic-current-design",
    "poietic://design/current",
    {
      title: "Current Poietic design",
      description: "Normalized JSON of the current design's main composite version: nodes, edges, unstructured objects.",
      mimeType: "application/json",
    },
    async (_uri) => {
      const designPath = runner.getCurrentDesign();
      if (!designPath) {
        throw new PoieticError("No design selected. Call poietic_use_design first (or set POIETIC_DESIGN).");
      }
      const design = await readDesign(runner, designPath, undefined);
      return {
        contents: [{
          uri: "poietic://design/current",
          mimeType: "application/json",
          text: JSON.stringify(design, null, 2),
        }],
      };
    },
  );

  server.registerResource(
    "poietic-current-diagram",
    "poietic://design/current/diagram.svg",
    {
      title: "Current design diagram",
      description: "SVG diagram of the current design's main composite version.",
      mimeType: "image/svg+xml",
    },
    async (_uri) => {
      const designPath = runner.getCurrentDesign();
      if (!designPath) {
        throw new PoieticError("No design selected. Call poietic_use_design first (or set POIETIC_DESIGN).");
      }
      const tmp = path.join(os.tmpdir(), `poietic-mcp-${process.pid}.svg`);
      const envelope = await runner.runJson<{ path: string; format: string }>(
        ["export-svg", "-o", tmp],
        { design: designPath },
      );
      requireOkContent(envelope, "poietic export-svg");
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
