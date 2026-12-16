# Stage card 78-offline-replay: Rehearse stored drafts against local PDFs

## Metadata

- **Authored:** 2026-12-16
- **Orchestrator:** GPT-6.3 Astra <gpt-6-3-astra@local>
- **Worker:** Claude Opus 5.5 <claude-opus-5-5@local>
- **Verifier:** GPT-6.1 Sol <gpt-6-1-sol@local>
- **Base branch:** dev
- **Run branch:** autometta/78-offline-replay
- **Worker effort:** high
- **Verifier effort:** high
- **Verifier panel:** false
- **Dispatch:** serial
- **Worktree dependencies:** local-copy
- **Recovery attempts:** 10
- **Recovery attempt:** 1
- **Amendment authority:** park
- **Depends on:** 66-chart-audit, 75-source-figures, 76-scatter-continuation, 77-quantity-context
- **Pairing rationale:** Opus integrates three existing evidence paths. Sol 6.1 independently checks report fidelity and side effects.
- **Open decisions:** none

## Surfacing concern

A chart-only report loses chartless drafts. File presence alone can pass for a usable crop and stale quality metadata can hide unsupported claims.

## Objective

Rehearse a directory of stored v2 drafts offline in one read-only command.

## Inputs (read these in your own context)

- `scripts/chart-gate-sweep.ts`, `src/chart-gate.ts`, `src/output.ts`, `src/style-lint.ts`
- `tests/contract/78-offline-replay.test.ts`, `tests/contract/66-chart-audit.test.ts`, `tests/contract/75-source-figures.test.ts`, `tests/contract/76-scatter-continuation.test.ts`, `tests/contract/77-quantity-context.test.ts`

## Deliverables

1. Add `scripts/offline-replay.ts` using parseSweepArgs and sweepCharts. Export readArticles in `src/chart-gate.ts` for reuse. Preserve the existing sweep CLI, safety rules and all row fields.
2. Use resolveSourcePdf and captureLocalFigure(article, pdfPath) for safe sources, and lintStyle(article) for every draft. Document invocation and limitations in `docs/FIGURE-EXTRACTION.md`.

## Constraints

No GUI. Offline synthetic fixtures and local Poppler only. No network, models, generation, repair, staging, deployment, production data, website access or persistent writes. Only existing tools' self-cleaning temporary scratch is allowed. Never change inputs, state, assets, the stored schema, earlier audit behaviour, capture or lint policy, or frozen tests. Limit implementation to Deliverables and focused unit regressions.

## Checks

- red: TS_NODE_TRANSPILE_ONLY=1 node --require ts-node/register --test tests/contract/78-offline-replay.test.ts
- green: npm run typecheck
- green: npm run contract:check
- green: npm test

## Acceptance criteria

Sol 6.1 judges offline using Checks, `git status --short`, `git diff HEAD` and direct inspection of new files. These cases and diff checks are exhaustive. Put further observations with reproductions in `additional_findings`.

1. Document and support `node -r ts-node/register scripts/offline-replay.ts --articles DIR --pdf-dir DIR`. Only explicit directories, flat *_explainer.json inputs under the sweep's validation rules. Check 1 requires exit 2 for either omitted directory even with environment defaults, 1 for malformed stored v2, empty stdout on both errors. Findings exit 0. Emit one deterministic JSON array on stdout sorted by basename. Each object contains exactly file (basename), charts, figure and blockers. Keep all four drafts including the chartless one across two identical runs.
2. Check 1 requires complete unchanged sweep rows per file in chart order, including matched, swapped mismatch and uniform rejected. Missing and escaping PDF references give unavailable evidence. Preserve continued scatter through the shared matcher. No absolute paths, paper text or image bytes in the report.
3. Check 1 traces one real capture per safe draft and none for unsafe or missing PDFs. Return {status:"available",label,page,sha256} using Figure 2, page 1 and lowercase SHA-256 of the actual captured bytes. Return only {status:"unavailable"} for absent Figure 9, missing or escaping source. No vision fallback or persistence. Check 1 traps fetch, socket connects, vision and persistence and compares fixture bytes, mtimes, links and directory contents on success and refusal. Inspect the diff for the remaining offline and write constraints.
4. Return only current number-not-in-body issues in lint order, with full check, path and message. Check 1 expects one unsupported 987.6% headline even without a PDF, none for +281.3% backed by “more” or neutral controls. Omit spelling advice.
5. Require Checks 1–4 green without skips. Replay Check 1 replacing its test path with the four prerequisite test paths in Inputs together. Require all green including continued scatter and quantity context. Missing evidence blocks PASS.

## Contract test

- **Test file:** `tests/contract/78-offline-replay.test.ts`
- **Assertions digest:** `sha256:128db161f97a79a5d7b10c07814a1c855842c5b2a2ee7bfa03a65023aed7dc9a`
- **Oracle proof:** Host Check 1 on bb8d73ff3caa9cb10125adb6da1deb381aceeef9 exited 1 (0 passed, 1 failed, 0 skipped) at “78: offline replay CLI missing”. The new script is absent. This assertion runs before dependency-sensitive cases.

## Preparation receipt

Ordinary trial, linked local dependencies. Started 2026-12-16T22:47:53Z in session 01a2810a-2eb3-7383-95ff-ffdc02386f31. Author lessons returned no matches and no relevant failed criterion surfaced. Digest and strict lint checked. Optional cold read, claims closure and wider rehearsal omitted. Parent owns common Checks 2–4 baseline, usage, combined lint and committed card-test before admission.

Negative cross-check on this base used an in-memory ts-node fixture probe with the existing chart-gate-sweep CLI and direct capture calls under the child guards. Four parsed drafts yielded five rows (unavailable, matched, mismatch, rejected, unavailable). Only the swapped values mismatch. The same PDF yielded Figure 2 page 1 (hash prefix d168c8de) and a Figure 9 miss. The missing PDF draft independently flagged 987.6%. Both omitted-flag probes exited 2 and invalid v2 exited 1 without output or fixture changes. Adding that invalid file changed the snapshot. Cards 66, 75 and 76 are present. Card 77 has only its contract here. The base flags +281.3% against “more”, so defer that clean expectation until 77 lands. All actual replay CLI cases including repeatability remain deferred until implementation and mandatory for PASS.

## Out of scope

No new audit rules, sidecars, saved reports, corpus discovery, provider paths or publishing changes.

## Budget

- **Worker wall-clock:** 60 minutes
- **Verifier wall-clock:** 30 minutes
- **Spend basis:** 2.5M tokens for the first pair including integration and offline regression replay. Fix loop limit 7.5M tokens (3x estimate).

## Dispatch envelope

Serial after prerequisites and parent admission. Return patch, commands, counts and evidence by criterion. Park amendments.

## Family-specific notes

None.
