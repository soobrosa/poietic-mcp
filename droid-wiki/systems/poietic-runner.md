# Poietic runner

`src/poietic.ts` implements `PoieticRunner`, the spawn layer between the MCP tools and the `poietic` CLI. Every tool call in `src/tools/` goes through it. Its header comment states the design rules, each of which closes a specific failure mode observed against real CLI builds.

## Argv-only exec

The CLI is spawned with an argument array via `spawn(this.bin, argv, ...)` in the private `exec` method. There is no shell string anywhere. Formulas passed as arguments contain `*`, spaces, and parentheses (for example `{account balance} * {interest rate}`); shell interpolation would be both a correctness bug and an injection hole.

`exec` also redirects stdout and stderr to temp files rather than pipes. poietic-tool builds up to v0.7 synchronized a Foundation `FileHandle` on stderr, which crashed (`NSFileHandleOperationException: Invalid argument`) when stderr was a pipe, as `execFile` would set it up. The bug was fixed upstream in v0.8 (commit `2c25fab`), but file redirection matches how a human runs the tool in a shell and keeps working with either build. Each invocation is bounded by a 120-second `SIGKILL` timer, and a missing binary produces an actionable error naming `POIETIC_BIN` and the upstream repository.

## Per-design async-mutex

Every CLI invocation is a whole-file read-modify-write of the `.poietic` file, so concurrent calls against the same design would silently lose edits. `mutexFor(key)` lazily creates one `Mutex` from `async-mutex` per design path (or the key `"<no-design>"` for design-less commands), and `run()` wraps the entire check-execute-update cycle in `mutex.runExclusive`. Different designs do not block each other.

## Fingerprint guard

A SHA-256 content hash of the design file is recorded:

- at `useDesign()` time, as the session baseline;
- after every successful write command (exit code 0), by re-hashing the file.

Before a write, `run()` recomputes the hash and compares it against the recorded one. On mismatch it refreshes the recorded hash so the agent can recover, then throws `FingerprintConflictError` from `src/errors.ts` with the message "The design changed outside this session (probably saved in the playground)... Re-read it (poietic_get_design) before writing."

The conflict is detected, never merged. `PLAYGROUND.md` documents why: the file is the only channel between agent and playground, and a silent read-modify-write would discard whichever side saved second. A new design (`create: true`) is exempt from the pre-check because no baseline exists yet; it implies `write`.

## Path allowlist

`assertAllowed(p)` resolves a path and computes `path.relative(workspace, resolved)`; if the relative path starts with `..` or is absolute, it throws `PathNotAllowedError`. The workspace root is `POIETIC_MCP_WORKSPACE`, defaulting to the process cwd. Design paths (explicit or from `POIETIC_DESIGN`) are checked before every run, and `useDesign` checks again before binding.

## Caches

- **Metamodel** — markdown per type name (empty key for all types), stored by `cacheMetamodel` / read by `metamodel`; `invalidateMetamodelCache` clears it.
- **Builtins** — a cheat-sheet cached per CLI build (`builtinsCache`).
- **Version probe** — `getVersion()` runs `poietic --version` once; an in-flight probe promise is shared across concurrent callers so overlapping calls trigger a single spawn. The probe is best-effort and returns `null` on any failure; `parseVersionOutput` extracts the version string from either stream.

## Write-call sequence

```mermaid
sequenceDiagram
    participant T as Tool (writes.ts)
    participant R as PoieticRunner
    participant M as Mutex (per design)
    participant C as poietic CLI
    participant F as Design file

    T->>R: run(args, {write: true})
    R->>M: acquire (runExclusive)
    M->>R: granted
    R->>F: fingerprint (sha256)
    alt hash differs from recorded
        R->>F: refresh recorded hash
        R-->>T: FingerprintConflictError
    else hash matches (or no baseline)
        R->>C: spawn argv + [-d design]
        C->>F: whole-file read-modify-write
        C-->>R: exit code, stdout/stderr (temp files)
        R->>F: fingerprint (sha256) — record new hash
        M->>R: release
        R-->>T: RunResult
    end
```

Non-zero exit becomes a `PoieticError` (via `runForStdout`) with stderr attached verbatim; `src/tools/common.ts` maps it onto an MCP `isError` result.
