# Security and safety model

poietic-mcp drives an external CLI on behalf of an LLM agent while a human may be editing the same file. The safety model is a set of small, verifiable rules in `src/poietic.ts`, `src/errors.ts`, and `src/tools/common.ts`, each closing a concrete failure mode.

## Argv-only spawning

The CLI is spawned with an argument array, never a shell string. Stock-and-flow formulas contain `*`, spaces, and parentheses (for example `{account balance} * {interest rate}`); with a shell these would be interpreted, which is both a correctness bug and an injection hole. With `spawn(this.bin, argv, ...)`, formulas are inert data.

## Path allowlist

Every design and output path must resolve inside the workspace root `POIETIC_MCP_WORKSPACE` (default: process cwd). `assertAllowed` in `src/poietic.ts` resolves the path and rejects it with `PathNotAllowedError` if `path.relative(workspace, resolved)` starts with `..` or is absolute. Design paths are checked before every invocation and again in `useDesign` before binding. An agent prompted by untrusted text cannot point tools at arbitrary filesystem locations.

## Fingerprint guard

Every CLI invocation is a whole-file read-modify-write of the `.poietic` file. Without a guard, a write racing a human's save in Poietic Playground would silently discard one side's edits. A SHA-256 content hash is recorded at bind and write time and checked before every write; on mismatch the server throws `FingerprintConflictError` with instructions to re-read via `poietic_get_design`. Conflicts are detected, never merged — the losing side must re-apply its changes deliberately. The mechanics are detailed in [poietic runner](systems/poietic-runner.md) and the workflow context in `PLAYGROUND.md`.

## Per-design mutex

Concurrent tool calls against the same design are serialized by an `async-mutex` `Mutex` per design path, covering the fingerprint check, the CLI run, and the hash update as one critical section. This prevents two in-flight calls from interleaving their read-modify-write cycles and losing edits even without any external editor involved.

## Verbatim error passthrough

`PoieticError` in `src/errors.ts` carries CLI stderr verbatim plus an exit code. `toolError` in `src/tools/common.ts` maps it onto an MCP `isError` result without paraphrasing. Upstream error messages are already informative; rewriting them risks losing diagnostic detail the agent needs.

## No silent nulls

Unparseable CLI output is a hard error, never a silent null. If a create command's stderr does not match a known confirmation pattern, or a CSV cell is non-numeric, the parser throws and the tool reports failure. An agent that believes a write succeeded when it did not is worse than one told to retry, so absence of expected structure is treated as failure. Missing required tool arguments fail the same way (`mustGet` in `src/tools/common.ts`).

## Bounded execution

Each CLI invocation has a 120-second timeout enforced with `SIGKILL`. stdout and stderr go to temp files rather than pipes, which avoids a v0.7-era crash when stderr is a pipe and also prevents a stalled child from blocking the server on unread pipes.
