# Stage card 81-printed-table-pairs: Recognise evidence in printed table layouts

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Depends on:** 66-chart-audit, 76-scatter-continuation
- **Run branch:** autometta/81-printed-table-pairs
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 7
- **Amendment authority:** park
- **Pairing rationale:** Opus handles multi-column extraction and caption context. Sol 6.1 independently checks false matches and audit scope.
- **Open decisions:** none

## Surfacing concern

The real-paper rehearsal rejected correct point pairs and signed changes. A wrapped name and a percentage threshold in a long caption differ from earlier fixtures. A cross-reference to another table can look like a new caption. Weak matching by any word or any nearby number risks accepting incorrect data.

## Objective

Give trustworthy report-only verdicts for the two additional extraction layouts without changing the charts or paper text.

## Inputs (read these in your own context)

- `src/chart-gate.ts`, `src/page-text.ts`, `contract/chart-gate/match.ts`, `contract/chart-gate/numbers.ts`
- `tests/contract/81-printed-table-pairs.test.ts`, `tests/contract/76-scatter-continuation.test.ts`

## Deliverables

1. Extend the existing chart matcher, with focused helpers under contract/chart-gate if needed. Treat a coverage threshold explicitly expressed in percent as unit evidence for Cov. in the defined assessment layout. Recognise a share of applicable capabilities assessed or applicable capabilities assessed on a percentage axis there. Retain the score scale, column and row checks, handle line wraps, blank lines and continued headers. Never use coverage words in another metric as evidence.
2. In monthly warning change tables recognise a caption line referring to another table for definitions without swallowing a real next caption. Match the signed Change column against the full category, allowing case and the final plural in Logic errors. A shared word, another column, different units or adjacent prose cannot support a value. Preserve existing precision rules. Focused offline unit tests are permitted.

## Constraints

No network, live data, providers, system changes, website edits or browser. Keep frozen tests, generation thresholds, chart schema and displayed numbers unchanged. No special cases keyed to a named paper, table number, page, repository or hardcoded result.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/81-printed-table-pairs.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

The worker and independent Sol verifier run all four checks offline. Require exit 0 with no skips, plus the following exhaustive assertions and diff inspection. Record unrelated issues separately.

1. Check 1 gives tier A on the cited page for both distinct scatter axis descriptions and the two bar layouts. Verify empty unmatched arrays, no rejection hits and exactly one series.
2. All one-change controls in Check 1 yield mismatch. Require both coordinates from the same printed row and reject another table, absent continuation, unsupported units, wrong labels, swapped values and opposite signs. Do not allow tier B for these refusals.
3. Independently replay `TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test --test-concurrency=1 tests/contract/29-*.test.ts tests/contract/64-*.test.ts tests/contract/65-*.test.ts tests/contract/66-*.test.ts tests/contract/69-*.test.ts tests/contract/76-*.test.ts`. Require all passing without skips. Review git status, git diff HEAD and new files for the scoped changes and absence of hardcoded answers. Missing proof blocks PASS.

## Contract test

- **Test file:** `tests/contract/81-printed-table-pairs.test.ts`
- **Assertions digest:** `sha256:5fd33935f4a65ce09a5f136313ed14ef2c57214f6d63c1f62dbae17a8ac0cba4`
- **Oracle proof:** On bb8d73f Check 1 exits 1, three failures, four passes, no skips. Both coverage cases yield mismatch instead of matched, as does the signed table with a cross-reference. The unchanged table without that line matches at tier A.

## Preparation receipt

Ordinary offline preparation trial. Synthetic input at the public auditChart seam. Checked negative controls against the same rows. In particular the cross-reference removed restores the bar positive, a false category sharing one word could otherwise pass, and the incorrect point exists in a different table only. The two valid axis descriptions and both bar positives must also pass so a blanket refusal cannot succeed. Author lesson lookup, strict lint and digest checked. Parent records common green, admission and usage. Optional cold read, claims closure and broader rehearsal omitted. Recheck the original local papers separately after landing.

## Out of scope

