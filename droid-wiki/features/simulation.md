# Simulation

`poietic_run` in `src/tools/simulate.ts` executes a design with the `poietic` CLI (`run -f csv -o -`), parses the CSV output, and returns a summary sized for a model's context window. It is the only simulation tool; everything else on the surface is reads, writes, or exchange.

## Validate first

A model with formula errors fails in `poietic_run` with the same issues `poietic_validate` would report. The intended order is validate, then run; the `build_stock_and_flow_model` prompt encodes this ordering, and the tool description repeats it. Calling `poietic_run` on a broken design surfaces the CLI's stderr verbatim as a hard error.

## Input parameters

| Parameter | Effect |
|---|---|
| `startTime`, `finalTime`, `timeStep` | Override the design's start, end, and step. `finalTime` must be >= `startTime`. |
| `steps` | Deprecated by poietic-tool v0.9. Mutually exclusive with `finalTime`. Prefer `finalTime`. |
| `solver` | `euler` (default) or `rk4`. RK4 is fixed in v0.9. |
| `variables` | Restrict output columns to specific nodes by name. Without it, output contains time plus all object variables. |
| `allVariables` | With no `variables`, also include internal and built-in variables (the CSV needs `--all-variables` for these). |
| `nameFormat` | `display` (original column names, default) or `normalized`. |
| `parameters` | Per-node overrides, e.g. `{"rate": 0.05}`. Stocks get a new initial value; other nodes are affected only at t=0 and then recomputed from their formulas. |
| `plane` | Plane name or ID to run (default: current plane). |
| `sampleRows` | Max sample rows returned, default 100, hard cap 1000. |
| `outputPath` | Also write the full CSV here. Must resolve inside the workspace allowlist. |

## What comes back

The CSV is parsed by `src/parse/csv.ts`. The header format changed at v0.8: columns are now `time` followed by object variables. The response is:

- `rowCount` and `columns` - the full shape of the run.
- `summary` - per-variable initial, final, min, and max values.
- `rows` - capped sample rows picked from the parsed output (default 100, max 1000).
- `csvPath` - set only when `outputPath` was given and the write succeeded.

The summarizer exists so raw steps never flood the model's context: a 200-year run at a small time step can produce thousands of rows, and by default the agent sees 100 of them plus the summary statistics. When the full series matters, pass `outputPath` and read the file directly - the path is checked against the workspace allowlist before writing.

## Error handling

Two argument errors are raised locally before any CLI invocation: passing both `finalTime` and `steps`, and `finalTime` below `startTime`. Everything else comes from the CLI: a non-zero exit raises with the CLI's stderr unchanged, which is where formula errors and unknown parameter names appear. That is another reason to validate first - `poietic_validate` gives structured `{ok, issues[]}` output, while a failed run gives raw stderr.
