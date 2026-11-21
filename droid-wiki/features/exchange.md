# Exchange formats

The exchange tools in `src/tools/exchange.ts` move a design into other formats or move planes between design files. None of them mutate the source design except `poietic_import_plane`, which writes into the target design.

## Planes

A plane is one diagram layer of a design. Every edit to a design derives a new snapshot, so a `.poietic` file's export JSON contains every snapshot ever created; `src/parse/design.ts` keeps only the snapshots referenced by the current plane's `system_references` and splits the rest into nodes, edges, and unstructured objects. Planes are the unit of exchange: `poietic_export_plane` writes one plane as a standalone design file, and `poietic_import_plane` brings it into another design.

## Diagram export

`poietic_export_svg` renders a plane as an SVG diagram to `outputPath`, which must be inside the workspace. Options: `plane` (default: current plane), `zoom` (percent, default 100), `pictogramScale` (default 0.5), and `pictograms` (path to a pictogram collection file from the Diagramming package). Without a pictogram collection the diagram renders with plain shapes.

## Graphviz DOT

`poietic_write_dot` writes the design graph as a Graphviz DOT file. It has no pictogram dependency, so it works everywhere the CLI works. Behavior differs by arguments:

- With `outputPath` - writes the DOT file inside the workspace and returns its path.
- Without `outputPath` - emits `-o -` to the CLI and returns the DOT source as the response text.

The `labels` option names the node attributes to use as labels, e.g. `["name"]`.

## Plane export and import

`poietic_export_plane` writes the current (or a named) plane to a `.poietic` file for later import. The underlying command is `export -o <path>` with an optional `--plane`.

`poietic_import_plane` imports a plane from another design file into the current design. Its `identity` mode controls how object IDs are treated:

- `require` (default) - object IDs must match between the files.
- `auto` - resolve identities automatically.
- `new` - re-identify objects, giving them fresh IDs.

Both paths are checked against the workspace allowlist before the CLI runs; `poietic_import_plane` additionally verifies the source file exists first. Because the import mutates the target design, it goes through the write path (mutex and fingerprint guard) rather than a plain invocation.

## Typical uses

- Give a human a diagram to look at: `poietic_export_svg` (or the `poietic://design/current/diagram.svg` resource for the current plane).
- Feed the graph to external tooling: `poietic_write_dot` piped into Graphviz.
- Reuse a submodel: export its plane from one design, import it into another - with `identity: "new"` when the target already contains objects with clashing IDs.
