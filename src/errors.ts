/**
 * Error types mapped onto MCP tool errors.
 *
 * Upstream `poietic` ToolError messages are already informative;
 * we pass stderr through verbatim rather than paraphrasing.
 */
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
