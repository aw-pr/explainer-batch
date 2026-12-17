# Stage card 82-quantity-forms: Match small written counts and local percentage pairs

## Metadata

- **Authored:** 2026-12-17
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/82-quantity-forms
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

Written counts trigger unnecessary repair. A missing percent glyph can turn a range endpoint into false count evidence. Numeric vs matching can borrow a percentage from another sentence even when the actual comparator has a different unit.

## Objective

Recognise narrowly equivalent evidence in shared style lint across headline, pill lead and pill text while preserving blocking findings for unsupported quantities.

## Inputs (read these in your own context)

- `src/style-lint.ts`, `src/finalize.ts`
- `tests/contract/82-quantity-forms.test.ts`
- `tests/contract/77-quantity-context.test.ts`, `tests/contract/60-quantity-evidence.test.ts`, `tests/contract/55-advisory-style.test.ts`, `tests/contract/15-style-rules-are-checked-in-code.test.ts`

## Deliverables

1. In `src/style-lint.ts` add body evidence only for standalone unsigned English two through nine, case insensitive, immediately followed across whitespace by companies, firms or teams. Require the identical noun after the unsigned digit claim. Exclude compound numbers, decimal fragments, signed forms (including preceding minus, negative, plus and positive) and modifiers between word and noun. Preserve existing literal digit matching.
2. On both sides recognise simple integer or decimal A–B% (en dash) and whitespace-delimited A vs B%, A% vs B and A% vs B% (vs or vs.). For leading-only % require B to end the string or clause with punctuation. Share only the literal % within that adjacent pair, replacing the bare reading. Never override another unit, count noun or currency. Keep endpoint signs local. Treat ASCII minus and U+2212 as the same negative sign as in existing quantity normalisation. Range endpoints remain independently supportable. For a percentage vs claim require the same ordered comparison with matching endpoint values, units and claimed signs together. Preserve named comparators.

## Constraints

Limit edits to shared style lint and focused unit regressions. No rounding, field exemptions, global text substitution, weaker checks, frozen edits or changes to prompts, schema, repair policy or persistence. Use synthetic fixtures and existing regressions offline. No providers, network, GUI, production data or deployment.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/82-quantity-forms.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline using Checks and diff review (`git status --short`, `git diff HEAD`, read new files directly). Apply the grammar above and frozen cases. Report unrelated observations in `additional_findings`.

1. Check 1 accepts all eight written values and the three nouns. Block wrong values or nouns, absent nouns, out-of-range, embedded, compound, fractional, scaled, signed and unit near misses. Report only 8 in the mixed count claim.
2. Check 1 accepts the range in either direction and signed lower endpoint control. Reject false bare counts, nearby decimals, unrelated figures, wrong units, signs and named comparisons.
3. Check 1 accepts full and shared vs pairs in either representation. Reject bare count leakage, absent percent evidence, currency, intervening nouns, explicit competing units, changed comparator even with separate matching evidence, and sign mismatches. Every clean case yields zero findings. Each denial yields exactly one number-not-in-body finding at the claimed path naming the missing quantity.
4. Replay Check 1 with the four prior contract paths in Inputs together replacing the new path. Require existing positive cues, Fortune names, comparator, table, repair and advisory regressions and Checks 1–4 green without skips. Inspect diff for scope and preservation of existing rules. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/82-quantity-forms.test.ts`
- **Assertions digest:** `sha256:54582d111ce693af084c5554dcf43299ed7e40c27a73cf1e2557fafe34f48618`
- **Oracle proof:** Host Check 1 on 6aa1a930af79884a650cdf69d453c6e56f68fa44 exited 1, 24 failed, 35 passed, zero skipped. First failure was hero.headline "2 companies" against "Two companies participated." reporting unsupported 2. All eight words failed. The range rejected 13.2% and supported 13.2 cases. Shared vs pairs failed both ways and 10% vs 33 ms plus separate 33% wrongly supported 10% vs 33%.

## Preparation receipt

Cross-family review by fresh Claude Opus 5.5, combined claims reviewed. Parent base 6aa1a93 passed typecheck, contract:check and 355 unit tests. Of 810 archived contract tests, 788 passed initially. Suites 26, 27, 28, 39, 42 (21 missing-fixture failures) and 31 (one skip) all passed with held local PDFs restored to the test environment, 61 tests. Held inputs are outside dispatch worktrees. These independent CLI and style changes use synthetic tests and targeted prior regressions. The admission receipt records final replay and usage separately.

Ordinary trial, linked dependencies, one author pass. Direct lintStyle calls isolated each negative from the positive controls. Full pair and precision refusals ran alongside the red shared forms. Replaced a mixed-unit en dash fixture that independently triggered dash lint with the equivalent vs unit refusal before freezing. Prior 77, 60, 55 and 15 replay exited 0 with 97 passes and zero skips. Digest and strict lint checked locally.

## Out of scope

General number-word parsing, new word claims, unit conversions, other range separators and semantic inference.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for the first pair including shared grammar, near misses and regression replay. Fix loop limit 6.3M tokens (3x estimate).

## Dispatch envelope

Independent serial stage after parent admission. Subscription only for both seats. Return patch, literal commands, counts and evidence per criterion. Park amendments.

## Family-specific notes

None.

## Recovery log

- Fixer round 1, dispatched 2026-12-17T11:20:43Z on base 16487004fcadaa80571357a1a0d19ae154080d3b. Fixed from 398e9a368c5ef73dca554b2397071d35e2787450 (wip/82-quantity-forms-attempt-1) in 629b3948645d1da5512b964bd7a38a3a2eb4039e. The clause-end test for leading-only-percent vs pairs (CLAUSE_END_AFTER in src/style-lint.ts) only accepted end of string or [.,;:!?] directly followed by whitespace or end. Any closing bracket, closing quote, or a tag or entity blanked to a space between B and the punctuation stopped % sharing. That left a bare right endpoint (false count evidence) and rejected supported percentage claims. Fix: allow optional whitespace (blanked tags/entities), then end of string; or closing brackets or curly quotes followed by whitespace or end; or optional closers, clause punctuation and optional closers (straight quotes included after punctuation), followed by whitespace or end. A bare straight quote directly after B is still not a clause end because 33" or 33' can mean inches or feet. Applies on both sides because claims and body share quantitiesIn.. Evidence in state/uat/82-quantity-forms/fix/1/evidence.md.
