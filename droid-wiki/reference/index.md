# Reference

This section holds lookup material for poietic-mcp: how the server is configured, what the simulation attributes mean, and what it depends on.

- [Configuration](configuration.md) — environment variables (`POIETIC_MCP_WORKSPACE`, `POIETIC_BIN`, `POIETIC_DESIGN`), npm scripts from `package.json`, and the v0.9 simulation attributes (`start_time`, `time_step`, `final_time`, `solver_type`, `flow_scaling`).
- [Dependencies](dependencies.md) — runtime and dev npm dependencies, plus the external `poietic` binary from OpenPoiesis/poietic-tool that the server requires but npm does not install.

For the internal architecture, see the [systems section](../systems/index.md); for the safety rules the server enforces, see [security and safety model](../security.md).
