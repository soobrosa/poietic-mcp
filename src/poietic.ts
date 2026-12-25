/**
 * Spawn layer between MCP tools and the `poietic` CLI.
 *
 * Rules (each closes a specific failure mode):
 * - `spawn` with an argv array, never a shell string. Formulas contain
 *   `*`, spaces and parentheses; shell interpolation would be both a
 *   correctness bug and an injection hole.
 * - Per-design async mutex: every invocation is a whole-file
 *   read-modify-write; concurrent calls would silently lose edits.
 * - Fingerprint guard: record a content hash after each write. Before a
 *   write, if the file no longer matches, refuse - the design changed
 *   outside this session (probably saved in the playground).
 * - Path allowlist rooted at a configured workspace directory.
 * - Structured command results (`--json`) are parsed into an envelope; the
 *   exit code is not the sole success signal. Process-level failures still
 *   carry stderr via {@link PoieticError.stderr}.
 * - Commands that do not take a design (`metamodel`, `features`, `--version`)
 *   must be invoked with `{ design: null }`; the runner does not add `-d`.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir, tmpdir as osTmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { Mutex } from "async-mutex";

import { FingerprintConflictError, PathNotAllowedError, PoieticError } from "./errors.js";
import { parseEnvelope } from "./parse/result.js";
import type { CliContent, CliEnvelope } from "./parse/result.js";

export interface RunOptions {
  /**
   * Explicit design path. `undefined` uses the current design or
   * POIETIC_DESIGN; `null` means the command does not take a design at all
   * (for example `metamodel` and `features`).
   */
  design?: string | null;
  /** True for mutating commands: fingerprint check before, record after. */
  write?: boolean;
  /**
   * Accept that the design file may not exist yet (`poietic new`).
   * Implies `write`.
   */
  create?: boolean;
  /** Optional working directory for the invocation. */
  cwd?: string;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

const ABSENT = "<absent>";

export class PoieticRunner {
  /** Path to the `poietic` binary. */
  readonly bin: string;
  /** Allowlist root; every design and output path must live inside it. */
  readonly workspace: string;

  private currentDesign: string | null = null;
  /** Content hash recorded after our last write (or use_design). */
  private fingerprints = new Map<string, string>();
  private mutexes = new Map<string, Mutex>();
  /** Cache for structured metamodel content, keyed by type name (or "" for all). */
  private metamodelCache = new Map<string, CliContent>();
  /** Cache for the `features` cheat-sheet (static per CLI build). */
  featuresCache: string | null = null;
  /** Cached CLI version, or null until probed / if the probe failed. */
  private cliVersion: string | null = null;
  /** In-flight version probe, so concurrent callers share one spawn. */
  private versionProbe: Promise<string | null> | null = null;

  constructor(options?: { bin?: string; workspace?: string }) {
    this.bin = options?.bin
      ?? process.env.POIETIC_BIN
      ?? path.join(homedir(), ".swiftpm", "bin", "poietic");
    this.workspace = path.resolve(options?.workspace ?? process.env.POIETIC_MCP_WORKSPACE ?? process.cwd());
  }

  // ---------------------------------------------------------------- design

  /** Set the current design and snapshot its fingerprint as the session baseline. */
  async useDesign(designPath: string): Promise<string> {
    const resolved = this.assertAllowed(designPath);
    let st: Awaited<ReturnType<typeof fs.stat>>;
    try {
      st = await fs.stat(resolved);
    } catch {
      throw new PoieticError(`Design file does not exist: ${resolved}`);
    }
    if (!st.isFile()) {
      throw new PoieticError(`Design path is not a regular file: ${resolved}`);
    }
    this.currentDesign = resolved;
    this.fingerprints.set(resolved, await this.fingerprint(resolved));
    return resolved;
  }

  getCurrentDesign(): string | null {
    if (this.currentDesign) return this.currentDesign;
    const env = process.env.POIETIC_DESIGN;
    if (env) {
      const resolved = path.resolve(env);
      // Do not validate existence here; the CLI will report a clear error.
      // Still enforce the allowlist.
      try {
        return this.assertAllowed(resolved);
      } catch {
        return null;
      }
    }
    return null;
  }

  // ------------------------------------------------------------------- run

  async run(args: string[], options?: RunOptions): Promise<RunResult> {
    if (options?.create) options = { ...options, write: true };

    const designPath = this.resolveDesignPath(options?.design);
    if (designPath) this.assertAllowed(designPath);

    const mutex = this.mutexFor(designPath ?? "<no-design>");
    return mutex.runExclusive(async () => {
      let before: string | undefined;
      if (options?.write && designPath) {
        const known = this.fingerprints.get(designPath);
        if (known !== undefined) {
          before = await this.fingerprint(designPath);
          if (before !== known) {
            // Refresh so the agent can recover by re-reading, then refuse.
            this.fingerprints.set(designPath, before);
            throw new FingerprintConflictError(designPath);
          }
        }
      }

      const argv = [...args];
      if (designPath) argv.push("-d", designPath);

      const result = await this.exec(argv, options?.cwd);

      if (options?.write && designPath && result.code === 0) {
        this.fingerprints.set(designPath, await this.fingerprint(designPath));
      }
      return result;
    });
  }

  /** Run a read-only command and return stdout, failing on non-zero exit. */
  async runForStdout(args: string[], options?: RunOptions): Promise<string> {
    const result = await this.run(args, options);
    if (result.code !== 0) {
      throw new PoieticError(result.stderr.trim() || `poietic ${args[0]} failed`, {
        stderr: result.stderr,
        exitCode: result.code,
      });
    }
    return result.stdout;
  }

