/**
 * Write tools: session binding, design creation, node/edge editing.
 *
 * Every mutation goes through the runner's per-design mutex and fingerprint
 * guard. A create whose stderr does not match the expected `Created ...`
 * pattern is a hard error, never a silently-null object ID.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { encodeAttributeValue } from "../poietic.js";
import { PoieticError } from "../errors.js";
import { parseDesign, findEdge, resolveNode } from "../parse/design.js";
import { parseCreatedNode, parseCreatedEdge, parseAutoParameters } from "../parse/created.js";
import { ok, toolError } from "./common.js";

const designArg = {
  design: z.string().optional().describe("Path to the design file. Defaults to the current design (poietic_use_design) or POIETIC_DESIGN."),
};

const attributeValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.any()), z.record(z.any())])
  .describe("Attribute value. Points as [x, y]; arrays and objects are JSON-encoded; formulas are plain strings (wrap node names containing spaces in curly braces).");

function encodeAttributeAssignments(attributes: Record<string, unknown>): string[] {
  return Object.entries(attributes).map(([key, value]) => `${key}=${encodeAttributeValue(value)}`);
}

async function requireDesign(runner: PoieticRunner, design?: string): Promise<string> {
  const resolved = design ?? runner.getCurrentDesign();
  if (!resolved) {
    throw new PoieticError(
      "No design selected. Call poietic_use_design with a design path first (or set POIETIC_DESIGN).",
    );
  }
  return resolved;
}

export function registerWriteTools(server: McpServer, runner: PoieticRunner): void {
  server.registerTool(
    "poietic_use_design",
    {
      title: "Use Poietic design",
      description:
        "Set the current design file for subsequent tools. The path must be inside the configured " +
        "workspace (POIETIC_MCP_WORKSPACE or the server's working directory). Snapshots the design's " +
        "content hash as the session baseline: if it changes externally (e.g. saved in the playground), " +
        "writes will be refused until you re-read the design.",
      inputSchema: {
        design: z.string().describe("Path to a .poietic design file inside the workspace."),
      },
    },
    async ({ design }) => {
      try {
        const resolved = await runner.useDesign(design);
        return ok({ currentDesign: resolved });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_new_design",
    {
      title: "New Poietic design",
      description:
        "Create a new empty Stock and Flow design at the given path and make it the current design. " +
        "Optionally import one or more poietic planes into the first plane.",
      inputSchema: {
        path: z.string().describe("Path for the new design file (inside the workspace). Must not exist yet."),
        import: z.array(z.string()).optional().describe("Paths of poietic planes to import into the first plane."),
      },
    },
    async ({ path: designPath, import: imports }) => {
      try {
        if (!designPath) throw new PoieticError("Missing required argument: path");
        const args = ["new"];
        for (const imp of imports ?? []) args.push("-i", imp);
        const result = await runner.run(args, { design: designPath, create: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic new failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        const resolved = await runner.useDesign(designPath);
        return ok({ created: resolved, detail: result.stderr.trim() });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_add_node",
    {
      title: "Add Poietic node",
      description:
        "Create a new node (e.g. Stock, FlowRate, or Auxiliary) or unstructured object (e.g. Simulation) " +
        "with attributes. For a v0.9 Simulation object use start_time, time_step, final_time, solver_type, " +
        "and flow_scaling ('inflow_first' or 'outflow_first'). " +
        "Typical attributes: name (string, required), formula (string, required - a constant like \"100\" " +
        "or an expression like \"account * rate\"), position ([x, y]). Node names may contain spaces; " +
        "quote them with curly braces in formulas, e.g. \"{account balance} * {interest rate}\". " +
        "Returns {objectId, planeId}. Thread the returned objectId into later calls; " +
        "prefer IDs when referring to objects.",
      inputSchema: {
        type: z.string().describe("Node type name from the metamodel (Stock, FlowRate, Auxiliary, ...)."),
        attributes: z.record(attributeValue).optional().describe("Attributes to set at creation, e.g. {\"name\": \"account\", \"formula\": \"100\"}."),
        ...designArg,
      },
    },
    async ({ type, attributes, design }) => {
      try {
        const d = await requireDesign(runner, design);
        const args = ["edit", "add", type, ...encodeAttributeAssignments(attributes ?? {})];
        const result = await runner.run(args, { design: d, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic edit add failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        const created = parseCreatedNode(result.stderr);
        if (!created) {
          throw new PoieticError(
            "edit add succeeded but did not report a created node ID; refusing to continue blindly.\n" + result.stderr,
            { stderr: result.stderr },
          );
        }
        return ok({ ...created, design: d });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_connect",
    {
      title: "Connect Poietic nodes",
      description:
        "Create a metamodel edge between two nodes. Common types are Flow (between a FlowRate and a Stock; " +
        "direction is flow direction), Parameter (from a value node to a formula that uses it), and ChartSeries. " +
        "On poietic-tool v0.9+, optional edge attributes are set in the same transaction. " +
        "Returns {edgeId}.",
      inputSchema: {
        type: z.string().describe("Edge type name from the metamodel (e.g. Flow, Parameter, ChartSeries)."),
        origin: z.string().describe("Origin node (ID or name)."),
        target: z.string().describe("Target node (ID or name)."),
        attributes: z.record(attributeValue).optional().describe("Edge attributes to set at creation (poietic-tool v0.9+)."),
        ...designArg,
      },
    },
    async ({ type, origin, target, attributes, design }) => {
      try {
        const d = await requireDesign(runner, design);
        const assignments = encodeAttributeAssignments(attributes ?? {});
        const result = await runner.run(
          ["edit", "connect", type, origin, target, ...assignments],
          { design: d, write: true },
        );
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic edit connect failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        // v0.8+ prints `Created edge <id> in plane <planeId>`; pre-v0.8 builds
        // printed a broken ObjectID description (`PoieticCore.TransientObject`)
        // and needed an export to recover the ID.
        const created = parseCreatedEdge(result.stderr);
        if (created) {
          return ok({
            edgeId: created.edgeId,
            ...(created.planeId !== null ? { planeId: created.planeId } : {}),
            design: d,
          });
        }
        const json = await runner.runForStdout(["export", "-o", "-"], { design: d });
        const parsed = parseDesign(json);
        const originNode = resolveNode(parsed, origin);
        const targetNode = resolveNode(parsed, target);
        const edge = originNode && targetNode ? findEdge(parsed, type, originNode.id, targetNode.id) : undefined;
        if (!edge) {
          throw new PoieticError(
            "edit connect succeeded but the new edge could not be identified in the exported design.\n" + result.stderr,
            { stderr: result.stderr },
          );
        }
        return ok({ edgeId: edge.id, design: d });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_set_attributes",
    {
      title: "Set Poietic attributes",
      description:
        "Set one or more attributes on an object (node or edge), referenced by ID (preferred) or unique name. " +
        "On poietic-tool v0.8+ all attributes are applied in a single transaction (one undo history entry). " +
        "On older builds each attribute is a separate CLI transaction (N entries); the response states which " +
        "mode was used. To set an edge attribute, use the edge's numeric ID (edges have no names).",
      inputSchema: {
        ref: z.string().describe("Object reference: numeric ID (preferred) or unique name."),
        attributes: z.record(attributeValue).describe("Attributes to set, e.g. {\"formula\": \"account * rate\"} or {\"position\": [120, 40]}."),
        ...designArg,
      },
    },
    async ({ ref, attributes, design }) => {
      try {
        const d = await requireDesign(runner, design);
        const entries = Object.entries(attributes ?? {});
        if (entries.length === 0) throw new PoieticError("No attributes given.");

        // Preferred path: `edit set-multiple` (poietic-tool v0.8+, 3eb0b8f)
        // applies all attributes in one transaction, so one undo reverses
        // the whole call.
        const assignments = encodeAttributeAssignments(attributes);
        const multi = await runner.run(["edit", "set-multiple", ref, ...assignments], { design: d, write: true });
        if (multi.code === 0) {
          return ok({
            ref,
            applied: entries.map(([key]) => key),
            mode: "single-transaction",
            historyEntriesCreated: 1,
            detail: multi.stderr.trim(),
            design: d,
          });
        }
        // Older builds do not know set-multiple; fall back to per-attribute
        // `edit set` calls. ArgumentParser reports unknown subcommands on
        // stderr and exits 64; any other failure is surfaced as-is.
        const unknownSubcommand = multi.code === 64 || /unknown|unrecognized|no such/i.test(multi.stderr);
        if (!unknownSubcommand) {
          throw new PoieticError(multi.stderr.trim() || "poietic edit set-multiple failed", {
            stderr: multi.stderr,
            exitCode: multi.code,
          });
        }

        const applied: string[] = [];
        let lastStderr = "";
        for (const [key, value] of entries) {
          const result = await runner.run(["edit", "set", ref, key, encodeAttributeValue(value)], {
            design: d,
            write: true,
          });
          if (result.code !== 0) {
            const detail = result.stderr.trim() || `poietic edit set failed for ${key}`;
            throw new PoieticError(
              `Applied ${applied.length} of ${entries.length} attributes before failing on '${key}'.\n${detail}`,
              { stderr: result.stderr, exitCode: result.code },
            );
          }
          applied.push(key);
          lastStderr = result.stderr;
        }
        return ok({
          ref,
          applied,
          mode: "per-attribute-fallback",
          historyEntriesCreated: applied.length,
          detail: lastStderr.trim(),
          design: d,
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_unset_attributes",
    {
      title: "Unset Poietic attributes",
      description:
        "Remove one or more explicitly stored attribute values from an object in one transaction, " +
        "letting optional attributes fall back to their defaults (poietic-tool v0.9+).",
      inputSchema: {
        ref: z.string().describe("Object reference: numeric ID (preferred) or name."),
        attributes: z.array(z.string()).min(1)
          .refine((names) => new Set(names).size === names.length, "Attribute names must be unique.")
          .describe("Unique attribute names to remove."),
        ...designArg,
      },
    },
    async ({ ref, attributes, design }) => {
      try {
        const d = await requireDesign(runner, design);
        const result = await runner.run(["edit", "unset", ref, ...attributes], { design: d, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic edit unset failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({
          ref,
          removed: attributes,
          detail: result.stderr.trim(),
          design: d,
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_remove",
    {
      title: "Remove Poietic object",
      description:
        "Remove an object (node or edge) by ID (preferred) or unique name. Removing a node also removes " +
        "its connected edges (the CLI reports 'Removed cascading').",
      inputSchema: {
        ref: z.string().describe("Object reference: numeric ID (preferred) or unique name."),
        ...designArg,
      },
    },
    async ({ ref, design }) => {
      try {
        const d = await requireDesign(runner, design);
        const result = await runner.run(["edit", "remove", ref], { design: d, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic edit remove failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ removed: ref, detail: result.stderr.trim(), design: d });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_auto_parameters",
    {
      title: "Auto-connect Poietic parameters",
      description:
        "Automatically wire Parameter edges: connect required parameter edges for every formula variable, " +
        "and disconnect unused parameter edges. Stock and Flow models stay consistent only if every formula " +
        "parameter is wired and no stale parameter edges remain - run this after editing formulas and " +
        "connections. Returns the created and removed edge IDs.",
      inputSchema: designArg,
    },
    async ({ design }) => {
      try {
        const d = await requireDesign(runner, design);
        const result = await runner.run(["edit", "auto-parameters", "-v"], { design: d, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic edit auto-parameters failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({
          edges: parseAutoParameters(result.stderr),
          detail: result.stderr.trim(),
          design: d,
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_undo",
    {
      title: "Undo Poietic edit",
      description:
        "Undo the last edit transaction on the design. On poietic-tool v0.8+, each edit tool call is one " +
        "transaction, so one undo reverses one call. The pre-v0.8 poietic_set_attributes fallback creates " +
        "one transaction per attribute.",
      inputSchema: designArg,
    },
    async ({ design }) => {
      try {
        const d = await requireDesign(runner, design);
        const result = await runner.run(["edit", "undo"], { design: d, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic edit undo failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ undone: true, detail: result.stderr.trim(), design: d });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_redo",
    {
      title: "Redo Poietic edit",
      description: "Redo the last undone edit transaction on the design.",
      inputSchema: designArg,
    },
    async ({ design }) => {
      try {
        const d = await requireDesign(runner, design);
        const result = await runner.run(["edit", "redo"], { design: d, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic edit redo failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ redone: true, detail: result.stderr.trim(), design: d });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_arrange",
    {
      title: "Arrange Poietic objects",
      description:
        "Arrange nodes on the canvas. mode 'circle' lays out all (or the given) nodes in a circle; " +
        "align modes (left, center-horizontal, right, top, center-vertical, bottom, offset-horizontal, " +
        "offset-vertical, spread-horizontal, spread-vertical) align the given nodes.",
      inputSchema: {
        mode: z.string().describe("'circle' or an alignment mode (left, center-horizontal, right, top, center-vertical, bottom, offset-horizontal, offset-vertical, spread-horizontal, spread-vertical)."),
        refs: z.array(z.string()).optional().describe("Object IDs to arrange. Required for align modes; omit for circle to lay out all nodes."),
        spacing: z.number().optional().describe("Spacing between objects for align modes (default 10)."),
        ...designArg,
      },
    },
    async ({ mode, refs, spacing, design }) => {
      try {
        const d = await requireDesign(runner, design);
        const args = mode === "circle" ? ["edit", "layout", "--layout", "circle"] : ["edit", "align", mode];
        if (mode !== "circle" && spacing !== undefined) args.push("--spacing", String(spacing));
        for (const ref of refs ?? []) args.push(String(ref));
        const result = await runner.run(args, { design: d, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic arrange failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ arranged: mode, detail: result.stderr.trim(), design: d });
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
