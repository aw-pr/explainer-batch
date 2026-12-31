# Stage card 72-vision-lane-costs: Account for vision and extraction calls

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Depends on:** 67-figure-source
- **Run branch:** autometta/72-vision-lane-costs
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces collection and transport boundaries. Sol 6.1 independently checks call counts and scoped totals offline.
- **Open decisions:** none

## Surfacing concern

A discarded crop can cost several calls. Lane rows currently lose missing counts and a batch can use immediate vision. Inferring prices from the parent route or counting only saved figures hides spend.

## Objective

Show separate receipt-backed totals for lead-figure vision and OpenAI extraction lanes on CLI status while preserving card 58.

## Inputs (read these in your own context)

- `src/batch.ts`, `src/state.ts`, `src/providers.ts`, `src/cost-ledger.ts`, `src/index.ts`
- `src/output.ts`, `src/figure-vlm.ts`, `src/vision.ts`
- Frozen contracts 52, 58, 67 and `tests/contract/72-vision-lane-costs.test.ts`

## Deliverables

1. Persist optional vision_ledger on the originating explainer and ledger on each OpenAI lane request. Use existing costCall, registry, usage and provider adapters. Extend ledger typing locally for stage lane. Preserve attempt_id batchId:requestId, unique call_id, actual model, provider and transport. Count returned calls once even on rejection. Keep numeric lane usage as known sums.
2. Export printAuxiliaryCosts(providerFilter?) from `src/batch.ts` and invoke alongside printStatus with the same filter in `src/index.ts`. Use summariseLedger on stored entries across matching batches, one line per nonempty scope, Vision then Lanes. Show calls and known token sums plus scoped money as in Check 1. Omit legacy rows without these receipts. Keep existing status and completion functions and synthesis+repair ledger and usage scoped as before.
3. Capture lead-figure runVision responses before parsing, including selection retries, refinement and verification, even when no figure survives. Use the returned provider and route (api → sync-api, subscription → subscription-cli) and call model. No receipt for deterministic or skipped paths. Cover OpenAI remote batch, local Codex collection and immediate lanes. Retain returned usage on incomplete batch responses without turning them into successes. Preserve null versus zero, warnings, unknown money and known charge. Replaying a batch lane replaces its receipt. Distinct actual vision calls need distinct IDs. Count identical stored receipts once for money, calls and tokens.

## Constraints

Limit changes to listed production inputs, a focused accounting helper and focused unit tests. Reuse existing adapters and pricing. Keep routing, admission, figure decisions, frozen tests and generated contracts unchanged. Use temporary synthetic data and offline stubs only. No credentials, provider calls or network.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/72-vision-lane-costs.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline using Check 1 and patch inspection via `git status --short`, `git diff HEAD` and direct reads of additions. This list is exhaustive. Report other findings separately.

1. Check 1 proves five immediate API calls on a batch PDF including malformed selection and rejected verification, no vision on embedded success, and one subscription miss with partial usage. Inspect that the shared hook covers both providers, PDF and web, without billing deterministic paths or conflating synthesis.
2. Check 1 proves four subscription lanes, four remote batch lanes including incomplete and missing-count cases, and stable replay IDs. Inspect local Codex and immediate lane wiring, including route selection and failure handling.
3. Check 1 proves exact separate totals, duplicate suppression, filtering and read-only reporting. Inspect CLI status wiring, card 58 isolation, registry reuse and absence of repricing on display. Checks 2–4 stay green. Missing evidence, skips or frozen edits block PASS.

## Contract test

- **Test file:** `tests/contract/72-vision-lane-costs.test.ts`
- **Assertions digest:** `sha256:3612da57a95f47593db998c62c663ab4cb554d354fe0e4fd31127872623e2c78`
- **Oracle proof:** Check 1 on 1a9ee19 exited 1, four failed, zero skipped. First failure was undefined vision receipt count after five observed transport calls and successful save. Embedded lookup saved with zero calls then hit the missing reporter. Four subscription lanes reached synthesis and a no-figure reply. Remote collection and replay marked only implications incomplete and failed the parent. Both lane cases lacked ledger entries.

## Preparation receipt

Ordinary preparation trial. Author lessons match returned [] and no related failed-criterion match. Negative review paired embedded with fallback, zero with missing, rejected with accepted verification, failed with successful lanes and excluded with included provider. A repeated stored receipt shares an ID while real repeated calls differ. Base red and digest recorded, strict lint checked. Parent owns preparation metering, common green baseline and combined committed card-test after prerequisites. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

No trial, article or wire schema work, migration, historical backfill, cache telemetry, global stage or routing changes. Exclude transport exceptions without returned usage and reconstruction inside CLI adapters. No new model calls.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.8M tokens for the first pair, 1.23M combined historical role medians plus allowance for multi-path attribution and replay risk.

## Dispatch envelope

Return patch, check results, observed call counts and wiring evidence. Identify simulated boundaries and gaps. Park amendments.

## Family-specific notes

None.
