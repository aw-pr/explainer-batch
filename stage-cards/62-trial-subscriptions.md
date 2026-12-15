# Stage card 62-trial-subscriptions: Generate matched trial receipts on subscriptions

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/62-trial-subscriptions
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 61-matched-receipts
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus integrates admission and two distinct provider payloads. Sol 6.1 independently checks receipt identity and the refusal paths offline.
- **Open decisions:** none

## Surfacing concern

A plausible comparison can silently change the source, prompt or billing route. Exercise the real subscription request builders with fake completions. Both adapters declare advisory output limits and unverified schema support. Offline payload evidence cannot prove SDK acceptance, hard token caps or live billing.

## Objective

Offer an opt-in generator for a matched text-only comparison after subscription admission.

## Inputs (read these in your own context)

- `src/editorial-trial.ts`
- `src/sync-policy.ts`
- `src/env.ts`
- `src/llm-contract.ts`
- `src/providers/claude-subscription.ts`
- `src/providers/codex-subscription.ts`
- `src/wire-schema.ts`
- `tests/contract/62-trial-subscriptions.test.ts`

## Deliverables

1. Add `src/trial-subscription.ts` exporting `createTrialGenerator(provider, model)` for explicit claude or openai and a model string. The caller uses `const generate = await createTrialGenerator(provider, model)` to obtain `(request: TrialRequest) => Promise<NormalizedResult>`. Card 63 supplies this and `expectedProvider: provider` to card 61's comparePaper. The caller loads dotenv first. At factory time use admitSubscriptionSync with the current environment and loadedDotEnvSources. Keep policy local and use its binding and, for Codex, its auth file.
2. In that module use the existing subscription adapter's buildRequest and complete once per valid invocation. Pass the supplied system prompt, unchanged source text, provider wireSchema and requested synthesis model and maxTokens (advisory). Use fresh attempt IDs and return normalized receipts including usage and failures. Refuse a changed request model before sending.

## Constraints

Only the new module and optional focused unit tests. Preserve the frozen tests, shared policy, adapters and generated schemas. No implicit provider, API path, fallback or automatic resubmission. Exercise synthetic fixtures only. No live auth, model calls, subprocess generation or network.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/62-trial-subscriptions.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Check 1 and inspects the submitted patch or `git diff "$dispatch_base" HEAD -- src tests` against the recorded dispatch SHA for wiring and scope. The cases below are exhaustive. Report other observations in additional_findings.

1. Both providers admit a synthetic subscription without generation at factory time. Under expectedProvider the two prompts generate exactly two subscription-cli synthesis receipts for four rows. Check exact text and prompts, no attachments, generated dialect, requested model and advisory budget, distinct nonblank attempt IDs and usage.
2. Omitting the provider rejects even with a login. For each provider missing login, mixed paid key, masked dotenv key and metered route pin raise SyncAdmissionError. A mismatched request model refuses before completion. Normalized exhaustion returns the failure after one completion. Inspect the diff for shared policy use, no global installation and no alternate transport or retry.
3. Check 1 turns green unchanged and Checks 2–4 remain green without skips. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/62-trial-subscriptions.test.ts`
- **Assertions digest:** `sha256:f7b7743c8440f77a751dbc2f2c0371f829535aad1a1d1fcb4a9ec26c375bd1bc`
- **Oracle proof:** Check 1 on 10a3157 exited 1. Both cases failed at the explicit file assertion `62: missing opt-in subscription generator` (actual false, expected true), 0 passed and 0 skipped. The base lacks the generator. Adapter and matched comparison assertions await implementation and 61.

## Preparation receipt

Ordinary preparation trial, host 10a3157 with linked dependencies. Shared baseline for Checks 2–4 supplied by parent, typecheck and generated contract green, 247 unit passes. Author lessons match returned no entries. Direct synthetic admission probe accepted each clean login and raised SyncAdmissionError for all eight refusal fixtures. Separate resets keep those cases apart from valid generation. The changed-model case sends nothing before the valid request exercises exhaustion on the same generator. Cold read, wider rehearsal and claims closure omitted. Parent owns usage, combined lint and final isolated card-test. Replay after 61 lands.

## Out of scope

No CLI, packet persistence, comparison changes, live generation, new provider support or changes to sync defaults. Card 63 owns the caller and packet.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.9M tokens for one pair, 1.23M combined historical role medians plus allowance for admission, adapter and receipt integration risk.

## Dispatch envelope

Return the patch, command results, counts and gaps. Describe advisory limits and residual live schema uncertainty separately from offline evidence.

## Family-specific notes

None.
