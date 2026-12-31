# Stage card 54-relaxed-prompt: Offer a relaxed editorial prompt offline

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/54-relaxed-prompt
- **Worker effort:** high
- **Verifier effort:** high
- **Dispatch:** serial
- **Verifier panel:** false
- **Worktree dependencies:** local-copy
- **Amendment authority:** park
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Pairing rationale:** Opus 5.5 handles shortening the editorial brief while preserving evidence and schema instructions. The card-review skill pins Sol 6.1 for independent cross-family verification of opt-in and default behaviour.
- **Open decisions:** none

## Surfacing concern

Run B independent root, serial execution. Removing repeated writing directions could erase evidence rules or duplicate the generated schema. Keep the shared prefix intact.

## Objective

Expose `buildSystemPrompt('relaxed')` for a later blind comparison. Keep the no-argument output byte-identical.

## Inputs (read these in your own context)

- `src/prompt.ts`, `skill.md`, `tests/contract/45-the-skill-schema-block-is-generated-from-the-contract.test.ts`
- `tests/contract/54-relaxed-prompt.test.ts`

## Deliverables

1. In `src/prompt.ts` add the optional typed relaxed selector. Retain the current loader and the entire returned prefix before `## Headline rules`, including exactly one live generated skeleton without markers. Make selection deterministic and local to each call.
2. Replace only that heading and everything following it in the relaxed result with a brief of at most 1,200 JS string units. Keep the seven literal safeguards in the focused test covering support, invention, confidence, headline and pill claims, numbers, audience and British English. Explicitly invite authors to vary structure or rhythm to fit the paper (use vary, adapt or choose before structure, rhythm, order or pace in one sentence). Remove ranked rules, sentence lengths, prescribed section openings and endings, template caps, contrast recipes, banned-word list and repeated checklist. Keep wording in the shared prefix authoritative.

## Constraints

Only edit the named production file. No network, providers, secrets, CLI wiring, stored contract changes, generated edits, skill changes or historical test changes. Keep contracts 45 and 46 intact.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/54-relaxed-prompt.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

1. Sol verifier runs `TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/54-relaxed-prompt.test.ts` offline. All named cases pass without skips. These are the complete behavioural cases.
2. Sol verifier runs `npm run typecheck`, `npm run contract:check` and `npm test`. Each exits zero.
3. Sol verifier inspects `git diff "$dispatch_base" HEAD` using the recorded dispatch SHA for dispatch_base. Confirm the typed opt-in and constraints against the diff. Record unrelated findings in `additional_findings`.

## Contract test

- **Test file:** `tests/contract/54-relaxed-prompt.test.ts`
- **Assertions digest:** `sha256:ef5670db934564a24902b3c466a0c208d4be0756858b02cae9c2c709677f09a3`
- **Oracle proof:** Check 1 on 049b42e, author host with Node 26.13.1 and linked dependencies, exit 1. 3 passed, 1 failed, 0 skipped. The fourth case measured 4,037 characters against the 1,200 limit because the selector is ignored. Default hash, generated block, prefix and factual controls pass. Choreography exclusions apply only after the retained prefix.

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
