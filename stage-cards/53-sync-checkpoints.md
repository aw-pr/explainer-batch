# Stage card 53-sync-checkpoints: Save completed sync work before the next paper starts

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/53-sync-checkpoints
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 52-subscription-only
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces the production state transitions and compatibility constraints. Sol 6.1 independently replays the offline cases and checks the wiring.
- **Open decisions:** none

## Surfacing concern

A process loss during a later paper leaves earlier results pending. Frequent partial writes would also expose the unlocked read and replace between unrelated runs. Use the established lock on the active unversioned file. Do not activate a migration by changing the reader.

## Objective

Save completed sync work before the next paper starts.

## Inputs (read these in your own context)

- `src/batch.ts`
- `src/state.ts`
- `src/state-v2.ts`
- `tests/unit/state-v2.test.ts`
- `tests/contract/53-sync-checkpoints.test.ts`

## Deliverables

1. Update the sync loops in `src/batch.ts` to persist each completed request including its output, error, usage and any delivery fields before the next paper. Preserve failed items when the loop continues. Keep the run processing until the final transition. Keep the lock outside model work.
2. In `src/state.ts` use the existing `withStateLock` from `src/state-v2.ts` around the fresh read through atomic rename in both batch and file-cache merges. Share the transaction helper. Retain the v1 file format and preserve unrelated batches.

## Constraints

Keep the scope to the listed implementation files and focused unit regressions. Preserve the frozen tests and generated contract. Use synthetic fixtures and temporary storage only. No real credentials, remote calls, live inputs or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/53-sync-checkpoints.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges all criteria offline. Use Check 1 for the named cases and `git diff HEAD -- src` in the worker tree or the submitted patch in the verifier seat for wiring. This list is exhaustive. Report other findings separately.

1. In Check 1 both offline sync paths persist first success and then second failure while the third request remains pending. Each following transport observes the actual previous request on disk and no held lock. The final batch ends with success, error, success.
2. Check 1 observes the shared lock during read and rename for both merge entry points, its release, the prior batch, the new batch and the new cache entry. Inspect that all completion paths in both loops including early continues use the same checkpoint boundary.
3. Checks 2–4 remain green, without skipped coverage. The frozen test must turn green unchanged. Missing implementation or missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/53-sync-checkpoints.test.ts`
- **Assertions digest:** `sha256:4f9603dd531188f092a68d6102a92e11bc796ac3618376bbb39e9f10a0bebc08`
- **Oracle proof:** Check 1 on 049b42e exited 1. 3 failed, 0 passed, no skips. Both provider stubs saw three pending rows at every call despite the correct terminal state. Both merge entry points read and replaced with the lock absent.

## Preparation receipt

Ordinary preparation trial. Host baseline 049b42e with local dependencies, checks 2–4 exit 0, generated output current, 229 unit passes and no skips. Negative cases compared with the named controls. Run record covers lessons, digest, strict lint, usage and final isolated replay. Optional cross-family cold read, claims closure and full regression rehearsal omitted. Replay after any prerequisite lands.

## Out of scope

No automatic resubmission, concurrency increase, v2 migration, live state edits, same-batch multi-writer support or change to remote collection. A durable checkpoint alone does not make a retry safe.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.5M tokens for one pair, 1.2M combined historical role medians plus allowance for integration and fixtures.

## Dispatch envelope

Return the patch, command results and case counts, including regressions and gaps. Distinguish simulated evidence from production behaviour.

## Family-specific notes

None.
