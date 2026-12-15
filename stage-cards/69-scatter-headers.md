# Stage card 69-scatter-headers: Resolve compressed scatter headers above numeric captions

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/69-scatter-headers
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus works through layout and alias ambiguity. Sol 6.1 independently checks paired evidence and regression boundaries.
- **Open decisions:** none

## Surfacing concern

A numeric caption continuation can send the table scan below the data. Even above the caption, single spaces fuse the metric headers while the body columns spread apart. Matching by position alone can certify a different metric. The second layout moves the score to expose that shortcut.

## Objective

Verify all twelve cost and score pairs from a compressed leaderboard using the article's existing named axes.

## Inputs (read these in your own context)

- `contract/chart-gate/match.ts`
- `contract/chart-gate/numbers.ts`
- `tests/contract/65-scatter-evidence.test.ts`
- `tests/contract/69-scatter-headers.test.ts`

## Deliverables

1. In `contract/chart-gate/match.ts` resolve the cited table above its caption despite numeric continuation text. Handle Model identifiers containing digits, five component metrics, a split acronym, a currency column, Rounds fractions and group labels. Match by logical header order and complete row structure even when header offsets drift.
2. Resolve “Estimated main-agent API cost per run” (log USD) by the distinct Cost ($) header and “Subagent-Management Score” (%) by its initials SMS printed as S MS. Use the table caption (%) for score units. Require unambiguous evidence for each coordinate in its own column on the same row using existing numeric rules. No fallback to scattered numbers.

## Constraints

Change only the matcher, preserving its public API and behaviour outside table scatter. Derive aliases from supplied labels and header evidence without paper, page, model, value or fixed metric position exceptions. Keep frozen tests unchanged. Use offline synthetic inputs only.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/69-scatter-headers.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline. These cases and scope checks are exhaustive. Record other findings separately in additional_findings.

1. Check 1 accepts all twelve points across both groups, including tied scores, in the original and reordered layouts with page 9 and no unmatched values.
2. Check 1 rejects swapped costs, transposition, invented last score, MCA or Rounds substitution, unrelated plot numbers, missing row or cost, extra metric, header-only move, duplicate or unrelated score header, wrong units on either axis and absent table percent.
3. All four checks and `TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/29-*.test.ts tests/contract/64-*.test.ts tests/contract/65-*.test.ts` pass without skips. Inspect `git status --short` and `git diff HEAD` in the worker tree and read any additions to confirm scope, generic alias resolution and unchanged non-scatter behaviour. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/69-scatter-headers.test.ts`
- **Assertions digest:** `sha256:1857f88564fe12ea781a37932756b022bb7713df46288e20660cc6165d2382af`
- **Oracle proof:** Host Check 1 on 1a9ee19 exited 1 with 2 failures, 15 passes and 0 skips. Both valid layouts failed at pass=true with “Table scatter axes do not name distinct columns in one table header”.

## Preparation receipt

Ordinary trial, linked host dependencies. Author lessons match exited 0 with no matches. Strict lint and digest checked locally. Reviewed negatives against valid controls. Moving only the header must fail while moving the corresponding data too must pass. Base rejection alone cannot prove correct alignment. Cards 29/64/65 passed 28/28. Parent owns metering, common baseline for Checks 2–4 and combined committed card-test. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

No enforcement, schema, extraction or provider changes. Parent handles the real example after landing. Private inputs are unnecessary for acceptance.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.9M tokens for the first pair, approximately 1.23M combined historical role medians plus allowance for layout and false-positive risk.

## Dispatch envelope

Return the patch, check results, regression counts and gaps. Serial root for post-reset dispatch only.

## Family-specific notes

None.
