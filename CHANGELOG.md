# Changelog

## Unreleased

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
