# Model editing workflow

All design mutations go through the write tools in `src/tools/writes.ts`. Each tool call spawns one CLI command that performs a whole-file read-modify-write under the runner's per-design mutex, so the workflow is strictly sequential: add nodes, connect edges, set formulas, wire parameters, validate.

## Create a design

`poietic_new_design` creates an empty Stock and Flow design at a path that must not exist yet, and binds it as the current design. An optional `import` array names `.poietic` plane files to import into the first plane. If the CLI exits non-zero, the tool raises with the CLI's stderr verbatim; there is no partially-created design to clean up because binding only happens after a successful creation.

For an existing design, start with `poietic_use_design` instead (see [the tool surface overview](index.md#session-model)).

## Add nodes

`poietic_add_node` takes a `type` from the metamodel (Stock, FlowRate, Auxiliary, GraphicalFunction, or unstructured types like Simulation) plus an optional `attributes` record. Typical attributes are `name`, `formula`, and `position`. On success it returns `{objectId, planeId}` parsed from the CLI's confirmation on stderr; thread the numeric `objectId` into later calls rather than referring to nodes by name, because duplicate names resolve arbitrarily upstream.

The confirmation is parsed by regexes in `src/parse/created.ts`. If the command exits zero but the stderr does not match the expected `Created ...` pattern, the tool refuses to continue and raises a hard error - a create with an unparseable confirmation is never reported as success with a null ID.

For a v0.9 `Simulation` settings object, the attributes are `start_time`, `time_step`, `final_time`, `solver_type` (`euler` or `rk4`), and `flow_scaling` (`inflow_first` or `outflow_first`).

## Connect edges

`poietic_connect` creates an edge between two nodes given as IDs or names. The common edge types:

- **Flow** - between a FlowRate and a Stock; direction is the direction of material flow (origin FlowRate into a Stock is an inflow; origin Stock into a FlowRate is an outflow).
- **Parameter** - from a value node to the node whose formula references it.
- **ChartSeries** - attaches a series to a chart.

On poietic-tool v0.9+, optional `attributes` are set in the same transaction as the edge creation. The tool returns `{edgeId, planeId}`.

The pre-v0.8 workaround: older builds printed a broken object ID in the confirmation (the `PoieticCore.TransientObject` description), so the server falls back to exporting the design, resolving the origin and target nodes, and locating the new edge by type and endpoints in `src/parse/design.ts`. If that lookup fails too, the call is a hard error. On v0.8+ this path is never taken.

## Set and unset attributes

`poietic_set_attributes` applies a record of attribute assignments to one object referenced by numeric ID (preferred) or unique name. On poietic-tool v0.8+ the server uses `edit set-multiple`, so all attributes land in a single transaction and one undo reverses the whole call; the response reports `mode: "single-transaction"`. On older builds the server detects that the subcommand is unknown (exit 64 or an "unknown subcommand" stderr) and falls back to per-attribute `edit set` calls, reporting `mode: "per-attribute-fallback"` with one undo entry per attribute. To set an edge attribute, use the edge's numeric ID - edges have no names.

`poietic_unset_attributes` (v0.9+) removes explicitly stored values so optional attributes fall back to their defaults, in one transaction.

Attribute values are encoded for the CLI by `encodeAttributeValue` in `src/poietic.ts`: points as `[x, y]`, arrays and objects JSON-encoded, formulas as plain strings. Formulas reference other nodes by name; names containing spaces are wrapped in curly braces, as in `{account balance} * {interest rate}`.

## Remove objects

`poietic_remove` deletes a node or edge by ID or unique name. Removing a node also removes its connected edges - the CLI reports `Removed cascading`.

## Wire parameters

`poietic_auto_parameters` runs `edit auto-parameters -v`: it connects required Parameter edges for every variable referenced by a formula and disconnects Parameter edges that no formula uses. The parsed created/removed edge IDs come back in the response. Run it after editing formulas or connections; a model with unwired parameters is not well-formed even if a simulation happens to succeed.

One caveat from `src/prompts.ts` and the README: auto-parameters does **not** wire Parameter edges into or out of GraphicalFunction nodes. After auto-parameters, validate; for each reported issue, connect the missing edge explicitly with `poietic_connect` and validate again.

## Undo and redo

`poietic_undo` and `poietic_redo` walk the design's edit history. On v0.8+ one tool call equals one transaction, so one undo reverses one call - including a multi-attribute `poietic_set_attributes`. The pre-v0.8 per-attribute fallback creates one history entry per attribute, so undoing a five-attribute set there takes five undos.

## Arrange

`poietic_arrange` has two modes:

- `circle` runs `edit layout --layout circle` over all nodes, or the given `refs`.
- Align modes (`left`, `center-horizontal`, `right`, `top`, `center-vertical`, `bottom`, `offset-horizontal`, `offset-vertical`, `spread-horizontal`, `spread-vertical`) run `edit align` on the given `refs`, with optional `spacing` (default 10).

Arrangement is cosmetic - it changes `position` attributes only - but it matters for the human reading the diagram in Poietic Playground.
