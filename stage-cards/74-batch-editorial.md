# Stage card 74-batch-editorial: Compare first drafts on single-stage API batches

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/74-batch-editorial
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus follows two transports through shared finalisation. Sol 6.1 independently checks model controls, isolation and hard gates.
- **Open decisions:** none

## Surfacing concern

The trial already has a relaxed brief and advisory cosmetics. Production batches still use the default prompt, can pay for repairs and can invoke vision on an embedded miss. Comparing their results would confound the original drafts with later calls. Poll can run under a different environment.

## Objective

Offer one reproducible first-draft profile for Claude and OpenAI single-stage API batches while preserving existing defaults.

## Inputs (read these in your own context)

- `src/batch.ts`, `src/providers.ts`, `src/state.ts`, `src/output.ts`
- `src/prompt.ts`, `src/finalize.ts`, `tests/contract/74-batch-editorial.test.ts`

## Deliverables

1. Document and implement BATCH_EDITORIAL_PROFILE=first-draft-v1 at eligible submission only. Unset or empty keeps current behaviour. Reject other nonempty values there before upload or submission. Preserve sync, OpenAI lanes and local Codex behaviour. Explain the single-stage switch OPENAI_USE_LANES=0 and explicit provider selection in `README.md`.
2. Override model choices for this profile. Use buildSystemPrompt('relaxed'), gpt-6.3-astra with Responses reasoning.effort high or claude-opus-5-5 with adaptive thinking and output_config.effort high. Keep existing token limits, focus and structured output support with compatible Claude auto tool choice.
3. Persist BatchState.editorialProfile as the immutable first-draft-v1 preset plus existing effective model fields. Bind collection to saved state alone. Absent means legacy defaults. Use shared finalisation with advisory cosmetic style and no repair calls. Keep number checks, structural validation, review and error paths. Attempt embedded figures only, dropping misses without VLM fallback. Preserve existing provenance and accounting.

## Constraints

Use existing prompt and finalisation seams. Scope changes to the listed production paths, focused helpers, documentation and unit tests. Keep profile semantics immutable so later poll needs no environment reconstruction. Preserve schema, pricing and destination policies. Offline synthetic data and transport doubles only. No credentials, network, live provider runs, production data, website writes, deploys or frozen edits.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/74-batch-editorial.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Checks 1–4 and diff inspection (`git status --short`, `git diff HEAD`, read new files directly). These cases and inspections are exhaustive. Put any other findings in additional_findings.

1. Check 1 captures actual OpenAI JSONL and Claude SDK batch parameters for five synthetic papers each. Require the selected models, high effort, adaptive Claude thinking with auto choice, relaxed brief without headline rules, focus, configured limits and structured output. Default submissions retain configured models, full prompt and no new effort controls. Unknown values fail before transport. Inspect eligible-only selection, empty as unset and README usage.
2. Check 1 reads the stored preset and model fields and polls both providers with the opposite setting. Profile cosmetics save unchanged as success, unsupported headline numbers require review with number-not-in-body, and empty sections give INVALID_ARTICLE without article output. Require zero repairs, one batch synthesis ledger entry per draft with the submitted model, embedded hit retained and miss without fallback. Default controls require strict cosmetic review, repairs, identical hard gates and fallback only on miss.
3. Inspect the diff for saved-only policy at collection, no alternate repair or vision route, unchanged sync, local Codex and lane behaviour, existing provenance, schema, pricing and destination handling. Require Checks 1–4 green without skipped coverage. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/74-batch-editorial.test.ts`
- **Assertions digest:** `sha256:8b8f77d5e5ae86c7c83500f6fd32c07a4217825b925b17a8369eddfd0f2f0049`
- **Oracle proof:** Host Check 1 on a17b0d6 with Node 26.13.1 exited 1, six failed, four passed, zero skipped. First failure "74 openai first draft model" captured gpt-5.6-terra instead of gpt-6.3-astra. Claude sent claude-opus-4-8. Both first-draft polls produced needs_review for cosmetics and both typo submissions missed rejection. All four default controls passed.

## Preparation receipt

Ordinary trial, local dependencies, prep-start 2026-12-16T21:54:30Z. Author lessons empty, no matching prior failed criterion. Digest and strict lint checked. Negative cross-check uses the same five replies on each path. Both default polls witnessed repair on cosmetic, numeric and broken drafts, review for unsupported numbers, structural refusal, a saved embedded hit and fallback on miss. Profile polls also logged INVALID_ARTICLE and embedded hits before the cosmetic assertion stopped inspection. The opposite poll settings distinguish saved selection from ambient configuration. Only defaults may repair or fall back. Optional cold read, claims closure and wider rehearsal omitted. Parent owns usage receipt, common green baseline and committed card-test before admission.

## Out of scope

No comparison runner, new transport, model pricing changes, independent knobs, lane or sync changes, or historical state migration.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 3M tokens for the first pair covering both payload paths, saved policy and shared collection. Default threefold loop allowance is 9M tokens.

## Dispatch envelope

Return the patch, commands, counts and offline evidence for each provider and poll setting. Identify doubles explicitly. Park proposed amendments.

## Family-specific notes

None.
