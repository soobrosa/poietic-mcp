# Poietic-mcp lore

A short narrative history of `poietic-mcp`, an MCP server that lets LLM agents read, edit, and simulate Poietic Stock and Flow designs by driving the external `poietic` CLI. The repository was built in 8 commits over 11 days in August and September 2026 by a single maintainer working with an AI co-author.

## Era 1: Birth (Aug 28, 2026)

The repository effectively began as a "Phase 0" study rather than a server. Before any MCP code existed, `fixtures/FINDINGS.md` recorded observed `poietic` CLI behavior — the raw material that later shaped every parser in `src/parse/`. On a single day, Aug 28, 2026, five commits landed:

- **84aebea** — the initial MCP server: `src/poietic.ts`, the tool surface, the fingerprint guard, and the per-design mutex.
- **4b8059d** — provenance for the Capital fixture, grounding the sample model in an external source.
- **9674cdf** — pinning `fixtures/originals/Capital.poietic` to Donella Meadows' *Thinking in Systems*, chapter 2, figures 42–45, so the fixture has a canonical, citable reference.
- **dc88786** — an experiment building a model from prose only, which produced the lessons later encoded in `src/prompts.ts` (node roles, Flow vs Parameter edge semantics, curly-brace formula references).
- **99cdea6** — client setup documentation.

Five commits in one day suggests the design had been worked out beforehand and was committed in deliberate, self-contained slices.

## Era 2: Chasing the CLI (Aug 29, 2026)

One day after birth, the target moved. Commit **f0ce20d** adapted the server to poietic-tool v0.8 and exposed the builtins resource (`poietic://builtins`). This was the first evidence of a pattern that would define the project: the server tracks an external Swift CLI it does not control.

`fixtures/FINDINGS.md` records several upstream fixes the server had been working around at this point: edge IDs on `connect` (pre-v0.8, the created-edge confirmation contained a useless `PoieticCore.TransientObject` identifier, which is why `src/parse/created.ts` matches both forms and why an export-based recovery workaround existed), `set-multiple` transactions (enabling `poietic_set_attributes` to become a single atomic edit on v0.8+), and the `builtins` command itself (which made the builtins cheat-sheet cache possible). Each upstream fix deleted a workaround in this repo.

## Era 3: The v0.9 alignment (Sep 7–8, 2026)

After a quiet week, the CLI moved again. On Sep 7, 2026, commit **9dffc61** adapted the server to poietic-tool v0.9: Simulation attributes were renamed to `start_time`, `time_step`, and `final_time`, the `rk4` solver became available, and `finalTime` replaced the deprecated `steps` run option. On Sep 8, 2026, commit **628bb08** added an `llms.txt` LLM documentation index — the repo's last commit to date.

## Longest-standing features

Two mechanisms from the initial commit (84aebea, Aug 28, 2026) appear to have survived every subsequent change unchanged: the fingerprint guard, which detects external edits to the design file before any write, and the per-design mutex, which serializes whole-file read-modify-write cycles. Both exist because the design file is the only integration channel between the agent and a human working in Poietic Playground; `PLAYGROUND.md` documents the clobber hazard they guard against.

## Deprecated features

- **The `steps` run option** — deprecated by poietic-tool v0.9 and replaced by `finalTime`; the server kept it as a deprecated override in `src/tools/simulate.ts`.
- **The pre-v0.8 edge-ID workaround** — because `connect` confirmations carried a `PoieticCore.TransientObject` placeholder instead of a real edge ID before v0.8, the server recovered edge identities via export. The upstream fix on edge IDs made this obsolete, though the dual-form regex in `src/parse/created.ts` remains.

## Growth trajectory

This is a single-maintainer repository. Every commit is authored by Daniel Molnar with factory-droid[bot] as co-author. The code grew from the initial server (Aug 28, 2026) to the v0.9 alignment (Sep 7, 2026) in 11 days, and the entire history fits in 8 commits. Whether more eras follow depends entirely on where poietic-tool goes next.
