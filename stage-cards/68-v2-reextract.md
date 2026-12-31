# Stage card 68-v2-reextract: Refresh one native v2 lead figure offline

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/68-v2-reextract
- **Depends on:** 57-output-identity, 67-figure-source
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus shares capture and persistence across two entry points. Sol 6.1 independently checks source identity and filesystem effects.
- **Open decisions:** none

## Surfacing concern

The CLI patches legacy image data via vision. A native refresh can instead use the wrong PDF from state, overwrite an unreferenced asset or publish unintended copies. Exercise the CLI against an isolated tree with a synthetic capture and a blocked vision route.

## Objective

Refresh only the requested native v2 JSON and its lead sidecar from an explicit local PDF without regenerating the article.

## Inputs (read these in your own context)

- `scripts/reextract-figure.ts`
- `src/output.ts`
- `src/finalize.ts`
- `src/figure-locator/request.ts`
- `src/figure-locator/pdf-embedded.ts`
- `contract/explainer-v2.ts`
- `tests/contract/68-v2-reextract.test.ts`

## Deliverables

1. In `scripts/reextract-figure.ts` keep the existing positional CLI. For version 2 validate stored v2, require no migrated_from, a slug-named JSON and an explicit existing local PDF matching metadata.source by kind and exact basename. Refuse unsupported v2 before legacy handling. Preserve non-v2 behaviour.
2. Reuse the active explicit-source path from 67 and `src/output.ts` for embedded-only capture. A parseable positional label pins ahead of figure_request.label. Reject invalid pins and absent targets. Forward --page as a hint, keep the actual page, normalise the captured label and use fresh caption text for both fields unless individually overridden by --caption or --alt. No state lookup, vision fallback or guessing on miss.
3. Share the lead stamp from `src/finalize.ts` (canonical filename, dimensions and SHA-256 from bytes) and 57's guarded temporary-file persistence in `src/output.ts`. Extract helpers as needed. Validate before writing beside the supplied JSON only. Preserve every other field and untargeted file. Allow owned refresh, reject differing unreferenced bytes. Refusals exit nonzero with a diagnostic before mutation.

## Constraints

Limit changes to the CLI, shared figure and output helpers and focused unit tests. Keep frozen contracts and schemas intact. Use temporary synthetic fixtures only. No live processing, provider calls, credentials, network, state updates, staging or mirroring.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/68-v2-reextract.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Check 1 and patch inspection (`git status --short`, `git diff HEAD` and read additions directly). These cases are exhaustive. Put unrelated findings in additional_findings.

1. Check 1 adds a first lead and refreshes an owned lead from Figure 1. Fig. 2 overrides that request, with both text overrides and hint 4 but actual page 7. Require exactly one matching embedded request, correct pin flag, valid stored JSON, exact bytes, dimensions, hash and no other file or content changes.
2. Check 1 refuses mismatched or missing PDF, URL, migrated or invalid v2, wrong filename, bad pin and missing target before capture. Figure 9 misses without retry. A differing foreign Figure 2 survives. Each refusal exits 1 with stderr and identical file set and bytes.
3. Inspect shared locator, stamp and guarded persistence wiring, independent text overrides, absence of regeneration, state and provider fallback, and preserved legacy branch. Check 1 must turn green unchanged and Checks 2–4 stay green without skips. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/68-v2-reextract.test.ts`
- **Assertions digest:** `sha256:62d3dd5141282e79668de66117dac41267b163296f296d0c26df2c765bde97d3`
- **Oracle proof:** Host Check 1 on 5b8bc91 with linked dependencies exited 1, 13 failed, 0 passed or skipped. Refresh first failed “68: forbidden vision or network”. All 13 CLI children reached the blocked route (exit 86) before native handling. No provider executed.

## Preparation receipt

Ordinary trial. Author lessons match returned []. Strict lint and digest checked. Negative controls pair the same Figure 2 pin with free and foreign paths, owned refresh with a missing target, and matching PDF with changed identity. Capture and refusal assertions beyond the route guard await implementation. Parent owns preparation usage, combined Checks 2–4 baseline (247 unit tests on unchanged code) and final committed card-test including prerequisite replay. Optional cold read, wider rehearsal and claims closure omitted.

## Out of scope

No archive migration, URL capture, external tools in fixtures, live PDF runs, concurrent writers, crash recovery across files, old asset cleanup or publishing.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for the first pair, 1.23M combined historical role medians plus allowance for shared capture, ownership and persistence risk.

## Dispatch envelope

Return patch, command results, case counts and gaps. Identify the shared helpers and distinguish simulated capture from real filesystem evidence.

## Family-specific notes

None.
