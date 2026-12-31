# Stage card 63-blind-packets: Prepare a private editorial trial and a separate reader packet

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/63-blind-packets
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 61-matched-receipts, 62-trial-subscriptions
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus traces prompt and finalisation policy across the paired outputs. Sol 6.1 independently replays the offline cases and checks the wiring.
- **Open decisions:** none

## Surfacing concern

Generating can consume subscription capacity. Blind review also fails if the treatment map travels with the articles. The CLI must preview first, isolate output and reject an inconsistent second generation. The offline proof swaps the factory in a child process. Keep the real comparison logic in that path.

## Objective

Prepare a private editorial trial and a separate reader packet.

## Inputs (read these in your own context)

- `src/editorial-trial.ts`
- `src/prompt.ts`
- `src/env.ts`
- `package.json`
- `docs/design/explainer-roadmap.md`
- `tests/contract/63-blind-packets.test.ts`

## Deliverables

1. Register `trial` in `package.json` as `ts-node scripts/editorial-trial.ts`. Implement that script with optional support in `src/trial-packet.ts`. Require exactly one each of --provider (openai or claude), --model, --source (nonempty UTF-8 text file), --max-tokens (positive integer), --out (fresh directory). Reject duplicate or unknown flags. Default to a plan reporting “2 calls” and the advisory output ceiling, no login, writes or generation. Only --execute may run. Validate arguments and destination first.
2. On execution load dotenv using the shared loader. Use the awaited createTrialGenerator(provider, model) from 62 and comparePaper with expectedProvider from 61. Use the unmodified source text and current UTC date. Shuffle the four labels with fresh randomness per run. Require the two complete distinct receipts, captured once at the callback. No separate style generation, repair or vision. Report a mismatch by error code. Exit 1 on refusal or failure and leave no partial output.
3. Write only a reader directory and private directory under the fresh output using temporary storage, exclusive reservation and cleanup. Refuse overwrite before any calls. The exact files, row order, score template and private audit are specified by Check 1. Each reader label has a blank score row. Only the private key maps labels to prompts and policies. Keep the normalised raw results in private/audit.json as receipts and the complete treatment mapping as key. Restrict private file permissions. Do not log raw responses, attempt identifiers or article text. Keep output clear of production state, mirrors, publication and check-in. Document the text-only workflow in `README.md` with the reader rubric, handling of identical articles, advisory limits and an offline example.

## Constraints

Keep the scope to the listed implementation files and focused unit regressions. Preserve the frozen tests and generated contract. Use synthetic fixtures and temporary storage only. No real credentials, remote calls, live inputs or staging.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/63-blind-packets.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges all criteria offline. Use Check 1 for named cases and inspect the submitted patch including new files for wiring. Use `git status --short` and `git diff HEAD` in the worker tree, reading untracked additions directly. This list is exhaustive. Report other findings separately.

1. Check 1 exercises plan, invalid flags and limits, missing provider, mismatched receipt, successful execution and destination reuse. The plan and refusals before execution never call the factory. Two identical-source requests produce four rows on success. Receipt drift aborts the packet. Inspect the patch for opt-in, fresh random assignment, private permissions, isolated writes and the exact 61/62 interfaces.
2. Check 1 verifies blind labels and blank score fields, private receipts, source digest, policy outcomes and no production writes. Check 4 must include offline regressions for blank source, output conflicts, invalid provider and failure after the first result. The documentation must distinguish plan and execution.
3. Checks 2–4 remain green, without skipped coverage. The frozen test must turn green unchanged. Missing implementation or missing evidence blocks acceptance.

## Contract test

- **Test file:** `tests/contract/63-blind-packets.test.ts`
- **Assertions digest:** `sha256:160506107650f98cdcd948c2727e5969f466fe2700ac0f13f544a96b0a767a9c`
- **Oracle proof:** Check 1 on 10a3157 exited 1. 1 failed, 0 passed or skipped. The explicit package script assertion fails because no trial command exists. The command fixture cannot proceed until 61, 62 and the entry point exist. Card 56 already covers the current offline comparison API. This check only uses synthetic generation.

## Preparation receipt

Ordinary preparation trial. Host baseline 10a3157 with local dependencies, checks 2–4 exit 0, generated output current, 247 unit passes and no skips. Negative cases compared with the named controls. The parent checks author lessons, digest, strict lint, preparation usage and committed replay separately. Optional cross-family cold read, claims closure and full regression rehearsal omitted. Replay after any prerequisite lands.

## Out of scope

No real model calls during implementation or acceptance, remote services, automated model scoring, changes to production defaults, HTML/PDF generation or archive migration. A human review of actual papers is separate.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.8M tokens for one pair, 1.23M combined historical role medians plus allowance for integration and fixtures.

## Dispatch envelope

Return the patch, command results and case counts, including regressions and gaps. Distinguish simulated evidence from production behaviour.

## Family-specific notes

None.
