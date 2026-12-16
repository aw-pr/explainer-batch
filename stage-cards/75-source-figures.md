# Stage card 75-source-figures: Recover labelled PDF figures from conservative local regions

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/75-source-figures
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Pairing rationale:** Opus joins the local paths. Sol 6.1 independently checks bounds, rejection and source identity.
- **Open decisions:** none

## Surfacing concern

The shared embedded path misses labelled vector plots and separate panels. First save can spend vision quota and native refresh refuses. Blindly using the locator's ambiguous union risks publishing prose or the neighbouring plot.

## Objective

Recover a uniquely supported whole figure locally on both paths from the originating PDF.

## Inputs (read these in your own context)

- `src/output.ts`, `scripts/reextract-figure.ts`, `src/figure-locator/request.ts`, `src/figure-locator/pdf-embedded.ts`, `src/figure-locator/captions.ts`, `src/figure-locator/region.ts`, `src/figure-locator/index.ts`, `src/figure-locator/pdf-crop.ts`
- `tests/contract/75-source-figures.test.ts` and frozen contracts 67 and 68

## Deliverables

1. Share deterministic capture between locateLeadFigure and native v2 reextract. Keep single embedded success first. On miss reuse buildFigureRequest, caption index, region and crop primitives with explicit PDF, unique matching whole caption, actual page and measured content. Preserve pin precedence, independent caption and alt overrides, source guards and sidecar stamping. Report pdf-vector-crop accurately.
2. Bound by caption, column and prose. Keep aligned adjacent panels together. Reject uncertain evidence including duplicate labels, ambiguous disjoint bands, absent graphics, unsupported panel pins and failed tools. No fixed page fractions, guessed boxes, arbitrary unions or substitution of another label. Preserve existing optional vision fallback only on first-save miss. Native refresh refuses cleanly without writes or vision. Update obsolete diagnostics.
3. Limit edits to these capture paths, focused locator helpers and offline unit regressions.

## Constraints

Offline synthetic inputs only. Use local Poppler. No GUI, external calls, provider runs, production data, website changes, deployment, dependency changes, frozen edits or schema changes.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/75-source-figures.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline using Check 1 and the submitted diff (`git status --short`, `git diff HEAD`, read new files directly). The following cases and inspections are exhaustive. Record unrelated findings separately.

1. Check 1 must recover both adjacent vector panels for pinned Figure 2 over model Figure 1 and the single right plot for model Figure 1 on cached URL PDF. Require one real crop per success on the supplied file, page 1, matching bytes and pdf-vector-crop metadata without vision. Top-left point edges [50,285,220,390] and [340,280,520,390] respectively allow 7 pt per edge for raster rounding and padding. Exclude caption, nearby prose and opposite column. Inspect shared measured bounds and embedded precedence.
2. Check 1 rejects disjoint ambiguous bands, blank column, duplicate caption, missing pin and panel-only pin locally. Each first-save miss reaches the stub once with the same PDF and requested label. Inspect conservative failure handling including unavailable tools and unchanged vision policy.
3. Check 1 runs native refresh with an explicit pin and stale page hint. Require the same left bounds, actual source and page, matching JPEG sidecar hash, valid v2 and unchanged other fields. Honour alt override with fresh caption here and caption override with fresh alt on first save. Split and blank refuse naming the target, leave the chosen directory unchanged and never call vision. Inspect shared capture and accurate diagnostics. Replay frozen 67 and 68 using Check 1 with their respective paths for originating request, embedded success, source guards and refusal regressions.
4. Require Checks 1–4 and both replays green without skipped coverage. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/75-source-figures.test.ts`
- **Assertions digest:** `sha256:b7bec4634fb19ee386134d881c5375fbb86d6bd3d0f98f8d4e80d6a6f2e5231b`
- **Oracle proof:** Host Check 1 on a17b0d62323df890ba49f3b6446462d5e210a149 exited 1 with 3 failures, 8 passes, 0 skips. First failure in pinned adjacent panels was “supported local figure must precede vision” (1 call vs 0). Cached right column also reached vision. Native pair refused Fig. 2 as not a single embedded image.

## Preparation receipt

Ordinary trial, local dependencies, prep-start 2026-12-16T21:54:31Z, session 01a280d9-665c-7d50-880f-5157731e0bd8. Author lessons empty, no matching prior figure failure found. Digest and strict lint checked. Negative cross-check passed. Real Poppler measured both positive boxes and rendered the left crop. Aligned panels form one band while split marks produce ambiguity. Blank returns region-too-small despite the neighbouring plot. Repeated label indexes twice. All five fallback controls retained path and pin. Both native negatives reached explicit refusal. Successful integration and persistence remain candidate proof. Optional cold read, claims closure and wider rehearsal omitted. Parent owns common green baseline, combined lint, committed card-test and admission receipt.

## Out of scope

Legacy refresh, new vision routes, URL fetching, panel segmentation, unrelated locator redesign and changes to stored article semantics.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.8M tokens for the first pair covering geometry, shared capture and two persistence paths. Loop budget 8.4M tokens total (3x estimate), subject to earlier stops.

## Dispatch envelope

Serial after parent admission only. Return patch, commands, counts, measured bounds, source and fallback evidence. Park amendments. Ten attempts include the initial start.

## Family-specific notes

None.
