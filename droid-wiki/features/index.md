# MCP tool surface

The poietic-mcp server exposes 20 MCP tools that let an agent read, edit, validate, and simulate Poietic Stock and Flow designs, plus four resources and one prompt. The tools are thin wrappers that drive the `poietic` CLI; this page maps the surface and explains the session model that ties it together.

## Tool groups

```mermaid
flowchart LR
    A[poietic-mcp<br/>MCP server] --> B[Reads<br/>src/tools/reads.ts]
    A --> C[Writes<br/>src/tools/writes.ts]
    A --> D[Simulate<br/>src/tools/simulate.ts]
    A --> E[Exchange<br/>src/tools/exchange.ts]
    B --> B1[poietic_metamodel]
    B --> B2[poietic_get_design]
    B --> B3[poietic_validate]
    C --> C1[poietic_use_design]
    C --> C2[poietic_new_design]
    C --> C3[poietic_add_node]
    C --> C4[poietic_connect]
    C --> C5[poietic_set_attributes]
    C --> C6[poietic_unset_attributes]
    C --> C7[poietic_remove]
    C --> C8[poietic_auto_parameters]
    C --> C9[poietic_undo / poietic_redo]
    C --> C10[poietic_arrange]
    D --> D1[poietic_run]
    E --> E1[poietic_export_svg]
    E --> E2[poietic_write_dot]
    E --> E3[poietic_export_plane / poietic_import_plane]
```

| Group | Source file | Tools | Purpose |
|---|---|---|---|
| Reads | `src/tools/reads.ts` | `poietic_metamodel`, `poietic_get_design`, `poietic_validate` | Schema discovery, normalized design reads, error checking |
| Writes | `src/tools/writes.ts` | `poietic_use_design`, `poietic_new_design`, `poietic_add_node`, `poietic_connect`, `poietic_set_attributes`, `poietic_unset_attributes`, `poietic_remove`, `poietic_auto_parameters`, `poietic_undo`, `poietic_redo`, `poietic_arrange` | Session binding and all design mutations |
| Simulate | `src/tools/simulate.ts` | `poietic_run` | Run a simulation and return summarized results |
| Exchange | `src/tools/exchange.ts` | `poietic_export_svg`, `poietic_write_dot`, `poietic_export_plane`, `poietic_import_plane` | Move designs in and out of other formats |

Counting `poietic_undo` and `poietic_redo` separately gives 20 tools: 3 reads, 12 writes (including `poietic_use_design`), 1 simulate, 4 exchange.

Every tool call spawns one `poietic` CLI invocation. Reads and exchanges run as plain invocations; writes go through the runner's per-design mutex and fingerprint guard (see `src/poietic.ts`).

## Session model

`poietic_use_design` binds a design path (inside the `POIETIC_MCP_WORKSPACE` allowlist) as the session's current design and snapshots the file's content hash as a fingerprint baseline. From that point on, every other tool operates on the current design by default. Two things can break the binding:

- No design has been bound and `POIETIC_DESIGN` is unset. Tools that mutate the design raise `No design selected. Call poietic_use_design ... first`.
- The file changed outside the session (a human saved it in Poietic Playground). The fingerprint guard refuses the next write with a fingerprint conflict error until the agent re-reads the design with `poietic_get_design`.

Besides the implicit current design, every tool except `poietic_use_design` and `poietic_new_design` takes an optional `design` string that overrides the target file for that one call. `poietic_new_design` creates a file at an explicit path and binds it as the new current design.

## Resources and prompts

Four resources are registered in `src/resources.ts`:

- `poietic://metamodel` - the full metamodel as markdown
- `poietic://builtins` - formula operators, functions, and built-in variables (poietic-tool v0.8+)
- `poietic://design/current` - the current design as normalized JSON
- `poietic://design/current/diagram.svg` - the current plane rendered as SVG

One prompt, `build_stock_and_flow_model` (`src/prompts.ts`), encodes the Stock and Flow modeling recipe as a reusable workflow.

## Version sensitivity

The server targets poietic-tool v0.9 and degrades gracefully on older builds:

- `poietic_set_attributes` uses `edit set-multiple` (single transaction) on v0.8+, falling back to per-attribute `edit set` calls on older builds.
- `poietic_unset_attributes` requires v0.9+.
- Edge attributes in `poietic_connect` require v0.9+.
- `poietic://builtins` requires v0.8+.
- The `steps` run option is deprecated in v0.9; prefer `finalTime`.
- Pre-v0.8 builds printed a broken edge ID in creation confirmations, requiring an export round-trip to recover the ID (see `src/parse/created.ts`).

## Where to go next

- [Model editing workflow](model-editing.md) - building and changing a design
- [Simulation](simulation.md) - running models and reading results
- [Exchange formats](exchange.md) - SVG, DOT, and plane interchange
- [Resources and prompts](resources-and-prompts.md) - fixed data channels and the modeling recipe
