# Stage card 71-architecture-diagrams: Extend the offline renderer to directed architecture diagrams

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/71-architecture-diagrams
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Depends on:** 70-process-diagrams
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus handles bounded spec validation and Graphviz integration. Sol 6.1 independently checks SVG semantics and refusal paths offline.
- **Open decisions:** none

## Surfacing concern

A list of components can look plausible while a relationship points backwards or loses its label. Check reciprocal arrows in emitted Graphviz groups and retain all earlier cases.

## Objective

Extend the offline renderer to directed architecture diagrams.

## Inputs (read these in your own context)

- `tests/fixtures/diagrams/research-diagram.ts`
- `tests/fixtures/diagrams/LICENSE`
- `README.md`
- `stage-cards/70-process-diagrams.md`
- `tests/contract/70-process-diagrams.test.ts`
- `tests/contract/71-architecture-diagrams.test.ts`

## Deliverables

1. Extend stage 70's CLI and artefact writer in place. Accept exactly {sourceRef, components, relationships} as a second input family. Retain stage 70 source and label rules. Use 2–8 distinct component labels in order, with node IDs n0, n1, etc. Each of 1–12 relationships has exactly {from, to, label}. Endpoints are distinct zero-based integer indices in range. Allow reciprocal links. Reject mixed families.
2. Generate quoted DOT internally with one directed, labelled edge per relationship. Use the unchanged vendor diagramSvg and default Graphviz arrowheads. Preserve literal quotes and ampersands. Set label to `Generated: Architecture`. Alt starts with `Components: UI, API & cache, Store.` for that component list, followed by one space and one `FROM → TO: LABEL.` sentence per relationship in input order using component names. Keep stage 70 file names, metadata, fallback, errors and process behaviour. Add an architecture example to the same usage notes.

## Constraints

Limit work to the standalone renderer, its local helpers, usage notes and focused unit tests. Keep fixtures and frozen tests unchanged. Accept data only, never authored DOT, SVG or directives. Use installed dot via the vendor helper. No network, credentials, providers or sibling checkouts. SVG must be self-contained without active content or external assets.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/71-architecture-diagrams.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline using Check 1 and `git status --short`, `git diff HEAD` and direct inspection of new files for wiring, documented usage and scope. These cases and diff checks are exhaustive. Record additional findings separately.

1. Check 1 binds the three components, three directed edges and their distinct labels to SVG groups, then checks the spec, metadata and ordered fallback. Inspect the shared writer and local dot path in the diff.
2. Check 1 refuses the listed invalid components, counts, endpoint types/ranges, self-link, blank or unsafe labels, mixed shape, empty source and raw markup fields. Rerun all stage 70 cases through its frozen import. Inspect the diff for exact validation and unchanged defaults.
3. Checks 1–4 pass unchanged without skips. Missing evidence or an unavailable local dot blocks PASS.

## Contract test

- **Test file:** `tests/contract/71-architecture-diagrams.test.ts`
- **Assertions digest:** `sha256:600e2edaa1a33451030704c9f4b84a9f2734703a2fc16e921a0a988900530d25`
- **Oracle proof:** Host Check 1 on 734669f with local dependencies exited 1, 5 failed, 0 passed or skipped. First assertion reports missing standalone diagram CLI. All three inherited cases and two architecture cases stop before rendering. After 70 lands replay for a distinct red on the unsupported architecture control.

## Preparation receipt

Ordinary trial. Author lessons match returned no matches. Strict lint passed and the gate printed the recorded digest. Negative cases reviewed. Reciprocal links use different endpoints, unlike the rejected self-link. Quoted plain labels remain legal. The shared helper is frozen under stage 70. Parent reports 276 unit passes on shared baseline and handles common checks, metering and committed card-test replay. Optional cold read, claims closure and wider rehearsal omitted. Replay on admission head and after prerequisites.

## Out of scope

No shared v2 or wire changes, prompt or production default changes, live generation, website integration or cross-repo edits. Live generation and website work require separate stages. No browser or pixel judgement.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 1.9M tokens for one pair, 1.23M combined historical role medians plus allowance for Graphviz semantics and offline validation.

## Dispatch envelope

Return patch, dot version, command results, case counts and gaps. Distinguish fixture evidence from production behaviour.

## Family-specific notes

None.
