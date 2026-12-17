# Figure extraction pipeline

How the explainer pipeline turns a source document into a lead figure
stored beside the JSON output. A conservative native-image path handles
unambiguous local PDF images; other layouts use the vision model. The old
caption/gap-finder (`figure-extract.ts`) remains retired.

## V2 sidecar assets

The finalise seam calls the figure hook after repair and resolution of
surviving issues, only when `figure_request` is present. It checkpoints the
result, including image bytes, through the caller's checkpoint store, so a
replay against a durable store restores a lost sidecar without another
extraction call. The production save path passes a fresh in-memory store for
each save, so re-running a save extracts again. The request remains in the
saved article; `reextract` does not read it yet.

`persistArtefact` writes the image before the JSON at
`output/<slug>/<file>`, or `output/review/<slug>/<file>` for review articles.
Successful articles also copy the sidecar beside each JSON in website staging
(`explainers-new/`) and the Obsidian mirror. Review copies are skipped;
staging or mirror failures are reported independently, as for JSON copies.

The filename comes from the printed label and the sniffed image type:
`figure-3.jpg`, `figure-4b.png`, `table-2.jpg`, or `figure.<ext>` when the label
has no number. `lead_figure` records the label, caption, alt text, relative
`asset` path (`<slug>/<file>`), SHA-256 of the image bytes, pixel width and
height when readable, optional page, and provenance (`pdf-embedded` or `vlm-crop`).
SVG dimensions are omitted. The article digest covers JSON bytes only.

A null result, extraction error or unrecognised image bytes leaves out
`lead_figure` and records the reason in `metadata.quality.dropped`, preserving
the item's success or review status. New save paths write no inline image data
or `recreated_figure`. Recreation switches and directives do not run a
recreation pass during saves; W8 will return recreation as a v2 `Chart`.

## Local PDF embedded-image fast path

After wire repair, `output.ts:locateLeadFigure` first tries
`src/figure-locator/pdf-embedded.ts`. It requires one exact caption label and
one complete embedded image immediately above it, with no intervening or
overlapping PDF text. Duplicate captions, panel requests, multiple nearby
images, an image below the caption, distant images and `forceRegionCrop`
(set by an `image_raster: yes` directive) all fall through to the existing
VLM path. Page hints remain advisory; the
caption supplies the actual page. The operator's figure pin and caption/alt
text overrides retain precedence.

Poppler renders the native image bounds directly as JPEG at at least 300 DPI
(up to 600 DPI, following the resolution of the largest embedded image on
that page). This is a
PDF render of the image bounds, rather than extraction of the original image
stream. `pdf-embedded` records that the bounds came from a native embedded
image. The source caption supplies caption and alt text unless overridden.
This path makes no model calls; VLM selection and crop verification remain
unchanged for every layout it declines. The broader locator work remains W8.

## Vision-driven selection

`src/figure-vlm.ts:extractFigureViaVlm` handles the fallback from
`output.ts:locateLeadFigure` and the `reextract` script. Callers pass the explainer's own context (hero
headline, subtitle, section labels, chart titles) into the selection
prompt as context. The operator's `.focus.md` image pin takes precedence over
`figure_request.label`; otherwise that requested label pins the selection.
The prompt asks for the paper's key results figure, the one carrying its
headline finding, and falls back to a conceptual figure (architecture,
pipeline, schematic, visual abstract) only when the paper has no results figure.

### PDF path: two-pass zoom-refine

1. **Pass 1 picks the page.** `pdftoppm` renders width-normalised
   thumbnails (~820px) for pages `1..N`, capped by `FIGURE_VLM_MAX_PAGES`
   (default 24). Each thumbnail is labelled "Page N of M" in the prompt
   content, so the returned page number is unambiguous. The model replies
   with strict JSON: `{ found, page, bbox, source_figure, caption,
   alt_text, confidence }`.
2. **Pass 2 refines the box.** Only the chosen page is re-rendered at
   `FIGURE_VLM_REFINE_PX` wide (default 2200, close to the final crop
   resolution), and the model returns a tight bounding box around the
   figure body, excluding caption and body text. Thumbnails are too
   coarse for trustworthy coordinates; the refined box is what gets
   cropped.
