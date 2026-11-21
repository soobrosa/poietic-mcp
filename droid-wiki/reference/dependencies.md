# Dependencies

## Runtime dependencies

From `package.json`:

| Package | Version | Role |
|---|---|---|
| `@modelcontextprotocol/sdk` | `^1.12.0` | MCP server SDK: `McpServer`, `StdioServerTransport`, tool/result types used across `src/index.ts` and `src/tools/`. |
| `zod` | `^3.24.0` | Input schemas for every tool registration. |
| `async-mutex` | `^0.5.0` | The per-design `Mutex` in `src/poietic.ts` that serializes whole-file read-modify-write cycles. |

## Dev dependencies

| Package | Version | Role |
|---|---|---|
| `@types/node` | `^22.0.0` | Node type definitions (>= 20 engines target, typed against 22). |
| `typescript` | `^5.6.0` | Compiler invoked by the `build` script (`tsc` to `dist/`). |

## External runtime dependency: the poietic binary

The server has a runtime dependency that npm does not install: the `poietic` CLI from [OpenPoiesis/poietic-tool](https://github.com/OpenPoiesis/poietic-tool), a Swift program. It is located via `POIETIC_BIN` (default `~/.swiftpm/bin/poietic`) and expected to be built and installed by the user, typically with `swift build` and a copy into `~/.swiftpm/bin`.

poietic-mcp targets poietic-tool **v0.9**, and the code carries accommodations for the v0.7–v0.9 span: CSV header changes at v0.8 (`src/parse/csv.ts`), the fixed edge-ID confirmation at v0.8 (`src/parse/created.ts`), the v0.8 crash-on-piped-stderr workaround in `exec` (`src/poietic.ts`), and v0.9 features such as `rk4` solver support, `edit set-multiple` transactions, and `poietic_unset_attributes`. When the binary is missing, the error from `exec` names `POIETIC_BIN` and the upstream repository so the fix is obvious.
