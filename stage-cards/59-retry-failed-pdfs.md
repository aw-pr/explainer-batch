# Stage card 59-retry-failed-pdfs: Retry only failed local PDFs from one completed subscription run

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/59-retry-failed-pdfs
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 58-route-costs
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces the production state transitions and compatibility constraints. Sol 6.1 independently replays the offline cases and checks the wiring.
- **Open decisions:** none

## Surfacing concern

A fresh process run reads the entire input directory. Card 53 preserves earlier successes but a blind rerun still repeats them. Constrain retry to explicitly failed items with known identity. A second launcher must see the reserved child before any further inference. The frozen check covers both providers through the actual CLI and temporary state.

## Objective

Retry only failed local PDFs from one completed subscription run.

## Inputs (read these in your own context)

- `src/index.ts`
- `src/preprocess.ts`
- `src/state.ts`
- `src/batch.ts`
- `src/sync-policy.ts`
- `tests/contract/53-sync-checkpoints.test.ts`
- `package.json`
- `tests/contract/59-retry-failed-pdfs.test.ts`

## Deliverables

1. In `src/batch.ts` and `src/state.ts` record the lowercase SHA-256 of the actual PDF bytes as request.pdfSha256 when starting new local subscription sync work. Record that the batch used admitted subscription sync. Retain the active state format. No inferred historical billing route.
2. Expose `npm run retry -- --provider claude|openai SYNC_ID` via `package.json` and `src/index.ts`. Require the explicit provider and exactly one identifier. Reuse the production sync admission policy before work and only accept an ended, matching, recorded subscription run containing local PDFs and no lanes. Refuse unknown, pending, old unmarked, remote, mixed, empty and digestless failed sets with RETRY_INELIGIBLE. Restrict to terminal errored explainer requests with no saved artefact. Do not select saved, review or failed-copy rows.
3. In the named files and optionally `src/retry.ts`, resolve only recorded filenames within the configured input directory, validate every selected PDF before reserving work and refuse missing or changed bytes with RETRY_SOURCE_CHANGED. Reuse recorded IDs and paper directives. Refuse synthesis model or lane drift. Avoid visiting unrelated inputs and URLs. Use the existing locked state mutation to reserve one processing child carrying retryOf before generation. Reject a second child of the same parent with RETRY_ALREADY_STARTED, including after a crash. Retain the original batch. Use existing runSync processing, per-paper checkpoints and delivery and cost reporting. Document the boundaries in `README.md`.

## Constraints

Keep the scope to the listed implementation files and focused unit regressions. Preserve the frozen tests and generated contract. Use synthetic fixtures and temporary storage only. No real credentials, remote calls, live inputs or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/59-retry-failed-pdfs.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges all criteria offline. Use Check 1 for named cases and inspect the submitted patch including new files for wiring. Use `git status --short` and `git diff HEAD` in the worker tree, reading untracked additions directly. This list is exhaustive. Report other findings separately.

1. Check 1 exercises both providers. From one success and one failure, adding a new input still yields only the failed paper once, with the original record unchanged and a distinct completed child. A repeat refuses without another call or state change. Inspect the locked check and insert. Require focused worker unit tests for competing reservations, preserving an in-progress child and skipping review or failed-copy rows.
2. Check 1 refuses a changed PDF, masked eligibility via an absent digest, a processing parent, no errors and a paid credential without dispatch or state changes. Check 4 must also cover mismatched provider, lane or model drift, URL, missing file and directory escape using temporary fixtures. Inspect the patch for reuse of admission, selective loading and the original request settings.
3. Checks 2–4 remain green, without skipped coverage. The frozen test must turn green unchanged. Missing implementation or missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/59-retry-failed-pdfs.test.ts`
- **Assertions digest:** `sha256:fd5b05deb86beefc5dc5372b39a938d2b56b2dbfdd45d4737acfa263d383f32c`
- **Oracle proof:** Check 1 on 10a3157 exited 1. 2 failed, 0 passed or skipped. For both providers the temporary CLI run reached two transport stubs and persisted success plus error. The eligible retry stopped at Usage with exit 1. All refusal probes saw no additional transport or write, but their specific reasons and later child checks await implementation.

## Preparation receipt

Ordinary preparation trial. Host baseline 10a3157 with local dependencies, checks 2–4 exit 0, generated output current, 247 unit passes and no skips. Negative cases compared with the named controls. The parent checks author lessons, digest, strict lint, preparation usage and committed replay separately. Optional cross-family cold read, claims closure and full regression rehearsal omitted. Replay after any prerequisite lands.

## Out of scope

No implicit retries or recovery of uncertain outcomes. No automatic migration, remote batch retry, URL retry, change to the scheduler, price configuration, article format or provider defaults. The legacy loop remains serial.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for one pair, 1.23M combined historical role medians plus allowance for integration and fixtures.

## Dispatch envelope

Return the patch, command results and case counts, including regressions and gaps. Distinguish simulated evidence from production behaviour.

## Family-specific notes

None.
