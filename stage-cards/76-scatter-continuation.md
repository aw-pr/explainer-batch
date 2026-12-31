# Stage card 76-scatter-continuation: Verify scatter pairs across a continued supplementary table

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Depends on:** 66-chart-audit
- **Run branch:** autometta/76-scatter-continuation
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus handles table boundaries and row multiplicity. Sol 6.1 independently checks false matches and audit scope.
- **Open decisions:** none

## Surfacing concern

A page-local search loses genuine pairs. Pooling numbers, admitting a neighbouring table or spending one row twice can certify a false chart.

## Objective

Let the offline chart audit verify one scatter series across a cited supplementary table and its explicit continuation.

## Inputs (read these in your own context)

- `contract/chart-gate/match.ts`, `contract/chart-gate/numbers.ts`
- `stage-cards/66-chart-audit.md`, `tests/contract/76-scatter-continuation.test.ts`

## Deliverables

1. Extend production matchSeries in `contract/chart-gate/match.ts` for table scatter only. Join a cited Table S-number to the immediately following page only with the same full identifier, explicit (continued) caption and repeated compatible header (same logical columns in order, ignoring spacing). Respect table boundaries. Report the cited start page and empty unmatched on success.
2. Within the Repository Stars S Bounds Cov. Low Commit layout resolve Coverage (%) to Cov. with percentage cells and Headline score (0 to 100) to S. In this narrowly identified layout accept a bare Cov. number where the caption or header establishes coverage percentages, including condensed column spacing, comma-separated stars, en-dash bounds and optional Low flag. Map the two descriptive axes and point units in the printed fixture only when the paired header and scale evidence agree. Respect conflicting units. Keep other precision and unit rules. Require a distinct complete source row for each point occurrence, in any order, with both coordinates in the proper cells. Never combine independent coordinate hits.

## Constraints

Keep the public API and existing single-page and non-scatter behaviour. Limit production changes to the matcher. No fixture-specific IDs, pages, values, arbitrary aliases or fallback by position. Offline synthetic evidence only. Keep generation, six-point minimum, other thresholds, stored contracts and frozen tests unchanged. No UI, network, provider calls, production data, website changes or deployment.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/76-scatter-continuation.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline. The following checks and inspections are exhaustive. Record unrelated findings with reproductions in additional_findings. Missing evidence or skipped cases block PASS.

1. Check 1 accepts all six points for S13 and for S4 with reversed points and different header spacing. Both return the cited start page and no unmatched values. Two different repositories support (88.6, 62.7). The printed layout must also work for both equivalent axis descriptions in S18. A known coverage attached to the wrong score or a unit of seconds must fail even if the desired pair appears in S19.
2. Check 1 rejects (92.5, 46.5) because 46.5 has coverage 97.4 and 92.5 belongs to 75.3. Reject exchanging those coverages even with unchanged coordinate counts, a missing duplicate witness at constant row count, Low substituted for S, an incomplete last row and a last pair beyond the next caption.
3. Check 1 rejects no caption, no continuation marker, S130, a page gap, missing, changed or reordered repeated headers, Cvx. or Q substituted on both pages, Covariance, Speed and ms. Treat the score unit “0 to 100” as a scale descriptor specific to this layout.
4. Require Checks 1–4 and `TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/29-*.test.ts tests/contract/64-*.test.ts tests/contract/65-*.test.ts tests/contract/66-*.test.ts tests/contract/69-*.test.ts` green. Inspect `git status --short`, `git diff HEAD` and any new files in the worker tree. Confirm the audit still uses production matchSeries, continuation logic stays scoped, aliases require header evidence, and no generation, threshold, precision, frozen or unrelated changes enter the diff.

## Contract test

- **Test file:** `tests/contract/76-scatter-continuation.test.ts`
- **Assertions digest:** `sha256:186aca63df062b7586d55b78f3b8e74d95d7faeaf9b9bcfc78825809f773fac6`
- **Oracle proof:** Host Check 1 on a17b0d62323df890ba49f3b6446462d5e210a149 exited 1 (18 pass, 2 fail, 0 skipped). First red “76: join Table S13 with two witnesses for the repeated pair” returned false at pass=true with “Table scatter axes do not name distinct columns in one table header”. S4 failed identically. The integrated draft on 38f45ab adds the two printed-layout cases with the same expected failure. Host Check 1 reports 18 passes, four failures, zero skips. Each printed refusal shares the successful control except for one coordinate or unit.

## Preparation receipt

Ordinary trial, local dependencies. Author lessons returned no matches and no related failed criterion surfaced. Digest and strict lint checked. Negative cross-check used a host ts-node/register probe with the same rows on one page, explicit Coverage and Score headers and unitless score. Production matchSeries accepted all six, rejected the wrong pair with unmatched [92.5, 46.5], both exchanged pairs and Low, but accepted both lost duplicate witnesses (changed coverage or missing score) through row reuse. The split negatives each alter the valid S13 control. Base header refusal alone cannot establish their post-change correctness. Require both positives alongside all refusals.

Parent owns common baseline, combined lint, committed card-test and admission after prerequisites. Audit implementation absent on this planning base. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

No general multi-page inference, PDF extraction changes, new audit surface or enforcement.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.7M tokens for one pair covering continuation boundaries, constrained axis resolution and duplicate accounting. Loop limit 8.1M tokens (3x estimate), subject to existing stops.

## Dispatch envelope

Only after 66-chart-audit lands and parent admission. Return the patch, offline command results and counts, row evidence for the repeated and exchanged pairs and scope inspection. Park amendments.

## Family-specific notes

None.
