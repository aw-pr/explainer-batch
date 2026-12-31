# Stage card 58-route-costs: Show route-aware synthesis and repair costs

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/58-route-costs
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 57-output-identity
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces missing usage through provider parsing, finalization and state. Sol 6.1 checks the persisted receipts and independent dollar fixtures.
- **Open decisions:** none

## Surfacing concern

The numeric compatibility wrapper flattens subscription work into API spend. Missing OpenAI counts already become zero before completion. A correct request ledger can still leave misleading completion, batch or all-time totals. Exercise real response parsing and read the persisted state back through status.

## Objective

Report estimated synthesis and repair charges from the calls actually returned, preserving the difference between free incremental usage and unknown cost.

## Inputs (read these in your own context)

- `src/batch.ts`
- `src/providers.ts`
- `src/finalize.ts`
- `src/state.ts`
- `src/cost-ledger.ts`
- `src/pricing.ts`
- `src/model-registry.ts`
- `tests/contract/58-route-costs.test.ts`

## Deliverables

1. In `src/batch.ts` cost each returned finalizeResult receipt in order via costCall and loadModelRegistry, including rejected repairs and errored outcomes. Use the receipt attempt, provider, stage, route, model and usage. Give each call a distinct ID across requests and repair ordinals. In `src/providers.ts` preserve missing OpenAI batch and Responses API input/output counts through completion as null, retaining reported peers and explicit zeros. Use partial or unavailable source as appropriate. Keep unused cache categories zero for the current two-counter interface.
2. In `src/state.ts` support optional request.ledger (LedgerEntry array) in unversioned state. Keep numeric usage.input_tokens and output_tokens as sums of known counts. Omit old monetary fields on new explainer rows or mirror the ledger charge, equivalent and saving including null. Read old rows without migration.
3. Use summariseLedger over stored entries for immediate completion and printStatus in `src/batch.ts`. Show the same scoped suffix on each explainer input row and standalone lines prefixed Cost: per batch and All-time cost: across displayed batches. Keep token and editorial information. Do not reprice, gate on positive tokens or spend, mix in lanes or print other dollar totals. Legacy explainers without receipts retain tokens but make inclusive money totals unknown. Show the known ledger subtotal separately.

## Constraints

Limit changes to these implementation files, a focused reporting helper if useful and focused unit tests. Keep subscription admission and transports unchanged. Preserve frozen contracts including 48 token sums, 51 status and 52 subscription policy. Offline temporary fixtures only.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/58-route-costs.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Check 1 and the submitted patch (worker inspects `git diff HEAD -- src`). Verify the shared seam uses the existing ledger for all six callers, reads stored entries for status and leaves subscription eligibility unchanged. The named cases and wiring review are exhaustive. Report other findings separately.

1. Check 1 persists one synthesis and both returned repairs, even the rejected first reply. With 10,000 in and out each, Terra batch plus two Luna sync-api repairs costs $0.0980 against $0.1680 equivalent. Codex subscription for all three costs $0.0000 with the same equivalent. Both keep 30,000 in and out. Check receipt identities, routes, usage, snapshot digest, timestamp and per-call money. An invalid JSON result with explicit zero input still costs $0.0600.
2. Missing synthesis input or first repair output leaves the affected entry partial with UNKNOWN_USAGE. Unlisted models retain UNPRICED_MODEL. Null charge, equivalent and saving propagate independently. An unpriced subscription still has zero charge. Only known charges count toward the subtotal.
3. Check 1 compares trimmed lines in existing display order. Append one space and `Synthesis+repair charge=$0.0980 equivalent=$0.1680 saving=$0.0700 known=$0.0980` (example) after Cost:, each explainer row and All-time cost: on its own line after the rows. Use four decimals or literal `unknown`. Print only Cost: at completion. A combined priced and partial batch shows unknown charge with $0.1260 known. Mixed legacy history keeps 77+88 tokens, excludes legacy and lane dollars, respects the provider filter and leaves state untouched. Inclusive charge stays unknown with $0.0980 known.
4. Checks 1–4 must pass unchanged without skips. Missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/58-route-costs.test.ts`
- **Assertions digest:** `sha256:afc53f55b9574c35c528110bdffe9243fedd014d1d7fe5d69063ccea3404f678`
- **Oracle proof:** Check 1 on 10a31575767c36f77e5a2b87e26ccba41f3c7756 exited 1, 9 failed, 0 passed, 0 skipped. First failure was `58: persisted request lacks call ledger`. Seven fixtures reached status after result, call sequence and token assertions, including INVALID_JSON. The two mixed status probes found unscoped $0.0980 and $99.0000 on the priced and legacy rows respectively.

## Preparation receipt

Ordinary trial, host with linked dependencies. Shared baseline at 10a3157 for Checks 2–4 supplied by parent, typecheck and contract check green, 247 unit passes. Author lessons match returned no matches. Digest and strict lint checked locally. Negative cases cross-checked against explicit zero, fully priced and subscription controls. The known subtotal is required even where the total is unknown. Parent owns meter, combined lint and final isolated card-test, replay after 57 lands. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

Separate follow-up for lane and vision attribution. No new cache telemetry, reconstruction of counts already lost inside CLI adapters, transport failures without returned receipts, repricing history, article schema changes, state migration, live calls or provider policy changes. OpenAI exercises the shared path here. Claude wiring and prior contract preservation are reviewed in the patch.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.7M tokens for one pair, 1.23M combined historical role medians plus allowance for missing usage propagation and mixed history.

## Dispatch envelope

Return the patch, command results, case counts, wiring evidence and gaps. Distinguish simulated costs from live charges.

## Family-specific notes

None.
