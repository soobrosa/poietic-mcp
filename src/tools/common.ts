import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import path from "node:path";
import { z } from "zod";

import { PoieticCommandError, PoieticError } from "../errors.js";
import type { PoieticRunner } from "../poietic.js";
import { normalizeIssues } from "../parse/issues.js";

export function ok(content: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(content, null, 2) }],
  };
}

export function text(result: string): CallToolResult {
  return { content: [{ type: "text", text: result }] };
}

/** Map any thrown error onto an MCP `isError` result. */
export function toolError(err: unknown): CallToolResult {
  if (err instanceof PoieticCommandError) {
    const body: Record<string, unknown> = { issues: normalizeIssues(err.issues) };
    if (err.cliError) body.error = err.cliError;
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify(body, null, 2) }],
    };
  }
  if (err instanceof PoieticError) {
    const parts = [err.message];
    if (err.stderr && err.stderr.trim()) parts.push(err.stderr.trimEnd());
    return { isError: true, content: [{ type: "text", text: parts.join("\n\n") }] };
  }
  const message = err instanceof Error ? err.message : String(err);
  return { isError: true, content: [{ type: "text", text: message }] };
}

export const designArg = {
  design: z.string().optional().describe(
    "Path to the design file. Defaults to the current design (poietic_use_design) or POIETIC_DESIGN.",
  ),
};

export const compositeArg = {
  composite: z.string().optional().describe(
    "Composite ID or composite version ID. Defaults to the current version of the main composite.",
  ),
};

/** Resolve and require a design path for tools that operate on design content. */
export function requireDesign(runner: PoieticRunner, design?: string): string {
  const resolved = design ?? runner.getCurrentDesign();
  if (!resolved) {
    throw new PoieticError(
      "No design selected. Call poietic_use_design with a design path first (or set POIETIC_DESIGN).",
    );
  }
  return resolved;
}

/** Add the optional CLI composite selector to an argv array. */
export function pushComposite(args: string[], composite?: string): void {
  if (composite !== undefined) args.push("--composite", composite);
}

/** Resolve a user-supplied output path and refuse it outside the workspace. */
export function assertInWorkspace(runner: PoieticRunner, p: string): string {
  const resolved = path.resolve(p);
  const rel = path.relative(runner.workspace, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new PoieticError(`Path is outside the allowed workspace (${runner.workspace}): ${resolved}`);
  }
  return resolved;
}