No automatic enforcement, generic table inference, website or publication work.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 3M cache-inclusive tokens per first pair with a default 9M loop allowance. Ten total starts subject to earlier limits.

## Dispatch envelope

Return all commands, exits, case counts, modified files and the scope of the synthetic evidence.

## Family-specific notes

None.

## Recovery log

- Fixer round 2, dispatched 2026-12-17T00:02:36Z on base d88c8b7b6a6d4d7c49b6abf3ad05b03842c20340. Fixed from e37b20b599c022645238ee91a3a3c1a7bb72ba9b (wip/81-printed-table-pairs-attempt-1) in 88714cd6f34ef135e06b61829d3b8d2a45e99a29. Coverage qualified by a metric (before or after the word) accepted as coverage evidence. Fix: new plainCoverage helper = unqualifiedCoverage plus rejection of 'coverage <preposition> <word>' unless followed by a number or percent; used for note evidence and, newly, for the axis-label coverage role in assessmentRole., Criterion 2 aggregate: change-table and assessment evidence accepted unsupported units, cross-table rows and other-metric coverage., Cross-reference detection keyed only on layout (lowercase word after table id, prose line above) without reference language, so a real next caption after unpunctuated prose was swallowed. Fix: crossReference now also requires the preceding prose line to end in reference language (see, cf., compare, in, from, to, of, and, or, by, with, under, using, per, also, unlike, than). opensCaption, scanRegion, continuationSegment and the cited-caption lookup in matchSeries all share this helper, so every entry point is covered., Unknown temporal denominators treated as compatible with the caption's period. Fix: contract/chart-gate/match.ts changeUnitCompatible now resolves any denominator against a full time-unit lexicon (ns..century, with abbreviations and adjectives) and requires the caption to name that same period; non-temporal denominators (e.g. 'per repository') remain allowed as before.. Evidence in state/uat/81-printed-table-pairs/fix/2/evidence.md.

## Recovery log

- Fixer round 4, dispatched 2026-12-17T00:26:20Z on base d88c8b7b6a6d4d7c49b6abf3ad05b03842c20340. Fixed from 88714cd6f34ef135e06b61829d3b8d2a45e99a29 (wip/81-printed-table-pairs-attempt-2) in 74ec33696b35d4c5c6e6d21afa09c7276ff1ff9b. Aggregate of the criterion 4 (unsupported units) and criterion 5 (other-metric coverage) defect classes; no separate defect., Coverage evidence was accepted from a percentage keyword or a later threshold without checking what the percentage described. Fix (contract/chart-gate/match.ts): the check is inverted. Every note sentence mentioning coverage or 'Cov.' must be an approved form: all coverage mentions plain (unqualified), every 'percentage/share/proportion/fraction/% of X' names the applicable capabilities assessed, any definition clause uses only assessed/percent vocabulary, and the sentence is either a percent threshold on plain coverage or a definition of coverage as a percentage. Otherwise the note gives no coverage role (definesOtherCoverage gates assessmentRole, so neither note nor axis can supply Cov.). An axis label naming coverage may add only a percentage of the applicable capabilities assessed (coverageLabel)., changeUnitCompatible accepted any non-temporal denominator and never checked that the whole rate was consumed. Fix (contract/chart-gate/match.ts): the rate is split on 'per' and '/'; every denominator must be exactly one word; each is either a period named in the caption or the averaging unit AVERAGING_UNIT='repository' (the unit the round-4 brief approved for this layout, not derived from any paper, identifier or data value); at most one period and one averaging unit; any symbol or punctuation residue rejects; counted-quantity and period checks kept. By design per the brief, 'per repository' is accepted with or without Mean columns (probe rows 'B noMean', 'M', 'M2' remain matched/A); no other noun is accepted.. Evidence in state/uat/81-printed-table-pairs/fix/4/evidence.md.

## Recovery log

