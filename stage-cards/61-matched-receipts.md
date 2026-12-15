# Stage card 61-matched-receipts: Require matching generation receipts for an audited editorial trial

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/61-matched-receipts
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces prompt and finalisation policy across the paired outputs. Sol 6.1 independently replays the offline cases and checks the wiring.
- **Open decisions:** none

## Surfacing concern

The first trial API records the requested model even when the returned model differs. A reused receipt would make a comparison look complete. Existing unbound callers deliberately use synthetic model names, so the new live-capable path needs an explicit opt-in and must leave those offline fixtures working.

## Objective

Require matching generation receipts for an audited editorial trial.

## Inputs (read these in your own context)

- `src/editorial-trial.ts`
- `src/llm-contract.ts`
- `src/prompt.ts`
- `tests/unit/editorial-trial.test.ts`
- `tests/contract/56-blind-comparison.test.ts`
- `tests/contract/61-matched-receipts.test.ts`

## Deliverables

1. In `src/editorial-trial.ts` add optional `expectedProvider?: 'claude' | 'openai'` to CompareOptions. With it set, validate each successful normalised result against the requested model, expected provider, subscription-cli route and synthesis stage before finalisation or another generation. A repeated attemptId across the two generations is invalid. Throw EditorialTrialError with code TRIAL_RECEIPT_MISMATCH and return no reader rows on mismatch. Continue to surface actual provider errors.
2. Bind the private key to receipt provider and route and the lowercase SHA-256 of the exact UTF-8 system string supplied to each generation as promptSha256. Use the same audit identity for both policies of a draft. Keep the reader allowlist, existing no-expectedProvider compatibility and failure handling.

## Constraints

Keep the scope to the listed implementation files and focused unit regressions. Preserve the frozen tests and generated contract. Use synthetic fixtures and temporary storage only. No real credentials, remote calls, live inputs or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/61-matched-receipts.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges all criteria offline. Use Check 1 for named cases and inspect the submitted patch including new files for wiring. Use `git status --short` and `git diff HEAD` in the worker tree, reading untracked additions directly. This list is exhaustive. Report other findings separately.

1. Check 1 exercises eight mismatches and asserts the error code and generation count at refusal. Inspect that all checks run after normalisation with no provider re-call and no partial result.
2. Check 1 proves that two matching generations retain the correct per-prompt digest, shared attempt IDs across policies, actual route and provider, without leaking these fields to readers. Check 4 exercises unbound historical callers and output-limit errors.
3. Checks 2–4 remain green, without skipped coverage. The frozen test must turn green unchanged. Missing implementation or missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/61-matched-receipts.test.ts`
- **Assertions digest:** `sha256:3e3fcdb40f9fb26da834a449f86959dac42f65b5a9418db703f0134d37c07b81`
- **Oracle proof:** Check 1 on 10a3157 exited 1. 9 failed, 0 passed or skipped. The matching case completed two generations and reached the four anonymous labels before finding provider absent on the key. All eight wrong receipts were accepted instead of rejected.

## Preparation receipt

Ordinary preparation trial. Host baseline 10a3157 with local dependencies, checks 2–4 exit 0, generated output current, 247 unit passes and no skips. Negative cases compared with the named controls. The parent checks author lessons, digest, strict lint, preparation usage and committed replay separately. Optional cross-family cold read, claims closure and full regression rehearsal omitted. Replay after any prerequisite lands.

## Out of scope

No new CLI, provider calls, scoring, prompt changes or changes to stored v2 or wire schemas. This binds the reported receipt. It cannot infer facts the underlying provider did not report.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.3M tokens for one pair, 1.23M combined historical role medians plus allowance for integration and fixtures.

## Dispatch envelope

Return the patch, command results and case counts, including regressions and gaps. Distinguish simulated evidence from production behaviour.

## Family-specific notes

None.
