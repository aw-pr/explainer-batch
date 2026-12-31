# Stage card 66-chart-audit: Report chart evidence without changing saved articles

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/66-chart-audit
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 64-table-evidence, 65-scatter-evidence
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 3
- **Amendment authority:** park
- **Pairing rationale:** Opus traces chart evidence through structural and numeric checks. Sol 6.1 independently replays the offline cases and checks the wiring.
- **Open decisions:** none

## Surfacing concern

The chart matcher can reject valid values or accept a relabelling. Collect comparable evidence before enforcing any change. An unavailable source needs a separate verdict so it cannot appear to support a chart. An older design describes a production gate. This standalone report supersedes only the proposed first diagnostic step.

## Objective

Report chart evidence without changing saved articles.

## Inputs (read these in your own context)

- `contract/chart-gate/match.ts`
- `contract/chart-gate/reject.ts`
- `src/page-text.ts`
- `contract/explainer-v2.ts`
- `tests/unit/fixtures/v2/alenezi-agentic-ai-architecture.stored.json`
- `tests/contract/66-chart-audit.test.ts`

## Deliverables

1. Add `scripts/chart-gate-sweep.ts --articles DIR --pdf-dir DIR` runnable via the existing ts-node. Read the flat directory of *_explainer.json files as validated stored v2. Use only a PDF basename under the supplied PDF directory from metadata.source. No implicit repo roots, URL fetching, directory escape, symlink escape or production state. Refuse a malformed article with a nonzero exit and no partial JSON. Ignore unrelated files.
2. Return a single JSON array on stdout ordered by article basename and zero-based chart index. Emit one row per chart with file, index, verdict, hits and series. Use rejectRules first, reporting rejected for any structural hit. Otherwise use pageText and pageTextFromLines with matchSeries per series, returning its individual results in order. Call a chart matched only when every series matches. Report unavailable for missing, unsafe or unusable sources or absent page evidence, mismatch for a failed comparison with usable evidence. Empty charts give no rows. Do not print absolute paths or paper text. Findings complete normally with exit 0. A helper in `src/chart-gate.ts` is optional.
3. Document the command, verdict limitations and report-only policy in `docs/FIGURE-EXTRACTION.md`. Preserve the production six-point minimum. Point out that a tier B match merits manual review.

## Constraints

Keep the scope to the listed implementation files and focused unit regressions. Preserve the frozen tests and generated contract. Use synthetic fixtures and temporary storage only. No real credentials, remote calls, live inputs or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/66-chart-audit.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges all criteria offline. Use Check 1 for named cases and inspect the submitted patch including new files for wiring. Use `git status --short` and `git diff HEAD` in the worker tree, reading untracked additions directly. This list is exhaustive. Report other findings separately.

1. Check 1 runs the real entry point with deterministic temporary articles and a page-text stub. It covers a missing PDF, empty article, matched row data, exchanged known scores and uniform data. The fixture has only four points to prove the report examines saved charts independently of generation thresholds. Both directories and the temporary production state remain untouched.
2. Inspect the patch for shared logic, read-only handling and documentation. Require focused unit tests in Check 4 for multiple series including a single mismatch, URL and escaped source references, an unusable text layer and invalid input. Never apply the findings during this stage.
3. Checks 2–4 remain green, without skipped coverage. The frozen test must turn green unchanged. Missing implementation or missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/66-chart-audit.test.ts`
- **Assertions digest:** `sha256:0ec9a85d6a1fb56f7f2844f7d5764130d5a86d74a17114374748afd08d5d0936`
- **Oracle proof:** Check 1 on 5b8bc91 exited 1. 1 failed, 0 passed or skipped. Three stored articles parsed with the existing validator and the four input files were snapshotted before the missing audit script assertion. The CLI assertions require that deliverable. The 64 and 65 tests cover the matching cases independently.

## Preparation receipt

Ordinary preparation trial. Host baseline 5b8bc91 with local dependencies, checks 2–4 exit 0, generated output current, 247 unit passes and no skips. Negative cases compared with the named controls. The parent checks author lessons, digest, strict lint, preparation usage and committed replay separately. Optional cross-family cold read, claims closure and full regression rehearsal omitted. Replay after any prerequisite lands.

## Out of scope

No article mutations, archive conversion, renderer or schema changes, live papers, model calls, production enforcement or change to chart eligibility. No relaxing the historical tier B rule.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.6M tokens for one pair, 1.23M combined historical role medians plus allowance for integration and fixtures.

## Dispatch envelope

Return the patch, command results and case counts, including regressions and gaps. Distinguish simulated evidence from production behaviour.

## Family-specific notes

None.


## Recovery log

1. 2026-12-15T22:47:28Z, base 1a9ee19e3c949e1850f16a32f1dc983028e87992. Provider quota interrupted the worker. Work preserved at dd92564384f0bd3822f5cb528fcced2184e6f12d. Resume after reset counted as attempt 2.
2. 2026-12-15T23:41:36Z, base cac09dab8e912467c05e00dbf0468fa33319248d. Worker failed before verification. Work preserved at 71ab10d9dc1705a2487b96b1fc064a4c36692eb2. Evidence in state/uat/66-chart-audit/attempt-2/ includes the failed envelope, logs, attempts, both tests and controls. The ts-node loader created its own compile cache in the directory under observation. The original digest was sha256:bb765a043b96c21827e2f73e3dcfbc3e8f827268ebf4bb12ce8753cdcd05036d.
3. Next dispatch is attempt 3 of 10. The commit containing this re-brief changes only the child environment in the test and the card. No implementation repair is included. On a17b0d6 with the four saved files, Check 1 fails on the cache, passes with the cache disabled, then fails with an injected unexpected write. All 69 focused checks pass including the eight new unit cases. On a17b0d6 without those files the corrected test fails at the missing audit script assertion. All 294 base unit cases, typecheck and contract generation checks pass. This is supplemental preparation evidence. The verifier must judge the full criteria independently.

## Re-brief

Start from the current dispatch base. Restore only the four implementation paths from the second preserved attempt with this command.

```sh
git restore --source=71ab10d9dc1705a2487b96b1fc064a4c36692eb2 --worktree -- src/chart-gate.ts scripts/chart-gate-sweep.ts tests/unit/chart-gate.test.ts docs/FIGURE-EXTRACTION.md
```

Keep later changes on the dispatch base. If the documentation changed since the attempt, apply only its added chart evidence section. Inspect all four paths for compatibility, run the complete checks and supply fresh evidence. Do not merge the branch, delete loader files, alter the new frozen test, or write to live article directories. All original acceptance conditions stand.
