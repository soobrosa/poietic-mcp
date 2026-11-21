# Patterns and conventions

The conventions in this repository exist to keep a subprocess-driving MCP server predictable: no shell interpretation, no invented CLI behavior, no context blowups, no silent data loss. New code should follow them.

## ESM with `.js` import specifiers

The package is `"type": "module"` and imports use explicit `.js` extensions even in TypeScript sources (e.g. `import { PoieticError } from "../errors.js";`). This is what lets tsc emit ESM that runs directly under Node without a loader.

## Zod schemas for tool inputs

Every MCP tool's input schema is declared with Zod in `src/tools/`. The Zod schema is both the advertised JSON schema sent to MCP clients and the runtime validation of arguments; keep the two uses in sync by not hand-writing schemas.

## Errors map onto MCP `isError` results, verbatim

`src/tools/common.ts` has the single mapping point, `toolError`: a `PoieticError` renders its message plus the CLI's stderr trimmed but otherwise unchanged; anything else renders its message string. Do not paraphrase, wrap, or summarize CLI stderr — agents debugging a failed call need the exact upstream text. Related errors live in `src/errors.ts`: `PoieticError` (verbatim stderr passthrough), `FingerprintConflictError`, `PathNotAllowedError`.

## Argv-only CLI spawning

The CLI is spawned with an argv array via `child_process`, never through a shell. Formulas routinely contain `*`, spaces, and parentheses; argv-only spawning means those are never interpreted. Preserve this invariant in any new code path that invokes `poietic`.

## Parse only `poietic export -o -` for reads

All design reads go through a single path: `export -o -` on stdout, normalized by `src/parse/design.ts`. Never parse `list` or `show` output — their formats are not the stable contract. The export contains every snapshot ever created (each edit derives a new plane), so the parser keeps only the snapshots referenced by the current plane's `system_references`, then splits nodes, edges, and unstructured objects by topology.

## Summarize CSV before returning to context

`poietic_run` returns a per-variable summary (initial/final/min/max) plus a capped number of sample rows (default 100, max 1000) rather than raw simulation output, with an optional `outputPath` for the full CSV. The summarizer in `src/parse/csv.ts` exists precisely so that thousands of raw steps never hit model context by default. Do not add a code path that dumps full CSV into a tool result.

## One tool call = one transaction

Each tool call performs one CLI transaction and produces one undo entry, so `poietic_undo` reverses exactly one call. Multi-attribute changes use `edit set-multiple` on v0.8+ (`poietic_set_attributes`), which is a single transaction; on older builds the server falls back to one `edit set` per attribute. Keep write tools from batching unrelated CLI mutations.

## Caches on `PoieticRunner`

`src/poietic.ts` caches three things per runner: the metamodel markdown per type, the builtins cheat-sheet, and the CLI version probe. These are stable per binary, so cache instead of re-spawning. The runner also owns the per-design `async-mutex` (every CLI call is a whole-file read-modify-write, so concurrent calls are serialized per design) and the fingerprint guard checked before every write.

## No silent nulls

A create whose output cannot be parsed for the new object ID is a hard error, not a null returned to the agent. This extends to the stream discipline learned from `fixtures/FINDINGS.md`: data on stdout, chatter on stderr, and parsers matched against recorded real output rather than assumed formats.
