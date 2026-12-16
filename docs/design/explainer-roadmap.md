# Explainer programme · 15 December 2026

**Current status.** A and B landed on private dev through `10a3157`. C and D entered the overnight queue on 15 December. The first E cards cover offline evidence and figure handling. Use the controller state for actual progress. Live paper trials, site releases and archive conversion remain separate decisions.

## Next runs

Start from current dev. The October `wip/v2-followups` worktree and the archived Promo Flow migration patch stay separate by operator decision. Do not merge, restore or port those changes. Leave the historical tests and v1 reader in place. The old conversion recorded losses on 12 website articles and three unresolved local records. Its blanket number guard rejects the supported correction exercised by 55. Use current contracts and fresh evidence for any future work.

| Run | Card and outcome | Depends on | First pair |
|---|---|---|---|
| C | 57 · Reject conflicting JSON and figure writes at each destination | Root | 1.5M |
| C | 58 · Report synthesis and repair costs using the route on each receipt | 57 | 1.7M |
| C | 59 · Retry known failed PDFs from one completed subscription run | 58 | 2.1M |
| C | 60 · Check explicit amounts, signs, units and comparisons in headline and pill claims | Root | 1.5M |
| D | 61 · Reject mismatched generation receipts and identify the exact prompts | Root | 1.3M |
| D | 62 · Connect the trial to existing subscription adapters with offline doubles | 61 | 1.9M |
| D | 63 · Preview a text-only trial and separate private evidence from reader packets | 61, 62 | 1.8M |

Both runs use serial dispatch. C and D can be admitted separately. Queue order is the suggested reading order. The declared dependencies control eligibility. Hold live trials until both runs have independent passes. For each landing, check the applicable previous contracts on the integrated code, especially 48 and 51–56. Card 59 uses the same production subscription policy as 52. Card 60 preserves the correction in 55. Cards 61–63 preserve 56's first-draft comparison and keep the production prompt unchanged.

**Limits.** Card 57 can distinguish stored URLs and PDF basenames. It cannot distinguish different PDF bytes behind one basename. Card 59 binds new retries to the recorded bytes. It does not recover interrupted unknown outcomes. Card 58 excludes separate vision and extraction lane charges. Card 60 checks explicit numeric evidence within the article. Claim meaning and accuracy against the paper still require review. D measures subscription adapter behaviour offline. Token ceilings can be advisory. Do not promise a hard token cap or successful live authentication from these tests.

### Preparation and admission for C and D

The parent wrote 59, 61 and 63. Four isolated drafting lanes prepared 57, 58, 60 and 62 at the same base. All authors used GPT-6.3 Astra, medium effort on delegated lanes. The ordinary preparation trial covers focused negative and positive controls, lessons, frozen digests, strict lint and committed replay. Optional cold read, claims closure and full historical rehearsal omitted. On `10a3157`, typecheck, generated-contract check and 247 unit tests passed. Cards targeting new entry points have a missing-feature baseline. Their later assertions only become executable after the entry points exist. Require all cases to pass before acceptance.

Proposed seats for each card are Claude Opus 5.5 high worker and GPT-6.1 Sol high verifier on subscription routes, 60 and 30 minutes respectively. Allow up to ten attempts per card with diagnosis, default remaining fix rounds and three times the card estimate for the loop, subject to all existing gates. Park amendments. No network, live provider use or GUI needed to judge the implementation.

Worker and verifier cache-inclusive medians were 795,927 and 432,760 tokens over 66 and 65 roles. Combined role p95 was 3,163,194. Estimated first pairs total 6.8M for C and 5.0M for D. Reserve another 9.5M in the forecast for one difficult recovery, based on the prior subscription card's total. This yields 21.3M planning demand and 36 work ticks. It is neither a limit increase nor coverage of all possible retries. Refresh headroom, the registered wake owner, existing hold, quotas and seats at admission. Re-run card-test on the exact proposed base whenever HEAD changes. Review the explicit Node checks in each host and sandbox receipt where the generic runner warns about TypeScript.

## Completed work · A and B

The first two runs landed as one six-card queue. Independent verification passed on all six. Card 52 took one additional repair and reassessment. The combined branch passed 247 unit tests and 39 focused contract cases. Dispatch used 15,777,463 cache-inclusive subscription tokens against the original 10M forecast. The next sections retain the original estimates for comparison.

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

### Historical preparation and admission for A and B

Two drafting lanes handled 52 and 54–55. The parent prepared 51, 53 and 56 and integrated both lanes. All used GPT-6.3 Astra, with medium effort on the delegated lanes. Ordinary-card preparation trial. Author lessons lookup, negative-case review, focused red proofs, digests and strict lint ran. No optional cross-family cold read, full historical rehearsal or pipeline claims. Independent implementation verification remains required.

