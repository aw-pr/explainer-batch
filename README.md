# Simple explainers from long-form academic publications

**Turn research PDFs into structured JSON explainer articles using the Claude or OpenAI batch APIs, or a subscription-only sync run.**

![Node](https://img.shields.io/badge/node-22%2B-blue) ![License](https://img.shields.io/badge/license-MIT-green) ![Tests](https://img.shields.io/badge/tests-229%20passing-brightgreen) ![Status](https://img.shields.io/badge/status-usable-brightgreen)

- **Input:** local PDFs and/or a list of paper URLs.
- **Output:** one `output/<slug>.json` per paper (a validated explainer object
  whose shape is fixed by `contract/explainer-v2.ts`), its lead figure as a
  sidecar image beside it (`output/<slug>/figure-3.png`, referenced from
  `lead_figure`, the JSON field that records the image path and metadata), plus an
  optional self-contained `output/<slug>.html`. Articles that still have
  issues after repair go to `output/review/` instead.
- **Cost:** uses the Claude Message Batches API / OpenAI Batch API (50%
  discount) or a synchronous path for fast single runs that bills only
  subscriptions (Claude OAuth or a Codex ChatGPT login), never an API key.
- **Determinism:** model schema drift is normalised after generation. Figures
  come from the source, never hallucinated or generated: a local PDF's own
  embedded image when the match is unambiguous, otherwise a vision model's
  pick cropped from the rendered document (see `docs/FIGURE-EXTRACTION.md`).

## What this is / is not

- It **is** a focused pipeline that produces a specific JSON schema
  (`contract/explainer-v2.ts`) intended for a separate React renderer.
- It is **not** a general-purpose PDF summariser or chat tool.
- Unambiguous local PDF figures use caption-matched embedded image bounds
  and Poppler, without a vision call. Other layouts use the **macOS-first**
  VLM path, which shells out to `sips` for image processing. URL figures additionally need
  Playwright + Chromium (`npx playwright install chromium`); the PDF path does not.
- The website integration is **optional**. Without it you still get JSON.

> **Lineage: why a vision model picks the figures.** The figure step is
> inspired by [PixelRAG](https://pixelrag.ai/) ([StarTrail-org/PixelRAG](https://github.com/StarTrail-org/PixelRAG)),
> whose thesis is that you should stop parsing a document to text and instead
> *render it to pixels and let a vision-language model read it the way a person
> does*, with layout, charts, and diagrams intact. We don't use PixelRAG itself (it
> is a whole-page visual **retrieval** system; we need sub-page figure
> **selection + cropping**), but we borrowed the idea: render the paper, let the
> model choose the most useful figure, then crop it from the source render. It
> replaced a brittle deterministic caption/gap-finder that never worked on
> HTML and often clipped prose. Local PDFs now try an unambiguous embedded-image
> capture first, retaining the VLM path as fallback. See `docs/FIGURE-EXTRACTION.md`.

## Architecture

```mermaid
flowchart LR
  subgraph IN["Inputs"]
    A1["Local PDFs<br/>(input/*.pdf)"]
    A2["Paper URLs<br/>(input/urls.txt)"]
  end

  IN --> B["Preprocess"]

  B --> C{"Run mode"}
  C -->|"batch (50% discount)"| D["Submit + poll provider batch"]
  C -->|"--sync (fast, single)"| E["Synchronous run"]

  D --> F["Canonicalise v2 wire output"]
  E --> F
  F --> G["Validate + bounded prose repair"]
  G --> H["Drop invalid/thin charts + stamp provenance"]
  H --> R(["output/&lt;slug&gt;.json"])

  R -. "only if WEBSITE_REPO set" .-> S["Stage + render website HTML"]

  classDef opt stroke-dasharray:4 4;
  class S opt;
```

Claude and OpenAI are both supported as the provider; the website step (`S`) is
entirely optional.

## Prerequisites

- **Node 22+** (`.nvmrc` pins 22; `package.json` enforces `engines`).
- **One provider credential**: an Anthropic or OpenAI API key, a Claude
  Max/Pro OAuth token, or Codex CLI auth (see Auth routes).
- **poppler**: `pdftotext`, `pdftoppm`, `pdfimages`, `pdfinfo`, `pdftohtml`,
  used for figure extraction. `brew install poppler` / `apt-get install poppler-utils`.
- **`sips`**: ships with macOS; used by the VLM figure path. The local PDF
  embedded-image path uses Poppler alone.
- **tmux**: only required for the secure headless route
  (`npm run process:secure:tmux`).
- **Graphviz `dot`**: only required for the offline diagram renderer and
  article diagram attachment (`brew install graphviz` / `apt-get install graphviz`).

## Quick start

```bash
npm install
cp .env.example .env
# edit .env: set ANTHROPIC_API_KEY and/or OPENAI_API_KEY for API batch
# (sync refuses a same-provider key; see Auth routes)

# Verify the setup offline (no API calls): every provider tier resolves and has a pricing row
npm run smoke

# Provide input as a local PDF...
cp ~/Downloads/my-paper.pdf input/
# ...and/or paper URLs (arXiv, DOI, publisher page, or direct PDF link):
echo "https://arxiv.org/pdf/2411.13768" >> input/urls.txt

# Claude batch (50% discount, ~1h turnaround); needs ANTHROPIC_API_KEY:
npm run process -- --provider claude

# or OpenAI batch; needs OPENAI_API_KEY:
npm run process -- --provider openai

# or a fast synchronous run on a subscription, no batch wait. Sync never uses
# an API key: OpenAI sync runs on the Codex ChatGPT login (`codex login`) and
# refuses OPENAI_API_KEY; Claude sync runs on CLAUDE_CODE_OAUTH_TOKEN and
# refuses ANTHROPIC_API_KEY. See Auth routes.
npm run process -- --provider openai --sync
PROVIDER=claude EXTRA_ARGS=--sync SESSION_NAME=explainer-claude-sync npm run process:secure:tmux
```

`.env` is loaded **fill-only** (`src/env.ts`): a value there is used only if the
variable is not already set, so it never overrides a real shell export or a
1Password-injected key.

Generated JSON lands in `output/` (or `EXPLAINER_OUTPUT_DIR`). **No website
repo is required**: staging and website-HTML export are skipped unless
`WEBSITE_REPO` is set.

<details>
<summary><strong>Headless / 1Password route (optional)</strong></summary>

For non-interactive/headless runs without putting keys in `.env` or your shell:

```bash
cp op-refs.local.sh.example op-refs.local.sh
# edit op-refs.local.sh with your real op:// vault refs

npm run process:secure:tmux                 # default provider: openai
PROVIDER=claude npm run process:secure:tmux # Claude batch
```

`scripts/run-batch-tmux.sh` sources `op-refs.sh`, resolves **only** the key the
selected route needs via an `op-fetch` resolver on `PATH`, and runs the child
in a detached tmux session with a sanitised environment. If `op-fetch` or
`op-refs.local.sh` is absent it falls back to running directly with `.env`.

</details>

## Commands

| Command | What it does |
|---|---|
| `npm run process` | Full pipeline: preprocess → submit batch → poll → save JSON (+ optional HTML) |
| `npm run submit` | Preprocess + submit batch, then exit (prints batch ID) |
| `npm run poll` | Poll the latest pending batch and save results when ready |
| `npm run poll -- <batch-id>` | Poll a specific batch by ID |
| `npm run status` | Show all batches, per-request results, token counts |
| `npm run process -- --sync` | Run synchronously on a subscription (no batch queue, never an API key) |
| `npm run retry -- --provider claude\|openai <sync-id>` | Retry only the failed local PDFs of one ended subscription sync run, once (see [Retrying failed PDFs](#retrying-failed-pdfs)) |
| `npm run trial -- --provider openai\|claude --model <id> --source <txt> --max-tokens <n> --out <new-dir> [--execute]` | Preview, or with `--execute` run, a private two-call editorial trial with a separate blind reader packet (see [Editorial trial](#editorial-trial-text-only)) |
| `npm run export-html -- --input-dir output` | Re-render HTML from existing JSON (needs `WEBSITE_REPO`) |
| `npm run render-html -- <json> [--out <html>]` | Render one explainer JSON to a standalone HTML file (needs `WEBSITE_REPO`) |
| `npm run reextract -- <json> <pdf-or-url> [figure-label] [--caption "…"] [--alt "…"] [--page N]` | Still a v1 tool: it writes an inline `image` block and does not update a v2 `lead_figure` sidecar. Re-runs VLM figure extraction and patches the JSON in place |
| `npm run typecheck` / `npm run build` | Type-check / compile to `dist/` |
| `npm test` | Run the offline unit-test suite under `tests/unit/` |
| `npm run smoke` | Offline check: every provider tier resolves and has a pricing row (no API calls) |
| `npm run guards:install` | Arm the local publish git hooks (contributors) |

Pass `--provider claude` or `--provider openai` explicitly. With no flag and no
`PROVIDER` env var, `npm run process` and the other CLI commands default to
`claude`, while `npm run process:secure:tmux` (`scripts/run-batch-tmux.sh`)
defaults to `openai`.

## Inputs

- **Local PDFs**: drop any `.pdf` into `input/`. OpenAI uploads are cached in
  `state.json` by filename + content hash; unchanged files are reused.
- **Remote URLs**: `input/urls.txt`, one HTTP(S) link per line (`#` comments
  ignored). PDF URLs are downloaded at preprocess time into `PDF_CACHE_DIR`
  (default `<input dir>/_cache/pdf/`), stored by content hash and still sent to
  the provider as URL document blocks. Failed downloads warn and remain queued.
- **Per-paper focus hint (optional)**: steer emphasis for one paper without
  changing the global prompt:
  - PDF: sidecar `input/<basename>.focus.md` (body = emphasis block).
  - URL: append `# focus: …` to the line in `urls.txt`.

<details>
<summary><strong>Per-paper directives (<code>&lt;paper&gt;.focus.md</code>)</strong></summary>

For a PDF at `input/my-paper.pdf`, an optional sidecar at
`input/my-paper.focus.md` lets you steer one paper without touching the global
prompt. Structured directive lines are stripped before the model sees the
prose; the remainder is appended verbatim to the user message under the
heading `READER EMPHASIS FOR THIS PAPER`. Each `image_*` directive works on
its own. Unknown `image_*` directives are warned about and ignored.

| Directive | Purpose |
|---|---|
| `image: Figure N` | Pin a specific figure as the lead image (accepts `Figure 3`, `Fig. 4a`, etc.). This works on its own. |
| `image_caption: …` | Override the caption attached to the lead image. This works on its own. |
| `image_alt: …` | Override the alt text for the lead image. This works on its own. |
| `image_page_hint: N` | Soft hint: the selection prompt asks the model to check page N first, without constraining the choice. This works on its own. Useful when the paper has many similar figures. (It does not extend the rendered page range: a figure beyond `FIGURE_VLM_MAX_PAGES` (default 24) that the embedded-image path cannot capture additionally needs that env var raised.) |
| `image_raster: yes` | Skip the embedded-image capture and always crop the figure region from the page render. |
| `recreate:` / `recreate_x:` / `recreate_y:` / `data:` | Recreation directives. They are parsed and stripped from the focus text but currently have no effect: saves never run figure recreation and v2 articles carry no recreated figure. |

See `input/.focus.md.example` for a copy-paste-and-edit template.

</details>

## Configuration

All variables are optional except a provider credential. Set them in `.env`,
`.env.local`, or the shell.

<details>
<summary><strong>Environment variables, model defaults, and auth routes</strong></summary>

| Variable | Purpose | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude batch / API; refused by Claude sync | unset |
| `OPENAI_API_KEY` | OpenAI batch / API; refused by OpenAI sync | unset |
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude Max/Pro sync route | unset |
| `CODEX_HOME` | Codex auth directory for OpenAI sync | `~/.codex` |
| `PROVIDER` | Default provider when no `--provider` flag | `claude` |
| `OPENAI_USE_LANES` | OpenAI lane mode: `1`, `true` or `yes` (case-insensitive) splits each paper into four lanes; a failed lane fails that paper | unset: one call per paper with the full document |
| `BATCH_EDITORIAL_PROFILE` | `first-draft-v1` submits a single-stage API batch under the fixed first-draft profile (see [First-draft profile](#first-draft-profile-single-stage-api-batches)); any other non-empty value stops that submission before upload | unset or empty: default prompt, models and finalisation |
| `MODEL_BATCH` `MODEL_LANE` `MODEL_SYNTHESIS` `MODEL_REPAIR` | Per-stage model overrides | see below |
| `MAX_TOKENS` `LANE_MAX_TOKENS` `SYNTHESIS_MAX_TOKENS` `REPAIR_MAX_TOKENS` | Per-stage token caps | see below |
| `EXPLAINER_INPUT_DIR` | Where source PDFs / `urls.txt` / focus sidecars are read | `<repo>/input` |
| `PDF_CACHE_DIR` | Local cache for PDF URLs downloaded at preprocess time | `<input dir>/_cache/pdf/` |
| `EXPLAINER_OUTPUT_DIR` | Where JSON is written | `<repo>/output` |
| `EXPLAINER_OBSIDIAN_DIR` | Extra always-on mirror for each saved JSON (independent of the output dir and website staging) | `~/obsidian/explainers` (set empty to disable) |
| `WEBSITE_REPO` | Consuming website repo; enables staging + website HTML | unset (skipped) |
| `EXPLAINER_JOBS_DIR` | Shared batch-dashboard jobs dir (best-effort) | `<repo>/jobs` |

Model defaults. Claude: batch/lane/synthesis `claude-opus-4-8`, repair
`claude-sonnet-5-5`. OpenAI: synthesis `gpt-5.6-terra`, lane/repair
`gpt-5.6-luna`; every OpenAI route generates on the synthesis model (the lanes
on the lane model), so `MODEL_BATCH` applies to Claude batch only. For a committed profile, copy `config/models.json.example` to
`config/models.json` (gitignored; env vars still win over the file).

Fable 5 is opt-in, not a default. The Claude `synthesisModel` is only consulted
on the `--sync` (OAuth/subscription) path; the batch path generates on
`batchModel`. So reach for Fable on the route where it is cheapest:

- **API batch (preferred):** `MODEL_BATCH=claude-fable-5 npm run process -- --provider claude`. The batch API applies its 50% discount, and Fable 5 needs your Console admin to have accepted 30-day data retention (misuse detection only, not training).
- **Sync/OAuth:** `MODEL_SYNTHESIS=claude-fable-5 npm run process -- --provider claude --sync`. On the Claude.ai subscription, Fable 5 is pre-paid with no batch discount (its free window closed on 22 June 2026), so prefer the API-batch route.

Fable runs once per paper, so its cost multiplies by paper count.

### Auth routes

| Route | Credential | Notes |
|---|---|---|
| Claude batch | `ANTHROPIC_API_KEY` | 50% discount, ~1h turnaround |
| Claude sync | `CLAUDE_CODE_OAUTH_TOKEN` | Max/Pro quota; refuses `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` |
| OpenAI batch | `OPENAI_API_KEY` | one explainer request per paper |
| OpenAI sync | Codex ChatGPT login (`codex login`) | fast single runs, no batch wait; refuses any OpenAI API key |

The two routes, side by side:

```bash
# Sync: subscriptions only
npm run process -- --provider openai --sync
PROVIDER=claude EXTRA_ARGS=--sync SESSION_NAME=explainer-claude-sync npm run process:secure:tmux

# API batch: omit --sync
npm run process -- --provider openai
npm run process -- --provider claude
```

**Sync is subscription-only by default, with no opt-out.** Before
preprocessing or touching `state.json`, `--sync` exits 1, naming each problem,
when the run provider (or the figure-vision provider) has:

- no valid subscription login: OpenAI needs a ChatGPT-mode Codex auth file
  with a non-blank access token at `$CODEX_HOME/auth.json` (default
  `~/.codex/auth.json`); Claude needs `CLAUDE_CODE_OAUTH_TOKEN`;
- a same-provider API credential, alone or alongside the login. For OpenAI
  that is `OPENAI_API_KEY` or `CODEX_API_KEY` in the shell, `.env` or
  `.env.local`, or `OPENAI_API_KEY` inside the Codex auth file. For Claude it
  is `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN`. To run sync, remove the
  key from each place (for the Codex file: `codex logout`, then `codex login`
  with ChatGPT) and supply it only to batch runs, for example through the
  secure tmux route;
- a metered stage pin: `REPAIR_ROUTE` or `VISION_ROUTE` other than
  `subscription-cli`, or `FIGURE_VLM_ROUTE=api`;
- a figure-vision override (`VISION_PROVIDER` / `FIGURE_VLM_PROVIDER`)
  pointing at a provider that has no subscription login or also has an API
  key. Figure vision otherwise uses the run provider.

Synthesis, repair, optional OpenAI lanes and figure selection and verification
then stay on the subscription. A key that appears mid-run is ignored. An
exhausted quota or a changed login errors that paper, or drops its optional
figure, and never falls back to the API.

1Password is optional and orthogonal to the route: see the headless route
above and `docs/SECURITY.md`.

</details>

## Retrying failed PDFs

```bash
npm run retry -- --provider openai sync_openai_1765800000000
```

`retry` re-runs only the papers that one subscription sync run recorded as
failed, on the same subscription route, as a new child run. It needs an explicit
`--provider` and exactly one sync run id, and passes the same admission check
as `process --sync` before reading state. The boundaries:

- **Eligible runs:** an `ended` sync run for the named provider, recorded as
  admitted subscription sync (`subscription_sync: true`), with only local PDFs
  and no OpenAI lanes. Unknown, still-processing, older unmarked, API, URL,
  mixed URL-and-PDF and lane runs are refused with `RETRY_INELIGIBLE`, as is a
  run with no failed paper.
- **Selected papers:** only `errored` explainer rows with no saved article.
  Saved articles, articles saved for review and articles whose staging or
  mirror copy failed are never re-run. If any failed row lacks a recorded PDF
  digest (`pdfSha256`, written from the bytes read when a sync run started),
  the whole retry is refused rather than retrying the rest.
- **Sources:** each recorded filename is resolved directly inside the
  configured input directory; a path or symlink leading outside it is refused.
  Every selected PDF is read and checked against its digest before any work
  starts; a missing or changed file refuses the retry with
  `RETRY_SOURCE_CHANGED`. Other files in `input/` and `urls.txt` are not read.
  Claude is sent the checked bytes. The OpenAI Codex route is sent the file's
  path and reads it when that paper runs, so do not edit `input/` during an
  OpenAI retry.
- **Settings:** the child reuses the recorded request ids and paper
  directives (focus hint, figure pin, recreate directive), not today's
  sidecars. A synthesis-model change or `OPENAI_USE_LANES` turned on since the
  run refuses the retry; restore the recorded settings first.
- **Once per run:** the child is recorded with `retryOf` under the state lock
  before any model call. A second retry of the same run, including after a
  crash that left the child `processing`, exits with `RETRY_ALREADY_STARTED`.
  The original run is never modified; use `npm run status` to see both.

Every refusal exits 1 before any model call or state write. The child then
runs through the normal sync path, with per-paper checkpoints, delivery and
the cost summary. Retry never resubmits API batches or URLs and never runs on
its own.

## Editorial trial (text only)

`trial` compares the default and relaxed system prompts on one paper, each
finalised under the strict and advisory style policies, and splits the result
into a blind packet for readers and a private key for the operator. It is a
review tool, not a production run: nothing reaches `state.json`, `output/`,
the website staging copy, the Obsidian mirror or git.

**Plan first.** Without `--execute` the command only validates its arguments
and prints a plan: 2 synthesis calls and the advisory output ceiling. It does
not load `.env`, check a login, contact a provider or write anything. This is
also the offline example:

```bash
printf 'Plain text of the paper.\n' > /tmp/paper.txt
npm run trial -- --provider openai --model gpt-5.6-terra \
  --source /tmp/paper.txt --max-tokens 16000 --out /tmp/trial-round-1
```

Every flag except `--execute` is required exactly once; an unknown or repeated
flag, a provider other than `openai` or `claude`, a `--max-tokens` that is not a
positive whole number, a source that is not a non-empty UTF-8 text file, or an
`--out` that already exists (even empty) or has no parent directory exits 1
with nothing sent. The source is sent exactly as read; extract the paper's
text yourself, as the trial never reads PDFs, URLs, figures or focus sidecars.

**Execution.** Adding `--execute` spends subscription capacity. The command
loads the fill-only `.env`, refuses an `--out` inside the production output,
input, website or Obsidian directories, reserves `--out`, then admits one
subscription (the same login and paid-key refusals as `process --sync`) and
makes exactly two text-only synthesis calls on the same source and today's UTC
date. There is no separate style generation, repair or vision call. Each call
must come back complete, on the named provider, route and model, with its own
attempt id; a drifted receipt exits 1 with `TRIAL_RECEIPT_MISMATCH`, and any
other refusal or failure exits 1 with its error code. Raw responses, attempt
ids and article text are never printed. A failed or interrupted run removes the
reservation and its staging directory, so `--out` is either complete or absent.

`--max-tokens` is advisory: it reaches each subscription CLI as an output
budget, not a hard cap, and a truncated draft fails the trial
(`TRIAL_INCOMPLETE_RECEIPT`) rather than being scored. Expect each call to take
the time and quota of one subscription synthesis.

**Output.** A successful run leaves exactly two directories:

- `reader/articles.json`: four rows, labels `A` to `D` in order, each with the
  reader-visible article only. Labels are shuffled with fresh randomness on
  every run.
- `reader/scores.json`: one blank row per label for the reader to fill in.
- `private/audit.json` (directory `0700`, file `0600`): the run `date`, the
  source `sha256`, the two normalised generation `receipts` (raw text, model,
  route, attempt id, usage) and the `key` mapping each label to its prompt,
  policy, finalisation status, warnings, issues, prompt hash and attempt id.

Only `reader/` goes to reviewers. Keep `private/` until scoring is complete,
and keep `--out` outside the repository (or in a gitignored directory) so the
packet is never checked in.

**Reader rubric.** Score each label on its own, without guessing which prompt
produced it:

| Field | How to fill it |
|---|---|
| `clarity` | 1-5: can a non-specialist follow the argument on one read? |
| `specificity` | 1-5: are the claims concrete (numbers, methods, named results) rather than generic? |
| `repetition` | 1-5: 5 means no point is restated needlessly |
| `usefulness` | 1-5: would you send this to a colleague instead of the paper's abstract? |
| `unsupportedClaims` | quote each statement the source does not support |
| `missingCaveats` | each limitation the paper states that the article drops |
| `evidence` | short quotes or section names behind your scores |

**Identical articles.** Strict and advisory finalisation of the same draft
often produce the same text, and two labels may read identically. Score every
label anyway and do not copy scores between them; identical scores for
identical text are expected and are themselves the evidence that the policy
made no difference on this paper. Compare against the private key only after
all four rows are scored.

## First-draft profile (single-stage API batches)

`BATCH_EDITORIAL_PROFILE=first-draft-v1` gives Claude and OpenAI API batches
one reproducible first-draft setup, so their drafts can be compared without
later calls changing them. Unset or empty keeps the default behaviour.

```bash
BATCH_EDITORIAL_PROFILE=first-draft-v1 npm run submit -- --provider claude
BATCH_EDITORIAL_PROFILE=first-draft-v1 OPENAI_USE_LANES=0 npm run submit -- --provider openai
npm run poll -- --provider openai <batch-id>   # no profile variable needed
```

Name the provider with `--provider` on every command, so a `PROVIDER`
default never picks it for you. `OPENAI_USE_LANES=0` (or unset) keeps OpenAI on
the single-stage route; the profile does not apply to lanes.

**Where it applies.** Only at submission of a Claude batch or an OpenAI
API-key single-stage batch. Sync runs, OpenAI lane batches and local Codex
batches (no `OPENAI_API_KEY`) never read the variable and behave exactly as
before. On an eligible submission
any value other than `first-draft-v1` exits with an error before any file
upload or batch is created. `.env` is fill-only, so a value left there applies
to every eligible batch: clear it when you are done.

**What it fixes.** Every request uses the relaxed system prompt (the editorial
brief in place of the headline rules) and a fixed model at high effort:

| Provider | Model | Effort control |
|---|---|---|
| Claude | `claude-opus-5-5` | adaptive thinking, `output_config.effort: high`, `auto` tool choice for structured output |
| OpenAI | `gpt-6.3-astra` | Responses `reasoning.effort: high` |

The configured token caps (`MAX_TOKENS` for Claude, `SYNTHESIS_MAX_TOKENS` for
OpenAI), focus hints and structured output (`STRUCTURED_OUTPUT`) apply as
usual. Thinking and reasoning tokens count against the same cap, so a low cap
can truncate a draft; raise it rather than switching the profile off.
`MODEL_BATCH` and `MODEL_SYNTHESIS` do not change the profile's model.
Both models are priced from offline rows; see **Costs** below.

**Collection.** The batch records `editorialProfile: "first-draft-v1"` with its
models in `state.json`, and `poll` reads only that record: the variable, model
overrides and token settings at poll time make no difference. A batch without
the field is collected with the defaults. A profile batch is saved through the
usual finalisation with these differences:

- cosmetic style findings (dashes, spelling, banned phrases) are recorded as
  warnings, not review issues;
- no repair call is made, so each draft's ledger holds its one batch synthesis
  entry;
- only the PDF's single embedded image is tried for the lead figure; a miss
  drops it with no region crop or vision call.

Number checks, structural validation, the review folder and error handling
are unchanged: an unsupported headline number still goes to review with
`number-not-in-body`, and an article with no sections still fails with
`INVALID_ARTICLE`.

**Costs.** Each draft's synthesis ledger entry keeps the selected model in
`model` and adds `returned_model` (the model id the result reported, or
`null`) and `model_status`. The returned id is compared exactly with the
batch's saved `synthesis_model` (OpenAI) or `model` (Claude): `matched`,
`unknown` (no id returned, or no saved selection) or `mismatch`. Only a
`matched` call on the provider that owns the model (per the registry, or the
offline rows below), on the `batch-api` route, is priced. Otherwise the draft and its usage are kept, a warning is printed
and recorded, and the charge, API equivalent and saving are `null`.

Usage is stored as disjoint counts, each token in one category:

| Field | Responses (`gpt-6.3-astra`) | Messages (`claude-opus-5-5`) |
|---|---|---|
| `in` | `input_tokens` minus `cached_tokens` minus `cache_write_tokens` | `input_tokens` |
| `cacheRead` | `input_tokens_details.cached_tokens` | `cache_read_input_tokens` |
| shorter write | `cacheWrite30m` from `ttl_30m_tokens` | `cacheWrite5m` from `ephemeral_5m_input_tokens` |
| longer write | `cacheWrite12h` from `ttl_12h_tokens` | `cacheWrite1h` from `ephemeral_1h_input_tokens` |

The request's `usage.input_tokens` counts every known input token once
(272,000 for a Responses call reporting 272,000 inclusive input). Absent cache
keys are reported zeros; a usage block that is missing altogether leaves every
count `null` with source `unavailable`. A positive write total without a TTL
split that adds up to it goes to `cacheWriteUnallocated`, with both TTL
fields `null` and source `partial`: no write rate applies, so the money is
unknown. An explicit zero total needs no split.

Offline rates, USD per million tokens, read on 2026-12-16 from the
[OpenAI](https://developers.openai.com/api/docs/pricing/) and
[Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) pricing
pages:

| Model | Route | Input | Output | Cache read | Shorter write | Longer write |
|---|---|---|---|---|---|---|
| `gpt-6.3-astra` | standard | 8 | 40 | 0.40 | 10 (30m) | 20 (12h) |
| `gpt-6.3-astra` | batch | 4 | 20 | 0.20 | 5 (30m) | 10 (12h) |
| `claude-opus-5-5` | standard | 4 | 20 | 0.20 | 5 (5m) | 8 (1h) |
| `claude-opus-5-5` | batch | 2 | 10 | 0.10 | 2.5 (5m) | 4 (1h) |

The batch charge uses the batch rates once; the API equivalent uses the
standard rates; the saving is their difference. `gpt-6.3-astra` rates hold
through 272,000 raw input tokens inclusive (`maxInputTokens`, counted before
the cache split); above that, or when any input count is unknown, the call is
unpriced. A category with no batch rate leaves the charge unknown while the
API equivalent stays known; no cache rate is ever inferred from plain input.
These rows supersede the generated snapshot's and any `MCP_MODEL_REGISTRY`
rows for the same model. A row
for the model in `config/models.json` or `EXPLAINER_MODEL_REGISTRY` replaces
the offline row whole. Any unknown call makes the batch summary's charge
unknown and lists the call id as unpriced.

## How it works

1. **Preprocess**: read local PDFs and the optional URL list.
2. **Submit**: Claude and OpenAI each send one explainer request per paper.
   Set `OPENAI_USE_LANES=1` to opt into OpenAI's four-lane split
   (`methods/results/limitations/implications`); a failed lane fails that paper.
3. **Poll**: check once, wait 3 min (90 s for an OpenAI synthesis batch),
   then check every 30 s until the batch ends. Failed checks back off
   exponentially to an 8 min cap; polling gives up after 12 h, and
   `npm run poll` resumes it (skipped for `--sync`).
4. **Synthesis + save**: in lane mode, OpenAI runs a second synthesis stage
   over the four lane outputs. Every route
   calls `finalizeResult` in `src/finalize.ts`, the shared v2 seam:
   - Canonicalise text and remove unknown keys, then validate the wire output
     against the generated contract. Provider dialects live in
     `contract/generated/` and are loaded by `src/wire-schema.ts`.
   - Repair prose at most twice, retaining the best candidate and the original
     chart data. Invalid or thin charts are removed and recorded in quality.
   - Stamp the version, date, slug, citation and provider provenance in code.
     `persistArtefact` writes valid articles to the output directory and copies
     successful results to the configured Obsidian mirror and website staging.
     Articles needing editorial review go to `output/review/` without copying.
   - Render successful results to standalone HTML when the website integration
     is configured.

The system prompt is `skill.md` (after its YAML frontmatter) sent verbatim with
the two contract markers stripped; the block between them is generated by
`npm run contract:build`.

## Process and architecture diagrams (offline)

`src/render-diagram.ts` renders one sourced process, cycle, binary decision or
directed architecture diagram from a data-only JSON spec, using the locally installed Graphviz `dot`.
It makes no network or provider calls and is not wired into the batch pipeline.

```bash
mkdir -p /tmp/diagram-demo
printf '%s\n' '{ "sourceRef": "Paper A, p. 12", "steps": ["Read & sort", "Store", "Ship"], "cycle": true }' > /tmp/diagram-demo/input.json
node --require ts-node/register src/render-diagram.ts /tmp/diagram-demo/input.json /tmp/diagram-demo
```

An architecture diagram uses the same command with a `components` and
`relationships` spec:

```bash
mkdir -p /tmp/architecture-demo
printf '%s\n' '{ "sourceRef": "Paper A, p. 12", "components": ["UI", "API & cache", "Store"], "relationships": [{ "from": 0, "to": 1, "label": "requests" }, { "from": 1, "to": 2, "label": "writes" }, { "from": 1, "to": 0, "label": "sends \"OK\"" }] }' > /tmp/architecture-demo/input.json
node --require ts-node/register src/render-diagram.ts /tmp/architecture-demo/input.json /tmp/architecture-demo
```

The input is one UTF-8 JSON object in one of two families, never mixed.
A process or decision spec has exactly these keys:

- `sourceRef` (required): plain-text citation, 1–160 characters. It is
  recorded, never fetched.
- `steps`: 2–6 entries, either all strings (a process, with optional boolean
  `cycle` adding a return edge from the last step to the first) or all
  `{ "question", "no" }` objects (a binary decision tree, with a required
  `yes` string for the final outcome and no `cycle`).

An architecture spec has exactly `sourceRef`, `components` and
`relationships`:

- `components`: 2–8 distinct labels, drawn in order as nodes `n0`, `n1`, …
  Distinctness is judged after whitespace is trimmed and collapsed.
- `relationships`: 1–12 objects with exactly `{ "from", "to", "label" }`.
  `from` and `to` are zero-based integer indices into `components` and must
  differ; reciprocal links (`0 → 1` and `1 → 0`) are allowed. Each becomes
  one directed, labelled Graphviz edge with the default arrowhead.

The label is `Generated: Architecture` and the alt text lists the components,
then one `FROM → TO: LABEL.` sentence per relationship in input order, for
example `Components: UI, API & cache, Store. UI → API & cache: requests.`
Quotes and ampersands in labels are kept literally.

Every label is nonblank plain text of at most 80 characters with no angle
brackets or control characters; whitespace is trimmed and collapsed for
display. `sourceRef` follows the same rule with its own 160-character bound.
Any other key, including authored `dot` or `svg`, is refused.

`OUTPUT_DIR` must already exist and hold no earlier diagram output (unrelated
files are fine). On success the command exits 0 and writes:

| File | Content |
|---|---|
| `diagram.json` | The input spec, replayable through the same command |
| `diagram.svg` | Standalone SVG from Graphviz, with no scripts, images or links |
| `metadata.json` | Exactly `sourceRef`, `label` (`Generated: ` plus the caption) and `alt` |
| `diagram.txt` | `label`, `sourceRef` and `alt` on successive lines |

Invalid input, a missing `dot` or a failed render exits nonzero with a
diagnostic on stderr and writes nothing.

**Vendored generator.** `src/vendor/research-diagram.ts` (MIT, licence in
`src/vendor/LICENSE`) originates in Research Sweeper and is mirrored in
Promo Flow. This repo carries a byte-identical copy of the
fixture `tests/fixtures/diagrams/research-diagram.ts`, SHA-256
`e6bd27aa93c4d62b832fd61bda9898ab4fb6dd770e598d06db2c33c93cbde25e`. Do not
edit the vendor copy; update the fixture and the copy together, then check
they still match:

```bash
cmp src/vendor/research-diagram.ts tests/fixtures/diagrams/research-diagram.ts
cmp src/vendor/LICENSE tests/fixtures/diagrams/LICENSE
shasum -a 256 src/vendor/research-diagram.ts
```

### Attaching a diagram to a stored article

`src/attach-diagram.ts` binds one sourced process, cycle or binary decision
spec to one stored v2 article you name explicitly. It runs only when you
invoke it: ordinary `npm run process`, `poll` and export runs never create,
read or change an attachment. It makes no network or provider calls, loads no
`.env`, and touches no state, mirror or website repo.

```bash
node --require ts-node/register src/attach-diagram.ts output/2026-12-16_sample_explainer.json spec.json
```

It takes exactly two local file arguments, the article JSON and the spec JSON,
in that order. Graphviz `dot` must be on `PATH` (see Prerequisites).

**Article.** The file must parse as a stored v2 explainer
(`ExplainerV2` in `contract/explainer-v2.ts`), and its filename stem must
equal `metadata.slug`. The article file itself is only read, never modified.

**Spec grammar.** The same process and decision grammar as the standalone
renderer above, and nothing else:

- a process: exactly `sourceRef`, `steps` (2–6 plain-text labels) and an
  optional boolean `cycle`;
- a binary decision: exactly `sourceRef`, `steps` (2–6 `{ "question", "no" }`
  objects) and a required `yes`, with no `cycle`.

Labels and `sourceRef` follow the renderer's plain-text rules (nonblank, at
most 80 and 160 characters, no angle brackets or control characters).
Architecture specs (`components` / `relationships`) are refused here even
though the standalone renderer accepts them, as are mixed steps, extra or
nested keys and any authored `dot`, `svg` or `html`. No SVG, DOT or HTML is
ever accepted or stored.

**Rendering gate.** The spec is passed through `renderDiagram`
(`src/render-diagram.ts`), which drives the unchanged vendored generator and
Graphviz. Attachment proceeds only if that produces a self-contained SVG with
no scripts, images, styles, links or event handlers. The rendered SVG is then
discarded; only the spec is stored. A missing `dot` or an unsafe render is
refused with a diagnostic naming Graphviz or the active content.

**Output.** Beside the article, the command creates `SLUG/` if it does not
exist and writes one file, `SLUG/diagram.json`:

```json
{
  "version": 1,
  "articleSha256": "<lowercase SHA-256 hex of the raw article file bytes>",
  "spec": { "sourceRef": "Paper A, p. 12", "steps": ["Read & sort", "Store", "Ship"], "cycle": true }
}
```

`spec` is the same JSON value as the validated spec you supplied, citation
included, re-serialised without normalising labels. Other files already in `SLUG/` (a lead figure, for example) are left
alone.

**Source attribution.** `sourceRef` is the human citation for the diagram's
content (for example a page or figure in the paper). It is recorded verbatim
and never fetched, resolved or checked for truth.

**Binding and replay.** `articleSha256` is computed over the raw bytes of the
article file as read, including whitespace, indentation and line endings, not
over a re-serialisation. A consumer must read the article's raw bytes, compare
their SHA-256 with `articleSha256`, and only on a match re-render `spec`
through `renderDiagram`. A mismatch means the article changed after the
diagram was attached; treat the attachment as stale rather than display it.

**Conflicts.** The destination is created exclusively and never overwritten.
The command refuses, without writing, when `SLUG/diagram.json` already exists
in any form (including identical content, a different spec, a corrupt file or
a dangling symlink), or when `SLUG/` is a symlink or not a directory. To
replace an attachment, delete `SLUG/diagram.json` yourself and run the command
again. If a write fails part-way, the command removes the file (and the
`SLUG/` directory) it created. Every refusal exits nonzero with a diagnostic
on stderr.

## Website integration (optional)

Only relevant if you set `WEBSITE_REPO` to a checkout of the consuming
website repo. When set, every saved JSON is copied into that repo's
`explainers-new/` staging dir, and `html-export.ts` spawns its
`scripts/export-explainer-html.mts` to write a self-contained HTML file next to
the JSON (Chart.js from CDN, no Next.js runtime dependency). `output/*.html`
opens directly in a browser for a pixel-accurate preview.

**Shared type contract:** stored articles follow `ExplainerV2` in
`contract/explainer-v2.ts`. Keep the website renderer's equivalent contract in
sync; schema changes must land in both repos.

## Troubleshooting

<details>
<summary><strong>Common symptoms and fixes</strong></summary>

| Symptom | Cause / fix |
|---|---|
| `Website HTML export skipped (WEBSITE_REPO not set)` | Expected when not using the website integration. Not an error. |
| No `lead_figure` in the JSON | The model set `figure_request` to null (nothing is recorded), or extraction failed and the reason is in `metadata.quality.dropped`: no vision auth configured (`FIGURE_VLM_*` / subscription session), poppler not installed, no suitable figure found, or (for URLs) Playwright/Chromium not installed. |
| `✗ <id>: INVALID_JSON: …` or `INVALID_ARTICLE: …` | The model output could not be parsed or validated into an article; the raw text is saved to `<output dir>/<date>_<slug>_error.txt`. |
| `Refusing <provider> sync before any work` | Sync found an API credential or a metered stage pin, or no subscription login. Each listed problem names its fix. Remove the key from the shell, `.env` and `.env.local` (and the Codex auth file), unset the pin, or omit `--sync` for API batch. For Claude, the secure tmux route supplies only the OAuth token. |
| `op-fetch is not installed` | Not fatal: the secure wrapper falls back to `.env`. Only the 1Password route needs `op-fetch`. |

</details>

## Development

```bash
npm run typecheck      # tsc --noEmit
npm run build          # compile to dist/
npm test               # run unit tests
npm run guards:install # arm local publish hooks (one-time, per clone)
```

Contract tests under `tests/contract/` are run one file at a time by the stage that owns them and are not part of `npm test`.

`state.json` is auto-managed; do not hand-edit. Agent guidance lives in
`AGENTS.md`; Claude Code specifics in `CLAUDE.md`. The private-work →
public-mirror branching/publish model is documented in
`docs/PUBLISH-WORKFLOW.md`.

## Security

Credentials are never committed. The `.env`/`.env.local` loader is fill-only;
the 1Password route resolves only the keys a route needs and runs the child
with a sanitised environment; committed `op-refs.sh` holds placeholders while
real refs live in a gitignored `op-refs.local.sh`. Local git hooks
(`scripts/install-guards.sh`) block machine-specific data from being committed.
See `docs/SECURITY.md`.

## License

MIT. See `LICENSE`.
