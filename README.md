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
cd poietic-tool && git checkout v0.12 && ./install  # installs to ~/.swiftpm/bin/poietic

# 2. Build this server
git clone https://github.com/soobrosa/poietic-mcp
cd poietic-mcp && npm install && npm run build
```

The server requires poietic-tool v0.12 or newer. It consumes the tool's
structured command results (`schema_version` 1) and reads design content
format `0.3.0` through `extract`; it does not support the old plane-era CLI.

## Configure

The server works with any MCP client. The command to register is always:

```
node <absolute-path-to>/poietic-mcp/dist/index.js
```

with optional environment variables (see below). Environment:

- `POIETIC_MCP_WORKSPACE` - allowlist root. Design paths and output paths
  must live inside it. Defaults to the server's working directory. Set it to
  a dedicated designs folder (e.g. `~/Documents/poietic-designs`) for a
  tight fence, or your home directory to work with designs anywhere.
- `POIETIC_BIN` - path to the `poietic` binary. Defaults to
  `~/.swiftpm/bin/poietic`.
- `POIETIC_DESIGN` - optional default design path, used when no current design
  is set.

### Claude Code

```bash
claude mcp add --scope user poietic \
  --env POIETIC_MCP_WORKSPACE=$HOME \
  --env POIETIC_BIN=$HOME/.swiftpm/bin/poietic \
  -- /opt/homebrew/bin/node /absolute/path/to/poietic-mcp/dist/index.js
```

Verify with `claude mcp list` (should show `poietic: ... - ✔ Connected`) or
`/mcp` inside a session. `--scope user` makes it available in all projects;
use `--scope project` to register it only for one repository (writes to that
repo's `.mcp.json`).

### Claude Desktop

Add the server to `~/Library/Application Support/Claude/claude_desktop_config.json`
(create the `mcpServers` key if absent), then **fully quit and reopen** the
app (Cmd+Q; MCP servers only start at launch):

```json
{
  "mcpServers": {
    "poietic": {
      "command": "/opt/homebrew/bin/node",
      "args": ["/absolute/path/to/poietic-mcp/dist/index.js"],
      "env": {
        "POIETIC_MCP_WORKSPACE": "/Users/you",
        "POIETIC_BIN": "/Users/you/.swiftpm/bin/poietic"
      }
    }
  }
}
```

The poietic tools appear under the tools icon in a chat.

### Factory Droid / other clients

Register the same command in the client's MCP settings (e.g. `.mcp.json` in
the workspace for Droid, project config for other clients):

```json
{
  "mcpServers": {
    "poietic": {
      "command": "node",
      "args": ["/absolute/path/to/poietic-mcp/dist/index.js"],
      "env": {
        "POIETIC_MCP_WORKSPACE": "/Users/you/Documents/poietic-designs",
        "POIETIC_BIN": "/Users/you/.swiftpm/bin/poietic"
      }
    }
  }
}
```

### Verifying the setup

From a terminal, drive the server directly like an MCP client would:

```bash
node src/test/smoke.mjs   # registers, builds a tiny model, simulates
```

## Using it

You do not invoke tools by name; you talk, and the agent picks the
`poietic_*` tools as the conversation turns to building models.

**A typical build request:**

> Create a new Poietic design called fishing.poietic in
> ~/Documents/poietic-designs and model the fishing economy from Thinking
> in Systems: a fleet (capital) that grows 5% per year, fish that regenerate
> as a function of fish density, harvest yield falling as fish get scarce,
> price rising as fish get scarce. Validate and simulate 200 years.

**A typical inspect-and-modify request:**

> Open Capital.poietic in ~/Downloads/_Converted/ThinkingInSystems, show me
> the structure, then double the initial resource and re-run the simulation.

**Working alongside Poietic Playground:** open the same design file in the
playground to see and edit the agent's work by hand. After saving in the
playground, the agent's next write is refused with a fingerprint conflict;
tell it to re-read the design (`poietic_get_design`) and continue. See
[PLAYGROUND.md](PLAYGROUND.md) for the handoff protocol.

**The guided recipe:** ask the agent to use the `build_stock_and_flow_model`
prompt for a description of a system. It encodes node roles (Stock vs
FlowRate vs Auxiliary), Flow vs Parameter edge semantics, formula syntax, and
the validate-then-run ordering - including two lessons learned the hard way:

- Node names can contain spaces. In formulas, wrap those names in curly
  braces, for example `{account balance} * {interest rate}`. Name matching is
  case-insensitive, and spaces and underscores normalize to the same name.
- `poietic_auto_parameters` does **not** wire Parameter edges into or out of
  GraphicalFunction nodes. After auto-parameters, validate; for each issue,
  connect the missing edge explicitly and re-validate.
- A stated growth-rate goal is usually a **net** rate. An investment goal of
  g% of the stock with d% depreciation yields net growth of (g - d)%; setting
  g = d freezes the stock. Gross goal = depreciation + desired growth.

**Tips:**

- Mention the design's folder so the agent stays inside the workspace fence.
- Ask for `poietic_validate` before simulating; the agent will usually do it
  unprompted, but a broken model fails in `poietic_run` with the same issues.
- Ask for results as summaries, not raw dumps - `poietic_run` already returns
  a per-variable summary with capped sample rows, and can write the full CSV
  to a file if you give it an `outputPath`.

## Tools

Session: `poietic_use_design` binds the current design (and snapshots a
content-hash fingerprint as the session baseline); every other tool takes an
optional `design` override. Content tools that read or edit a composite also
take an optional `composite` argument: a composite ID or composite version ID.
The default is the current version of the main composite. IDs are strings.

| Tool | Purpose |
|---|---|
| `poietic_metamodel(type?)` | Structured metamodel JSON (cached). Schema discovery; pass a type for one object type. |
| `poietic_inspect({ref, verbose?})` | Current structured inspect outline of one object (sections and text items). |
| `poietic_get_design()` | Normalized selected composite JSON: `{formatVersion, metamodel, compositeId, compositeVersionId, nodes[], edges[], unstructured[], ...}`. |
| `poietic_validate()` | `{ok, issues[]}` with structured issues (`identifier`, `severity`, `message`, `object?`, `hints[]`, `relatedObjectIds[]`). An invalid design is a normal result with `ok: false`. |
| `poietic_new_design({path, import?})` | Create a design with an empty main composite; becomes current. |
| `poietic_add_node({type, attributes})` | Create a node; returns `{objectId, compositeVersionId}`. |
| `poietic_connect({type, origin, target, attributes?})` | Create an edge; returns `{edgeId, compositeVersionId}`. |
| `poietic_set_attributes({ref, attributes})` | Set attributes in one transaction (one undo entry); returns `{objectId, compositeVersionId, attributes}`. |
| `poietic_unset_attributes({ref, attributes})` | Remove stored attribute values in one transaction; returns `{objectId, compositeVersionId, removed}`. |
| `poietic_remove({ref})` | Remove a node or edge (cascades edges); returns the removed and cascaded IDs. |
| `poietic_auto_parameters()` | Wire required parameter edges, drop unused ones; returns counts (`added`, `removed`, `missingUnnamed`), not edge IDs. |
| `poietic_undo()` / `poietic_redo()` | Move through history; returns the reached history head and main composite version. |
| `poietic_arrange({mode, refs?})` | `circle` layout or align modes; returns `{count, compositeVersionId?}`. |
| `poietic_run({...})` | Simulate with `startTime`, `finalTime`, `timeStep`, `euler`/`rk4`, and display/normalized names; summarize typed columns or write full CSV. |
| `poietic_export_svg({outputPath})` | SVG diagram export; returns `{svgPath, format}`. |
| `poietic_write_dot({outputPath?})` | Graphviz DOT (returned as text if no path); returns `{dotPath, format}` when written. |
| `poietic_extract({outputPath})` | Extract a composite version as a content-only design document. |
| `poietic_import({file, identity?, composite?})` | Import a design or extracted fragment into a composite version (identity default `auto`). |

Resources: `poietic://metamodel` (structured JSON), `poietic://features`
(formula operators, functions and variables as structured JSON),
`poietic://design/current`, `poietic://design/current/diagram.svg`.

