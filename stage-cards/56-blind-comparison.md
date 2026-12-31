# Stage card 56-blind-comparison: Prepare a blinded four-way comparison from two matched generations

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/56-blind-comparison
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 54-relaxed-prompt, 55-advisory-style
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces prompt and finalisation policy across the paired outputs. Sol 6.1 independently replays the offline cases and checks the wiring.
- **Open decisions:** none

## Surfacing concern

Separate prompt effects from editorial policy. Reusing one output per prompt avoids paying twice to measure a deterministic check. A hidden mapping and separate audit prevent the reviewer seeing the treatment in metadata. This card delivers a testable offline function only.

## Objective

Prepare a blinded four-way comparison from two matched generations.

## Inputs (read these in your own context)

- `src/prompt.ts`
- `src/finalize.ts`
- `src/llm-contract.ts`
- `tests/unit/fixtures/v2/governed-agents.model-output.json`
- `tests/contract/56-blind-comparison.test.ts`

## Deliverables

1. Add `src/editorial-trial.ts` exporting async `comparePaper({source, model, maxTokens, date, generate, labels})` as exercised by Check 1. Require a permutation of A through D up front. The caller supplies a fresh random permutation per paper and a callback returning a normalised result. Call it once with each system prompt in order, default then relaxed, keeping source, requested model and output budget identical.
2. Pass each response through the real finaliser twice, default then advisory, with the supplied date, isolated memory checkpoints and in-memory persistence. No model repair or vision here. Keep review outputs and raise the error code on invalid results. Never return an incomplete set.
3. Return `{blind, key}`. Assign the supplied labels in treatment order. Sort the blind rows by label. Include only label and reader article (hero, top block, sections, charts, references, closing takeaway when present). The separate key records prompt, policy, status, warnings, issues, source SHA-256, model, maxTokens, attempt ID and usage. The two policies share one receipt per prompt.

## Constraints

Keep the scope to the listed implementation files and focused unit regressions. Preserve the frozen tests and generated contract. Use synthetic fixtures and temporary storage only. No real credentials, remote calls, live inputs or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/56-blind-comparison.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges all criteria offline. Use Check 1 for the named cases and `git diff HEAD -- src` in the worker tree or the submitted patch in the verifier seat for wiring. This list is exhaustive. Report other findings separately.

1. Check 1 runs two different label orders. Both prove the same two inputs apart from prompt, matched content, sorted anonymous rows, correct key and strict review versus advisory warning. Inspect the diff for actual reuse of 54 and 55, no disk destinations and no duplicate synthesis hidden in the callback path.
2. Check 1 rejects duplicate labels before generation and rejects a malformed second response with INVALID_JSON. No publication, article-writing, remote or human-scoring step belongs to this check.
3. Checks 2–4 remain green, without skipped coverage. The frozen test must turn green unchanged. Missing implementation or missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/56-blind-comparison.test.ts`
- **Assertions digest:** `sha256:0706ed54731dd0b5607f98dcccfdbc8609129d08b4e3eec0584d54779e59ddb4`
- **Oracle proof:** Check 1 on 049b42e exited 1. 4 failed, 0 passed, no skips. Each case reached the explicit missing offline comparison assertion. The new module is the deliverable. Downstream checks are gated by its absence and need both prerequisites landed. The same valid fixture sent directly through the existing strict finaliser reached needs_review with one banned-phrase issue and the expected five reader fields.

## Preparation receipt

Ordinary preparation trial. Host baseline 049b42e with local dependencies, checks 2–4 exit 0, generated output current, 229 unit passes and no skips. Negative cases compared with the named controls. Run record covers lessons, digest, strict lint, usage and final isolated replay. Optional cross-family cold read, claims closure and full regression rehearsal omitted. Replay after any prerequisite lands.

## Out of scope

No live trial, score judgement, prompt promotion, stored schema change, credentials, model default change or publication. This compares first drafts. Measure repair effects separately before promoting a policy.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.4M tokens for one pair, 1.2M combined historical role medians plus allowance for integration and fixtures.

## Dispatch envelope

Return the patch, command results and case counts, including regressions and gaps. Distinguish simulated evidence from production behaviour.

## Family-specific notes

None.
