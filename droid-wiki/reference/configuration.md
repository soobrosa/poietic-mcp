# Configuration

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `POIETIC_MCP_WORKSPACE` | process cwd | Allowlist root. Every design and output path must resolve inside it; enforced by `assertAllowed` in `src/poietic.ts`. |
| `POIETIC_BIN` | `~/.swiftpm/bin/poietic` | Path to the `poietic` CLI binary from OpenPoiesis/poietic-tool. A missing binary produces an error naming this variable. |
| `POIETIC_DESIGN` | unset | Optional default design path, used when a tool call does not pass an explicit design and none has been bound with `poietic_use_design`. Still subject to the workspace allowlist; existence is not checked here (the CLI reports a clear error). |

All three are read in the `PoieticRunner` constructor in `src/poietic.ts`; each can also be passed as a constructor option.

## npm scripts

From `package.json`:

| Script | Command | Purpose |
|---|---|---|
| `build` | `tsc` | Compile TypeScript to `dist/`. |
| `start` | `node dist/index.js` | Run the MCP server over stdio. |
| `test` | `node --test --test-reporter=spec dist/test/*.test.js src/test/*.test.mjs` | Full suite: compiled unit and integration tests plus `.mjs` end-to-end drives. |
| `test:unit` | `node --test --test-reporter=spec dist/test/parsers.test.js` | Parser unit tests only (no CLI binary needed). |
| `test:integration` | `node --test --test-reporter=spec dist/test/integration.test.js` | Tests that invoke the real `poietic` binary. |

The project is ESM (`"type": "module"`), targets Node >= 20, and publishes its entry point as the `poietic-mcp` bin.

## v0.9 Simulation attributes

Simulation behavior is stored as attributes on the Simulation object in the design, and several `poietic_run` overrides map onto them (`src/tools/simulate.ts`):

| Attribute | Meaning |
|---|---|
| `start_time` | Time at which the simulation starts. |
| `time_step` | Integration step size. Overridable per run via the `timeStep` argument (must be positive). |
| `final_time` | Time at which the simulation ends. Overridable per run via `finalTime`, the preferred form over the deprecated `steps` count. |
| `solver_type` | Integrator: `euler` (default) or `rk4` (fixed fourth-order Runge-Kutta, added in poietic-tool v0.9). Overridable per run via `solver`. |
| `flow_scaling` | Ordering of coupled flows when a time step would drain a stock below zero: `outflow_first` or `inflow_first`. |