The `Simulation` settings object uses `start_time`, `time_step`, and
`final_time`. `solver_type` accepts `euler` or `rk4`. `flow_scaling` accepts
`outflow_first` or `inflow_first`; set it when competing flows may exceed
available stock. The `steps` run option is deprecated, so prefer `finalTime`.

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
- **Structured errors.** Command failures carry the CLI's error object and
  design issues as structured data; process-level failures retain the CLI's
  stderr.
- **No silent nulls.** A create whose output cannot be parsed for the new
  object ID is a hard error.

## Development

```bash
npm run build        # tsc
npm test             # unit + integration (needs the poietic binary)
node src/test/smoke.mjs   # drives the built server over stdio
node src/test/from-description.mjs   # builds a model from prose only
```

Set `POIETIC_BIN` to the new poietic-tool binary when it is not the default
`~/.swiftpm/bin/poietic`; the integration tests need v0.12 or newer.

`fixtures/raw/` holds recorded stdout/stderr from the real CLI (see
`fixtures/FINDINGS.md` for observed behavior and deviations from the docs);
`fixtures/capture.sh` reproduces them. `src/test/capital.test.mjs` rebuilds
the Thinking in Systems Capital model through the MCP tools and asserts the
rebuilt simulation reproduces the committed original variable by variable.

### Troubleshooting

- **`poietic binary not found`** - build and install
  [poietic-tool](https://github.com/OpenPoiesis/poietic-tool), or point
  `POIETIC_BIN` at the binary.
- **`Path is outside the allowed workspace`** - the design path is not under
  `POIETIC_MCP_WORKSPACE`; move the file, or update the server's env in the
  client config (restart the client afterwards).
- **`The design changed outside this session`** - the file was saved
  externally (playground, another agent). Re-read it with
  `poietic_get_design`, then retry the write.
- **Validation issues about graphical functions** - run
  `poietic_auto_parameters`, then connect the missing GraphicalFunction edges
  explicitly (see the from-prose lessons under "Using it").
- **Claude Desktop shows no poietic tools** - the app loads MCP servers only
  at launch; quit fully (Cmd+Q) and reopen. Logs:
  `~/Library/Logs/Claude/mcp*.log`.

## Known limitations

- **No live playground drive.** The human reopens the file; the playground has
  no reload-on-change.
- **Concurrent editing is detected, not merged.** The fingerprint guard
  refuses the write; re-read and re-apply.
- **Multi-step agent edits are not atomic.** Each tool call is one
  transaction; one `undo` reverses one call.
- **`poietic_auto_parameters` reports counts only.** The structured result
  has `added`, `removed`, `missingUnnamed` and an optional
  `compositeVersionId`; it does not list the individual edge IDs. Use
  `poietic_get_design` to inspect the resulting edges.
- **`poietic_inspect` returns the current outline shape.** It is readable
  structured text, not typed attributes; `poietic_get_design` is the typed
  read path.
- **Typed design reads use the design content format.** `poietic_get_design`
  parses the v0.3 document produced by `extract`; it checks
  `format_version` and fails clearly if the content format changes.
- **Duplicate object names resolve arbitrarily upstream**, so name-based
  references are only safe when uniqueness is known. Prefer object IDs.
