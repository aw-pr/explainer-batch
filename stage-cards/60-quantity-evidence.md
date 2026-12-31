# Stage card 60-quantity-evidence: Check headline and pill quantities against matching body evidence

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/60-quantity-evidence
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus 5.5 handles quantity matching and repair guidance. Sol 6.1 independently checks both finalization policies against the paired fixtures.
- **Open decisions:** none

## Surfacing concern

Independent root. A bag of digits lets 20 people support 20% and lets the wrong comparator supply a gain. Pill text escapes checking. Overcorrection could send supported technical wording to repair or prevent the existing card 55 correction.

## Objective

Require matching evidence for explicit quantities in headline, pill lead and pill text. Keep unsupported claims blocking under both style policies.

## Inputs (read these in your own context)

- `src/style-lint.ts`
- `src/finalize.ts`
- `src/quality.ts`
- `tests/unit/finalize.test.ts`
- `tests/contract/55-advisory-style.test.ts`
- `tests/contract/60-quantity-evidence.test.ts`

## Deliverables

1. In `src/style-lint.ts` share quantity matching across the three claim fields. Use existing section evidence including tables. Bind explicit signs, units and an immediate literal `vs NAME` comparator to the same occurrence. Keep comma grouping equivalent. Retain the existing bare table number control for ordinary counts.
2. Update the number finding there to identify the unsupported quantity and tell repair to remove the unsupported claim when evidence is absent. Use a removal verb from Check 1. Keep the body intact. Never direct repair to pick an arbitrary body number. Preserve the existing path and check name.

## Constraints

Limit edits to the lint implementation and focused unit regressions. Preserve frozen contracts, schemas and existing strict and advisory policy wiring. Offline synthetic inputs and in-memory receipts only. No live providers, credentials, state or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/60-quantity-evidence.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline using Check 1 and the submitted patch for shared wiring and instruction meaning. These cases are exhaustive. Record other findings in `additional_findings`.

1. Check 1 exercises default strict and explicit advisory through `finalizeResult`. Reject headline 20% against 20 people and the reverse in a lead, opposite explicit ASCII signs in both directions, pill text 20 ms against 20 s and 91 ms against 90 ms, and headline 20% vs Alpha when only Beta has 20% and Alpha has 10%. Each yields review persistence, exactly one blocking `number-not-in-body` at the offending field in quality issues and no warnings. Each matching partner saves successfully without issues or warnings.
2. Check 1 keeps advisory “robust regression” unchanged without repair when 1,200 ms matches 1200 ms in a table. Only the cosmetic warning remains.
3. Check 1 preserves the card 55 correction pattern. One advisory repair removes the unsupported 98765 ms headline claim and succeeds cleanly. Inspect the actual instruction construction for the removal guidance above. A corrected claim may omit the quantity.
4. Check 1 passes unchanged and Checks 2–4 remain green without skips. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/60-quantity-evidence.test.ts`
- **Assertions digest:** `sha256:d709e19de4a78aeac4193d8d5160595eb61d1a5228e1afb6424d20482bc7e64d`
- **Oracle proof:** Check 1 on 10a3157 exited 1 with 15 failed, 15 passed and 0 skipped. First strict headline expected needs_review for 20% against 20 people but got succeeded. All 14 mismatches saved as success. The repair reached success once then failed the instruction assertion on “Change this text to a number the body already states”.

## Preparation receipt

Ordinary trial, host 10a3157 with linked dependencies. Author lessons match returned no matches. Strict lint passed and the digest was checked. Cross-checked all seven negatives against their separate matching controls in each policy. All 14 controls and advisory technical table case passed. Shared parent baseline for Checks 2–4 reports green with 247 unit passes. Parent records usage, combined lint and final isolated card-test. Optional cold read, claims closure and wider regression rehearsal omitted.

## Out of scope

No inferred direction, semantic entailment, conversion, implied baseline, cross-field reconstruction, provider or prompt redesign, policy changes or live document evaluation.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.5M tokens for one pair, 1.23M combined historical role medians plus allowance for false positives and repair compatibility.

## Dispatch envelope

Return the patch, check results and counts, example repair wording and any gaps. Distinguish offline evidence from live behaviour.

## Family-specific notes

None.