On the common base, typecheck and generated-contract check passed and all 229 unit tests passed. The review also exercised 84 checks from 46–50. The new focused checks are expected to fail before implementation. For each card run `autometta card-test REPO CARD` at the exact proposed admission commit. Inspect the local receipt under `state/card-tests/`, including any unavailable seat. Replay on changed heads, particularly after dependencies. A passing preparation receipt only proves that the declared baseline was reproduced.

The cache-inclusive median worker and verifier totals were 751,906 and 450,807 tokens over 60 and 58 recorded roles respectively. Nearest-rank combined role p95 was 3,163,194. A first attempt across A costs an estimated 4.4M, B 4.0M. Allow 1.6M extra for one diagnosed retry across both, 10M total planning demand. This does not fund every permitted retry. Forecast 30 work ticks across dispatch, supervision and repair. Before insertion refresh headroom, provider quotas, wake ownership, dependencies and exact seats. Keep preparation usage separate from implementation usage.

## Evidence before changing the writing defaults

1. After C and D pass, review the anonymisation and run a two-paper offline rehearsal. Keep the source, revision, extraction method, citation, focus, prompt hashes, model, effort, route, output ceiling and attempt IDs in a private manifest. Confirm no writes to production state, mirrors or site staging. Review the adapter and quota limits with the operator before executing a live trial. Only the reader directory goes to reviewers. Keep each key private until scoring is complete.
2. Agree a quota limit and select 10–12 papers across empirical, conceptual, survey and mixed work, including tables, long documents, caveats and negative results. Reserve papers for a final check after tuning. Include one simulation where final values can be mistaken for improvements. Freeze the set before scoring.
3. For each model and paper call the two prompts once each. Compare both first drafts under strict and advisory checks. Keep the raw text, unique receipts, warnings, failures, latency and token use. Count each generation once. The policies may give identical reader text. Collapse duplicates for readers, then compare review rates separately. Randomise the labels per paper and withhold the key from readers. Do not infer a writing gain from fewer lint errors.
4. Before unblinding, have a reader rank clarity, specificity, repetition and usefulness and an independent reviewer compare claims, units, denominators, uncertainty, limitations and citation support with the original. Record page-level evidence and ties. Keep failed comparisons in the denominator. Separately replay any proposed repairs and diff factual changes. A material unsupported claim, lost caveat or rendering regression blocks automatic promotion. Bring paired results and examples to the operator for prompt, policy and model selection.

## Later work to card when the inputs exist

### Remaining runtime and evidence checks after C and D

After C and D, compare the active call sites against `docs/design/provider-routes.md` and cards 22–25, 33–38 and 48. Reuse the planner, adapters, receipt ledger and transaction code. Take one route at a time. Prove subscription, estimated API equivalent, actual paid calls and unknown usage remain distinct through synthesis, repair, lanes and vision. Check mixed credentials, exhaustion and interruption with offline fixtures. Keep paid fallback manual.

Before concurrent runs, bind source digest, model, prompt, decision and assets to each attempt. Detect truncated-slug collisions before replacing either file. Merge only cache deltas. Rehearse migration on copies, preserve unknown outcomes for review and recover only proven unfinished work. Show crash and resume without duplicate paid calls, stale overrides or lost completed items. Then compare bounded concurrency and optional lanes on matched papers using quality, elapsed time and quota per accepted article.

Before any relaxed default, add evidence checks for sign, unit, baseline versus delta, denominator and pill continuation. A sample of 20 people cannot substantiate 20% growth. Avoid replacing a disputed quantity with an unrelated body number. Keep valid technical terms such as “robust regression”. Test factual preservation through repair with original evidence available.

### E · Figures, charts and explanations

The first five cards use synthetic data only. Their serial order and implementation boundaries follow. Check controller state before admitting or retrying work.

| Card | Outcome | Depends on | First pair |
|---|---|---|---|
| 64 | Keep known row labels bound to their scores, retain historical fallback for unknown labels | Root | 1.6M |
| 65 | Match scatter coordinates in the same table row and correct unit columns | 64 | 1.9M |
| 66 | Read-only audit of stored articles against local PDF evidence | 64, 65 | 1.6M |
| 67 | Use the original request source and honour explicit figure pins | 59 | 2.1M |
| 68 | Refresh native v2 lead assets using deterministic embedded capture | 57, 67 | 2.1M |

Four isolated GPT-6.3 Astra medium authors prepared 64, 65, 67 and 68. The parent prepared 66 on the same 5b8bc91 base. Typecheck, contract generation and 247 unit tests passed. Same seats, recovery policy, preparation trial and admission checks as C and D. C through E total 21.1M cache-inclusive first-pair tokens, 30.6M including the 9.5M recovery contingency. Allow 60 work ticks. Recheck quotas and actual headroom before additional starts.

The audit is intentionally diagnostic. It must leave article files, the stored schema, chart eligibility and publication state alone. The table tests reproduce the earlier failure patterns using small synthetic rows. Review actual paper-level evidence separately before changing any enforcement. Keep the October migration parked. Website rendering still requires a coordinated decision across repos. The standalone Graphviz work below is independent.

