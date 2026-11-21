# Systems

The systems section covers the internal building blocks of poietic-mcp: the process layer that drives the `poietic` CLI, the parsers that turn CLI output into typed data, and the error taxonomy that maps failures onto MCP results.

## PoieticRunner

`src/poietic.ts` contains `PoieticRunner`, the class every tool goes through to invoke the CLI. It owns four mechanisms, each closing a specific failure mode:

- **Argv-only exec** — the CLI is spawned with an argument array, never a shell string, because formulas contain `*`, spaces, and parentheses.
- **Per-design mutex** — every invocation is a whole-file read-modify-write, so calls against the same design are serialized with `async-mutex`.
- **Fingerprint guard** — a SHA-256 hash of the design file is recorded at bind and write time and checked before every write, so changes made outside the session are detected rather than overwritten.
- **Path allowlist** — designs and output paths must resolve inside `POIETIC_MCP_WORKSPACE`.

The full walkthrough, including a sequence diagram of a write call, is in [poietic runner](poietic-runner.md).

## The parse/ layer

Four modules in `src/parse/` convert CLI output into data the tool layer can use:

| Module | Input | Purpose |
|---|---|---|
| `src/parse/design.ts` | `poietic export -o -` JSON | Keeps only snapshots referenced by the current plane, then splits nodes, edges, and unstructured objects by topology |
| `src/parse/csv.ts` | `poietic run -f csv -o -` output | Parses run CSV (with v0.8+ header changes) and produces per-variable summaries so raw steps never flood model context |
| `src/parse/created.ts` | stderr from edit commands | Regexes creation confirmations, covering both the pre-v0.8 broken edge-ID form and the v0.8+ form |
| `src/parse/issues.ts` | `poietic validate` stderr | Parses issue blocks into `{objectId, typeName, name, severity, message}` |

Details in [parsers](parsers.md).

## Error taxonomy

`src/errors.ts` defines three error classes, all extending `PoieticError`:

- `PoieticError` — carries verbatim CLI stderr and an exit code; the tool layer in `src/tools/common.ts` passes it through to the MCP client without paraphrasing.
- `FingerprintConflictError` — the design changed outside this session; the message tells the agent to re-read with `poietic_get_design` before writing.
- `PathNotAllowedError` — a requested path resolves outside the workspace allowlist.

## Cross-links

The tool surface built on top of these systems is documented in the features section: reads (`poietic_metamodel`, `poietic_get_design`, `poietic_validate`), writes (11 tools in `src/tools/writes.ts`), simulation (`poietic_run` in `src/tools/simulate.ts`), and exchange (`src/tools/exchange.ts`).
