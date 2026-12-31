# Stage card 73-pdf-cache: Share local PDF uploads by content without merging article requests

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Depends on:** 72-vision-lane-costs
- **Run branch:** autometta/73-pdf-cache
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus unifies two upload loops and their persistence. Sol 6.1 checks request identity and interleaved writes independently.
- **Open decisions:** none

## Surfacing concern

Both OpenAI loops index by filename and merge an entire old snapshot. A rename costs another upload and a concurrent writer can lose an unrelated update even under the state lock. Sharing article work by digest would also discard distinct editorial instructions.

## Objective

Reuse one eligible OpenAI PDF upload per content digest while submitting every requested article.

## Inputs (read these in your own context)

- `src/batch.ts`, `src/state.ts`, `src/providers.ts`, `src/preprocess.ts`
- `tests/contract/73-pdf-cache.test.ts` and frozen contracts 57–59

## Deliverables

1. Share one resolver between OpenAI API batch and the existing internal API-mode sync path in `src/batch.ts`. Key local PDFs by SHA-256 of actual upload bytes. Read existing filename-keyed state by digest too. Reuse a nonblank cached ID only after fileExists succeeds. Probe at most once per candidate per run. Missing, blank or stale IDs need a fresh upload when no valid match exists. Propagate probe errors. Reuse a resolved ID immediately across aliases and repeats. Changed content cannot inherit the old ID.
2. Persist reusable entries with accurate digest, size and timestamp through the existing locked mergeOpenAIFileCache in `src/state.ts`. Submit only changed entries, preserving unrelated concurrent changes and batch history. Keep provider I/O outside locks.
3. Preserve per-request custom IDs, source, focus, lane fan-out and sync checkpoints. Keep URLs, Claude and Codex off the Files API. Preserve subscription admission, output identity, route costs and explicit failure-only retries (57–59).

## Constraints

Limit changes to batch upload handling, a focused helper if useful, state cache support and unit regressions. Offline fixtures only. No new credentials, metered routes, historical retry inference, article suppression, schema migration or frozen edits. Keep CLI sync subscription-only.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/73-pdf-cache.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Check 1 and the submitted diff (`git status --short`, `git diff HEAD`, read new files directly). These cases and inspections are exhaustive. Report additional findings separately.

1. Check 1 proves one upload and no redundant probe for fresh aliases and repeats, one probe for a persisted hit across batch and internal sync, and all eight lane rows on a legacy hit. Verify distinct requests, focus, sources, upload metadata and errored sync checkpoints. Inspect both callers for one shared resolver, independent article processing and no inferred retry.
2. Check 1 proves changed bytes upload separately, an expired ID is probed then replaced once, absent or blank IDs are replaced without probing, and a probe error stops submission. Replacement must survive another rename. Check both interleaved writes preserve the newer unrelated entry. Inspect locked delta writes and digest binding to uploaded bytes.
3. Check 1 exercises URL, Claude batch and simulated Codex subscription without Files traffic. Inspect unchanged subscription routing and preservation of 57 output identity, 58 route costs and 59 explicit retry selection. Replay each with the literal Check 1 invocation substituting its frozen test path. Require all three green.
4. Checks 1–4 must pass unchanged with no skipped coverage. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/73-pdf-cache.test.ts`
- **Assertions digest:** `sha256:2fc31689a81ed04940e056af746b80556149cadf4f50e6b2ae1210bb9983d1e0`
- **Oracle proof:** Host Check 1 on 1a9ee19 exited 1 with 9 failures, 3 passes, 0 skips. Three distinct focused JSONL rows reached the first failure, two uploads of %PDF-one instead of one. Two sync messages also cost a second upload. Eight lanes missed the legacy ID. Expiry uploaded twice and absent, empty and whitespace IDs were probed. Both interleavings confirmed new during upload then read old after merge.

## Preparation receipt

Ordinary trial on 1a9ee19 with local dependencies. Author lessons match returned no entries. No matching prior failed criterion found. Strict lint and digest checked. Negative review separates same-run reuse from later remote validation, invalid IDs from probe failure and eligible uploads from text-only subscription. Changed bytes, probe failure and excluded routes passed as controls. The later rename assertion follows replacement on green and uses the same submission path as the changed-byte control. Parent owns metering, common checks 2–4 baseline and combined committed card-test after prerequisites. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

No distributed upload coordination, remote cleanup, cache migration, new provider support or changes to article naming, pricing, retry policy or generated contracts.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for the first pair, roughly 1.23M combined historical role medians plus allowance for legacy entries, concurrent writes and cross-route regressions.

## Dispatch envelope

After reset and prerequisite integration only. Return the patch, command results, case counts and evidence of delta writes and provider isolation. Distinguish simulated calls from live results.

## Family-specific notes

None.
