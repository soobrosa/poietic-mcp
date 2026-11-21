# Getting started

This page covers installing the server, registering it with an MCP client, and verifying the setup. The full configuration reference lives in the repository's `README.md`.

## Prerequisites

- **Node >= 20.** The server is ESM-only (`"type": "module"` in `package.json`).
- **The `poietic` CLI, v0.9.** Built from [OpenPoiesis/poietic-tool](https://github.com/OpenPoiesis/poietic-tool), which is written in Swift and needs Swift 6.x on macOS 15+ or Linux. The default binary location is `~/.swiftpm/bin/poietic`.

Build and install the CLI first:

```bash
git clone https://github.com/OpenPoiesis/poietic-tool
cd poietic-tool && git checkout v0.9 && ./install
```

## Install and build the server

```bash
git clone https://github.com/soobrosa/poietic-mcp
cd poietic-mcp && npm install && npm run build
```

`npm run build` runs `tsc` and emits to `dist/`. The server binary is `dist/index.js`.

## Client configuration

The command to register is the same for every client:

```
node <absolute-path-to>/poietic-mcp/dist/index.js
```

with optional environment variables (see below).

### Claude Code

```bash
claude mcp add --scope user poietic \
  --env POIETIC_MCP_WORKSPACE=$HOME \
  --env POIETIC_BIN=$HOME/.swiftpm/bin/poietic \
  -- /opt/homebrew/bin/node /absolute/path/to/poietic-mcp/dist/index.js
```

Verify with `claude mcp list` (expect `poietic: ... - ✔ Connected`) or `/mcp` inside a session. `--scope user` makes the server available in all projects; `--scope project` limits it to one repository and writes to that repo's `.mcp.json`.

### Claude Desktop

Add the server to `~/Library/Application Support/Claude/claude_desktop_config.json` (create the `mcpServers` key if absent), then fully quit and reopen the app; MCP servers only start at launch.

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

### Other clients (generic `.mcp.json`)

Register the same command in the client's MCP settings, for example `.mcp.json` in the workspace:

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

## Environment variables

- **`POIETIC_MCP_WORKSPACE`** — the allowlist root. Design paths and export outputs must live inside it. Defaults to the server's working directory. Set it to a dedicated designs folder (for example `~/Documents/poietic-designs`) for a tight fence, or to your home directory to work with designs anywhere.
- **`POIETIC_BIN`** — path to the `poietic` binary. Defaults to `~/.swiftpm/bin/poietic`.
- **`POIETIC_DESIGN`** — optional default design path, used when no current design is set.

## Verifying the setup

From a terminal, drive the server directly the way an MCP client would:

```bash
node src/test/smoke.mjs
```

This registers the server, builds a tiny model, and simulates it.

## Running tests

```bash
npm test              # everything
npm run test:unit     # parser unit tests only
npm run test:integration
```

`npm test` runs `node --test` over the compiled suites in `dist/test/` plus the `.mjs` scripts in `src/test/`. Notable scripts:

- `src/test/parsers.test.ts` — parser fixtures.
- `src/test/integration.test.ts` — requires the poietic binary.
- `src/test/capital.test.mjs` — rebuilds the Meadows Capital model through the MCP tools and asserts the rebuilt simulation reproduces the committed original variable by variable.
- `src/test/smoke.mjs`, `src/test/rpc.mjs`, `src/test/v09.test.mjs`, `src/test/from-description.mjs` — stdio drives, including one that builds a model from prose only.
