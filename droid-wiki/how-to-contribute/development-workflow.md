# Development workflow

The day-to-day cycle in this repository is: branch, edit TypeScript, rebuild with tsc, run tests, and exercise the server through the smoke drivers. There is no CI here — all of it runs locally.

## Build

```bash
npm run build
```

This runs `tsc` over `src/` and emits ESM JavaScript into `dist/`. The package is pure ESM (`"type": "module"` in `package.json`), Node >= 20, and the compiled entry point is `dist/index.js`, which is also what MCP clients register as the server command.

Two structural things to know about the compiled layout:

- Tests written in TypeScript (`src/test/parsers.test.ts`, `src/test/integration.test.ts`) compile to `dist/test/`, and the fixture paths in them are resolved relative to the compiled file, so `dist/test/` must be two levels below the repo root — it is.
- The `.mjs` test files in `src/test/` run from source and are not compiled.

## Test

```bash
npm test
```

This runs `node --test --test-reporter=spec dist/test/*.test.js src/test/*.test.mjs`: the compiled parser and integration tests plus the source-driven `.mjs` tests. The integration tests and the end-to-end model tests (`src/test/capital.test.mjs`, `src/test/v09.test.mjs`) need the `poietic` binary; they skip with a clear reason when it is missing, so a green run without the binary proves less than it looks. Point `POIETIC_BIN` at an installed binary (default `~/.swiftpm/bin/poietic`) for full coverage.

There are narrower scripts when you only want one slice:

```bash
npm run test:unit         # parser fixtures only (dist/test/parsers.test.js)
npm run test:integration  # dist/test/integration.test.js
```

## Smoke drives

The smoke scripts start the built server as a subprocess and talk MCP over stdio, exactly like a real client:

```bash
node src/test/smoke.mjs             # register, build a tiny model, simulate
node src/test/from-description.mjs  # build a model from a prose description only
node src/test/rpc.mjs               # low-level RPC helper used by the tests
```

`src/test/from-description.mjs` is the fastest way to see the agent-facing surface in action: it drives the tools the way an LLM would while building a model from text, and it exercises the prompt-encoded lessons (curly-brace formula names, validate-then-run ordering).

## Working against a poietic-tool change

When adapting to a new poietic-tool release:

1. Install or rebuild the binary and note the version (`poietic --version`).
2. Run the capture scripts (`fixtures/capture.sh`, `fixtures/capture2.sh`) to record fresh CLI stdout/stderr into `fixtures/raw/`.
3. Compare against `fixtures/FINDINGS.md`; anything that deviates from the recorded behavior is a finding, not an assumption.
4. Fix parsers and tools, add or update fixtures, then re-run `npm test` with the new binary in place.

## No CI

There are no GitHub Actions workflows in this repository (no `.github/` directory at all). Nothing runs automatically on push, so the local test run is the gate. If you contribute, run the full `npm test` against an installed binary before opening a PR.
