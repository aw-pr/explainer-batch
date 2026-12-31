# Stage card 57-output-identity: Protect saved articles and figure sidecars from slug collisions

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/57-output-identity
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus handles ownership and retry semantics across destinations. Sol 6.1 independently checks file contents and failure boundaries.
- **Open decisions:** none

## Surfacing concern

Two papers can share the generated date, family and title slug. A check after the figure rename loses the previous image even if JSON survives. A check only at output can still overwrite an unrelated copy. The stored source identifies a URL or a PDF basename, so two PDFs with the same basename remain indistinguishable under this contract.

## Objective

Refuse conflicting saves before replacing either file at the affected destination while retaining the current names and replay behaviour.

## Inputs (read these in your own context)

- `src/output.ts`
- `src/batch.ts`
- `src/finalize.ts`
- `contract/explainer-v2.ts`
- `tests/unit/finalize.test.ts`
- `tests/contract/57-output-identity.test.ts`

## Deliverables

1. In `src/output.ts`, preflight each destination in `persistArtefact` before writing its figure or JSON. Read actual disk contents on each call. Allow absent JSON. Existing JSON must parse as stored v2 with the target slug. Allow exact article replay (deep equality, including when source is absent) or refresh with both sources present and matching exactly on kind and full ref. Use the stamped URL or PDF basename. Neither itemKey, slug, prefixes nor equal image bytes establish source identity. Fail closed on unreadable or invalid occupants.
2. For a targeted existing figure allow identical bytes for retry, or allow replacement when authorised JSON there already references that asset. Otherwise refuse, including an orphan or an unreferenced file beside same-source JSON. Missing figures can be restored. Keep the existing temporary write and rename discipline and leave untargeted assets alone.
3. Reject a primary conflict with an error containing the slug and the word collision or conflict before copying anywhere. Review has its own primary under review and skips both copies. On success preflight staging and mirror independently. Report a conflicting copy as failed and continue healthy delivery.
4. If needed isolate unrelated cases in `tests/unit/finalize.test.ts` with distinct fixture titles or dates. The detected-source, repair replay and copy failure tests reuse Governed agents on one date. Preserve their assertions, replay identity within each case and actual disk writes.

## Constraints

Limit changes to those two deliverable files. Preserve paths, v2 format, delivery shape and frozen tests. Use temporary offline fixtures only. No live inputs, credentials, provider calls or real delivery directories.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/57-output-identity.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Check 1 and inspects `git diff HEAD -- src tests/unit` in the worker tree or the submitted patch for wiring, scope and ordering. These cases are exhaustive. Report other findings separately.

1. Check 1 rejects different long URLs and PDF basenames sharing prefixes and a key, a kind change, either source missing on changed content, changed anonymous content, malformed or invalid JSON, wrong stored slug and a foreign source with identical image bytes. Require the diagnostic and unchanged file set and bytes. Inspect that only absence permits proceeding after a read error.
2. Check 1 rejects differing orphan and unrelated sidecar bytes, allows identical orphan retry, restores missing figures on replay including anonymous replay, and updates JSON and image at all three locations on URL and PDF refresh with a changed key.
3. Check 1 shows review creation and refresh independent of success, skipped copies and refusal of a conflicting review. Each optional destination separately preserves a foreign pair or orphan and reports failed while primary and healthy peer receive the new pair. Inspect shared checks before the first write at each destination.
4. Check 1 turns green unchanged and Checks 2–4 stay green without skips. Missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/57-output-identity.test.ts`
- **Assertions digest:** `sha256:51fa892354619e6fbe251bf1707bd7b2d8e553972dc7140e03e5187a0eb8a949`
- **Oracle proof:** Host Check 1 on 10a3157 with linked dependencies exited 1. 17 failed, 4 passed, no skips. After verifying all three original pairs on disk, protect full URL failed at “57: conflicting primary save resolved” (fulfilled instead of rejected). Both optional destinations reported written on foreign JSON and orphan conflicts after healthy files were verified.

## Preparation receipt

Ordinary trial. Author lessons match returned no matches. Strict lint and frozen digest verification passed. Shared host baseline 10a3157 for Checks 2–4 supplied by parent, green with 247 unit passes. Negative cases checked against separate successful retry, replay and refresh controls. Review creation and refresh passed before its refusal assertion. Parent records usage and final isolated card-test. Optional cold read, wider rehearsal and claims closure omitted.

## Out of scope

Serial saves to ordinary files only. No concurrent writer arbitration, crash transaction across files, archive conversion, migration, new identity registry, slug changes, cleanup, HTML or raw error output changes.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.5M tokens for one pair, 1.23M combined historical role medians plus allowance for sidecar and replay risk.

## Dispatch envelope

Return the patch, command results, case counts and gaps. Identify any unit fixture isolation and show the independent destination outcomes.

## Family-specific notes

None.
