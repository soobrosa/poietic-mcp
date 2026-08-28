# poietic-mcp

An [MCP](https://modelcontextprotocol.io) server that lets an agent read, edit,
validate and simulate [Poietic](https://www.poietic.org/) Stock and Flow
designs, alongside a human working in
[Poietic Playground](https://github.com/OpenPoiesis/poietic-playground).

The design file is the integration point. The agent edits a `.poietic` file
through this server by driving the
[`poietic` CLI](https://github.com/OpenPoiesis/poietic-tool); the human opens
or reloads the same file in the playground. Agent edits, human views and
direct-manipulates; both sides re-read.

## Install

```bash
# 1. Build and install the poietic CLI (Swift 6.x, macOS 15+ or Linux)
git clone https://github.com/OpenPoiesis/poietic-tool
cd poietic-tool && ./install     # installs to ~/.swiftpm/bin/poietic

# 2. Build this server
npm install && npm run build
```

## Configure

Add to your MCP client config (e.g. `.mcp.json`, Claude Desktop, Factory):

```json
{
  "mcpServers": {
    "poietic": {
      "command": "node",
      "args": ["/absolute/path/to/poietic-mcp/dist/index.js"],
      "env": {
        "POIETIC_MCP_WORKSPACE": "/absolute/path/to/your/designs-folder",
        "POIETIC_BIN": "/Users/you/.swiftpm/bin/poietic"
      }
    }
  }
}
```

- `POIETIC_MCP_WORKSPACE` - allowlist root. Design paths and export outputs
  must live inside it. Defaults to the server's working directory.
- `POIETIC_BIN` - path to the `poietic` binary. Defaults to
  `~/.swiftpm/bin/poietic`.
- `POIETIC_DESIGN` - optional default design path, used when no current design
  is set.

## Tools

Session: `poietic_use_design` binds the current design (and snapshots a
content-hash fingerprint as the session baseline); every other tool takes an
optional `design` override.

| Tool | Purpose |
|---|---|
| `poietic_metamodel(type?)` | Metamodel as markdown (cached). Schema discovery. |
| `poietic_get_design()` | Normalized design JSON: `{nodes[], edges[], unstructured[]}`. |
| `poietic_validate()` | `{ok, issues[]}` with per-object formula/parameter errors. |
| `poietic_new_design({path, import?})` | Create an empty design; becomes current. |
| `poietic_add_node({type, attributes})` | Create a node; returns `{objectId, planeId}`. |
| `poietic_connect({type, origin, target})` | Create a Flow/Parameter edge; returns `{edgeId}`. |
| `poietic_set_attributes({ref, attributes})` | Set attributes; one undo entry per attribute. |
| `poietic_remove({ref})` | Remove a node or edge (cascades edges). |
| `poietic_auto_parameters()` | Wire required parameter edges, drop unused ones. |
| `poietic_undo()` / `poietic_redo()` | One tool call = one transaction. |
| `poietic_arrange({mode, refs?})` | `circle` layout or align modes. |
| `poietic_run({...})` | Simulate; per-variable summary + capped sample rows, optional full CSV to `outputPath`. |
| `poietic_export_svg({outputPath})` | SVG diagram export. |
| `poietic_write_dot({outputPath?})` | Graphviz DOT (stdout if no path). |
| `poietic_export_plane` / `poietic_import_plane` | Plane exchange between design files. |

Resources: `poietic://metamodel`, `poietic://design/current`,
`poietic://design/current/diagram.svg`.

Prompt: `build_stock_and_flow_model` - encodes node roles, Flow vs Parameter
edge semantics, formula syntax, and the validate-then-run ordering.

## Safety model

- **Argv only.** The CLI is spawned with an argv array; formulas containing
  `*`, spaces or parentheses are never interpreted by a shell.
- **Per-design mutex.** Every CLI invocation is a whole-file
  read-modify-write; concurrent calls are serialized per design.
- **Fingerprint guard.** After the first bind, any external change to the
  design file (e.g. the human saving in the playground) blocks writes with a
  clear error until the agent re-reads the design. Conflicts are detected,
  never merged.
- **Path allowlist.** Designs and outputs must be inside
  `POIETIC_MCP_WORKSPACE`.
- **Verbatim errors.** Non-zero CLI exits surface the CLI's stderr unchanged.
- **No silent nulls.** A create whose output cannot be parsed for the new
  object ID is a hard error.

## Development

```bash
npm run build        # tsc
npm test             # parser fixtures + integration (needs the poietic binary)
node src/test/smoke.mjs   # drives the built server over stdio
```

`fixtures/raw/` holds recorded stdout/stderr from the real CLI (see
`fixtures/FINDINGS.md` for observed behavior and deviations from the docs);
`fixtures/capture.sh` reproduces them.

## Known limitations

- **No live playground drive.** The human reopens the file; the playground has
  no reload-on-change.
- **Concurrent editing is detected, not merged.** The fingerprint guard
  refuses the write; re-read and re-apply.
- **Multi-step agent edits are not atomic.** N calls produce N undo entries;
  one `undo` reverses one.
- **`poietic_connect` cannot set edge attributes** (upstream TODO); use
  `poietic_set_attributes` with the returned edge ID.
- **Duplicate object names resolve arbitrarily upstream**, so name-based
  references are only safe when uniqueness is known. Prefer numeric IDs.