  /**
   * Run a command with `--json` and parse its structured result.
   *
   * The exit code is deliberately not used to decide success: `validate` exits
   * non-zero for an invalid design while still returning a complete result.
   * The caller inspects `status`, `content`, `issues` and `error`.
   */
  async runJson<Data = unknown>(
    args: string[],
    options?: RunOptions,
  ): Promise<CliEnvelope<Data>> {
    const result = await this.run([...args, "--json"], options);
    try {
      return parseEnvelope<Data>(result.stdout);
    } catch (err) {
      if (err instanceof PoieticError) {
        const detail = result.stderr.trim();
        throw new PoieticError(detail ? `${err.message}\n${detail}` : err.message, {
          stderr: result.stderr,
          exitCode: result.code,
        });
      }
      throw err;
    }
  }

  invalidateMetamodelCache(): void {
    this.metamodelCache.clear();
  }

  /**
   * Probe the CLI's version once (`poietic --version`, v0.8+). Returns the
   * version string, or null on any failure (old CLI, missing binary) -
   * callers must treat it as best-effort diagnostics.
   */
  async getVersion(): Promise<string | null> {
    if (this.cliVersion !== null) return this.cliVersion;
    this.versionProbe ??= (async () => {
      try {
        const result = await this.run(["--version"], { design: null });
        const version = parseVersionOutput(result.stdout) ?? parseVersionOutput(result.stderr);
        this.cliVersion = version;
        return version;
      } catch {
        return null;
      }
    })();
    return this.versionProbe;
  }

  metamodel(type: string | undefined): CliContent | undefined {
    return this.metamodelCache.get(type ?? "");
  }

  cacheMetamodel(type: string | undefined, content: CliContent): void {
    this.metamodelCache.set(type ?? "", content);
  }

  // -------------------------------------------------------------- internals

  /**
   * Run the binary with stdout/stderr redirected to temp files rather than
   * pipes. poietic-tool builds up to v0.7 synchronized a Foundation
   * FileHandle on stderr, which crashes (`NSFileHandleOperationException:
   * Invalid argument`) when stderr is a pipe, as `execFile` would set it up
   * (fixed upstream in v0.8, 2c25fab). File redirection matches how a human
   * runs the tool in a shell and keeps working with either build.
   */
  private async exec(argv: string[], cwd?: string): Promise<RunResult> {
    const outPath = path.join(osTmpdir(), `poietic-mcp-${process.pid}-${Date.now()}.out`);
    const errPath = path.join(osTmpdir(), `poietic-mcp-${process.pid}-${Date.now()}.err`);
    const outFd = await fs.open(outPath, "w");
    const errFd = await fs.open(errPath, "w");
    try {
      const code = await new Promise<number>((resolve, reject) => {
        const child = spawn(this.bin, argv, { cwd, stdio: ["ignore", outFd.fd, errFd.fd] });
        const timer = setTimeout(() => child.kill("SIGKILL"), 120_000);
        child.on("error", (err) => {
          clearTimeout(timer);
          if ((err as NodeJS.ErrnoException).code === "ENOENT") {
            reject(new PoieticError(
              `poietic binary not found at ${this.bin}. ` +
                `Build and install poietic-tool (https://github.com/OpenPoiesis/poietic-tool) ` +
                `or set POIETIC_BIN.`,
            ));
          } else {
            reject(err);
          }
        });
        child.on("close", (exitCode) => {
          clearTimeout(timer);
          resolve(exitCode ?? 1);
        });
      });
      const [stdout, stderr] = await Promise.all([
        fs.readFile(outPath, "utf8"),
        fs.readFile(errPath, "utf8"),
      ]);
      return { code, stdout, stderr };
    } finally {
      await outFd.close();
      await errFd.close();
      await fs.rm(outPath, { force: true });
      await fs.rm(errPath, { force: true });
    }
  }

  private resolveDesignPath(explicit?: string | null): string | null {
    if (explicit === null) return null;
    if (explicit) return path.resolve(explicit);
    return this.getCurrentDesign();
  }

  private assertAllowed(p: string): string {
    const resolved = path.resolve(p);
    const rel = path.relative(this.workspace, resolved);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new PathNotAllowedError(resolved, this.workspace);
    }
    return resolved;
  }

  private mutexFor(key: string): Mutex {
    let m = this.mutexes.get(key);
    if (!m) {
      m = new Mutex();
      this.mutexes.set(key, m);
    }
    return m;
  }

  private async fingerprint(designPath: string): Promise<string> {
    try {
      const data = await fs.readFile(designPath);
      return createHash("sha256").update(data).digest("hex");
    } catch {
      return ABSENT;
    }
  }
}

/**
 * Extract the version from `poietic --version` output (v0.8+ prints e.g.
 * `0.8` on stdout; usage errors land on stderr).
 */
export function parseVersionOutput(output: string): string | null {
  const m = /^\s*(\d[\w.-]*)\s*$/m.exec(output);
  return m ? m[1] : null;
}

/**
 * Encode an attribute value for the CLI's `edit add` / `edit set` value grammar.
 * Points are `"[x, y]"`, arrays and objects are JSON, everything else is
 * stringified as-is.
 */
export function encodeAttributeValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null || value === undefined) throw new PoieticError("Attribute value cannot be null/undefined");
  return JSON.stringify(value);
}
