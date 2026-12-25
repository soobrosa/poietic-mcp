# Changelog

## Unreleased — poietic-tool v0.12 structured output

### Breaking changes

- Require poietic-tool v0.12 or newer. The server now consumes structured
  `--json` command results (`schema_version` 1) and design content format
  `0.3.0`; plane-era CLI support is removed.
- Replace planes with composites throughout. Content tools take an optional
  `composite` argument (composite ID or composite version ID) and default to
  the current version of the main composite.
- Replace `poietic_export_plane` with `poietic_extract` and
  `poietic_import_plane` with `poietic_import`. The import identity default is
  now `auto`.
- Rename the `poietic://builtins` resource to `poietic://features`.
- Object and composite IDs in tool results are strings.
- Tool errors are structured: command failures carry the CLI error object and
  normalized design issues, rather than parsed stderr text.
- `poietic_metamodel` returns the structured JSON metamodel/object_type
  content instead of markdown. The metamodel resource is JSON as well.
- `poietic_validate` returns the new issue shape (`identifier`, `severity`,
  `message`, `object`, `hints`, `relatedObjectIds`). An invalid design remains
  a normal result with `ok: false`.
- `poietic_add_node`, `poietic_connect`, `poietic_set_attributes`,
  `poietic_unset_attributes`, `poietic_remove`, `poietic_undo`,
  `poietic_redo`, and `poietic_arrange` return the resulting composite
  version/history fields from structured results.
- `poietic_auto_parameters` reports `added`, `removed`, `missingUnnamed`, and
  the optional resulting version, not individual edge IDs.

### Added

- Add `poietic_inspect` for the current structured object outline.
- Add optional composite selection to content tools.
- Use the CLI's inline structured simulation result; keep per-variable
  summaries, capped sample rows and optional CSV output.
- Add `poietic_extract` and `poietic_import` for design content exchange.

### Tests

- Replace old flat-parser fixtures and tests with structured result, v0.3
  design-content and simulation-column tests.
- Cover structured validation errors, composite selection, undo/redo, edge
  attributes and attribute unsetting, the fingerprint guard, and the Capital
  model end to end against poietic-tool v0.12.

## Previous — poietic-tool v0.9

### Added

- Support edge attributes during `poietic_connect`.
- Add `poietic_unset_attributes` for removing stored attribute values.
- Expose `finalTime`, `timeStep`, `nameFormat`, and the fixed `rk4` solver
  through `poietic_run`.

### Changed

- Target poietic-tool v0.9 and document names containing spaces, including
  curly-braced references in formulas.
- Use the v0.9 Simulation attributes `start_time`, `time_step`, and
  `final_time`, with `solver_type` and optional `flow_scaling`.
- Prefer final simulation time over the deprecated step-count option.
- Migrate the Capital fixture and model-building examples to v0.9.

### Tests

- Cover spaced node names, normalized/display output names, RK4 simulation,
  edge attributes, attribute unsetting, and the migrated Capital model against
  poietic-tool v0.9.
