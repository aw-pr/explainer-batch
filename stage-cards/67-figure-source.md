# Stage card 67-figure-source: Bind lead figures to the originating request

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Depends on:** 59-retry-failed-pdfs
- **Run branch:** autometta/67-figure-source
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus follows request data across synthesis and collection. Sol 6.1 independently checks the locator inputs and frozen invariants.
- **Open decisions:** none

## Surfacing concern

A retry or later batch can reuse an ID. Reconstructing filenames and scanning newer requests can select another paper or pin. A null model choice also bypasses the hook even with an explicit pin.

## Objective

Use the originating request for the lead figure from synthesis through collection.

## Inputs (read these in your own context)

- `src/batch.ts`, `src/output.ts`, `src/finalize.ts`, `src/state.ts`
- `src/prompt.ts`, `src/figure-locator/request.ts`
- `tests/contract/67-figure-source.test.ts` and frozen contracts 42, 47, 48 and 50

## Deliverables

1. In `src/batch.ts` pass the item's or persisted request's explicit imageOverride.source_figure to buildUserInstruction on Claude and OpenAI synthesis paths (sync, batch and lane synthesis). Preserve focus, citation handling and lane extraction.
2. Carry the originating request through saveThroughSeam into locateLeadFigure in `src/output.ts`. Use its local filePath, or URL with existing cached PDF preferred and its own snapshot candidates for web fallback. Use only its override. Never scan other batches or reverse the ID for this lookup. Missing local source means no figure.
3. In `src/finalize.ts` and the save context prepare the effective request before the figure hook. An explicit image pin wins over a different model label or null. Keep unpinned model selection and skip the hook for unpinned null. Retain the direct figure hook call to locateLeadFigure and optional sidecar semantics.

## Constraints

Limit changes to those three production files and focused unit tests. Preserve frozen contracts, stored v2, wire schemas and routing. Temporary synthetic offline fixtures only.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/67-figure-source.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Check 1 and patch inspection (`git status --short`, `git diff HEAD`, read new files directly). Cases are exhaustive. Report other findings separately.

1. Check 1 captures pinned and plain Claude instructions. Inspect every synthesis call above and require focused OpenAI instruction coverage in Check 4.
2. Check 1 collects the older of two batches sharing IDs. Verify local, cached and web sources, missing file, conflicting and null model choices, and unpinned controls at the locator. Inspect preparation before the hook and absence of cross-batch fallback.
3. Checks 1–4 pass unchanged without skips. Preserve 42 label precedence, 47 prompt shape, 48 shared save path and 50 null-hook and sidecar rules by patch inspection. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/67-figure-source.test.ts`
- **Assertions digest:** `sha256:3b58c1bec29f81193f28323fe392d7b72250da747de7c87bcc08fdf6956fa833`
- **Oracle proof:** Host Check 1 on 5b8bc91 exited 1 with 6 failed, 1 passed, 0 skipped. Both synthetic submissions completed and all six older articles saved. First failure was the missing Figure 7 instruction. Local and cached probes saw decoy PDFs and Figure 9, pinned null never reached native lookup, web used the later URL, snapshot and pin, and the missing file borrowed a namesake.

## Preparation receipt

Ordinary trial with local dependencies. Author lessons match exited 0 with no matches returned. No relevant failed-criterion hit. Negative controls cross-checked against pinned cases. Plain instruction and unpinned null bypass passed. Missing source must stop before extraction even when a matching ID exists. Digest and strict lint checked locally. Parent owns meter, combined unchanged-code baseline (Checks 2–4, expected 247 unit passes) and final committed card-test. Optional cold read, wider rehearsal and claims closure omitted.

## Out of scope

No live provider or vision calls, recapture CLI, new extraction strategy, recreation, schema or prompt wording changes.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for the first pair, 1.23M combined historical role medians plus allowance for cross-route wiring and collision fixtures.

## Dispatch envelope

Return patch, check results, route evidence and gaps. Identify all stubs. Park amendments.

## Family-specific notes

None.
