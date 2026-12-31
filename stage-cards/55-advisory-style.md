# Stage card 55-advisory-style: Report cosmetic lint without regenerating an article

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/55-advisory-style
- **Worker effort:** high
- **Verifier effort:** high
- **Dispatch:** serial
- **Verifier panel:** false
- **Worktree dependencies:** local-copy
- **Amendment authority:** park
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Pairing rationale:** Opus 5.5 handles separating cosmetic warnings from blocking evidence across repair and replay. The card-review skill pins Sol 6.1 for independent cross-family verification of opt-in and default behaviour.
- **Open decisions:** none

## Surfacing concern

Run B independent root, serial execution. Filtering all style messages hides unsupported numbers. Recomputing only on the repaired output loses original evidence, and a shared final checkpoint can silently switch the verdict.

## Objective

Offer `FinalizeContext.stylePolicy = 'advisory'` for a later offline blind comparison. Keep existing callers strict.

## Inputs (read these in your own context)

- `src/finalize.ts`, `src/style-lint.ts`, `src/quality.ts`, `tests/unit/fixtures/v2/governed-agents.model-output.json`, `tests/contract/46-the-finalise-seam-saves-v2.test.ts`
- `tests/contract/55-advisory-style.test.ts`

## Deliverables

1. In `src/finalize.ts` add optional `stylePolicy?: 'advisory'` to `FinalizeContext`. Omission keeps existing lint, review, repair and checkpoint behaviour. Keep public `wireIssues` defaults intact.
2. In advisory mode move only dash, spelling and banned-phrase findings to outcome `warnings` using existing style strings with check, path and message. Exclude these from blocking issues, repair triggers, repair instructions, candidate scoring and removal decisions. Cosmetic-only input saves unchanged through the success path with zero repairs and empty quality issues. Keep unsupported headline and pill numbers blocking, unresolved claims in review and structural failures unsaved.
3. Preserve distinct original and accepted final cosmetic warnings once each outside the stored article, including when number repair clears the wording. Keep synthesis and repair receipts, original chart values and source. Continue withholding charts from repair. Preserve warnings and verdict on replay without another repair. Isolate advisory checkpoints from the default for the same item and attempt.

## Constraints

Only edit the named production file. No network, providers, secrets, CLI wiring, stored contract changes, generated edits, skill changes or historical test changes. Keep contracts 45 and 46 intact.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/55-advisory-style.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

1. Sol verifier runs `TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/55-advisory-style.test.ts` offline. All named cases pass without skips. These are the complete behavioural cases.
2. Sol verifier runs `npm run typecheck`, `npm run contract:check` and `npm test`. Each exits zero.
3. Sol verifier inspects `git diff "$dispatch_base" HEAD` using the recorded dispatch SHA for dispatch_base. Confirm the typed opt-in and constraints against the diff. Record unrelated findings in `additional_findings`.

## Contract test

- **Test file:** `tests/contract/55-advisory-style.test.ts`
- **Assertions digest:** `sha256:be2e3fc5168fae4ed8785b332f93302f2c8b3d72e2a84bc6a509549533e65f2d`
- **Oracle proof:** Check 1 on 049b42e, author host with Node 26.13.1 and linked dependencies, exit 1. 2 passed, 4 failed, 0 skipped. First failure was one cosmetic repair instead of zero. Number review had five issues instead of two, mixed repair sent cosmetic instructions and replay inherited default review. Default review, clean input and structural rejection pass. Mixed repair reached corrected headline, both receipts and original chart source before the instruction failure. Only cosmetic messages move, number evidence remains blocking.

## Preparation receipt

Ordinary trial. Author reviewed the seam and negative cases, ran focused base red, digest, lessons match and strict lint. Cold read, claims closure and broader frozen rehearsal omitted. Parent owns shared green baseline, preparation usage and final committed card-test receipt before admission. No dispatch authority.

## Out of scope

Blind comparison, live generation, default changes and the other Run B experiment.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.3M tokens per attempt, allowing margin above historical worker and verifier pair medians near 1.2M.

## Dispatch envelope

Return changed paths, commands, results and verdict per criterion. Park proposed amendments.

## Family-specific notes

Sol runs offline in workspace-write with local dependencies.
