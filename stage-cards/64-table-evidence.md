# Stage card 64-table-evidence: Reject exchanged values on known table rows

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/64-table-evidence
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus isolates conflicting row evidence in the table matcher. Sol 6.1 independently checks the swap and fallback controls.
- **Open decisions:** none

## Surfacing concern

A RuBench-style bar chart can exchange two scores and still pass tier B because every precise number appears somewhere in the table. Rejecting every fallback would break card 29.

## Objective

Prevent tier B from rescuing a swap between clearly identified rows.

## Inputs (read these in your own context)

- `contract/chart-gate/match.ts`
- `tests/contract/29-number-normaliser-and-page-text-matcher.test.ts`
- `tests/contract/64-table-evidence.test.ts`

## Deliverables

1. In `contract/chart-gate/match.ts`, narrow the table fallback in matchSeries for values-based series. When two distinct x labels identify separate rows and each claimed value appears on the other's row but is absent from its own, reject the exchange. Preserve valid tier A mappings and the existing precision fallback for fully unrecognised x labels.

## Constraints

Keep the matchSeries API and existing tier A precedence. Change only the table matching logic for values. Keep frozen tests unchanged. Work offline with synthetic page text.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/64-table-evidence.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline. Use Check 1 and inspect the patch with `git status --short` and `git diff HEAD` in the worker tree, reading new files directly. The cases below are exhaustive. Record unrelated findings in additional_findings.

1. Check 1 rejects Reading 30.3 and Reasoning 75.8 when the table prints Reading 75.8 and Reasoning 30.3. Inspect that the decision uses row evidence and applies only to table values.
2. Check 1 passes the correct pairs in either tested order at tier A. The identical exchanged numeric sequence with L1–L4 labels still passes at tier B.
3. Check 1 turns green unchanged and Checks 2–4 stay green without skips. Confirm API and scope by diff. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/64-table-evidence.test.ts`
- **Assertions digest:** `sha256:4c75ebbd6d576c12ec3fc80f08d117634a9785d7074695abb1b6b6ec1c9f3217`
- **Oracle proof:** Host Check 1 on 5b8bc91 with linked dependencies exited 1. Three controls passed, one failed, zero skipped. Only the known-row swap failed its pass=false assertion with “exchanged scores accepted at tier B”. No environment gap.

## Preparation receipt

Ordinary trial. Author lessons match returned no matches. Negative case cross-checked against both valid mappings and the unknown-label control. Digest and strict lint checked locally. Parent owns preparation metering, combined unchanged-code baseline for Checks 2–4 (247 unit tests) and final committed card-test. Optional cold read, wider rehearsal and claims closure omitted.

## Out of scope

Scatter points belong to 65. No enforcement, stored v2, generated schema, tokenisation or provider changes. No new policy for ambiguous labels.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.6M tokens for the first pair, 1.23M combined historical role medians plus risk allowance for matching regressions.

## Dispatch envelope

Return the patch, verdicts for all four cases, command results, counts and any evidence gaps.

## Family-specific notes

None.
