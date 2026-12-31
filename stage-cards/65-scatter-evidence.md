# Stage card 65-scatter-evidence: Verify both coordinates of table scatter points

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/65-scatter-evidence
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 64-table-evidence
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus isolates scatter matching from table bars. Sol 6.1 independently checks the row and unit controls.
- **Open decisions:** none

## Surfacing concern

The matcher drops x. A short series can fail despite exact pairs, while three precise y values can pass tier B even with invented costs.

## Objective

Verify table scatter points against the cited rows and units.

## Inputs (read these in your own context)

- `contract/chart-gate/match.ts` after 64-table-evidence
- `contract/chart-gate/numbers.ts`
- `tests/contract/65-scatter-evidence.test.ts`

## Deliverables

1. In `contract/chart-gate/match.ts`, make matchSeries verify table points even with empty x.values and a caption below the table. Require each x cost and y score in the corresponding columns of one row within the cited table, with compatible units on both axes. Use existing numeric precision rules. Do not let a y-only tier override a failed pair.
2. Preserve the public matcher API, table bars from 64 and card 29 behaviour outside table scatter.

## Constraints

Only change the matcher. Keep frozen tests intact. Use offline synthetic evidence.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/65-scatter-evidence.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline. These cases and scope checks are exhaustive. Report other findings separately.

1. Check 1 accepts both two and three valid USD cost and percent score pairs above the caption, reporting page 8 and no unmatched values.
2. Check 1 rejects cross-row swaps, transposed coordinates, either missing value, same-row budget or recall substitutions, either incompatible unit and a pair found only in another table.
3. All four checks pass without skips. After 64, replay `TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/29-*.test.ts tests/contract/64-*.test.ts` unchanged and require green. Inspect `git status --short` and `git diff HEAD` in the worker tree and read any new files to verify scope, unchanged API and preserved non-scatter logic. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/65-scatter-evidence.test.ts`
- **Assertions digest:** `sha256:e116b10c263c107cd11744666f4c669a8f5cfb842b0989781a598be0c43d5cd9`
- **Oracle proof:** Host Check 1 on 5b8bc91 exited 1 with 8 failures, 3 passes and 0 skips. Two valid pairs first failed with “Values do not satisfy table layout or tier B precision”. Three valid pairs passed. Of nine mutations against that control, only missing score and another table were correctly rejected.

## Preparation receipt

Ordinary trial, linked dependencies. Author lessons match exited 0 with no matches. Negative controls cross-checked against the valid rows. Card 29 passed 13/13. Strict lint and digest checked locally. Parent owns metering, combined baseline for Checks 2–4 and committed card-test. Replay after 64. Optional cold read, wider rehearsal and claims closure omitted.

## Out of scope

No enforcement, v2, schema, provider or extraction changes.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.9M tokens for the first pair, 1.23M combined historical role medians plus allowance for column alignment and regression risk.

## Dispatch envelope

Return patch, command results, case counts and any gaps.

## Family-specific notes

None.
