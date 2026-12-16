# Stage card 80-article-diagram: Attach a sourced diagram to one stored article offline

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/80-article-diagram
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus integrates the existing renderer. Sol 6.1 independently checks byte binding, safe replay and refusal paths.
- **Open decisions:** none

## Surfacing concern

A plausible spec can fail Graphviz, belong to stale article bytes or overwrite an existing attachment. The standalone renderer also accepts architecture, outside the shared attachment grammar. Exercise real rendering, replay and write isolation separately.

## Objective

Attach one sourced process, cycle or binary decision to one explicitly selected local v2 JSON article. Keep default output unchanged.

## Inputs (read these in your own context)

- `README.md` offline diagram grammar, `contract/explainer-v2.ts` ExplainerV2
- `src/render-diagram.ts`, `src/vendor/research-diagram.ts` from Research Sweeper
- `tests/contract/80-article-diagram.test.ts`, `tests/contract/70-process-diagrams.test.ts`, `tests/contract/71-architecture-diagrams.test.ts`

## Deliverables

1. Add `node --require ts-node/register src/attach-diagram.ts SLUG.json SPEC.json`. Exactly two explicit local file arguments. Validate stored JSON with ExplainerV2 and require the filename stem to match metadata.slug. Accept exactly README process (including optional boolean cycle) and decision grammar with sourceRef. Exclude architecture. Call renderDiagram on the supplied spec through the unchanged vendored generator and require successful self-contained SVG rendering before publication. Discard the rendering.
2. Beside SLUG.json create SLUG/ if needed and publish only SLUG/diagram.json. Exact object `{version:1,articleSha256:HASH,spec:SPEC}` with lowercase SHA-256 hex of the raw article file bytes and original validated JSON spec including citation. Preserve siblings. Create exclusively, clean up own partial writes on failure, refuse symlinked asset directory or destination. Fail closed on any existing destination including identical content. Errors exit nonzero with a useful stderr diagnostic.
3. Document command, paths, Graphviz prerequisite, supported grammar and exclusions, source attribution, binding, replay and conflict handling in `README.md`. Explain that consumers must verify the raw digest before re-rendering spec and that sourceRef is recorded without fetching.

## Constraints

No GUI. Offline synthetic fixtures and explicit local paths only. No arbitrary SVG, DOT or HTML input or storage, provider, network, production data, environment loading, state, mirror, website mutation or deployment. Keep changes to the new entry point, focused unit tests if needed and README. No stored v2, vendor, standalone renderer, frozen test or default pipeline changes. No sidecar or output changes on ordinary runs without the explicit command.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/80-article-diagram.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline via Checks, `git status --short`, `git diff HEAD` and direct reads of new files. These named cases and inspections are exhaustive. Record other findings with reproductions in `additional_findings`.

1. Check 1 publishes the exact envelope for process, cycle, binary decision and six-step cycle-false boundary (80-character label and 160-character source). Verify raw UTF-8 digest including formatting and CRLF, original spec and citation, fresh and shared asset directories, untouched input bytes and sibling, no extra artifacts. Replay through renderDiagram gives the specified alt, SVG viewBox and 1/2/4/5 edges respectively.
2. Check 1 rejects valid standalone architecture, missing/blank/long/markup source, short/long/mixed steps, blank/long/markup/control labels, wrong cycle type, misplaced or missing yes, cycle on decisions, nested extras and dot/svg/html keys. Reject malformed article, invalid sections, mismatched slug and zero, one or three arguments. Require nonzero exit, diagnostic and no publication. Missing dot must identify dot or Graphviz and active SVG must identify active, unsafe or SVG content. Inspect actual render call and validation ordering, never trusting pre-rendered content.
3. Identical repeat, different spec, changed raw article whitespace, corrupt destination, dangling destination link and linked asset directory all fail without overwrite or redirected writes. Inspect exclusive creation and failure cleanup. Check README coverage against Deliverable 3 and diff for unchanged defaults and constraints.
4. Run `TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/71-architecture-diagrams.test.ts` (imports 70) for standalone rendering and vendor parity. This replay and Checks 1–4 must pass without skips. Missing Graphviz or evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/80-article-diagram.test.ts`
- **Assertions digest:** `sha256:233360a3a4eab4d538dd3881399ce3001a661c4d5e7d0ef5723db71acfa79ad1`
- **Oracle proof:** Host Check 1 at bb8d73ff3caa9cb10125adb6da1deb381aceeef9 with linked dependencies exited 1 (0 pass, 1 fail, 0 skipped). Synthetic ExplainerV2 parse succeeded. First assertion “80: missing explicit article attachment CLI” failed because the entry point is absent.

## Preparation receipt

Ordinary trial. Prep started 2026-12-16T22:47:53Z, Codex session 01a2810a-2f91-7052-b6d5-57483c0273d2. Author lesson lookup returned no matches, no relevant failed criterion or re-brief found. Strict lint and digest checked. Optional cold read, claims closure and wider rehearsal omitted. Parent owns common green baseline, combined lint, usage and committed card-test before admission.

Negative cross-check on base via ts-node/register in-memory renderDiagram probes with Graphviz 16.1.1 confirmed all four alt and edge counts including a multiline SVG opening tag. Architecture renders standalone so attachment needs its own exclusion. Blank citation, svg key and decision cycle:false threw. Empty PATH produced missing dot and injected active SVG after plain measurement produced active-content refusal. Only render negatives isolate PATH. Conflict cases retain a destination after successful creation while fresh positives start empty or with an unrelated figure. Criterion 4 standalone replay on base exited 0 with 5 passes and no skips. No pending prerequisite cards. All post-entry-point CLI cases, conflict and documentation checks deferred to worker and independent verifier on the candidate. No green attachment result claimed.

## Out of scope

Architecture attachments, automatic generation, consumer integration, fetching or judging citation truth and replacement workflows.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.1M tokens for the first pair including integration, offline CLI and regression replay. Fix loop limit 6.3M tokens (3x estimate).

## Dispatch envelope

Serial after parent admission. Return patch, Graphviz version, literal commands, counts, evidence per criterion and gaps. Park amendments.

## Family-specific notes

None.
