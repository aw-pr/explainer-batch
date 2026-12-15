# Explainer programme · 15 December 2026

**Prepared for review.** Only the first two runs have cards. No queue insertion, live trial, billing change, archive rewrite or site release is authorised by this plan. Recheck the recorded baselines when picking up work.

## Start here

Read the current stage history and inspect `git worktree list` before assigning changes. At review, dev was `049b42e`. The separate `wip/v2-followups` tree on `b963025` held 29 uncommitted paths including a migration, v2 re-extraction, Claude runtime selection, and changes to card 21 and its frozen test. Preserve it. Compare its changes to the current branch before touching overlapping modules. Recover useful pieces individually after independent review. Keep the old frozen contracts intact and seek a separate decision on incompatible changes.

| Run and proposed order | Observable outcome | Dependency | First pair |
|---|---|---|---|
| A · 51 delivery outcomes | Status distinguishes review, saved output and failed copies | Root | 1.3M |
| A · 52 subscription only | Production sync refuses ambiguous paid routes before preprocessing and guards downstream calls | 51 | 1.6M |
| A · 53 sync checkpoints | Prior paper outcomes survive interruption and independent state merges use the shared lock | 52 | 1.5M |
| B · 54 relaxed prompt | Explicit alternative prose instructions with the existing generated schema and default | Root | 1.3M |
| B · 55 advisory style | Cosmetic issues become warnings on request while unsupported numbers stay blocking | Root | 1.3M |
| B · 56 blind comparison | Two matched first drafts yield four policy outcomes and a separate treatment key | 54 and 55 | 1.4M |

Use the numbered cards under `stage-cards/` with matching tests under `tests/contract/`. Both runs are serial. The B roots can be prepared independently of A. B never enables live model use or changes production defaults. Card 48 requires a successful local write for review output, so 51 records editorial status separately. Card 52 protects the CLI while preserving internal compatibility. Card 53 does not automatically retry uncertain requests.

**Proposed seats** are Claude Opus 5.5 high for implementation and GPT-6.1 Sol high for independent verification throughout. Local dependencies, no GUI or external services. Each card allows 60 worker minutes and 30 verifier minutes. Ten attempts maximum, diagnosed recovery only, default fix rounds from remaining attempts and loop allowance three times the card estimate. Park amendments. Stop on missing evidence, a frozen conflict, ambiguous spend or a prerequisite that has yet to land.

### Preparation and admission

Two drafting lanes handled 52 and 54–55. The parent prepared 51, 53 and 56 and integrated both lanes. All used GPT-6.3 Astra, with medium effort on the delegated lanes. Ordinary-card preparation trial. Author lessons lookup, negative-case review, focused red proofs, digests and strict lint ran. No optional cross-family cold read, full historical rehearsal or pipeline claims. Independent implementation verification remains required.

On the common base, typecheck and generated-contract check passed and all 229 unit tests passed. The review also exercised 84 checks from 46–50. The new focused checks are expected to fail before implementation. For each card run `autometta card-test REPO CARD` at the exact proposed admission commit. Inspect the local receipt under `state/card-tests/`, including any unavailable seat. Replay on changed heads, particularly after dependencies. A passing preparation receipt only proves that the declared baseline was reproduced.

The cache-inclusive median worker and verifier totals were 751,906 and 450,807 tokens over 60 and 58 recorded roles respectively. Nearest-rank combined role p95 was 3,163,194. A first attempt across A costs an estimated 4.4M, B 4.0M. Allow 1.6M extra for one diagnosed retry across both, 10M total planning demand. This does not fund every permitted retry. Forecast 30 work ticks across dispatch, supervision and repair. Before insertion refresh headroom, provider quotas, wake ownership, dependencies and exact seats. Keep preparation usage separate from implementation usage.

## Evidence before changing the writing defaults

1. After A and B pass, review the anonymisation and run a two-paper offline rehearsal. Keep the source, revision, extraction method, citation, focus, prompt hashes, model, effort, route, output ceiling and attempt IDs in a private manifest. Confirm no writes to production state, mirrors or site staging. Supply a separately reviewed subscription-only callback before live use.
2. Agree a quota limit and select 10–12 papers across empirical, conceptual, survey and mixed work, including tables, long documents, caveats and negative results. Reserve papers for a final check after tuning. Include one simulation where final values can be mistaken for improvements. Freeze the set before scoring.
3. For each model and paper call the two prompts once each. Compare both first drafts under strict and advisory checks. Keep the raw text, unique receipts, warnings, failures, latency and token use. Count each generation once. The policies may give identical reader text. Collapse duplicates for readers, then compare review rates separately. Randomise the labels per paper and withhold the key from readers. Do not infer a writing gain from fewer lint errors.
4. Before unblinding, have a reader rank clarity, specificity, repetition and usefulness and an independent reviewer compare claims, units, denominators, uncertainty, limitations and citation support with the original. Record page-level evidence and ties. Keep failed comparisons in the denominator. Separately replay any proposed repairs and diff factual changes. A material unsupported claim, lost caveat or rendering regression blocks automatic promotion. Bring paired results and examples to the operator for prompt, policy and model selection.

