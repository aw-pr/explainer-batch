# Stage card 70-process-diagrams: Render sourced process, cycle and binary decision diagrams offline

## Metadata

- **Authored:** 2026-12-15
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/70-process-diagrams
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus handles bounded spec validation and Graphviz integration. Sol 6.1 independently checks SVG semantics and refusal paths offline.
- **Open decisions:** none

## Surfacing concern

A plausible caption can hide a missing return edge or reversed decision. Inspect actual Graphviz groups, including compass ports and branch labels. Preserve the shared generator independently of other checkouts.

## Objective

Render sourced process, cycle and binary decision diagrams offline.

## Inputs (read these in your own context)

- `tests/fixtures/diagrams/research-diagram.ts`
- `tests/fixtures/diagrams/LICENSE`
- `README.md`
- `tests/contract/70-process-diagrams.test.ts`

## Deliverables

1. Copy the MIT fixture and licence byte for byte into `src/vendor/research-diagram.ts` and `src/vendor/LICENSE`. Document Research Sweeper origin, Promo Flow mirror, fixture digest and sync check alongside a runnable CLI example in README.md. Import production researchDiagram and diagramSvg for local dot rendering. No runtime test imports.
2. Add `node --require ts-node/register src/render-diagram.ts INPUT.json OUTPUT_DIR` for one UTF-8 JSON object and an existing destination directory without prior diagram outputs (unrelated files allowed). Validate exact keys before rendering. Require sourceRef (plain text, 1–160 characters, never dereferenced). Accept 2–6 steps, either strings with optional boolean cycle, or exact {question, no} objects with required final yes string and no cycle. Use vendor plain labels (nonblank, ≤80 characters, no angle brackets or ASCII controls, trim and collapse whitespace for display). Apply the same text restrictions to sourceRef with its own length bound.
3. On success exit 0 and write `diagram.json` (original spec, replayable), `diagram.svg` (standalone vendor SVG), `metadata.json` (exactly sourceRef, label, alt) and `diagram.txt` (label, sourceRef and alt on successive lines). Prefix vendor caption with `Generated: ` for label and use vendor alt. Reject invalid input or failed dot with nonzero exit, stderr diagnostic and no output files.

## Constraints

Limit work to the standalone renderer, its local helpers, usage notes and focused unit tests plus the licensed vendor copy. Keep fixtures and frozen tests unchanged. Accept data only, never authored DOT, SVG or directives. Use installed dot via the vendor helper. No network, credentials, providers or sibling checkouts. SVG must be self-contained without active content or external assets.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/70-process-diagrams.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline using Check 1 and `git status --short`, `git diff HEAD` and direct inspection of new files for wiring, documented usage and scope. These cases and diff checks are exhaustive. Record additional findings separately.

1. Check 1 compares vendor and licence bytes, original specs, metadata, fallback and actual SVG node and directed edge groups for the linear, closing cycle and two-question controls. Inspect imports, provenance and use of local dot in the diff.
2. Check 1 refuses blank/long source, short/long lists, oversized or markup labels, mixed shape, raw DOT/SVG fields and missing dot without publishing. Inspect the diff for exact validation and unchanged defaults.
3. Checks 1–4 pass unchanged without skips. Missing evidence or an unavailable local dot blocks PASS.

## Contract test

- **Test file:** `tests/contract/70-process-diagrams.test.ts`
- **Assertions digest:** `sha256:0ffa5445824d8a55b22a00ad789af1187e4c967992554075fff43926f632e09f`
- **Oracle proof:** Host Check 1 on 734669f with local dependencies exited 1, 3 failed, 0 passed or skipped. First assertion reports missing standalone diagram CLI. Separate host probe via ts-node/register called fixture researchDiagram then diagramSvg on the three controls. Graphviz 16.1.1 emitted 2, 3 and 4 arrow groups respectively, including n2:e to n0:e and both No/Yes pairs.

## Preparation receipt

Ordinary trial. Author lessons match returned no matches. Strict lint passed and the gate printed the recorded digest. Negative cases reviewed. Valid source and plain ampersands coexist with markup refusal. Only the missing-dot control isolates PATH from dot. The valid process control uses plain steps with dot available. Parent reports 276 unit passes on shared baseline and handles common checks, metering and committed card-test replay. Optional cold read, claims closure and wider rehearsal omitted. Replay on admission head and after prerequisites.

## Out of scope

No shared v2 or wire changes, prompt or production default changes, live generation, website integration or cross-repo edits. Live generation and website work require separate stages. No browser or pixel judgement.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for one pair, 1.23M combined historical role medians plus allowance for Graphviz semantics and offline validation.

## Dispatch envelope

Return patch, dot version, command results, case counts and gaps. Distinguish fixture evidence from production behaviour.

## Family-specific notes

None.