#### Follow-ups for the next Claude window

These five cards extend the same overnight run. The controller owns the session pause, quota checks, serial dispatch and independent verification. The order below respects code dependencies without making unrelated cards wait for a failed prerequisite.

| Card | Outcome | Depends on | First pair |
|---|---|---|---|
| 69 | Resolve compressed table headers and verify the two axes on a single row | Root on the 65 landing | 1.9M |
| 70 | Render attributed processes, cycles and binary decisions with Graphviz | Root | 2.1M |
| 71 | Add bounded components and labelled relationships to the same renderer | 70 | 1.9M |
| 72 | Account separately for returned vision calls and extraction lanes | 67 | 2.8M |
| 73 | Share local PDF uploads by content digest while retaining distinct editorial requests | 72 | 2.1M |

Card 64 fixed the exchanged-score example on the original RuBench PDF. After 65 the original ClawArena-Team Table 3 still fails because the extracted header splits SMS and its positions drift from the data. Card 69 exercises that layout with synthetic rows. Recheck the original privately after landing, including a control that swaps two costs. Card 60 superseded the old card 15 assumption that a matching digit in a week range could support a percentage. The unchanged historical sample now tests rejection. The other style cases use the release percentage stated in the body.

Cards 70 and 71 deliver standalone explanatory graphics only. The MIT reference fixture is identical to the Research Sweeper generator at 1eb8bff and the Promo Flow vendor copy at preparation. Preserve its notice and versioned specification. Verify process, decision, cycle and component output with installed Graphviz. No change to the shared article contract, default prompt, website, PDF renderer or archive is included.

Four GPT-6.3 Astra medium drafting lanes prepared the five cards on 1a9ee19, with the shared fixture added for the diagram lane. The common baseline passed typecheck, schema generation checks and 276 unit tests. Use the same preparation trial, seats and recovery limits as C and D. This extension adds 10.8M estimated first-pair tokens. At the session pause the remaining first pairs for 66–73 total 16.6M. With a 9.5M contingency for a difficult recovery, plan for 26.1M and 40 work ticks. Recheck live limits and scope before admission. No additional budget is authorised by these estimates.

#### After the evidence run

Start with `docs/design/figure-locator.md` and `docs/design/chart-value-gate.md`, current dev and a licensed fixture set. Record failures by source type and label. Keep private papers outside the repository.

- Original figures need the actual request source and pin carried through every route, even when the model omits a request. Prefer embedded assets and caption-based candidates before targeted vision. Re-extract without another synthesis. Check crops for lost legends, extraneous caption strips, ambiguous panels, readable mobile size and consistent sidecar hashes.
- Quantitative charts need paired evidence. Reproduce the RuBench Table 6 case on page 11 where exchanging 75.8 and 30.3 still passed, and the ClawArena-Team Table 3 case on page 6 where all 12 cost/score pairs were present but rejected. Check row and column labels, units and both scatter coordinates. Run in report-only mode over the corpus and review false accepts and rejects before enforcement or retiring the six-point rule.
- For explanatory diagrams reuse Research Sweeper’s versioned Graphviz specification and Promo Flow’s generator. Start with supported processes, cycles and decisions. Require source attribution, an explanatory label, useful alternative text and a readable fallback. Review architecture examples before extending the grammar. Never accept arbitrary generated DOT or SVG. Coordinate both stored contracts and readers before emitting a new field.

### F · Promo Flow approval

After 51 and agreement on the asset contract, inventory published HTML, JSON and assets by folder and slug. Baseline at Promo Flow `f3f9ceab` was 54 listed articles, 5 native plus 48 migrated with readable JSON. The West local verifier article was HTML-only. The Wang enterprise benchmark JSON had no matching HTML. Confirm their intended disposition before backfill.

Share the development admin approval logic with a dry-run capable CLI. Validate the actual article and asset hashes, regenerate HTML for the intended destination, refuse accidental replacement and retain staged inputs on failure. Test identical re-import, interrupted writes, duplicate slugs across folders and missing sidecars. Verify topic placement, concept graph, search and production build separately from release. Keep article approval distinct from research sweep approval.

### G · Searchable PDFs in Promo Flow

Prototype against existing structured articles once the inventory is known. Full coverage needs F and the final E visual contract. Reuse the offline research PDF typography, pagination, tables, graphic reader, fingerprint cache and delivery manifest. Build the document from validated article JSON in reader order. Use folder-aware identities, a separate manifest and offline numerical charts. Include lead figures, selectable diagram labels, citations and source links. No extra model call.

Prove text and visual parity on native, legacy, long table, chart, diagram and missing-asset cases. Check page breaks, figure legibility, links, asset-only cache invalidation, stale removal, failed builds and inline versus download delivery. Offer links only for validated outputs. Record uncovered articles explicitly and inspect representative PDFs before any release.
