# poietic-mcp

poietic-mcp is a TypeScript MCP server that lets an LLM agent read, edit, validate, and simulate Poietic Stock and Flow designs (`.poietic` files) by driving the external `poietic` CLI. It is built for agents working alongside a human in [Poietic Playground](https://github.com/OpenPoiesis/poietic-playground), where both sides work on the same design file.

## What it does

The server registers a set of `poietic_*` tools with any MCP client:

- **Reads** (`src/tools/reads.ts`): fetch the metamodel, read the current design, and run validation.
- **Writes** (`src/tools/writes.ts`): create designs, add nodes, connect them, set attributes, auto-generate parameters, undo/redo, and auto-arrange.
- **Simulation** (`src/tools/simulate.ts`): run the model and return a per-variable summary plus capped sample rows instead of raw step data.
- **Exchange** (`src/tools/exchange.ts`): export SVG, write Graphviz DOT, and import/export planes.

Every tool call is translated into an invocation of the `poietic` CLI (Swift, from [OpenPoiesis/poietic-tool](https://github.com/OpenPoiesis/poietic-tool), targeted at v0.9). The server is a thin, careful driver: it spawns the CLI with argv arrays only, passes stderr through verbatim, and parses stdout through a small layer in `src/parse/`.

## The design file as the integration point

There is no IPC between the agent and the human. The `.poietic` file is the only channel:

- The agent edits the file through this server.
- The human opens or reloads the same file in Poietic Playground.
- Agent edits, human views and direct-manipulates; both sides re-read.

Because two writers share one file, the server records a content fingerprint when a design is opened or written, and refuses to write if the file changed underneath it. See [architecture.md](architecture.md) for how the fingerprint guard and the per-design mutex work, and [glossary.md](glossary.md) for terminology.

## Who uses it

The intended pairing is an agent (via Claude Code, Claude Desktop, Factory Droid, or any MCP client) and a human in Poietic Playground. The agent builds structure from a prose description, validates, and simulates; the human inspects and edits the model graphically. See [getting-started.md](getting-started.md) to install and configure.

## Repository layout

- `src/index.ts` — server entry point over stdio.
- `src/poietic.ts` — CLI driver: process management, mutex, fingerprints, allowlist, caches.
- `src/tools/` — the MCP tool surface.
- `src/parse/` — CLI output parsers.
- `src/resources.ts`, `src/prompts.ts` — MCP resources and the guided modeling recipe.
- `src/test/` — unit, integration, and end-to-end stdio tests.
- `fixtures/` — recorded CLI behavior and the original Capital model.

## Pages

- [Architecture](architecture.md) — components, data flow, and code breakdown.
- [Getting started](getting-started.md) — prerequisites, install, client configuration, verification.
- [Glossary](glossary.md) — project and domain terms.