3. **Crop, with pad escalation.** The page is rendered at
   `FIGURE_VLM_DPI` (300) and cropped to the refined bbox plus a pad.
   Verification failures escalate the pad through
   0.5% → 2% → 4.5% (`CROP_PAD_STEPS`; the first step is
   `FIGURE_VLM_PAD`), and as a last resort the crop widens to the full
   page width over the bbox's vertical span. That step exists because a
   rotated y-axis label sits far left of where the model draws the box.
   Only when every step fails does the whole selection retry. The result
   is JPEG-encoded via `sips`.

### URL path: DOM-candidate choose

1. Playwright loads the page (lazy import; Chromium is only loaded for
   URLs) and scrolls through it so lazy-loaded images and client-side
   charts actually paint.
2. Figure-like elements (`figure`, `picture`, `svg`, `canvas`, `img`,
   plus `chart` / `figure` / `graph` class names) are enumerated,
   filtered by minimum rendered size, deduplicated (a tight inner image
   beats the wrapper that also contains the caption), and capped at 12
   candidates.
3. Each candidate is element-screenshotted, downscaled to at most 1568px
   on the long edge, and sent in one vision call labelled "Candidate 1"
   to "Candidate N". The model chooses one by number and supplies the
   figure name, caption, alt text and confidence.
4. The final crop is a fresh full-quality element screenshot of the
   chosen element. It clips to exact DOM bounds, so there is no
   bounding-box regression on this path.

Pages with zero candidates fall back to the previous full-page flow, now
tiled: the page is split into vertical segments short enough to survive
the vision size cap, the model picks a segment and a bbox within it, and
the bbox is mapped back through the segment offset. The crop still snaps
to a real DOM element when one genuinely overlaps the model's box
(minimum IoU 0.1; the tightest overlapping element wins).

### Image size cap

Vision providers silently downscale oversized images (Claude Opus-tier
caps the long edge at ~2576px), so a tall full-page screenshot used to
reach the model only a few hundred px wide, which is why URL bounding
boxes regressed. `runVision` now downscales every outgoing image to at
most 2500px on its long edge (via `sips`; on Linux the image is sent
as-is with a warning).

### Crop verification

