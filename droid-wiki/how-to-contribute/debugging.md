# Debugging

A runbook for the failure modes that actually come up when developing or running poietic-mcp. Each entry names the symptom, the cause, and the fix.

## `poietic binary not found`

The server shells out to the `poietic` CLI for everything. If the binary is not installed or `POIETIC_BIN` points nowhere, every tool call fails at spawn time.

- Install poietic-tool (Swift 6.x, macOS 15+ or Linux): clone [OpenPoiesis/poietic-tool](https://github.com/OpenPoiesis/poietic-tool), check out the target tag (currently v0.9), and run `./install`, which puts the binary in `~/.swiftpm/bin/poietic`.
- Or set `POIETIC_BIN` in the MCP client's env config to wherever the binary lives.

Note that a green `npm test` run without the binary means the integration and model tests skipped, not that they passed.

## `Path is outside the allowed workspace`

Design paths and export outputs must live under `POIETIC_MCP_WORKSPACE` (the allowlist root; it defaults to the server's working directory). This is `PathNotAllowedError` from `src/errors.ts`, enforced in `src/poietic.ts`.

- Move the design file under the workspace root, or
- Change `POIETIC_MCP_WORKSPACE` in the client config (e.g. to a dedicated designs folder like `~/Documents/poietic-designs`, or the home directory for maximum reach), then restart the client so the env takes effect.

## `The design changed outside this session`

The fingerprint guard fired. At `poietic_use_design` (and after every write) the server snapshots a content hash of the design file; before each write it re-checks the hash. If the file changed externally — the human saved in Poietic Playground, or another process touched the file — the write is refused with a `FingerprintConflictError`.

The fix is to re-read, not to force the write:

1. Call `poietic_get_design` to load the current file contents (this re-arms the fingerprint baseline).
2. Retry the write.

Conflicts are detected, never merged. If the agent had uncommitted intentions, re-apply them after the re-read. `PLAYGROUND.md` documents the human-side handoff protocol this guard protects.

## Graphical-function validation issues

`poietic_auto_parameters` wires required parameter edges but does **not** connect Parameter edges into or out of GraphicalFunction nodes, so validation afterwards reports missing-parameter issues.

1. Run `poietic_auto_parameters`.
2. Run `poietic_validate`.
3. For each issue, create the missing edge explicitly with `poietic_connect`, then validate again.

The prompt `build_stock_and_flow_model` in `src/prompts.ts` encodes this sequence; if you find yourself fixing it by hand repeatedly, check that the agent is using the prompt.

## Claude Desktop shows no poietic tools

Claude Desktop loads MCP servers only at launch. Adding or changing the server config while the app is running has no effect until a full restart: Cmd+Q (closing the window is not enough), then reopen. Logs live at `~/Library/Logs/Claude/mcp*.log` if the server fails to start.

## Never log to stdout

If the server's stdout gets polluted (a stray `console.log` in `src/`), the stdio transport corrupts the MCP framing and the client sees garbage or a hung connection. stdout is reserved exclusively for JSON-RPC; all diagnostics must go to stderr. When debugging, add logging to stderr only, and check any new code path for stdout writes before merging.

## Quick diagnostics

```bash
poietic --version                     # binary present and which version
node src/test/smoke.mjs               # full stdio round-trip without an MCP client
npm run test:unit                     # parsers against fixtures, no binary needed
```
