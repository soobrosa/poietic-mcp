# Tooling

The build and test tooling here is deliberately minimal: tsc, the built-in node:test runner, and shell scripts that capture real CLI behavior into fixtures. There is no bundler, no linter, and no CI.

## Compiler and runtime

- **TypeScript 5.6** (`typescript` in devDependencies), built with `npm run build`, which is plain `tsc`. Output is ESM JavaScript in `dist/`, matching the `"type": "module"` package.
- **Node >= 20** (`engines` in `package.json`). Runtime dependencies are exactly three: `@modelcontextprotocol/sdk`, `zod`, and `async-mutex`.

## Test runner

Tests use the built-in `node:test` runner with the spec reporter:

```bash
npm test               # node --test --test-reporter=spec dist/test/*.test.js src/test/*.test.mjs
npm run test:unit      # parser fixtures only
npm run test:integration
```

No test framework beyond node:test is used; assertions come from `node:assert/strict`. Tests that need the `poietic` binary probe for it at module load and skip with a reason when absent (see `src/test/v09.test.mjs` for the version-gating pattern).

## No linter

There is no ESLint, Prettier, or similar configuration in the repository. Formatting follows the existing sources; nothing enforces it automatically.

## Fixture capture scripts

`fixtures/capture.sh` and `fixtures/capture2.sh` drive the real `poietic` CLI and record each command's stdout and stderr as separate files in `fixtures/raw/` (92 captures, named like `04-add-stock.err`). These recordings are what `src/test/parsers.test.ts` asserts against, so when poietic-tool changes its output, the workflow is: run the capture scripts against the new binary, diff against the existing fixtures, and record any deviations in `fixtures/FINDINGS.md` before updating parsers.

## fixtures/FINDINGS.md as the observed-behavior record

`fixtures/FINDINGS.md` is the repository's record of what the CLI actually does, as opposed to what its documentation claims. It has three layers:

- Observed behavior at the time of writing (stream separation, exact stderr forms like `Created node 4 in plane 2`, exit codes, validate issue formatting).
- A v0.8 update section listing upstream fixes and behavior changes (correct edge IDs on connect, `--all-variables` for internal vars, `edit set-multiple`, the new `builtins` command and `--version` flag).
- Corrections to the original plan, such as `edit set` taking three separate arguments rather than `attribute=value` pairs, and the pre-v0.8 edge-ID bug (`PoieticCore.TransientObject` instead of a numeric ID).

When you observe something new or surprising from the CLI, this file is where it gets written down, with the raw capture in `fixtures/raw/` as the evidence. The v0.9 adaptation (spaced-name curly-brace formulas, edge attributes) followed the same procedure.
