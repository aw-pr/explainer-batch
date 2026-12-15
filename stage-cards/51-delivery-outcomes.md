# Stage card 51-delivery-outcomes: Report editorial and delivery outcomes for each saved article

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/51-delivery-outcomes
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces the production state transitions and compatibility constraints. Sol 6.1 independently replays the offline cases and checks the wiring.
- **Open decisions:** none

## Surfacing concern

Contract 48 requires a review write to succeed. That result describes local persistence. It cannot also answer whether editorial checks passed or configured copies arrived. Keep the original field and use the outcomes already returned by the shared finaliser.

## Objective

Report editorial and delivery outcomes for each saved article.

## Inputs (read these in your own context)

- `src/state.ts`
- `src/batch.ts`
- `src/output.ts`
- `src/finalize.ts`
- `tests/contract/48-every-route-saves-through-the-v2-seam.test.ts`
- `tests/contract/51-delivery-outcomes.test.ts`

## Deliverables

1. Extend the unversioned request in `src/state.ts` with optional `editorial` and `destinations` for newly saved articles. In the shared completion path in `src/batch.ts`, carry the finaliser status (succeeded or needs_review) and its output, staging and mirror map through to persisted state.
2. In the existing status command show `editorial=<value> staging=<value> mirror=<value>` on the article line. In each Explainers summary use “N ready, M needs_review” for editorial decisions and “K delivery failures” for articles with at least one failed destination. Count these independently. The older result field still measures local persistence. Leave unknown historic delivery fields absent or visibly unknown.

## Constraints

Keep the scope to the listed implementation files and focused unit regressions. Preserve the frozen tests and generated contract. Use synthetic fixtures and temporary storage only. No real credentials, remote calls, live inputs or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/51-delivery-outcomes.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges all criteria offline. Use Check 1 for the named cases and `git diff HEAD -- src` in the worker tree or the submitted patch in the verifier seat for wiring. This list is exhaustive. Report other findings separately.

1. Check 1 uses the Claude sync entry with offline messages. All four writes keep legacy success and real local JSON. The ready control reports both copies written. A six-section review reports needs_review, both copies skipped, a review path and no HTML export.
2. For each blocked destination in Check 1 the affected copy alone fails. The other copy and normal HTML export remain eligible. Check the separate ready, review and failed-delivery counts. Persist the observed statuses and show them against the right input. Review the status diff for legacy rows without new fields.
3. Checks 2–4 remain green, without skipped coverage. The frozen test must turn green unchanged. Missing implementation or missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/51-delivery-outcomes.test.ts`
- **Assertions digest:** `sha256:019fe402fe2de9cfebe9775f7833b3c1852f998c58b2646f672face56bc992ce`
- **Oracle proof:** Check 1 on 049b42e exited 1. 4 failed, 0 passed, no skips. All four reached a real save, file and export controls and the input row. Each then failed “51: editorial decision missing from state” with undefined.

## Preparation receipt

Ordinary preparation trial. Host baseline 049b42e with local dependencies, checks 2–4 exit 0, generated output current, 229 unit passes and no skips. Negative cases compared with the named controls. Run record covers lessons, digest, strict lint, usage and final isolated replay. Optional cross-family cold read, claims closure and full regression rehearsal omitted. Replay after any prerequisite lands.

## Out of scope

No state migration, approval changes, new delivery attempts, provider routing or change to the stored article.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.3M tokens for one pair, 1.2M combined historical role medians plus allowance for integration and fixtures.

## Dispatch envelope

Return the patch, command results and case counts, including regressions and gaps. Distinguish simulated evidence from production behaviour.

## Family-specific notes

None.
