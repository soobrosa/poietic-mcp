# Phase 0 findings — observed, not inferred

All facts below are observed against `poietic` built from `OpenPoiesis/poietic-tool`
at HEAD as of 2026-08-28 (Swift 6.3.3, arm64-apple-macosx26.0).
Raw captures live in `fixtures/raw/` (captured by `capture.sh` and `capture2.sh`).

> **v0.8 update (2026-08-29, HEAD 9286deb).** Several findings below were fixed
> upstream in v0.8; the raw captures reflect the older build:
> - `edit connect` now prints the correct ID: `Created edge 29 in plane 2`
>   (a4492c6). The export-based workaround is only needed for pre-v0.8 builds.
> - The stderr-pipe crash is fixed (2c25fab); the server keeps file redirection.
> - `run` without `-V` now outputs time plus object variables only; internal
>   variables (`flow_adjusted_*`, bookkeeping) need `--all-variables` (e8f1951).
> - `edit set-multiple <ref> 'a=v' 'b=v'` applies several attributes in one
>   transaction (3eb0b8f); the server prefers it and falls back to `edit set`.
> - `edit auto-parameters` warns on stderr about missing unnamed parameter
>   connections (f588e20).
> - New `builtins` command lists operators, functions and variables (5daaacc);
>   `--version` exists (5658a86).

## Confirms the plan

- Stream separation holds: all data on stdout, all chatter (`infoPrint`,
  `errorPrint`, issues) on stderr. `export -o -` and `run -f csv -o -` give clean
  stdout.
- `Created node 4 in plane 2` — regex `^Created node (\d+) in plane (\d+)$` on
  stderr, exit 0.
- `edit set` success: `Property set in account: formula = 250` (stderr).
- `edit remove`: `Removed object: 22` + `Removed cascading: 22` (stderr).
- `edit undo` / `redo`: `Did undo` / `Did redo` (stderr).
- `validate` success: `Plane is valid.` (stderr), exit 0.
- `validate` failure (exit 1): issues on stderr in the form
  `[22] Stock (broken):\n    error: Parameter 'nonexistent' is unknown or not connected`
  followed by `Error: Simulation planning failed: 1 objects with errors`.
- Unknown object: `Error: Unknown object 'nosuch'`, exit 1. Usage errors exit 64.
- `metamodel [Type] -f markdown` works (also without a type); no JSON format.
- `export-svg` works without extra pictogram setup; stderr prints
  `Exporting to: <path>` / `Creating diagram...`.

## Corrects the plan

- **`edit set` is `<reference> <attribute-name> <value>`** — three separate
  arguments, not `attribute=value` pairs (plan §2 said assignments; that is only
  true for `edit add`).
- **`edit connect` does not print a usable edge ID.** The source prints
  `Created edge \(id)` but ObjectID's description renders as
  `PoieticCore.TransientObject`. Workaround: after a successful connect, export
  and pick the highest-`object_id` edge of that type whose `references` match
  `[origin, target]` (object IDs are monotonic; verified 4, 7, 10, 13, 16, 19…).
  Edge IDs *are* visible from `edit auto-parameters -v`
  (`Connected parameter account (4) to interest (10), edge: 29`).
- **Simulation does not hard-fail on unwired parameter edges.** Both a missing
  and an unused `Parameter` edge left `validate` and `run` green: the engine
  resolves variables by name. `auto-parameters` remains useful for model
  hygiene (removing stale edges), but the plan's "fails to plan" warning is
  overstated for this build. What does hard-fail: formulas referencing names
  that exist nowhere (`run` exits 1 with the same issue block as `validate`).

## New facts

- **The CLI crashes when its stderr is a pipe.** `infoPrint`/`errorPrint`
  synchronize a Foundation `NSFileHandle`, and with a pipe-backed stderr
  (what `execFile`/`spawn` pipes create) that throws
  `NSFileHandleOperationException: Invalid argument`, killing the process
  *after* the command already succeeded. TTYs and file redirects are fine.
  Consequence for the server: the spawn layer redirects child stdout/stderr
  to temp files and reads them back; it must never use pipes.
- **`.poietic` is a single JSON file** (`format_version: 0.2.0`,
  `metamodel: StockFlow`, `snapshots[]`, `planes[]`, `system_references`,
  `system_lists` with undo/redo plane stacks). Content-hash fingerprint is
  cheap and correct; no bundle handling needed.
- Export JSON edges carry `references: [originObjectId, targetObjectId]`.
- Attributes in export JSON are typed: `{"value": ..., "type": "string|int|double|bool|point"}`.
- `run` CSV columns: `simulation_step,time,time_delta,<observed variables...>,flow_adjusted_<id>…`.
- `run` options worth exposing: `--start-time`, `--steps`, `--time-delta`,
  `--solver` (default euler), `-V/--variable` (repeatable, names or IDs),
  `-p/--parameter` (`name=value` overrides), `--plane`.
- **`edit auto-parameters` does not wire graphical functions.** It connects
  parameter edges between regular nodes (verified: stock -> flow rate), but
  leaves GraphicalFunction inputs (`resource -> yield`) and edges out of
  graphical functions (`yield -> price`, `price -> profit`) unconnected, and
  those models then fail validation with
  `Missing required parameter connection` / `Unknown variable ...`. Discovered
  by building the Capital model from prose only (`src/test/from-description.mjs`);
  the recovery loop is: validate, connect the missing edges explicitly,
  re-validate. Upstream's original Capital model has these edges wired
  manually.
- Every edit transaction derives a new plane; undo/redo is a plane stack
  (`system_lists` `undo`/`redo` in the design file).
- `info` prints plane/snapshot counts to stdout — do not parse; use `export`.