- Attempt 1 started 2026-12-16T23:31:59Z on d88c8b7b6a6d4d7c49b6abf3ad05b03842c20340. The verifier found false matches across units, table boundaries and coverage metrics. Preserved e37b20b599c022645238ee91a3a3c1a7bb72ba9b.
- Attempts 2–5 include all four automatic fixer starts. On the same dispatch base, round 1 at 23:52:13Z stalled, round 2 at 00:02:36Z on 17 December produced 88714cd6f34ef135e06b61829d3b8d2a45e99a29, round 3 at 00:13:24Z disputed the FAIL and round 4 at 00:26:20Z produced 74ec33696b35d4c5c6e6d21afa09c7276ff1ff9b. The loop closed at its token allowance. Three independent FAIL verdicts stand. Preserve the latest progress on denominators, boundaries and explicit definitions. Evidence and independent reproductions in state/uat/81-printed-table-pairs/attempt-5/.
- Attempt 6 is a new implementation approach for the two remaining defects. This re-brief commit makes no implementation changes. Restore only the implementation and focused tests into the new worker checkout. Do not restore the old card or any other files. Read the original card and run all of its checks, including independent verification of the failing cases. Use synthetic fixtures only. Do not change the frozen test or extend the accepted meanings.

```sh
git restore --source=74ec33696b35d4c5c6e6d21afa09c7276ff1ff9b --worktree -- contract/chart-gate/match.ts tests/unit/chart-gate-printed-tables.test.ts
```

Use the second referee's findings below. Replace the broad word-matching logic with a bounded parser for the measured phrase and a full-clause check for the coverage evidence. Preserve wrapping, units, sign, row pairing and precision. Do not accumulate a list of forbidden examples or write to the source corpus.

Start from 74ec336. Keep the prior fixes and add focused offline unit regressions. In contract/chart-gate/match.ts, bind the counted quantity and period to the measured phrase in the cited change caption, allowing wrapping. For 'Change in monthly new warnings by category', recognise warnings and new warnings with the monthly period. Preserve the monthly faults fixture and approved repository averaging unit. Match the complete numerator against the quantity. Exclude grouping text, subsequent prose and references from both quantity and period evidence. Keep the existing denominator checks. Replay both bar layouts with category per month, category/month, period per month, definition per month and category warnings per month. Also replace 'the period before' with 'the year before' in the averages sentence and try warnings per year. The caption still measures monthly warnings.

For Cov., validate the whole coverage definition or threshold including qualifiers across commas and semicolons before granting the role or percent evidence. Keep semicolon continuations attached regardless of capitalisation. Use complete supported forms with the known low-flag and counted-capability alternatives. Reject unexplained metric qualifiers instead of enumerating forbidden nouns. Replay both frozen axes with first[2] separately set to 'Coverage is reported in percent, using branches as the denominator.', 'Coverage is the percentage assessed, namely branches exercised.', 'Coverage below 70%, measured over branches, is flagged.' and 'Coverage is the percentage assessed; it measures branches exercised.' Require mismatch with no tier for every invalid case. Retain tier A for the original layouts, 'Coverage is the percentage assessed.' and 'Coverage is the percentage of applicable capabilities assessed.' Preserve stage 76, table boundaries, precision, row and sign checks. Leave frozen tests and generic inference unchanged. Run the four card checks and serial regression replay offline and report exits, counts and probe results.

## Recovery log

- Attempt 6 started 2026-12-17T00:52:52Z on 63947bd6c8613bac5651d9b9c43dc5c287ec1149. The verifier passed 1–3 and failed 4–5 on caption boundaries, confirmed by referee round 3. Preserved 7d52989d7013fb0b858dce47975d538ebe1e2724, its verdict and the before/after checks in state/uat/81-printed-table-pairs/attempt-6/.
- Attempt 7 is the single child repair a0c3f6c4d0a4e9bad002f368a7c5a387b34144bc. The change keeps capitalised wrapped measurements intact and checks a following sentence defining a percentage or its denominator. All 38 earlier cases stayed green. The new probe changed from 20/30 to 30/30. Require independent reassessment of the original criteria, both boundary regressions, unchanged frozen test and all original checks. No change to the allowance or scope.
