# Glossary

Terms used across poietic-mcp, the `poietic` CLI, and Poietic's Stock and Flow domain.

## Design

A `.poietic` file holding a Poietic model: nodes, edges, planes, and snapshots. The design file is the integration point between the agent and the human; both sides read and write the same file.

## Plane

One page of a design's structure. A design can contain multiple planes. When importing or exporting, `poietic_export_plane` and `poietic_import_plane` move a single plane's contents.

## Snapshot

A persisted state of a design at a point in time. Every edit derives a new plane, so a full `export -o -` contains every snapshot ever created. `src/parse/design.ts` filters these down to the snapshots referenced by the current plane's `system_references`.

## Stock

A node that accumulates over time, such as `fish` or `capital`. Stocks are the state of the model; their values are read at each simulation step.

## FlowRate

A node that fills or drains a Stock over time, such as `harvest` or `births`. In the recipe in `src/prompts.ts`, choosing between Stock and FlowRate is the first modeling decision.

## Auxiliary

A computed value that is neither a Stock nor a FlowRate, used to express intermediate quantities such as `fish density`.

## GraphicalFunction

A node that defines a curve mapping an input to an output, used for relationships that are easier to draw than to write as a formula. Note that `poietic_auto_parameters` does not wire Parameter edges into GraphicalFunction nodes.

## Flow edge vs Parameter edge

The two edge kinds in the metamodel:

- **Flow** edges connect a FlowRate into and out of a Stock, defining what accumulates and what drains.
- **Parameter** edges feed a value (a Stock, Auxiliary, or constant) into a node's formula, making that value available as an input.

## Auto-parameters

The `poietic_auto_parameters` tool. It wires Parameter edges from upstream nodes into a node's formula so referenced names become available as inputs. It deliberately does not wire Parameter edges into GraphicalFunction nodes.

## Fingerprint guard

The safety mechanism in `src/poietic.ts`. A content hash of the design is recorded at `use_design` and write time and checked before every write. If the file changed outside the server, for example when a human saved from Poietic Playground, the write fails with `FingerprintConflictError`. Conflicts are detected, never merged; the remedy is to re-read the design with `poietic_get_design`.

## Workspace allowlist

The path fence enforced by `src/poietic.ts`. Design paths and export outputs must live under `POIETIC_MCP_WORKSPACE` (default: the server's working directory). Violations raise `PathNotAllowedError`.

## Metamodel

Poietic's type system: which node and edge types exist and what attributes each carries. Exposed via `poietic_metamodel` and the `poietic://metamodel` resource, and cached per type by the server.

## Builtins

The built-in functions available in formulas, exposed via the `poietic://builtins` resource (v0.8+) and cached as a cheat-sheet.

## poietic-tool

The upstream Swift project ([OpenPoiesis/poietic-tool](https://github.com/OpenPoiesis/poietic-tool)) that provides the `poietic` CLI. The server targets v0.9 and drives it as an external process, spawned with argv arrays only.

## Poietic Playground

The human-facing GUI ([OpenPoiesis/poietic-playground](https://github.com/OpenPoiesis/poietic-playground)) for viewing and direct-manipulating a design. The human opens or reloads the same `.poietic` file the agent edits. `PLAYGROUND.md` in the repository documents the handoff protocol.

## stdio transport

The MCP transport used by `src/index.ts`: the client and server communicate over the process's stdin and stdout. This is why the server never logs to stdout; the stream carries only MCP protocol data, and diagnostics go to stderr.
