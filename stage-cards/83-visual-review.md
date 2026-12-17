# Stage card 83-visual-review: Compare lead visuals offline

## Metadata

- **Authored:** 2026-12-17
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/83-visual-review
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus assembles the local review sheet. Sol 6.1 independently verifies page identity, editorial context and isolation.
- **Open decisions:** none

## Surfacing concern

A requested figure can distract from an existing chart or be weaker than an alternate. A correct caption beside the wrong page would mislead the editor, so compare actual page bytes.

## Objective

Let an editor compare a stored draft's request with labelled PDF pages and decide whether to keep any lead image, offline and without saving a choice.

## Inputs (read these in your own context)

- `scripts/offline-replay.ts`, `contract/explainer-v2.ts`, `src/figure-locator/captions.ts`, `src/figure-locator/geometry.ts`
- `tests/contract/83-visual-review.test.ts`, `tests/contract/78-offline-replay.test.ts`

## Deliverables

1. Add standalone `scripts/visual-review.ts`. Check 1 loads this CLI via require with process.argv set as for direct invocation. Execute on load. Keep the script a CLI entry point only. Validate with ExplainerV2, use buildCaptionIndex and renderPdfPage directly and emit one static self-contained HTML document to stdout.
2. Document command, redirection to a fresh local HTML file, Poppler requirement, full-page previews and advisory-only interpretation in `docs/FIGURE-EXTRACTION.md`.

## Constraints

Only those two implementation paths. Subscription seats only. No network, models, browser, new dependencies, production data, automatic selection, input changes, state, mirrors, staging or persistence. Only self-cleaning local scratch for previews. Preserve all contracts, tests and existing pipelines. Escape all dynamic text. No scripts, external resources, links or forms in the sheet.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/83-visual-review.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline by Check 1 and source inspection using `git status --short`, `git diff HEAD` and direct reading of both deliverables. The following cases and scope checks are exhaustive. Record further reproductions in `additional_findings`.

1. Support `node -r ts-node/register scripts/visual-review.ts --article DRAFT.json --pdf SOURCE.pdf`. Use the supplied PDF even when metadata points elsewhere. Both fixture drafts exit 0. Either missing flag exits 2 despite environment defaults, invalid stored v2 ({}) exits 1. Empty stdout on errors.
2. In an explicit HTML body show the headline as h1. Outside figure elements show “Requested figure: Figure 2” with the draft's why, and “Generated charts: 2” with both chart titles as competing visuals. For the bare draft show “Requested figure: none” and “Generated charts: 0” without stale details. Include a visible “Keep none” option on both sheets. Static editorial guidance suffices.
3. On both sheets include each indexed Figure caption with its own source page in a separate HTML figure element. Check 1 expects Figure 1 with Page 1 and Figure 2 with Page 2 in either order, full caption text including literal `<pilot>` escaped once as `&lt;pilot&gt;`. Each has one img with quoted src containing its own 900px-wide full-page PNG as an inline base64 data URL. No local path leakage. Inspect source and rendered HTML for cwd or repo paths in addition to the home path assertion. Check 1 compares bytes from the same installed Poppler and checks HTML structure without a browser.
4. Require all Checks green without skips. Check 2 covers src and contract. Also run the documented direct CLI invocation without TS_NODE_TRANSPILE_ONLY against the local synthetic article and PDF pair used in Check 1 or equivalent valid inputs. Require success including TypeScript loading. Check 1 traps fetch, socket connections, VLM extraction and persistence, comparing fixture tree contents and mtimes across success and refusal. Inspect both deliverables and diff for helper reuse, visible content, documentation and remaining constraints including no provider or other write paths. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/83-visual-review.test.ts`
- **Assertions digest:** `sha256:7e799ede6c8601ed0e055e4adacdb22ac6c04b4414b63eb38ef8f45b68fe0516`
- **Oracle proof:** Host Check 1 at 6aa1a930af79884a650cdf69d453c6e56f68fa44 exited 1 (0 passed, 1 failed, 0 skipped) at “83: offline visual review CLI missing” after both v2 parses, exact page/caption matches and distinct nonempty page renders.

## Preparation receipt

Cross-family review by fresh Claude Opus 5.5, combined claims reviewed. Parent base 6aa1a93 passed typecheck, contract:check and 355 unit tests. Of 810 archived contract tests, 788 passed initially. Suites 26, 27, 28, 39, 42 (21 missing-fixture failures) and 31 (one skip) all passed with held local PDFs restored to the test environment, 61 tests. Held inputs are outside dispatch worktrees. These independent CLI and style changes use synthetic tests and targeted prior regressions. The admission receipt records final replay and usage separately.

Ordinary structural HTML check, linked dependencies, session 01a283a2-b2bc-7fd3-9e04-7b2b54e79c15. Base red, digest and strict lint checked. Negative cross-check with in-memory ts-node substitution of offline-replay and its flags under the same guards passed both missing-directory refusals (2), malformed v2 (1), empty stdout and unchanged snapshots. Replacing the draft changed the snapshot. Escaped caption text remains visible while raw markup is forbidden. Only the summary excludes stale details in the bare case, both pages remain required. New CLI behaviour awaits implementation.

## Out of scope

No chart rendering, crops, ranking, saved selections, browser testing or website changes.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.5M tokens for the first pair including offline replay. Fix loop limit 4.5M tokens (3x estimate).

## Dispatch envelope

Independent serial stage after parent admission. Subscription only. Return patch, commands, counts and criterion evidence. Park amendments.

## Family-specific notes

None.