Every produced crop gets one cheap vision check: does this image show a
single complete figure with no surrounding body text, sharp enough that
axis labels and legend text are legible? On the PDF path a rejection
first escalates the crop pad (see pad escalation above); only when every
crop of the same bbox fails does the rejection feed its reason into a
retry of the *selection*, and the retry prompt names the failed pick
(page, figure, bbox or candidate number), so "choose a different figure"
is actionable, unless the figure is pinned, in which case a different
figure is not an acceptable answer. For an unpinned pick the check fails
open: a transport or parse error never discards a crop. For a pinned
figure the check is told the expected label ("the crop must be Figure 3
of the source document") and fails closed: a transport error, an
unparseable reply or a rejection all count as a failed check, and only an
explicit pass keeps the crop. The snapshot path verifies a pinned caption
match the same way before using it; an unpinned snapshot asset is still
used without verification. `FIGURE_VLM_VERIFY=0` turns verification off
for every pick, pins included. A crude blank-crop guard
(bytes-per-pixel below 0.006, or either side under 48px) rejects
unpainted-chart screenshots before a verification call is spent.

Selections below `MIN_CONFIDENCE` (0.35) or `found: false` return no
figure: the article has no `lead_figure` and records
`figure_request: no figure located` in `metadata.quality.dropped`.

The extractor can select autonomously when called without a pin; new saves
pin `figure_request.label` by default. A `<paper>.focus.md` sidecar is
**optional**: `image: Figure N` pins a
specific figure, `image_caption:` / `image_alt:` override the
model-supplied text, and `image_page_hint:` biases the selection prompt
towards a page without constraining it.

A PDF URL source is downloaded to a temporary file and follows the PDF path;
HTML URL sources continue through the existing snapshot and live-page paths.

**Pinning means "this figure or nothing."** A retry after a failed crop
may re-crop the pinned figure, but a selection that names a *different*
figure, or names no figure at all, is rejected outright (drift guard, on
the PDF, URL-candidate and full-page paths) and the retry prompt tells
the model only the pinned label is acceptable. The pin's label is only
ever stamped on a pick the selection named as the pin and verification
confirmed. If the pin cannot be
satisfied no figure is attached rather than one silently substituted:
a wrong figure under the right label is worse than no figure. Two
practical consequences:

- On the VLM path, a pinned figure past `FIGURE_VLM_MAX_PAGES` (default 24)
  fails with "no suitable figure" because the model never sees its page.
  Raise the env var (page-hint directives do not extend the render range).
  The embedded-image path searches captions across the whole PDF, so this
  applies only to layouts it declines.
- The page hint and pin work best together: the pin constrains *what*,
  the hint speeds up *where*.

**Captions are written for a glancing reader.** The selection prompt
requires the caption to translate any statistical construct (CCDF /
1 − F(x), tail parameters, log axes, error bands) into plain words:
first what a point on the figure means, then the takeaway. The same rule
lives in the synthesis skill for the explainer's own charts.

## Routing & cost

The vision call is independent of the synthesis provider and is
**subscription-first** by default, because leftover subscription credit
is cheaper than metered API spend.

| Env var | Effect |
|---|---|
| `FIGURE_VLM_PROVIDER` | `claude` \| `openai`. Default: whichever subscription session is present (Claude OAuth first), else any API key. |
| `FIGURE_VLM_ROUTE` | `auto` (default) \| `subscription` \| `api`. `auto` prefers the subscription route and falls back to the API. |
| `FIGURE_VLM_MODEL` | Override the vision model (default: the provider's `visionModel`). A model from the other provider is refused at start-up. |
| `FIGURE_VLM_MAX_PAGES` | Page cap for PDF render (default 24). Raise it when pinning a figure that lives deeper in the PDF; the model cannot pick a page it never saw. |
| `FIGURE_VLM_ATTEMPTS` | Selection attempts before giving up; retries on transport failure, unparseable reply, a blank/uncroppable crop, or a verification rejection (default 2). |
| `FIGURE_VLM_DPI` | PDF crop render DPI, i.e. sharpness (default 300). |
| `FIGURE_VLM_MAX_PX` | Cap on the crop's longest side in px; bounds the sidecar image size (default 2200). |
| `FIGURE_VLM_JPEG_QUALITY` | JPEG quality 1-100; size vs fidelity (default 90). |
| `FIGURE_VLM_REFINE_PX` | Width of the pass-2 single-page render (default 2200). |
| `FIGURE_VLM_PAD` | First step of the pad-escalation ladder (default 0.005; later steps 0.02 and 0.045 are fixed). Keep it tight: verification escalates automatically when labels get shaved, and generous padding only drags in body text. |
| `FIGURE_VLM_VERIFY` | Set `0` to disable the crop verification pass (default on). |
| `FIGURE_VLM_VERIFY_MODEL` | Model for the verification call (default: the selection model). A model from the other provider is refused at start-up. |
| `FIGURE_ARXIV_SOURCE` | Set `0` to disable `arxivSourceFigure` (`src/figure-locator/arxiv-source.ts`), which returns reason `disabled` without fetching. Any other value leaves it on (default on). Only `scripts/figure-arxiv.ts` calls it in this tree. |
| `FIGURE_VERIFY` | Set `1` to make `pickRegion` (`src/figure-locator/picker.ts`) send the chosen candidate for a yes/no verification call; anything but `yes` returns `verify-rejected`. Default off. Separate from `FIGURE_VLM_VERIFY`. |

**Superseded base64 description (removed in W7).** The following describes
legacy output and the pending reextract migration. V2 saves decode the VLM's
data URL into a sidecar; their JSON does not grow with image size.

The crop is rendered at `FIGURE_VLM_DPI`, capped
to `FIGURE_VLM_MAX_PX` on its longest side, then JPEG-encoded at
`FIGURE_VLM_JPEG_QUALITY`. Because the result is inlined as a base64
`data:` URL inside the explainer JSON, a larger or sharper image inflates
the JSON to roughly 4/3 of its byte size. The 2200px/q90 defaults land
most figures at roughly 300-600 KB (about triple the old 1600px/q85
weight, in exchange for axis labels that stay legible). Lower `MAX_PX` /
`DPI` if JSON weight matters more than sharpness.

Routes by provider/auth (`src/vision.ts`):

- **Claude subscription**: Agent SDK single-turn over
  `CLAUDE_CODE_OAUTH_TOKEN`, image content blocks. Billed to the Max plan.
- **Claude API**: Anthropic Messages with base64 image blocks
  (`ANTHROPIC_API_KEY`).
- **OpenAI subscription**: `codex exec --image <file>` over ChatGPT auth
  (`~/.codex/auth.json`). Per-image labels become an ordered manifest
  appended to the prompt, since codex cannot interleave text and images.
- **OpenAI API**: Responses API with `input_image` (`OPENAI_API_KEY`).

## Figure-data recreation (experimental)

This section describes the legacy tooling. The v2 save path does not run
recreation, regardless of `FIGURE_RECREATE` or `.focus.md` directives, and
nothing reads `FIGURE_RECREATE` any more. The directives below are still
parsed and stripped from the focus text but change nothing, including the
figure pick: only `image:` pins a figure. `FIGURE_DATA_MODEL` is still
checked at start-up, so a model from the other provider still stops a run.
Only `scripts/smoke-figure-data.ts` still calls the recreation code.

`FIGURE_RECREATE=1` (or a per-paper `recreate:` directive) adds a
post-clip pass that tries to recover the **data** behind the picked
figure so the website can render it natively with Apache ECharts instead
of showing a bitmap. The result lands in `recreated_figure` beside the
normal `image` block; the clip always remains the fallback, and current
renderers simply ignore the new field until the website grows an ECharts
renderer.

Recovery follows a strict provenance ladder, and the deciding gate is
deterministic code, not the model:

| Tier | Source | Accepted when |
|---|---|---|
| `supplied` | `data:` CSV/JSON sidecar next to the paper | always (no vision call) |
| `paper_exact` | numbers printed in the paper (results table, value labels, stated in text) | every series cites its location |
| `figure_estimated` | values read off the axes | only simple bar/scatter figures, at most `FIGURE_DATA_MAX_ESTIMATED_POINTS` (12) points, and never for line or stacked shapes |
| (none) | dense lines, log axes, error bands, unreadable values | pass returns nothing; the clip stands |

The extraction call sees the full-resolution crop plus the surrounding
paper pages (exact numbers usually live in a nearby table), must attach a
provenance claim and source citation to every series, and is told
outright that "not recoverable" is a good answer. Accepted extractions
are re-plotted headlessly (ECharts SSR to SVG, screenshotted via
Chromium) and one further vision call compares the re-plot against the
original crop; a mismatch also falls back to the clip. Estimated data
gets an approximation notice appended to its caption.

Sidecar directives (same `.focus.md` / `urls.txt` mechanism as `image:`):

| Directive | Effect |
|---|---|
| `recreate: Figure 3` | Enable recreation and pin both the figure pick and the recreation target. |
| `recreate: yes` / `recreate: no` | Enable for this paper, or opt out of a global `FIGURE_RECREATE=1`. |
| `recreate_x:` / `recreate_y:` | Free-text axis guidance passed to the extraction prompt. |
| `data: <file>.csv\|.json` | Supply the values yourself (tier `supplied`); CSV header row is `x-label,series…` and blank cells become gaps (`null`), JSON matches the neutral shape in `src/types/explainer-json.ts`. |

Env knobs: `FIGURE_RECREATE` (global switch), `FIGURE_DATA_MODEL`
(default: the vision model; a model from the other provider is refused at start-up), `FIGURE_DATA_MAX_TOKENS` (2500),
`FIGURE_DATA_MAX_ESTIMATED_POINTS` (12), `FIGURE_RECREATE_VERIFY=0` to
skip the render-and-compare pass.

Offline check with no vision call or batch:
`npx ts-node scripts/smoke-figure-data.ts` exercises the supplied-data
path, the ECharts mapper, and the SSR render.

One interaction to know about: figure selection prefers the key results
figure, but if the paper has none it falls back to a conceptual figure.
With recreation enabled and no pinned target, the picked figure may then
be a diagram with no data to recover, which correctly falls back to the
clip. Pin the figure with `recreate: Figure N` when you want specific data.

## Chart evidence sweep (report-only)

`scripts/chart-gate-sweep.ts` reports whether the charts in saved v2
articles can be traced to their source PDFs. It changes nothing: it never
edits, re-saves or drops a chart, writes no state, fetches no URL and does
not gate any save. Its findings are evidence for a later decision, not an
enforcement step.

```sh
TS_NODE_TRANSPILE_ONLY=1 npx ts-node scripts/chart-gate-sweep.ts \
  --articles <dir of *_explainer.json> --pdf-dir <dir of source PDFs>
```

Both flags are required; there is no default directory. The sweep reads
the `*_explainer.json` files directly inside `--articles` (no recursion,
other files ignored) and validates each as a stored v2 article. One
malformed or symlinked article refuses the whole run with exit 1 and no
JSON on stdout; bad arguments exit 2. A chart's PDF is
`metadata.source.ref` only when the source is `pdf`, the ref is a bare
basename ending `.pdf`, and it resolves (after symlinks) to a regular file
inside `--pdf-dir`. Page text comes from `pdftotext` through
`src/page-text.ts`; nothing else is read.

Stdout is one JSON array, ordered by article file name and then chart
index, with one row per chart: `file` (basename), `index`, `verdict`,
`hits` (structural rule ids) and `series` (the per-series `matchSeries`
results, in series order). No absolute path or paper text is printed.
Articles with no charts give no rows. Findings exit 0.

| Verdict | Meaning |
|---|---|
| `rejected` | `rejectRules` found a structural hit; the series are not compared (`series` is empty). |
| `matched` | Every series matched on a page with a usable text layer. |
| `mismatch` | At least one series failed against a usable text layer. |
| `unavailable` | No usable evidence: no source, a URL source, an unsafe or missing PDF, an absent or unusable text layer, or a series kind the matcher cannot check (`supplied`, `legacy`). |

A mismatch on one series outranks a series without evidence, so such a
chart is `mismatch`. A series that passes only on a page whose text layer
is unusable leaves the chart `unavailable`, so a weak source never
appears to support a chart.

Limitations:

- `matched` means the numbers are printed where the series cites them,
  not that the chart is a faithful or useful reading of the paper.
- A series that passes at tier B (`series[i].tier === "B"`) only found its
  values somewhere in the table region, not on their labelled rows or
  column. Review those by hand; tier B can still accept a relabelling the
  exchanged-row check does not catch.
- `mismatch` can be a matcher false negative (unusual table layout, a
  value printed in another form) as well as a wrong chart.
- `unavailable` says nothing either way about the chart.

The sweep examines every saved chart regardless of size, so it reports
charts below the production minimum. It neither applies nor changes
`MIN_CHART_POINTS`: saves still drop any chart with fewer than six points
(`dropThinCharts` in `src/output.ts`), and the historical tier B rule
(three or more values, each with three or more significant digits) is
unchanged.

## Offline draft replay (report-only)

`scripts/offline-replay.ts` rehearses a directory of stored v2 drafts
against their local PDFs in one read-only pass. It combines the chart
evidence sweep, the local figure capture and the unsupported-quantity
lint, and reports every draft, including drafts with no charts.

```sh
node -r ts-node/register scripts/offline-replay.ts \
  --articles <dir of *_explainer.json> --pdf-dir <dir of source PDFs>
```

Arguments, article discovery and validation are the sweep's: both flags
are required, environment defaults (`EXPLAINER_OUTPUT_DIR`,
`EXPLAINER_INPUT_DIR`) are never used, only flat `*_explainer.json` files
are read, and the PDF must pass the sweep's bare-basename, inside
`--pdf-dir` rule. Bad arguments exit 2, a malformed or symlinked article
exits 1, and both leave stdout empty. Findings exit 0.

Stdout is one JSON array ordered by article file name, with one object
per draft holding exactly these keys:

| Key | Contents |
|---|---|
| `file` | Article basename. |
| `charts` | The draft's complete sweep rows, unchanged and in chart order (`[]` for a chartless draft). |
| `figure` | `{status: "available", label, page, sha256}` when `captureLocalFigure` finds the requested figure in the safe source PDF; `sha256` is the lowercase hex digest of the captured bytes. Otherwise only `{status: "unavailable"}`. |
| `blockers` | The current `number-not-in-body` issues from `lintStyle`, in lint order, each with `check`, `path` and `message`. |

The output holds no absolute path, paper text or image bytes, and two runs
over the same inputs print the same report.

Limitations:

- Nothing is saved: no article, sidecar, state, staging or mirror write.
  The only disk use is the capture tools' self-cleaning temporary scratch.
- Capture is the deterministic local path only (single embedded image,
  then a bounded vector region). There is no vision fallback, so
  `unavailable` can mean a figure a full save would still find. A source
  that is missing, a URL or unsafe is not captured at all.
- The figure entry reflects a fresh capture, not the draft's stored
  `lead_figure` or `quality` metadata, which may be stale.
- `blockers` covers only unsupported headline and pill quantities.
  Dashes, spelling and banned wording are not reported, and an empty list
  does not mean the draft passes every save check.
- The sweep's chart limitations above apply unchanged.

## Visual review sheet (advisory-only)

`scripts/visual-review.ts` lets an editor compare one stored v2 draft's
lead-image request with the real pages of its source PDF, then decide by
hand whether to keep any lead image. It prints one static HTML page to
stdout. Redirect it to a fresh local file and open that file yourself:

```sh
node -r ts-node/register scripts/visual-review.ts \
  --article <draft_explainer.json> --pdf <source.pdf> > /tmp/visual-review.html
```

Both flags are required, and environment defaults are never used. The
PDF given by `--pdf` is always the one used, even when the draft's
`metadata.source` names another. The article must pass `ExplainerV2`
validation. Bad arguments exit 2, and an unreadable or invalid article or
a PDF that Poppler cannot read exits 1. Both leave stdout empty. Use a new
output file rather than overwriting a draft or anything you want to keep.

Requires Poppler (`pdftotext` for the caption index, `pdftoppm` for
previews; see Dependencies).

The sheet shows:

- the draft's hero headline;
- the requested figure label and the draft's `why`, or "Requested figure:
  none";
- "Generated charts: N" with each chart title, as competing visuals;
- every `Figure` caption from `buildCaptionIndex`, each in its own block
  with its full caption text, its page number and a full-page 900 px PNG
  preview of that page from `renderPdfPage`, embedded as a base64 data
  URL. The figure that the draft requests is marked;
- one "Keep ..." option per figure, plus "Keep none".

Interpretation is advisory-only. The sheet saves no choice and never picks
a figure automatically. It also writes no article, sidecar, state, staging
or mirror. The previews are whole pages, not crops, so check that the
captioned figure is the visual you mean. The only disk use is a
self-cleaning temporary directory for the page renders. The page is
self-contained: no scripts, forms, links or external resources, all draft
and caption text is HTML-escaped, and it holds no local paths. It calls no
model and does not use the network.

## Dependencies

- **poppler** (`pdftoppm`, `pdfinfo`, plus `pdftotext`, `pdfimages` and
  `pdftohtml` for the embedded-image path): PDF render and layout.
  `brew install poppler`.
- **`sips`**: macOS-only JPEG re-encode/downscale, also used for the
  vision size cap. On Linux the JPEG step falls back to raw PNG and
  oversized images are sent uncapped with a warning.
- **Playwright + Chromium**: URL figures and the recreation pass's
  render-and-compare screenshot.
  `npm i && npx playwright install chromium`. The PDF clip path needs neither.
- **echarts**: SSR re-plot for the recreation verify pass (pure npm dep).

## Manual re-extraction

`npm run reextract -- <json> <pdf-or-url> [figure-label] [--caption "..."] [--alt "..."] [--page N]`
patches the `image` block on an existing explainer without a new
synthesis run, using the same vision path and routing knobs. `--page N`
is a soft page hint; the figure label pins a specific figure. It is still a
v1 tool: it writes an inline base64 `image` block, skips the embedded-image
path, and does not touch `lead_figure` or its sidecar. On a v2 article the
added `image` key fails strict `ExplainerV2` validation.

## Deferred work

- **Text-layer page targeting for pins.** A pinned figure past
  `FIGURE_VLM_MAX_PAGES` currently needs the env var raised by hand; the
  PDF text layer could locate "Figure N" and extend the render range to
  its page automatically.
- **Fail-open on verification transport errors (unpinned picks).** When
  the verification *call* itself errors (e.g. codex quota exhaustion) on
  an unpinned pick, the unverified crop is kept; a pinned figure is
  dropped instead. Deliberate for transient blips, but a long outage ships
  unchecked crops; consider distinguishing "model said no" from "no
  answer" with a retry.
- **Candidate shortlist for PDFs.** A cheap first pass could narrow large
  PDFs to a few candidate pages before the full selection call, to cut
  tokens on the subscription route.
- **SVG crops.** `pdftocairo -svg` would keep vector figures sharp at any
  zoom and smaller than JPEG; deferred since raster crops are adequate.