## Later work to card when the inputs exist

### Complete the runtime and evidence checks

After A, compare the active call sites against `docs/design/provider-routes.md` and cards 22–25, 33–38 and 48. Reuse the planner, adapters, receipt ledger and transaction code. Take one route at a time. Prove subscription, estimated API equivalent, actual paid calls and unknown usage remain distinct through synthesis, repair, lanes and vision. Check mixed credentials, exhaustion and interruption with offline fixtures. Keep paid fallback manual.

Before concurrent runs, bind source digest, model, prompt, decision and assets to each attempt. Detect truncated-slug collisions before replacing either file. Merge only cache deltas. Rehearse migration on copies, preserve unknown outcomes for review and recover only proven unfinished work. Show crash and resume without duplicate paid calls, stale overrides or lost completed items. Then compare bounded concurrency and optional lanes on matched papers using quality, elapsed time and quota per accepted article.

Before any relaxed default, add evidence checks for sign, unit, baseline versus delta, denominator and pill continuation. A sample of 20 people cannot substantiate 20% growth. Avoid replacing a disputed quantity with an unrelated body number. Keep valid technical terms such as “robust regression”. Test factual preservation through repair with original evidence available.

### C · Figures, charts and explanations

Start with `docs/design/figure-locator.md` and `docs/design/chart-value-gate.md`, the reviewed follow-ups and a licensed fixture set. Record failures by source type and label. Keep private papers outside the repository.

- Original figures need the actual request source and pin carried through every route, even when the model omits a request. Prefer embedded assets and caption-based candidates before targeted vision. Re-extract without another synthesis. Check crops for lost legends, extraneous caption strips, ambiguous panels, readable mobile size and consistent sidecar hashes.
- Quantitative charts need paired evidence. Reproduce the RuBench Table 6 case on page 11 where exchanging 75.8 and 30.3 still passed, and the ClawArena-Team Table 3 case on page 6 where all 12 cost/score pairs were present but rejected. Check row and column labels, units and both scatter coordinates. Run in report-only mode over the corpus and review false accepts and rejects before enforcement or retiring the six-point rule.
- For explanatory diagrams reuse Research Sweeper’s versioned Graphviz specification and Promo Flow’s generator. Start with supported processes, cycles and decisions. Require source attribution, an explanatory label, useful alternative text and a readable fallback. Review architecture examples before extending the grammar. Never accept arbitrary generated DOT or SVG. Coordinate both stored contracts and readers before emitting a new field.

### D · Promo Flow approval

After 51 and agreement on the asset contract, inventory published HTML, JSON and assets by folder and slug. Baseline at Promo Flow `f3f9ceab` was 54 listed articles, 5 native plus 48 migrated with readable JSON. The West local verifier article was HTML-only. The Wang enterprise benchmark JSON had no matching HTML. Confirm their intended disposition before backfill.

Share the development admin approval logic with a dry-run capable CLI. Validate the actual article and asset hashes, regenerate HTML for the intended destination, refuse accidental replacement and retain staged inputs on failure. Test identical re-import, interrupted writes, duplicate slugs across folders and missing sidecars. Verify topic placement, concept graph, search and production build separately from release. Keep article approval distinct from research sweep approval.

### E · Searchable PDFs in Promo Flow

Prototype against existing structured articles once the inventory is known. Full coverage needs D and the final C visual contract. Reuse the offline research PDF typography, pagination, tables, graphic reader, fingerprint cache and delivery manifest. Build the document from validated article JSON in reader order. Use folder-aware identities, a separate manifest and offline numerical charts. Include lead figures, selectable diagram labels, citations and source links. No extra model call.

Prove text and visual parity on native, legacy, long table, chart, diagram and missing-asset cases. Check page breaks, figure legibility, links, asset-only cache invalidation, stale removal, failed builds and inline versus download delivery. Offer links only for validated outputs. Record uncovered articles explicitly and inspect representative PDFs before any release.
