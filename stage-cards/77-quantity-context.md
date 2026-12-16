# Stage card 77-quantity-context: Recognise positive percentage evidence and Fortune 100 names

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/77-quantity-context
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus handles context in shared quantity extraction. Sol 6.1 independently checks near misses and repair behaviour.
- **Open decisions:** none

## Surfacing concern

Literal sign matching sends supported positive changes to repair. Treating the index in Fortune 100 as a count both flags the name and lets it substantiate unrelated counts. Dropping signs or skipping whole fields could hide unsupported claims.

## Objective

Accept local evidence for positive percentage changes and distinguish the Fortune 100 name from measured quantities across headline, pill lead and pill text.

## Inputs (read these in your own context)

- `src/style-lint.ts`, `src/finalize.ts`
- `tests/contract/77-quantity-context.test.ts`
- `tests/contract/60-quantity-evidence.test.ts`, `tests/contract/55-advisory-style.test.ts`, `tests/contract/15-style-rules-are-checked-in-code.test.ts`

## Deliverables

1. In `src/style-lint.ts` allow an unsigned body percentage immediately followed by the word “more” to support the same explicitly positive percentage. Keep the cue local to that occurrence. Exclude directly negated “not N% more”. Preserve explicit signs, value precision, units and comparator binding. Do not infer a negative sign from prose.
2. Exclude the standalone name “Fortune 100” from quantity extraction on both sides. Exclude only its bare index. Keep all other quantities in the field subject to the existing blocking check and report only unsupported quantities.

## Constraints

Limit edits to the shared style lint implementation and focused unit regressions. No numeric allowlists for gains, broad name or count exemptions, rounding changes, policy changes or frozen edits. Offline synthetic examples and existing regression fixtures only. No physical UI, network, provider calls, production data, website changes or deployment.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/77-quantity-context.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with the Checks and submitted diff (`git status --short`, `git diff HEAD`, read new files directly). This list and the named frozen cases are exhaustive. Put other observations with reproductions in `additional_findings`.

1. Check 1 accepts +281.3%, +30.3%, +41.6% and +8.7% against their respective “more” evidence, retaining explicit positive and unsigned controls. Block less, fewer, direct negation, ASCII and Unicode negatives, a negative claim against more, neutral evidence, direction on another number, “moreish”, percentage points, milliseconds and both nearby decimals. Inspect shared matching for the constraints above.
2. Check 1 accepts the name alone or with supported 12, flags only 12 against 11 and rejects the name as evidence for 100 firms. Keep the matched and unmatched ordinary counts and the 101, 1001, 100% and MisFortune near misses. Each denial yields exactly one number-not-in-body finding at the offending path naming the unsupported quantity. Each acceptance is clean.
3. Replay Check 1 substituting the three existing contract paths in Inputs together for the test path. Require 60 sign, comparator, table, strict and advisory review and repair, 55 advisory handling and 15 style and wire regressions green. Require Checks 1–4 green without skips. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/77-quantity-context.test.ts`
- **Assertions digest:** `sha256:76eba40a6927d30b3b956d0f85b126e23917bd0cb54289e8ac612f072b2c1e36`
- **Oracle proof:** Host Check 1 on a17b0d6 exited 1 with 9 failed, 22 passed and 0 skipped. First failure was allow hero.headline "Output +281.3%" against "Teams produced 281.3% more output." lintStyle reported unsupported +281.3%. All four prose gains and three clean name cases tripped the check. The mixed mismatch reported both 100 and 12 and the name wrongly supported 100 firms.

## Preparation receipt

Ordinary trial on a17b0d6 with linked dependencies. Author lessons returned no matches and no relevant failed criterion surfaced. Strict lint and digest verified. Negative cross-check used independent synthetic calls. All sign, unit, precision and direction refusals ran alongside passing literal controls. The two red count refusals distinguish a missing 12 from an index and a real count from name-only evidence. Existing 60, 55 and 15 replay exited 0 with 66 passes and no skips. Parent owns common Checks 2–4 baseline, combined lint, usage and committed card-test before admission. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

No general entity recognition, semantic inference, new comparator grammar, unit conversion, prompt, schema or persistence changes.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for the first pair including context matching, near misses and regression replay. Fix loop limit 6.3M tokens (3x estimate).

## Dispatch envelope

Serial after parent admission. Return patch, literal commands, counts and evidence for each criterion. Park amendments.

## Family-specific notes

None.
