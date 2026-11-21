# Testing

Testing in this repository spans three levels: parser unit tests against recorded CLI output, integration tests that drive the real `poietic` binary, and end-to-end tests that rebuild entire models through the MCP tools. Everything runs under the built-in node:test runner — there is no separate test framework.

## Running the tests

```bash
npm test
```

This expands to:

```bash
node --test --test-reporter=spec dist/test/*.test.js src/test/*.test.mjs
```

The TypeScript tests compile into `dist/test/` via `npm run build`; the `.mjs` tests run from `src/test/` directly. Tests that need the `poietic` binary skip when it is missing (checked via `POIETIC_BIN`, default `~/.swiftpm/bin/poietic`), printing the skip reason. `npm run test:unit` and `npm run test:integration` isolate the compiled slices.

## Parser unit tests

`src/test/parsers.test.ts` tests the parsing layer against `fixtures/raw/`, a directory of 92 recorded stdout/stderr captures from the real CLI, produced by `fixtures/capture.sh` and `fixtures/capture2.sh`. Typical assertions include:

- `parseCreatedNode` matching the stderr line `Created node 4 in plane 2` from fixture `04-add-stock.err`.
- `parseCreatedEdge` accepting both the v0.8 `Created edge 42 in plane 2` form and the bare `Created edge 42` form, and rejecting the pre-v0.8 broken description `Created edge PoieticCore.TransientObject`.
- `parseVersionOutput` reading `0.8` / `0.8.1` / `0.9` version lines and returning `null` for pre-v0.8 builds that only print a usage error.
- Design normalization (`src/parse/design.ts`), CSV parsing (`src/parse/csv.ts`), and validate-issue parsing against their recorded counterparts.

When the CLI's output changes, capture the new behavior into `fixtures/raw/` and assert against what was actually printed — the fixtures are the contract. `fixtures/FINDINGS.md` documents observed behavior and which upstream versions changed it.

## Integration tests

`src/test/integration.test.ts` exercises the server against the installed binary rather than recordings. It needs `POIETIC_BIN` to resolve and skips otherwise.

## Model-rebuild tests

`src/test/capital.test.mjs` is the deepest test in the suite. It rebuilds the Meadows "Capital" model (Thinking in Systems, figures 42-45) from scratch through MCP tool calls — `poietic_new_design`, `poietic_add_node`, `poietic_connect`, `poietic_set_attributes` — starting from the committed original at `fixtures/originals/Capital.poietic`, then asserts that the rebuilt design validates and that its simulation reproduces the original's output **variable by variable**. This is an end-to-end guarantee: the tools, parsers, and CLI all have to agree for the numbers to match. It writes its rebuilt design into `fixtures/work/` and cleans up after itself.

`src/test/v09.test.mjs` covers poietic-tool v0.9 behaviors: creating edges with attributes via `poietic_connect`, unsetting attributes with `poietic_unset_attributes`, and the spaced-name handling around them. It probes `poietic --version` first and skips on anything below v0.9, so it is the reference for how to gate version-dependent behavior.

## Script drivers

Three scripts in `src/test/` are drivers rather than test files, run directly with node over stdio:

```bash
node src/test/smoke.mjs             # register + tiny model + simulate
node src/test/from-description.mjs  # build a model from prose only
node src/test/rpc.mjs               # spawnServer/call helpers used by the tests
```

`src/test/rpc.mjs` exports the `spawnServer` helper that the `.mjs` tests use to start `dist/index.js` as a subprocess and make JSON-RPC calls, so test and driver code share one server harness.
