import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { PoieticError } from "../errors.js";

export function ok(content: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(content, null, 2) }],
  };
}

export function text(result: string): CallToolResult {
  return { content: [{ type: "text", text: result }] };
}

/** Map any thrown error onto an MCP `isError` result, stderr verbatim. */
export function toolError(err: unknown): CallToolResult {
  if (err instanceof PoieticError) {
    const parts = [err.message];
    if (err.stderr && err.stderr.trim()) parts.push(err.stderr.trimEnd());
    return { isError: true, content: [{ type: "text", text: parts.join("\n\n") }] };
  }
  const message = err instanceof Error ? err.message : String(err);
  return { isError: true, content: [{ type: "text", text: message }] };
}

export function mustGet<T>(args: Record<string, unknown> | undefined, key: string): T {
  const value = args?.[key];
  if (value === undefined || value === null) {
    throw new PoieticError(`Missing required argument: ${key}`);
  }
  return value as T;
}
