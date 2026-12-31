# Stage card 79-batch-usage: Price first-draft batch synthesis from returned usage

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Depends on:** 74-batch-editorial
- **Run branch:** autometta/79-batch-usage
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus follows two raw result shapes through collection and pricing. Sol 6.1 checks the arithmetic and unknown cases independently.
- **Open decisions:** none

## Surfacing concern

The result adapters discard cache details. A total treated as plain input overcharges Responses reads, while Anthropic plain input excludes cache activity. A selected model alone cannot prove which model returned the draft. A helper-only test would miss data dropped between the adapter and persisted ledger.

## Objective

Make single-stage first-draft API batch synthesis costs auditable in the existing request ledger and summaries, even when pricing is incomplete.

## Inputs (read these in your own context)

- `src/providers.ts`, `src/batch.ts`, `src/state.ts`, `src/llm-contract.ts`
- `src/cost-ledger.ts`, `src/model-registry.ts`, `config/models.snapshot.json`
- `stage-cards/74-batch-editorial.md`, `tests/contract/79-batch-usage.test.ts`

## Deliverables

1. Carry returned model and reported usage through both real batch result iterators and saved first-draft collection. Compare the nonblank returned ID exactly with saved synthesis_model for OpenAI or model for Claude. Retain the selected ledger model for compatibility, add returned_model (null if unavailable) and model_status (matched, unknown or mismatch). Only a match with the correct provider and batch-api route qualifies for these rates. On absence or disagreement preserve the draft and usage, warn and leave money unknown.
2. Preserve disjoint ledger usage. For Responses subtract input_tokens_details.cached_tokens and cache_write_tokens once from inclusive input_tokens. Split writes by cache_write_tokens_details.ttl_30m_tokens and ttl_12h_tokens into cacheWrite30m and cacheWrite12h. For Claude keep input_tokens intact, add cache_read_input_tokens and split cache_creation_input_tokens via cache_creation.ephemeral_5m_input_tokens and ephemeral_1h_input_tokens. Use cacheRead and the existing Claude TTL fields. Request input totals count each known token once. Preserve optional field compatibility for old receipts.
3. Supply offline default price rows and type the applicable fields in the registry and ledger. Keep explicit registry overrides authoritative. Document the rates, units, threshold and unknowns in `README.md`. Use these parent-supplied 2026-12-16 sources offline, USD per million in order plain input, output, read, shorter write, longer write.
   - https://developers.openai.com/api/docs/pricing/ — gpt-6.3-astra through 272000 inclusive input tokens, 30m and 12h. Standard 8/40/0.4/10/20, batch 4/20/0.2/5/10. Above that raw threshold mark pricing unknown.
   - https://platform.claude.com/docs/en/about-claude/pricing — claude-opus-5-5, 5m and 1h. Standard 4/20/0.20/5/8, batch 2/10/0.10/2.5/4.
4. Apply explicit batch prices once and standard prices separately for equivalent. Preserve known components, warnings and null propagation. A positive unsplit write total belongs in usage.cacheWriteUnallocated with relevant TTLs null. Explicit zero needs no split. Missing usage stays unavailable. Never infer a cache rate from ordinary input or turn missing counts into a free call.

## Constraints

No GUI. Offline synthetic fixtures only. No credentials, network, provider calls, production data, website writes or deploys. Limit edits to accounting in the listed production surfaces, focused helpers, documentation and unit tests. Preserve existing route selection, auth, sync, lanes, repairs, vision, article validation and frozen tests.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/79-batch-usage.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline with Checks 1–4, the regression replay below and diff inspection (`git status --short`, `git diff HEAD`, read new files directly). These cases and inspections are exhaustive. Report other observations in additional_findings with reproductions.

1. Check 1 must poll synthetic JSONL and SDK results through production adapters to one persisted synthesis call per paper with correct ID, provider, batch route, selected and returned models and price row. Check both TTL splits, sources and request totals. At 272000 Responses input and 132000 inclusive Claude input require respective batch charges 1.119 and 0.2725 USD, standard equivalents 2.238 and 0.545 and savings equal to batch charges. Explicit zero cache controls cost 0.46 and 0.23.
2. Check 1 exercises each provider with absent and opposite-provider returned model, unsplit writes, missing batch read rate and absent usage, plus Responses at 272001. Preserve successful articles, warned null charge and saving, incomplete summary with affected ID and null equivalent except for the missing batch rate. Inspect raw threshold, model comparison against persisted selection, provider and route isolation, zero versus unknown, source documentation and constraints.
3. Replay Check 1 replacing its path with `tests/contract/{37,52,58,72,74}-*.test.ts` under zsh. Require pinned route, subscription, ledger, auxiliary and first-draft contracts plus Checks 1–4 green without skips. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/79-batch-usage.test.ts`
- **Assertions digest:** `sha256:5b1bb6660d3dae57e5d17f5fe0a3c1e3adc5f5bb24d63e4c75375d0a67049dc7`
- **Oracle proof:** Host Check 1 on bb8d73ff3caa9cb10125adb6da1deb381aceeef9 exited 1 with 13 failed, 2 passed and 0 skipped. First failure “79 Responses cache read lost” observed 0 instead of 20000 on the persisted synthesis entry. Anthropic lost the same read count.

## Preparation receipt

Ordinary trial, linked dependencies, prep-start 2026-12-16T22:47:58Z. Author lessons returned no matches and no relevant failed criterion surfaced. Digest and strict lint checked. Negative cross-check used separate saved batches with identical article structure. Both complete cases reached ledger inspection. Responses missing usage and Claude explicit zero passed. Claude billed 0.23 even for mismatch and unsplit writes and threw reading missing usage. Responses missing-rate override reached 1.148 instead of unknown. Only matched complete or explicit-zero cases demand known charges. All 15 polls ran against synthetic saved state. Real profile submission and collection policy, contract 74 and combined regression replay deferred until 74-batch-editorial lands. Parent owns common green baseline, combined lint, usage receipt and committed card-test before admission. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

No transport, model selection, profile, comparison runner, historic migration, unrelated rate refresh or general pricing redesign.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 3M tokens for the first pair covering both result paths and ledger verification. Fix loop limit 9M tokens (3x estimate).

## Dispatch envelope

Serial after dependency and parent admission. Return patch, commands, counts, model and category evidence and unknown cases. Identify transport doubles. Park amendments.

## Family-specific notes

None.
