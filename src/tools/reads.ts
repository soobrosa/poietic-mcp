/**
 * Read tools: metamodel discovery, normalized design reads, object detail and
 * validation.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { parseDesignInfo, parseDesign, type NormalDesign } from "../parse/design.js";
import { normalizeIssues } from "../parse/issues.js";
import { requireOkContent } from "../parse/result.js";
import { compositeArg, designArg, ok, requireDesign, pushComposite, toolError } from "./common.js";

export async function readDesign(
  runner: PoieticRunner,
  design: string | undefined,
  composite: string | undefined,
): Promise<NormalDesign> {
  const resolvedDesign = requireDesign(runner, design);

  const infoArgs = ["info"];
  pushComposite(infoArgs, composite);
  const infoEnvelope = await runner.runJson<Record<string, unknown>>(infoArgs, {
    design: resolvedDesign,
  });
  const infoContent = requireOkContent(infoEnvelope, "poietic info");
  const info = parseDesignInfo(infoContent.data);

  const extractArgs = ["extract", "-o", "-"];
  pushComposite(extractArgs, composite);
  const json = await runner.runForStdout(extractArgs, { design: resolvedDesign });

  return parseDesign(json, info);
}

export function registerReadTools(server: McpServer, runner: PoieticRunner): void {
  server.registerTool(
    "poietic_metamodel",
    {
      title: "Poietic metamodel",
      description:
        "Describe the Poietic metamodel as structured data. Pass a type name (e.g. Stock, FlowRate, " +
        "Auxiliary, Flow, Parameter) for a single type, or omit it for all types. This is the " +
        "schema-discovery path: check attribute names, types and edge rules here before setting " +
        "attributes. The result is the tool's structured metamodel/object_type content.",
      inputSchema: {
        type: z.string().optional().describe("Metamodel type name to describe (e.g. Stock). Omit for all."),
      },
    },
    async ({ type }) => {
      try {
        const cached = runner.metamodel(type);
        if (cached) return ok(cached);
        const args = ["metamodel"];
        if (type) args.push(type);
        const envelope = await runner.runJson<unknown>(args, { design: null });
        const content = requireOkContent(envelope, "poietic metamodel");
        runner.cacheMetamodel(type, content);
        return ok(content);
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
        "Read the selected composite as normalized JSON: " +
        "{formatVersion, metamodel, compositeId, compositeVersionId, mainCompositeId, roots[], " +
        "undoDepth, redoDepth, nodes[], edges[], unstructured[]}. Each node is {id, type, name, " +
        "attributes}; each edge is {id, type, origin, target, attributes}. IDs are strings. " +
        "Use the optional composite argument to read another composite or composite version; " +
        "the default is the current version of the main composite.",
      inputSchema: { ...designArg, ...compositeArg },
    },
    async ({ design, composite }) => {
      try {
        return ok(await readDesign(runner, design, composite));
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_inspect",
    {
      title: "Inspect Poietic object",
      description:
        "Describe one object in a composite version by ID (preferred) or unique name. The result " +
        "is the tool's current structured inspect outline (sections with title/value items); " +
        "it is intended for reading, not for typed attribute access. Use poietic_get_design for " +
        "typed attribute values.",
      inputSchema: {
        ref: z.string().describe("Object ID (preferred) or unique name."),
        verbose: z.boolean().optional().describe("Include stored value types in the outline."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ ref, verbose, design, composite }) => {
      try {
        const resolvedDesign = requireDesign(runner, design);
        const args = ["inspect"];
        pushComposite(args, composite);
        if (verbose) args.push("--verbose");
        args.push(ref);
        const envelope = await runner.runJson<unknown>(args, { design: resolvedDesign });
        const content = requireOkContent(envelope, "poietic inspect");
        return ok({ ...content, design: resolvedDesign });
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
        "Validate the selected composite version for issues (formula errors, unknown parameters, " +
        "metamodel or planning findings). Returns {ok, issues[]} where each issue is " +
        "{identifier, severity, message, object?, hints[], relatedObjectIds[]}. An invalid design " +
        "is a normal result with ok=false, not a tool failure. Run this after editing and before " +
        "simulating.",
      inputSchema: { ...designArg, ...compositeArg },
    },
    async ({ design, composite }) => {
      try {
        const resolvedDesign = requireDesign(runner, design);
        const args = ["validate"];
        pushComposite(args, composite);
        const envelope = await runner.runJson<{ valid: boolean }>(args, {
          design: resolvedDesign,
        });

        // An invalid validation is a complete result with content and issues,
        // not a command failure. Hard failures have no validation content.
        const content = envelope.content;
        if (content?.kind === "validation") {
          return ok({
            ok: content.data.valid,
            issues: normalizeIssues(envelope.issues),
          });
        }
        // A successful validation should always carry content; keep the
        // requireOkContent path for a malformed or failed result.
        const okContent = requireOkContent(envelope, "poietic validate");
        return ok({
          ok: okContent.data.valid,
          issues: normalizeIssues(envelope.issues),
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
