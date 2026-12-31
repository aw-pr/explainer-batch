# Usage

Commands, inputs, retries and troubleshooting. The [README](../README.md) covers the first run.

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
| `npm run trial -- --provider openai\|claude --model <id> --source <txt> --max-tokens <n> --out <new-dir> [--execute]` | Preview, or with `--execute` run, a private two-call editorial trial with a separate blind reader packet (see [Editorial trial](EDITORIAL-TOOLS.md#editorial-trial-text-only)) |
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

### Per-paper directives (`<paper>.focus.md`)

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

## Troubleshooting


| Symptom | Cause / fix |
|---|---|
| `Website HTML export skipped (WEBSITE_REPO not set)` | Expected when not using the website integration. Not an error. |
| No `lead_figure` in the JSON | The model set `figure_request` to null (nothing is recorded), or extraction failed and the reason is in `metadata.quality.dropped`: no vision auth configured (`FIGURE_VLM_*` / subscription session), poppler not installed, no suitable figure found, or (for URLs) Playwright/Chromium not installed. |
| `✗ <id>: INVALID_JSON: …` or `INVALID_ARTICLE: …` | The model output could not be parsed or validated into an article; the raw text is saved to `<output dir>/<date>_<slug>_error.txt`. |
| `Refusing <provider> sync before any work` | Sync found an API credential or a metered stage pin, or no subscription login. Each listed problem names its fix. Remove the key from the shell, `.env` and `.env.local` (and the Codex auth file), unset the pin, or omit `--sync` for API batch. For Claude, the secure tmux route supplies only the OAuth token. |
| `op-fetch is not installed` | Not fatal: the secure wrapper falls back to `.env`. Only the 1Password route needs `op-fetch`. |
