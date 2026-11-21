# Parsers

The `src/parse/` layer converts raw CLI output into typed data structures. It exists because the tool layer never exposes raw CLI dumps to the model: reads go through one normalized format, simulation output is summarized, and stderr chatter is regexed into structured results.

## design.ts — export normalization

`src/parse/design.ts` normalizes `poietic export -o -` JSON via `parseDesign`. Export is the single read path — the codebase never parses `list` or `show` output.

The export JSON contains every snapshot ever created, because each edit derives a new plane. Normalization keeps only the snapshots referenced by the current plane, determined from the `current_plane` entry in `system_references`. If no current plane can be determined, it falls back to keeping the latest snapshot per object (highest `snapshot_id`).

Kept snapshots are split by their `topology` field:

- `node` → `NormalNode` (`{id, type, name, attributes}`)
- `edge` (with at least two `references`) → `NormalEdge` (`{id, type, origin, target, attributes}`)
- anything else → `unstructured`, same shape as nodes

Typed attributes are flattened to plain values. The result also carries `formatVersion`, `metamodel`, `planeId`, and `undoDepth`/`redoDepth` from the `undo` and `redo` system lists. Helpers `findEdge` (newest edge of a type between two nodes) and `resolveNode` (numeric ID, or exact name that must be unique) support the write tools.

## csv.ts — run output

`src/parse/csv.ts` parses `poietic run -f csv -o -` output. The header format changed at v0.8: up to v0.7 (and v0.8+ with `--all-variables`) the header is `simulation_step,time,time_delta,<observed variables...>`, while the v0.8+ default is `time,<object variables...>`. The parser handles this by name, not position: `simulation_step`, `time`, and `time_delta` are treated as bookkeeping columns and excluded from summaries; everything else is an observed variable. All cells must be numeric, otherwise parsing is a hard error.

`parseRunCsv` returns `columns`, all `rows`, and a per-variable `summary` (`{variable, initial, final, min, max}`). The summarizer exists so that 1000 raw simulation steps never flood model context by default — `poietic_run` returns the summary plus capped sample rows (`sampleRows` picks evenly spaced rows, always including the first and last).

## created.ts — creation confirmations

`src/parse/created.ts` regexes stderr from edit commands to learn which object IDs the CLI assigned:

- `edit add` → `Created node 4 in plane 2`
- `edit connect` → `Created edge 29 in plane 2` on v0.8+ (upstream fix `a4492c6`). Pre-v0.8 builds printed a broken ObjectID description — `Created edge PoieticCore.TransientObject` — and the numeric ID had to be recovered from an export. Both forms are matched by the regex, with the `in plane N` suffix optional.
- `edit auto-parameters -v` → `Connected parameter account (4) to interest (10), edge: 29` and the `Disconnected parameter ... from ...` counterpart.

`parseCreatedNode`, `parseCreatedEdge`, and `parseAutoParameters` return typed results; a null return means no confirmation was found, which the write tools treat as a failure rather than a silent success.

## issues.ts — validation output

`src/parse/issues.ts` parses `poietic validate` stderr. Success is the line `Plane is valid.` with exit 0. Failure output has the form:

```
DESIGN ISSUES:
[22] Stock (broken):
    error: Parameter 'nonexistent' is unknown or not connected
    error: Formula error: Unknown variable 'nonexistent'
Error: Simulation planning failed: 1 objects with errors
```

`parseIssues` turns each issue block into `{objectId, typeName, name, severity, message}` where severity is `error` or `warning`, and captures the trailing `Error: ...` line as a summary. The result is `{ok, issues, summary}`; `ok` is true only when there are no issues and the first line matches the valid marker.
