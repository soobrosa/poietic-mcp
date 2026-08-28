/**
 * Read tools: metamodel discovery, normalized design reads, validation.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { PoieticError } from "../errors.js";
import { parseDesign } from "../parse/design.js";
import { parseIssues } from "../parse/issues.js";
import { ok, text, toolError } from "./common.js";

const designArg = { design: z.string().optional().describe("Path to the design file. Defaults to the current design (poietic_use_design) or POIETIC_DESIGN.") };

export function registerReadTools(server: McpServer, runner: PoieticRunner): void {
  server.registerTool(
    "poietic_metamodel",
    {
      title: "Poietic metamodel",
      description:
        "Describe the Poietic metamodel (object types, traits, attributes, edge types) as markdown. " +
        "Pass a type name (e.g. Stock, FlowRate, Auxiliary, Flow, Parameter) for a single type, " +
        "or omit it for all types. This is the schema-discovery path: check attribute names and " +
        "types here before setting attributes.",
      inputSchema: {
        type: z.string().optional().describe("Metamodel type name to describe (e.g. Stock). Omit for all."),
      },
    },
    async ({ type }) => {
      try {
        const cached = runner.metamodel(type);
        if (cached) return text(cached);
        const args = ["metamodel"];
        if (type) args.push(type);
        args.push("-f", "markdown");
        const markdown = await runner.runForStdout(args);
        runner.cacheMetamodel(type, markdown);
        return text(markdown);
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_get_design",
    {
      title: "Get Poietic design",
      description:
        "Read the current Poietic design as normalized JSON: " +
        "{formatVersion, metamodel, planeId, undoDepth, redoDepth, nodes[], edges[], unstructured[]}. " +
        "Each node is {id, type, name, attributes}; each edge is {id, type, origin, target, attributes}. " +
        "Replaces `list` and `show`. Prefer numeric IDs over names for references (duplicate names " +
        "resolve arbitrarily upstream).",
      inputSchema: designArg,
    },
    async ({ design }) => {
      try {
        const json = await runner.runForStdout(["export", "-o", "-"], { design });
        return ok(parseDesign(json));
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_validate",
    {
      title: "Validate Poietic design",
      description:
        "Validate the design for errors (formula errors, unknown parameters). Returns {ok, issues[], summary} " +
        "where each issue is {objectId, typeName, name, severity, message}. Run this after editing and " +
        "before simulating.",
      inputSchema: designArg,
    },
    async ({ design }) => {
      try {
        const result = await runner.run(["validate"], { design });
        if (result.code === 0 && result.stderr.trim() === "" && result.stdout.trim() === "") {
          // Some builds stay quiet on success.
          return ok({ ok: true, issues: [], summary: null });
        }
        const parsed = parseIssues(result.stderr);
        if (result.code !== 0 && !parsed.ok && parsed.issues.length === 0) {
          // Not an issue report - a hard failure (e.g. missing file).
          throw new PoieticError(result.stderr.trim() || `poietic validate failed (exit ${result.code})`, {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok(parsed);
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
