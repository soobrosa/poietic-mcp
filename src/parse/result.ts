/**
 * Parsers and helpers for the poietic-tool structured command result.
 *
 * The CLI's `--json` result is an envelope:
 *
 *   {
 *     "schema_version": 1,
 *     "status": "ok" | "error",
 *     "content": { "kind": "...", "data": ... },   // optional
 *     "issues": [ ... ],
 *     "error": { "code": "...", "message": "...", "hints": [...] }  // optional
 *   }
 *
 * `status` describes the command outcome, not merely whether the process
 * exited cleanly. A validation can return a complete `status: "error"` result
 * with content and issues. Callers decide whether that is a model-facing
 * failure or a normal result.
 */
import { PoieticCommandError, PoieticError } from "../errors.js";

/**
 * Command-result schema version understood by this server.
 *
 * Reminder: the tool's design content format is a separate versioned contract
 * (`SUPPORTED_DESIGN_FORMAT_VERSION`). Current policy is that a design-format
 * change must be considered together with the command schema so foreign
 * consumers can detect it. The tool/core sources should carry the same
 * reminder.
 */
export const SUPPORTED_SCHEMA_VERSION = 1;

export interface CliObjectReference {
  id: string;
  type?: string;
  name?: string;
}

export interface CliIssue {
  identifier: string;
  severity: "error" | "warning";
  message: string;
  object?: CliObjectReference;
  hints: string[];
  related_object_ids: string[];
}

export interface CliError {
  code: string;
  message: string;
  hints: string[];
}

export interface CliContent<Data = unknown> {
  kind: string;
  data: Data;
}

export interface CliEnvelope<Data = unknown> {
  schema_version: number;
  status: "ok" | "error";
  content?: CliContent<Data>;
  issues: CliIssue[];
  error?: CliError;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

/**
 * Parse and lightly validate a command result. Throws `PoieticError` when the
 * output is not a complete result for a schema version we understand.
 */
export function parseEnvelope<Data = unknown>(stdout: string): CliEnvelope<Data> {
  const text = stdout.trim();
  if (!text) {
    throw new PoieticError("poietic returned no structured command result");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PoieticError(
      "poietic did not return a structured JSON result; the installed binary may be older than v0.12",
    );
  }

  if (!isRecord(raw)) {
    throw new PoieticError("poietic returned a non-object command result");
  }
  if (typeof raw.schema_version !== "number") {
    throw new PoieticError("poietic command result has no numeric schema_version");
  }
  if (raw.schema_version !== SUPPORTED_SCHEMA_VERSION) {
    throw new PoieticError(
      `Unsupported poietic command-result schema version ${raw.schema_version}; ` +
        `this server supports schema version ${SUPPORTED_SCHEMA_VERSION}. ` +
        "Update poietic-mcp or install a matching poietic-tool.",
    );
  }
  if (raw.status !== "ok" && raw.status !== "error") {
    throw new PoieticError(`poietic command result has unsupported status '${String(raw.status)}'`);
  }
  if (!Array.isArray(raw.issues)) {
    throw new PoieticError("poietic command result is missing its issues array");
  }
  for (const issue of raw.issues) {
    if (
      !isRecord(issue) ||
      typeof issue.message !== "string" ||
      (issue.severity !== "error" && issue.severity !== "warning")
    ) {
      throw new PoieticError("poietic command result contains a malformed issue");
    }
  }
  if (raw.content !== undefined) {
    if (
      !isRecord(raw.content) ||
      typeof raw.content.kind !== "string" ||
      !("data" in raw.content)
    ) {
      throw new PoieticError("poietic command result contains malformed content");
    }
  }
  if (raw.error !== undefined) {
    if (
      !isRecord(raw.error) ||
      typeof raw.error.code !== "string" ||
      typeof raw.error.message !== "string" ||
      !isStringArray(raw.error.hints)
    ) {
      throw new PoieticError("poietic command result contains a malformed error");
    }
  }

  return raw as unknown as CliEnvelope<Data>;
}

/**
 * Return the content of a successful command result. A failed command, or a
 * successful command without content, becomes a structured command error.
 */
export function requireOkContent<Data>(
  envelope: CliEnvelope<Data>,
  command = "poietic",
): CliContent<Data> {
  if (envelope.status === "ok" && envelope.content) {
    return envelope.content;
  }
  if (envelope.status === "ok") {
    throw new PoieticCommandError(`${command} succeeded without result content`, {
      issues: envelope.issues,
    });
  }
  throw new PoieticCommandError(envelope.error?.message ?? `${command} failed`, {
    error: envelope.error,
    issues: envelope.issues,
  });
}
