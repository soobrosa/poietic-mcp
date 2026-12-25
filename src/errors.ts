/**
 * Error types mapped onto MCP tool errors.
 *
 * A process failure (missing binary, path refusal, fingerprint conflict, raw
 * command failure) is a `PoieticError`. A complete structured command result
 * whose `status` is `error` becomes a `PoieticCommandError`, carrying the
 * CLI's stable error object and design issues for the model.
 */
import type { CliError, CliIssue } from "./parse/result.js";

export class PoieticError extends Error {
  /** Verbatim stderr from the CLI, when the failure came from a process run. */
  readonly stderr?: string;
  readonly exitCode?: number;

  constructor(message: string, options?: { stderr?: string; exitCode?: number }) {
    super(message);
    this.name = "PoieticError";
    this.stderr = options?.stderr;
    this.exitCode = options?.exitCode;
  }
}

/** A complete `status: "error"` command result from the CLI. */
export class PoieticCommandError extends PoieticError {
  readonly cliError?: CliError;
  readonly issues: CliIssue[];

  constructor(
    message: string,
    options: { error?: CliError; issues?: CliIssue[]; stderr?: string; exitCode?: number },
  ) {
    super(message, options);
    this.name = "PoieticCommandError";
    this.cliError = options.error;
    this.issues = options.issues ?? [];
  }
}

/** The design changed outside this session; refuse to write. */
export class FingerprintConflictError extends PoieticError {
  constructor(designPath: string) {
    super(
      `The design changed outside this session (probably saved in the playground): ${designPath}. ` +
        `Re-read it (poietic_get_design) before writing.`,
    );
    this.name = "FingerprintConflictError";
  }
}

/** Requested path is outside the configured workspace. */
export class PathNotAllowedError extends PoieticError {
  constructor(p: string, workspace: string) {
    super(`Path is outside the allowed workspace (${workspace}): ${p}`);
    this.name = "PathNotAllowedError";
  }
}
