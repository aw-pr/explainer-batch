# Explainer Batch

**Turn a research paper into a plain-English explainer.** Drop in PDFs or paper links and get back, for each one, an article a non-specialist can follow: a headline finding, the key numbers, the argument in sections, tables, and the paper's own lead figure. It runs at half price through the Claude or OpenAI batch APIs, or on a subscription you already pay for.

![Node](https://img.shields.io/badge/node-22%2B-blue) ![License](https://img.shields.io/badge/license-MIT-green)

[Why use it](#why-use-it) · [Quick start](#quick-start) · [What you get](#what-you-get) · [How it works](#how-it-works) · [Documentation](#documentation)

![An explainer of a 2025 paper reviewing 25 years of Met Office global temperature forecasts. A headline says the forecasts were strikingly accurate but the 2023 heat spike slipped past everyone. Four tiles give the key numbers. Beside them, a section explains the 2023 miss and the 2024 record, with a table of observed and forecast temperatures by year.](docs/images/example-explainer.png)

*A real explainer made with this tool in July 2026, from [Folland et al. (2025)](https://doi.org/10.1029/2025GL117308) in Geophysical Research Letters. The full explainer also carries the paper's lead figure, found and cropped by the tool. [Read the whole explainer](https://anthonywest.co.uk/explainer-html/climate/2026-07-08_folland_25-annual-gsta-forecasts_explainer.html). The page design comes from a separate website renderer; see [What you get](#what-you-get).*

## Why use it

A chat summary of a paper is quick, but you cannot publish it, compare it with the next one, or trust its numbers without rereading the source. Explainer Batch is built for a shelf of papers, not one.

- **A fixed shape.** Every explainer has the same parts, checked against a schema, so a hundred papers read as one series and feed any renderer.
- **Figures from the source, never generated.** The tool finds the paper's most useful figure and crops it from the document. It does not draw or invent images.
- **Checks before it saves.** Prose is repaired at most twice, thin or invalid charts are dropped, and an article that still has problems, such as a headline number the body does not support, goes to a review folder and not to your output.
- **Half price, or no bill.** Batch runs take about an hour and cost half the usual rate. Sync runs use a Claude or ChatGPT subscription and refuse to start if an API key could be charged.
- **Steer one paper at a time.** A short note beside a PDF sets the emphasis or pins the lead figure without touching the main prompt.

It is a focused pipeline for one kind of article. It is not a general PDF summariser or a chat tool.

## Quick start

You need Node 22 or newer, one provider credential and Poppler (`brew install poppler` or `apt-get install poppler-utils`).

```bash
npm install
cp .env.example .env        # set ANTHROPIC_API_KEY or OPENAI_API_KEY
npm run smoke               # offline check, no API calls

cp ~/Downloads/my-paper.pdf input/
echo "https://arxiv.org/pdf/2411.13768" >> input/urls.txt

npm run process -- --provider claude          # batch: half price, about an hour
npm run process -- --provider openai --sync   # or now, on a ChatGPT subscription
```

Articles land in `output/`. Sync runs never use an API key: OpenAI sync uses your Codex ChatGPT login and Claude sync uses a Claude subscription token. [Configuration](docs/CONFIGURATION.md#auth-routes) explains both.

## What you get

| File | What it holds |
|---|---|
| `output/<slug>.json` | The explainer: headline, key numbers, sections, tables, charts, takeaway and reference |
| `output/<slug>/figure-N.png` | The paper's lead figure. Its caption, alt text and origin are recorded in the JSON |
| `output/review/` | Articles that still had issues after repair |
| `output/<slug>.html` | A finished page, when a website renderer is connected |

The tool's product is the JSON and the figure. The page in the picture above was drawn by the author's website, which reads that JSON. Connecting a renderer is optional and described in [How the pipeline works](docs/PIPELINE.md#website-integration-optional). An older sample page is in [`example-files/`](example-files/).

## How it works

![How explainer-batch works: local PDFs and paper URLs are preprocessed, then sent either as a provider batch at half price or as one synchronous run. The model output is canonicalised, validated with bounded prose repair, stripped of invalid or thin charts and stamped with provenance. A valid article is written as JSON with its lead figure, and optionally rendered as website HTML. An article that still has issues goes to a review folder.](docs/images/architecture.svg)

One request per paper reads the whole document. The reply is validated against the article contract in `contract/explainer-v2.ts`, repaired if needed, and stamped with its model, route and date. The lead figure comes from the PDF's own embedded image when the match is clear, and otherwise from a vision model that picks and crops it from the rendered page ([figure extraction](docs/FIGURE-EXTRACTION.md)).

The system prompt is `skill.md`, sent as written with its two contract markers stripped; the schema block between them is generated by `npm run contract:build`.

Defaults you may want to change:

| Setting | Default |
|---|---|
| Claude models | `claude-opus-4-8` to write, `claude-sonnet-5-5` to repair |
| OpenAI models | `gpt-5.6-terra` to write, `gpt-5.6-luna` for lanes and repair |
| `OPENAI_USE_LANES` | Off. Set to `1` to split each paper into four lanes |
| `PDF_CACHE_DIR` | `<input dir>/_cache/pdf/`, where PDF links are downloaded |
| `EXPLAINER_OUTPUT_DIR` | `<repo>/output` |

The vision path for figures uses `sips`, so it is macOS-first. Figures from web pages also need Playwright with Chromium.

## Documentation

| You want to | Start here |
|---|---|
| See every command, steer a paper or retry failures | [Usage](docs/USAGE.md) |
| Set models, keys and auth routes | [Configuration](docs/CONFIGURATION.md) |
| Understand the pipeline and connect a website | [How the pipeline works](docs/PIPELINE.md) |
| Know how figures are chosen | [Figure extraction](docs/FIGURE-EXTRACTION.md) |
| Compare prompts or first drafts | [Editorial tools](docs/EDITORIAL-TOOLS.md) |
| Draw a diagram or attach one with `src/attach-diagram.ts` | [Diagrams](docs/DIAGRAMS.md) |
| Review how keys are handled | [Security](docs/SECURITY.md) |

## Development

```bash
npm run typecheck
npm test                 # offline unit tests
npm run guards:install   # arm the local publish hooks, once per clone
```

`state.json` is managed by the tool; do not edit it by hand. Agent guidance is in `AGENTS.md`. Contract tests under `tests/contract/` belong to the stage that wrote them and are not part of `npm test`.

## Security

Credentials are never committed. Keys come from a local, gitignored `.env`, or from 1Password at run time if you configure it. See [Security](docs/SECURITY.md).

## Licence

MIT. See [LICENSE](LICENSE).
