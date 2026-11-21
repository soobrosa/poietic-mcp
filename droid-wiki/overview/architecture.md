# Architecture

The server is a TypeScript MCP layer over the `poietic` CLI. An MCP client talks to the server over stdio; the server translates tool calls into CLI invocations and parses their output. The `.poietic` design file is the shared state between the agent and a human working in Poietic Playground.

## Data flow

```mermaid
flowchart LR
    Client["MCP client<br/>(Claude Code, Desktop, Droid)"] <-- stdio --> Index["src/index.ts<br/>McpServer + StdioServerTransport"]
    Index --> Tools["src/tools/<br/>reads, writes, simulate, exchange"]
    Tools --> Runner["src/poietic.ts<br/>PoieticRunner"]
    Runner -- "spawn (argv only)" --> CLI["poietic CLI<br/>(poietic-tool v0.9, Swift)"]
    CLI --> File[".poietic design file"]
    File <-- open / reload --> Human["Human in<br/>Poietic Playground"]
    CLI --> Parse["src/parse/<br/>design, csv, created, issues"]
    Parse --> Tools
```

## `src/index.ts` — server entry

Creates an `McpServer` over `StdioServerTransport`, registers the four tool modules, resources, and prompts. It never logs to stdout, because stdout is the MCP transport; anything the server prints there would corrupt the protocol stream.

## `src/poietic.ts` — the CLI driver

`PoieticRunner` is the core (290 lines). Its responsibilities:

- **Process management.** Spawns the CLI with argv arrays only, no shell. Data comes on stdout; human-facing chatter goes to stderr and is passed through verbatim in errors rather than swallowed.
- **Per-design mutex.** An `async-mutex` per design serializes whole-file read-modify-write cycles, so two concurrent tool calls cannot interleave edits to the same design.
- **Fingerprint guard.** A content hash is recorded at `use_design` and write time and checked before every write. If the file changed outside the server (for example, a human saved in the playground), the write raises `FingerprintConflictError`. Conflicts are detected, never merged; the remedy is to re-read the design.
- **Workspace allowlist.** Design paths and export outputs must live under `POIETIC_MCP_WORKSPACE` (default: the server's working directory). Violations raise `PathNotAllowedError`.
- **Caches.** Metamodel markdown per type, the builtins cheat-sheet, and the CLI version probe are fetched once and reused.

## Tool modules (`src/tools/`)

- **`src/tools/reads.ts`** (98 lines): `poietic_metamodel`, `poietic_get_design`, `poietic_validate`.
- **`src/tools/writes.ts`** (460 lines, 11 tools): `poietic_new_design`, `poietic_add_node`, `poietic_connect` (with v0.9 edge attributes), `poietic_set_attributes` (a single transaction on v0.8+ via `edit set-multiple`), `poietic_unset_attributes` (v0.9+), `poietic_remove` (cascades edge deletion), `poietic_auto_parameters`, `poietic_undo`, `poietic_redo`, and `poietic_arrange`. One tool call equals one transaction and one undo entry.
- **`src/tools/simulate.ts`** (106 lines): `poietic_run` runs `run -f csv -o -` and returns a per-variable summary (initial, final, min, max) plus capped sample rows (default 100, maximum 1000). It supports overrides for `startTime`/`finalTime`/`timeStep`, solver `euler` or `rk4`, `nameFormat` display or normalized, and `parameters` overrides. Full CSV can optionally be written to `outputPath`. The `steps` argument is deprecated.
- **`src/tools/exchange.ts`**: `poietic_export_svg`, `poietic_write_dot` (stdout when no path is given), `poietic_export_plane`, `poietic_import_plane`.

`src/tools/common.ts` holds shared tool plumbing.

## Parse layer (`src/parse/`)

- **`src/parse/design.ts`** (173 lines): normalizes the JSON from `poietic export -o -`. The export contains every snapshot ever created (each edit derives a new plane), so it keeps only the snapshots referenced by the current plane's `system_references`, then splits nodes, edges, and unstructured content by topology. All reads go through this path; `list` and `show` output is never parsed.
- **`src/parse/csv.ts`** (81 lines): parses run CSV output. The header format changed at v0.8 to `time,<object variables...>`; internal variables require `--all-variables`. The summarizer exists so a thousand raw steps never reach model context by default.
- **`src/parse/created.ts`** (74 lines): regexes for creation confirmations on stderr, e.g. `Created node 4 in plane 2`. Edge IDs were broken before v0.8 (`PoieticCore.TransientObject`); both forms are matched.
- **`src/parse/issues.ts`** (66 lines): parses `poietic validate` stderr issue blocks such as `[22] Stock (broken): error: ...`.

## Resources and prompts

- **`src/resources.ts`**: `poietic://metamodel`, `poietic://builtins` (v0.8+), `poietic://design/current`, and `poietic://design/current/diagram.svg`.
- **`src/prompts.ts`**: the `build_stock_and_flow_model` recipe, which encodes node roles (Stock vs FlowRate vs Auxiliary), Flow vs Parameter edge semantics, curly-brace formula references for names with spaces, validate-then-run ordering, and the net-vs-gross growth-rate lesson.

## Errors

`src/errors.ts` defines `PoieticError` (verbatim stderr passthrough), `FingerprintConflictError`, and `PathNotAllowedError`.

## Code breakdown

The `src/` tree is 2,132 lines of TypeScript across 16 files:

| Area | Lines |
|---|---|
| `src/tools/` | 865 |
| `src/parse/` | 394 |
| `src/test/` | 819 |

The test total combines 522 lines of `.mjs` end-to-end scripts with the TypeScript unit and integration suites. Counting everything, `src/` holds 2,654 lines of TS and MJS.

## Recurring patterns

- Argv-only spawning and verbatim stderr passthrough; unparseable create output is a hard error, not a silent null.
- One tool call equals one transaction and one undo entry.
- Parse only `export -o -` for reads; summarize CSV before returning it to model context.
- Stream separation: data on stdout, chatter on stderr.
- Validate before running.
