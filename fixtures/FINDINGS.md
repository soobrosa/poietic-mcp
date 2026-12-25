# Findings — observed, not inferred

Recorded against `poietic` v0.12.0 (poietic-tool branch `batch/cleanup-2026-12`).
The raw captures in `fixtures/raw/` were produced by `fixtures/capture.sh`.

## Structured command results

- `--json` result envelope: `schema_version` 1, `status` `ok` or `error`, optional
  `content: {kind, data}`, always `issues`, optional `error: {code, message, hints}`.
- IDs in command results are strings, including object, edge, composite and
  composite-version IDs.
- `status` is the command outcome. `validate` on an invalid design returns
  `status: "error"` with validation content and issues, and exits non-zero.
  A complete error result is therefore not the same thing as a failed process.
- Some command failures still use the generic code `tool_error` (for example an
  unknown object reference). The structured issue-carrying failures use
  `metamodel_issues` and `domain_issues`.
- `edit add` returns `{object_id, composite_version_id}`; `edit connect` returns
  `{edge_id, composite_version_id}`. No stderr parsing is needed for new IDs.
- `edit set`, `edit unset`, `edit remove`, `edit undo`/`redo`, `edit layout`/
  `align`, `edit create-composite`, `edit remove-composite`, `edit prune-history`
  and `edit auto-parameters` all have structured results.
- `edit auto-parameters` returns counts (`added`, `removed`, `missing_unnamed`,
  optional `composite_version_id`), not individual edge IDs.
- `inspect --json` currently returns a `TextOutline`: `{sections:[{title,
  items:[{title,value}]}]}`, not typed attributes. `--verbose` embeds the value
  type inside the text value.
- `metamodel --json` returns the encoded core metamodel (`content.kind`
  `metamodel` or `object_type`). This shape is near-final but still documented as
  an interim representation.

## Design content and composites

- `extract -o -` produces design content format `0.3.0` with `objects` only.
  Objects have `object_id`, `version_id`, `type`, `topology`, optional
  `references`, and typed `attributes` (`{type, value}`). It is not a command
  result envelope.
- The design file itself (v0.3) also contains `composites`, `roots` and
  `history`, but `extract` intentionally carries only content.
- `info --json` gives design metadata: `composite_id`, `composite_version_id`,
  `main_composite_id`, `roots`, `undoable_points_count`,
  `redoable_points_count`, and counts of objects/composites/versions.
- `--composite` accepts a composite ID (its current version) or a composite
  version ID. Commands default to the current version of the main composite.
- `new` creates an empty main composite by default. The payload is
  `{message, location}` and does not include the composite IDs.
- `import` defaults to `--identity auto`.
- The Capital fixture is v0.2 (plane era); v0.12 reads and migrates it.

## Output options

- `run --json` requires `--output <file>` or `--inline-result`; `-` is rejected.
  Inline content is `{time_settings, columns:[{name, type, values}]}`; column
  types are `double` or `variant`.
- `write-dot --json` and `export-svg --json` require an output file and return
  `{path, format}`.
- `metamodel` and `features` do not accept `--design`/`-d`; commands that read a
  design do.
- Errors raised during ArgumentParser argument validation (for example an
  unknown option) are plain text, not a command-result envelope.
