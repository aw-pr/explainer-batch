# Diagrams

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
in that order. Graphviz `dot` must be on `PATH` (see the README prerequisites).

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
