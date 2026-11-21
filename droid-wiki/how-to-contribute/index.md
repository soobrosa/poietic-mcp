# Contributing to poietic-mcp

poietic-mcp is a small, solo-maintained TypeScript MCP server that drives the external `poietic` CLI, and changes here usually follow upstream poietic-tool releases. This page explains how work happens in this repository: where to pick things up, what a pull request should look like, and what "done" means.

## The shape of the project

The repository is a single-purpose MCP server: it lets an agent read, edit, validate, and simulate Poietic Stock and Flow designs by spawning the `poietic` CLI from [OpenPoiesis/poietic-tool](https://github.com/OpenPoiesis/poietic-tool). The core runtime lives in `src/poietic.ts`, the tool surface in `src/tools/`, output parsers in `src/parse/`, and tests in `src/test/`. There is no team process, no issue tracker ritual, and no CI: contributions have been a single author plus a coding agent, landing in a handful of commits that each carry a clear purpose (initial server, fixture provenance, adapting to poietic-tool v0.8 and v0.9, documentation).

## Picking up work

Most changes fall into one of three buckets:

1. **Tracking upstream poietic-tool releases.** This is the most common kind. When poietic-tool ships a new version, the CLI's behavior, output formats, or metamodel may change. Look at `fixtures/FINDINGS.md` for the pattern: the v0.8 and v0.9 adaptations each started from observed CLI behavior, then adjusted parsers in `src/parse/`, tool wiring in `src/tools/`, and fixtures. Run `poietic --version` against the installed binary to know what you are targeting.
2. **Parser or tool-surface fixes.** Anything the CLI prints differently than expected ends in `src/parse/`. Confirm the actual output by running the CLI or by capturing it with `fixtures/capture.sh`, then fix the parser against a new fixture in `fixtures/raw/`.
3. **Agent-facing ergonomics.** Prompt content in `src/prompts.ts` and documentation (`README.md`, `llms.txt`, `PLAYGROUND.md`) encode lessons learned while building models — for example, curly-brace references for names with spaces, or the net-vs-gross growth-rate lesson. These are as much a part of the product as the tools.

## Pull request expectations

- Keep changes scoped to one concern. A parser fix should come with a fixture; a new tool behavior should come with a test in `src/test/`.
- Do not invent behavior. If the CLI's behavior is unclear, capture it and record what you saw in `fixtures/FINDINGS.md` before writing code that assumes it.
- Match the existing safety model: argv-only spawning, verbatim stderr in errors, no logging to stdout. See `droid-wiki/how-to-contribute/patterns-and-conventions.md`.
- The project tracks the poietic CLI version deliberately; if your change assumes v0.9 behavior, gate it the way `src/test/v09.test.mjs` does (version probe with a skip).

## Definition of done

A change is done when all of these hold:

- `npm run build` completes cleanly (tsc, ESM output in `dist/`).
- `npm test` passes. The integration tests and end-to-end model tests need the `poietic` binary installed (`POIETIC_BIN`, default `~/.swiftpm/bin/poietic`); without it they skip, which is not the same as passing.
- If the tool surface changed (new tool, renamed arguments, changed resource), `README.md` and `llms.txt` are updated to describe it.
- If the CLI behaved in a way the existing docs or fixtures did not predict, `fixtures/FINDINGS.md` records it.

## Where to learn more

- `droid-wiki/how-to-contribute/development-workflow.md` — the build/test cycle.
- `droid-wiki/how-to-contribute/testing.md` — what each test file covers and how to run them.
- `droid-wiki/how-to-contribute/debugging.md` — troubleshooting runbook.
- `droid-wiki/how-to-contribute/patterns-and-conventions.md` — coding conventions.
- `droid-wiki/how-to-contribute/tooling.md` — build tooling and the fixture capture scripts.
