# Configuration

Environment variables, model defaults, auth routes and the headless route.

All variables are optional except a provider credential. Set them in `.env`,
`.env.local`, or the shell.

## Environment variables

| Variable | Purpose | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude batch / API; refused by Claude sync | unset |
| `OPENAI_API_KEY` | OpenAI batch / API; refused by OpenAI sync | unset |
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude Max/Pro sync route | unset |
| `CODEX_HOME` | Codex auth directory for OpenAI sync | `~/.codex` |
| `PROVIDER` | Default provider when no `--provider` flag | `claude` |
| `OPENAI_USE_LANES` | OpenAI lane mode: `1`, `true` or `yes` (case-insensitive) splits each paper into four lanes; a failed lane fails that paper | unset: one call per paper with the full document |
| `BATCH_EDITORIAL_PROFILE` | `first-draft-v1` submits a single-stage API batch under the fixed first-draft profile (see [First-draft profile](EDITORIAL-TOOLS.md#first-draft-profile-single-stage-api-batches)); any other non-empty value stops that submission before upload | unset or empty: default prompt, models and finalisation |
| `MODEL_BATCH` `MODEL_LANE` `MODEL_SYNTHESIS` `MODEL_REPAIR` | Per-stage model overrides | see below |
| `MAX_TOKENS` `LANE_MAX_TOKENS` `SYNTHESIS_MAX_TOKENS` `REPAIR_MAX_TOKENS` | Per-stage token caps | see below |
| `EXPLAINER_INPUT_DIR` | Where source PDFs / `urls.txt` / focus sidecars are read | `<repo>/input` |
| `PDF_CACHE_DIR` | Local cache for PDF URLs downloaded at preprocess time | `<input dir>/_cache/pdf/` |
| `EXPLAINER_OUTPUT_DIR` | Where JSON is written | `<repo>/output` |
| `EXPLAINER_OBSIDIAN_DIR` | Extra always-on mirror for each saved JSON (independent of the output dir and website staging) | `~/obsidian/explainers` (set empty to disable) |
| `WEBSITE_REPO` | Consuming website repo; enables staging + website HTML | unset (skipped) |
| `EXPLAINER_JOBS_DIR` | Shared batch-dashboard jobs dir (best-effort) | `<repo>/jobs` |

## Model defaults

Claude: batch/lane/synthesis `claude-opus-4-8`, repair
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

## Auth routes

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
below and [`SECURITY.md`](SECURITY.md).

## Headless / 1Password route (optional)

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

## `.env` loading

`.env` is loaded **fill-only** (`src/env.ts`): a value there is used only if the
variable is not already set, so it never overrides a real shell export or a
1Password-injected key.

Generated JSON lands in `output/` (or `EXPLAINER_OUTPUT_DIR`). **No website
repo is required**: staging and website-HTML export are skipped unless
`WEBSITE_REPO` is set.
