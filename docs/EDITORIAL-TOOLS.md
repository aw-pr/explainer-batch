# Editorial tools

Two tools for comparing prompts and drafts. Neither is part of an ordinary run.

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
