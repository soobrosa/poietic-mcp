/**
 * Write tools: session binding, design creation, node/edge editing.
 *
 * Every mutation goes through the runner's per-design mutex and fingerprint
 * guard. New object and edge IDs come from the structured command result; the
 * old stderr-scraping and export-recovery paths are gone.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { encodeAttributeValue } from "../poietic.js";
import { PoieticError } from "../errors.js";
import { requireOkContent } from "../parse/result.js";
import {
  compositeArg,
  designArg,
  ok,
  pushComposite,
  requireDesign,
  toolError,
} from "./common.js";

const attributeValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.any()), z.record(z.any())])
  .describe("Attribute value. Points as [x, y]; arrays and objects are JSON-encoded; formulas are plain strings (wrap node names containing spaces in curly braces).");

function encodeAttributeAssignments(attributes: Record<string, unknown>): string[] {
  return Object.entries(attributes).map(([key, value]) => `${key}=${encodeAttributeValue(value)}`);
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
        "The design starts with one empty main composite. Optionally import one or more poietic " +
        "designs; their current main composite versions are combined into the new main composite.",
      inputSchema: {
        path: z.string().describe("Path for the new design file (inside the workspace). Must not exist yet."),
        import: z.array(z.string()).optional().describe("Paths of poietic designs to import into the new main composite."),
      },
    },
    async ({ path: designPath, import: imports }) => {
      try {
        if (!designPath) throw new PoieticError("Missing required argument: path");
        const args = ["new"];
        for (const imp of imports ?? []) args.push("-i", imp);
        const envelope = await runner.runJson<{ message: string; location: string }>(args, {
          design: designPath,
          create: true,
        });
        const content = requireOkContent(envelope, "poietic new");
        const resolved = await runner.useDesign(designPath);
        return ok({
          created: resolved,
          location: content.data.location,
          detail: content.data.message,
        });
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
        "with attributes. For a Simulation object use start_time, time_step, final_time, solver_type, " +
        "and flow_scaling ('inflow_first' or 'outflow_first'). " +
        "Typical attributes: name (string, required), formula (string, required - a constant like \"100\" " +
        "or an expression like \"account * rate\"), position ([x, y]). Node names may contain spaces; " +
        "quote them with curly braces in formulas, e.g. \"{account balance} * {interest rate}\". " +
        "Returns {objectId, compositeVersionId}. Thread the returned objectId into later calls; " +
        "prefer IDs when referring to objects.",
      inputSchema: {
        type: z.string().describe("Node type name from the metamodel (Stock, FlowRate, Auxiliary, ...)."),
        attributes: z.record(attributeValue).optional().describe("Attributes to set at creation, e.g. {\"name\": \"account\", \"formula\": \"100\"}."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ type, attributes, design, composite }) => {
      try {
        const d = requireDesign(runner, design);
        const args = ["edit", "add", type, ...encodeAttributeAssignments(attributes ?? {})];
        pushComposite(args, composite);
        const envelope = await runner.runJson<{ object_id: string; composite_version_id: string }>(args, {
          design: d,
          write: true,
        });
        const content = requireOkContent(envelope, "poietic edit add");
        return ok({
          objectId: content.data.object_id,
          compositeVersionId: content.data.composite_version_id,
          design: d,
        });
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
        "Optional edge attributes are set in the same transaction. Returns {edgeId, compositeVersionId}.",
      inputSchema: {
        type: z.string().describe("Edge type name from the metamodel (e.g. Flow, Parameter, ChartSeries)."),
        origin: z.string().describe("Origin node (ID or name)."),
        target: z.string().describe("Target node (ID or name)."),
        attributes: z.record(attributeValue).optional().describe("Edge attributes to set at creation."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ type, origin, target, attributes, design, composite }) => {
      try {
        const d = requireDesign(runner, design);
        const assignments = encodeAttributeAssignments(attributes ?? {});
        const args = ["edit", "connect", type, origin, target, ...assignments];
        pushComposite(args, composite);
        const envelope = await runner.runJson<{ edge_id: string; composite_version_id: string }>(args, {
          design: d,
          write: true,
        });
        const content = requireOkContent(envelope, "poietic edit connect");
        return ok({
          edgeId: content.data.edge_id,
          compositeVersionId: content.data.composite_version_id,
          design: d,
        });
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
        "All attributes in one call are applied in a single transaction (one undo history entry). " +
        "To set an edge attribute, use the edge's numeric ID (edges have no names). " +
        "Returns {objectId, compositeVersionId, attributes}.",
      inputSchema: {
        ref: z.string().describe("Object reference: numeric ID (preferred) or unique name."),
        attributes: z.record(attributeValue).describe("Attributes to set, e.g. {\"formula\": \"account * rate\"} or {\"position\": [120, 40]}."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ ref, attributes, design, composite }) => {
      try {
        const d = requireDesign(runner, design);
        const entries = Object.entries(attributes ?? {});
        if (entries.length === 0) throw new PoieticError("No attributes given.");
        const args = ["edit", "set", ref, ...encodeAttributeAssignments(attributes)];
        pushComposite(args, composite);
        const envelope = await runner.runJson<{
          object_id: string;
          composite_version_id: string;
          attributes: string[];
        }>(args, { design: d, write: true });
        const content = requireOkContent(envelope, "poietic edit set");
        return ok({
          objectId: content.data.object_id,
          compositeVersionId: content.data.composite_version_id,
          attributes: content.data.attributes,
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
        "letting optional attributes fall back to their defaults. " +
        "Returns {objectId, compositeVersionId, removed}.",
      inputSchema: {
        ref: z.string().describe("Object reference: numeric ID (preferred) or name."),
        attributes: z.array(z.string()).min(1)
          .refine((names) => new Set(names).size === names.length, "Attribute names must be unique.")
          .describe("Unique attribute names to remove."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ ref, attributes, design, composite }) => {
      try {
        const d = requireDesign(runner, design);
        const args = ["edit", "unset", ref, ...attributes];
        pushComposite(args, composite);
        const envelope = await runner.runJson<{
          object_id: string;
          composite_version_id: string;
          attributes: string[];
        }>(args, { design: d, write: true });
        const content = requireOkContent(envelope, "poietic edit unset");
        return ok({
          objectId: content.data.object_id,
          compositeVersionId: content.data.composite_version_id,
          removed: content.data.attributes,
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
        "its connected edges; the result lists the cascaded object IDs. " +
        "Returns {objectId, cascadedObjectIds, compositeVersionId}.",
      inputSchema: {
        ref: z.string().describe("Object reference: numeric ID (preferred) or unique name."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ ref, design, composite }) => {
      try {
        const d = requireDesign(runner, design);
        const args = ["edit", "remove", ref];
        pushComposite(args, composite);
        const envelope = await runner.runJson<{
          object_id: string;
          cascaded_object_ids: string[];
          composite_version_id: string;
        }>(args, { design: d, write: true });
        const content = requireOkContent(envelope, "poietic edit remove");
        return ok({
          objectId: content.data.object_id,
          cascadedObjectIds: content.data.cascaded_object_ids,
          compositeVersionId: content.data.composite_version_id,
          design: d,
        });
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
        "connections. Returns {added, removed, missingUnnamed, compositeVersionId?}; it reports counts, " +
        "not individual edge IDs. Use poietic_get_design to inspect the resulting edges.",
      inputSchema: { ...designArg, ...compositeArg },
    },
    async ({ design, composite }) => {
      try {
        const d = requireDesign(runner, design);
        const args = ["edit", "auto-parameters"];
        pushComposite(args, composite);
        const envelope = await runner.runJson<{
          added: number;
          removed: number;
          missing_unnamed: number;
          composite_version_id?: string;
        }>(args, { design: d, write: true });
        const content = requireOkContent(envelope, "poietic edit auto-parameters");
        return ok({
          added: content.data.added,
          removed: content.data.removed,
          missingUnnamed: content.data.missing_unnamed,
          compositeVersionId: content.data.composite_version_id ?? null,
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
        "Undo the last edit transaction on the design. Each edit tool call is one transaction, so one " +
        "undo reverses one call. Returns the reached history head and main composite version.",
      inputSchema: designArg,
    },
    async ({ design }) => {
      try {
        const d = requireDesign(runner, design);
        const envelope = await runner.runJson<{
          action: string;
          history_head_id?: string;
          main_composite_version_id?: string;
        }>(["edit", "undo"], { design: d, write: true });
        const content = requireOkContent(envelope, "poietic edit undo");
        return ok({
          action: content.data.action,
          historyHeadId: content.data.history_head_id ?? null,
          mainCompositeVersionId: content.data.main_composite_version_id ?? null,
          design: d,
        });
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
        const d = requireDesign(runner, design);
        const envelope = await runner.runJson<{
          action: string;
          history_head_id?: string;
          main_composite_version_id?: string;
        }>(["edit", "redo"], { design: d, write: true });
        const content = requireOkContent(envelope, "poietic edit redo");
        return ok({
          action: content.data.action,
          historyHeadId: content.data.history_head_id ?? null,
          mainCompositeVersionId: content.data.main_composite_version_id ?? null,
          design: d,
        });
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
        ...compositeArg,
      },
    },
    async ({ mode, refs, spacing, design, composite }) => {
      try {
        const d = requireDesign(runner, design);
        const args = mode === "circle" ? ["edit", "layout", "--layout", "circle"] : ["edit", "align", mode];
        if (mode !== "circle" && spacing !== undefined) args.push("--spacing", String(spacing));
        for (const ref of refs ?? []) args.push(String(ref));
        pushComposite(args, composite);
        const envelope = await runner.runJson<{ count: number; composite_version_id?: string }>(args, {
          design: d,
          write: true,
        });
        const content = requireOkContent(envelope, "poietic arrange");
        return ok({
          arranged: mode,
          count: content.data.count,
          compositeVersionId: content.data.composite_version_id ?? null,
          design: d,
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
