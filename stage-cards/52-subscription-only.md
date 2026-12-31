# Stage card 52-subscription-only: keep production sync on subscriptions

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/52-subscription-only
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 51-delivery-outcomes
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Amendment authority:** park
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Pairing rationale:** Opus 5.5 high traces billing choices across production stages. Independent Sol 6.1 high follows the card-review skill pin and checks the offline transport evidence.
- **Open decisions:** none

## Surfacing concern

The CLI currently accepts a paid key for OpenAI sync, even alongside a ChatGPT login. The legacy planner prefers that key too. A top-level check alone can leave vision, repair and optional lanes free to spend. Contract 48 exercises internal API sync directly. Keep that internal compatibility and enforce policy at the production boundary through the last call.

## Objective

Make npm run process -- --provider openai --sync subscription-only by default. Claude sync remains OAuth-only. No new flag. Omitting --sync selects API batch.

## Inputs (read these in your own context)

- `src/index.ts`, `src/providers.ts`, `src/batch.ts`, `src/vision.ts`
- `src/run-plan.ts`, `src/routes.ts`, `src/providers/codex-subscription.ts`
- `tests/contract/48-every-route-saves-through-the-v2-seam.test.ts`, `AGENTS.md`

## Deliverables

1. Enforce the sync policy in `src/index.ts` and necessary routing and execution modules in `src/`. Reuse existing route bindings and run-plan components where appropriate. Avoid the legacy sync inference when it chooses an API key.
2. Add offline regression cases in `tests/unit/` for runtime credential changes, provider failures, and child credential isolation.
3. Align CLI usage, `README.md` and `AGENTS.md` with both sync commands, refusal reasons and explicit batch usage.

## Constraints

- After dotenv loading and before preprocessing or writing state, refuse missing or invalid subscription auth and same-provider API credentials, alone or mixed. Check shell, dotenv and effective Codex auth file. Require ChatGPT mode with nonblank access token or Claude OAuth as appropriate. Exit 1 with actionable sync guidance and no credential values.
- Keep synthesis, optional OpenAI lanes, repair, figure selection and verification on subscription transports. Reject explicit API pins for repair or vision and API-only vision provider overrides before work. Restrict preferences to subscriptions. Never inherit paid credentials into subscription children or switch to API on failure, exhausted quota or changed credentials. Fail closed or retain the original isolated login. Preserve existing delivery outcomes for failed items and optional figures.
- Offline synthetic evidence only. No live auth, provider calls, historical test changes or schema changes.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/52-subscription-only.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 runs all Checks offline from the worktree root. All must exit 0 on the candidate.

1. Check 1 proves refusal before preprocessing, including mixed credentials, conflicting stage pins and paid-only vision overrides. A late key cannot cause API use. Valid OAuth and Codex reach subscription methods, including repair, all four Codex lanes and Codex vision. Both API batch controls reach preprocessing.
2. Checks 2–4 preserve types, contract generation and unit behaviour. Inspect `git diff dev -- src tests/unit` and require passing synthetic failure and child environment tests covering both providers, including no paid fallback on quota errors. The frozen transport spies stop before real subprocesses and the figure fixture substitutes image discovery. Verify production wiring through figure verification and child launch by inspection. Missing evidence blocks PASS.
3. Inspect `git diff dev -- README.md AGENTS.md src/index.ts` for the default, key removal and batch guidance. Document `npm run process -- --provider openai --sync`, Claude via `PROVIDER=claude EXTRA_ARGS=--sync SESSION_NAME=explainer-claude-sync npm run process:secure:tmux`, and API batch via `npm run process -- --provider openai` or `npm run process -- --provider claude`. Do not execute these examples.

## Contract test

- **Test file:** `tests/contract/52-subscription-only.test.ts`
- **Assertions digest:** `sha256:74f606bf72926345938bead9db880f775fcd472b63ea4f27c50c3be7d35b50a2`
- **Oracle proof:** Check 1 on 049b42e exited 1, 12 failed and 6 passed. First failure was key alone reaching @preprocess and exiting 0 instead of 1. Other mixed and pinned cases also reached preprocessing. Missing login suggested an API key. The late key produced @changed then @paid at the offline transport guard. Claude key and mixed refusals, both batch admissions, OAuth synthesis and repair, and Codex lanes through vision passed.

## Preparation receipt

Ordinary trial. Author lessons match returned no matches. Reviewed negative cases against distinct clean subscription and batch controls, ran focused red, calculated digest and checked strict lint. Parent owns common green baseline, preparation usage, budget review and final card-test replay after integration and prerequisite landing. Optional cold read, claims closure and wider rehearsal omitted.

## Out of scope

New paid sync options, replacing the internal API sync exercised by contract 48, planner redesign, batch policy changes and live trials.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.6M tokens from repo pair medians of 1.2M plus 0.4M for cross-stage routing risk.

## Dispatch envelope

Return changed paths, check results, route and failure evidence and remaining gaps. Preserve recovery history.

## Family-specific notes

None.

## Recovery log

- Fixer round 1, dispatched 2026-12-15T19:19:29Z on base 3a2b218073f1fd1bdd96cb17ba31f7fe9212458c. Fixed from 83fdad05b28d59557de4c6362f6d326d5cf7a756 (wip/52-subscription-only-attempt-1) in 9697a06d4edbeb56cfaa2b2c4cbf38ec250d227b. Admission inspects only the merged effective environment, so a paid credential declared in a dotenv file is invisible whenever the fill-only loader skips it (empty or set shell value, or a higher-priority dotenv entry).. Evidence in state/uat/52-subscription-only/fix/1/evidence.md.
