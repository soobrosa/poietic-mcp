# Poietic-mcp by the numbers

Data collected on 2026-11-12 from the `main` branch at commit 628bb08c.

## Size

The repository is small and TypeScript-dominated. Counting `src/` only:

| Language | Files | Lines |
| --- | --- | --- |
| TypeScript (src) | 16 | 2,132 |
| JavaScript test scripts (.mjs) | 5 | 522 |
| **Total** | **21** | **2,654** |

```mermaid
xychart-beta
    title "Lines of code by language (src/)"
    x-axis ["TypeScript (16 files)", "JavaScript test scripts (5 files)"]
    y-axis "Lines" 0 --> 2500
    bar [2132, 522]
```

Beyond source code, `fixtures/raw/` holds 92 recorded CLI output files (captured stdout/stderr from `capture.sh` and `capture2.sh`), which serve as the reference corpus for parser development. In terms of source-vs-test-vs-fixtures balance, the fixtures directory is comparable in file count to the entire source tree, reflecting how much of this project's history is about observing and pinning down CLI behavior rather than writing server code.

## Activity

The repository has 8 commits in total:

- 6 commits in August 2026 (5 of them on Aug 28, 2026 alone)
- 2 commits in September 2026

All activity happened within an 11-day window (Aug 28 – Sep 8, 2026); nothing has been committed since.

Churn hotspots over the last 90 days (file touch counts):

| File | Touches |
| --- | --- |
| `README.md` | 4 |
| `fixtures/originals/ATTRIBUTION.md` | 4 |
| `src/tools/writes.ts` | 3 |
| `src/tools/simulate.ts` | 3 |
| `src/test/parsers.test.ts` | 3 |
| `src/prompts.ts` | 3 |
| `fixtures/FINDINGS.md` | 3 |

The churn pattern matches the project's story: the two most-touched files are documentation and fixture provenance, while `src/tools/writes.ts` and `src/tools/simulate.ts` lead the code because they carry the v0.8/v0.9 CLI alignment work.

## Bot attribution

All 8 of 8 commits (100%) carry a `Co-authored-by: factory-droid[bot]` trailer. Note this count only reflects explicit co-authorship trailers; it is a lower bound on AI-assisted work in the repository, not a measure of how much of each commit was written by the bot versus the human author.

## Complexity

Largest files in `src/`:

| File | Lines |
| --- | --- |
| `src/tools/writes.ts` | 460 |
| `src/poietic.ts` | 290 |

`src/tools/writes.ts` is the biggest file because it holds 11 write tools, including the v0.9 edge-attribute and transaction handling. `src/poietic.ts` concentrates the process-spawning, mutex, fingerprint, and allowlist logic.

Dependencies are minimal: 3 runtime dependencies (`@modelcontextprotocol/sdk`, `zod`, `async-mutex`) and 2 dev dependencies. There are no CI workflows configured.
