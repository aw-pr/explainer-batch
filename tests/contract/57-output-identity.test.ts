// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/57-output-identity.md
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-57-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const out = path.join(root, 'output');
const review = path.join(out, 'review');
const mirror = path.join(root, 'mirror');
const site = path.join(root, 'site');
const staging = path.join(site, 'explainers-new');
const destinations = [out, staging, mirror];
Object.assign(process.env, {
  HOME: root, EXPLAINER_OUTPUT_DIR: out, EXPLAINER_OBSIDIAN_DIR: mirror, WEBSITE_REPO: site,
});
globalThis.fetch = async () => { throw new Error('offline only'); };
const { persistArtefact } = require('../../src/output');
const { ExplainerV2 } = require('../../contract/explainer-v2');
const slug = '2026-04-16_alenezi_agentic-ai-architecture_explainer';
const json = slug + '.json';
const asset = slug + '/figure-1.jpg';
const prefix = 'research-'.repeat(12);
const url = { kind: 'url', ref: 'https://example.org/' + prefix + 'a' };
const other = { ...url, ref: 'https://example.org/' + prefix + 'b' };
const pdf = { kind: 'pdf', ref: prefix + 'a.pdf' };
const written = { output: 'written', staging: 'written', mirror: 'written' };

beforeEach(() => {
  for (const dir of destinations) fs.rmSync(dir, { recursive: true, force: true });
});

function fixture(source: typeof url | null, version = 'first', figure = true) {
  const doc = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/alenezi-agentic-ai-architecture.stored.json', 'utf8'));
  if (source) {
    doc.metadata.source = source;
    delete doc.metadata.migrated_from;
  }
  doc.metadata.model = version;
  const bytes = Buffer.from('figure-' + version);
  if (figure) doc.lead_figure.sha256 = createHash('sha256').update(bytes).digest('hex');
  else delete doc.lead_figure;
  const article = ExplainerV2.parse(doc);
  assert.equal(article.metadata.slug, slug);
  if (figure) assert.equal(article.lead_figure.asset, asset);
  return { article, figureBytes: figure ? bytes : undefined };
}
type Sample = ReturnType<typeof fixture>;
function save(sample: Sample, kind = 'success', itemKey = 'same-key') {
  return persistArtefact(structuredClone(sample.article), {
    itemKey, kind, figureBytes: sample.figureBytes && Buffer.from(sample.figureBytes),
  });
}
function check(dir: string, sample: Sample) {
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, json), 'utf8')), sample.article);
  if (sample.figureBytes) assert.deepEqual(fs.readFileSync(path.join(dir, asset)), sample.figureBytes);
}
function snapshot() {
  return fs.readdirSync(root, { recursive: true }).sort().flatMap(name => {
    const file = path.join(root, String(name));
    return fs.statSync(file).isFile() ? [[name, fs.readFileSync(file, 'hex')]] : [];
  });
}
async function refuse(next: Sample, kind = 'success') {
  const before = snapshot();
  assert.ok(before.length);
  const [result] = await Promise.allSettled([save(next, kind)]);
  assert.equal(result.status, 'rejected', '57: conflicting primary save resolved');
  assert.match(String(result.reason), /collision|conflict/i);
  assert.ok(String(result.reason).includes(slug));
  assert.deepEqual(snapshot(), before, '57: refusal changed files');
}

for (const [name, owner, challenger, figure] of [
  ['full URL', url, other, true],
  ['full PDF basename without figures', pdf, { ...pdf, ref: prefix + 'b.pdf' }, false],
  ['source kind', pdf, { ...pdf, kind: 'url' }, true],
  ['missing incumbent source', null, url, true],
  ['missing incoming source', url, null, true],
  ['changed anonymous article', null, null, true],
] as const) {
  test('57: protect ' + name, async () => {
    const first = fixture(owner, 'first', figure);
    assert.deepEqual((await save(first)).destinations, written);
    destinations.forEach(dir => check(dir, first));
    await refuse(fixture(challenger, 'second', figure));
  });
}

for (const state of ['malformed', 'invalid', 'wrong slug']) {
  test('57: reject existing JSON with ' + state + ' content', async () => {
    const { article } = fixture(url);
    if (state === 'invalid') delete article.hero;
    if (state === 'wrong slug') article.metadata.slug = '2026-04-16_other_explainer';
    fs.mkdirSync(out);
    fs.writeFileSync(path.join(out, json), state === 'malformed' ? '{' : JSON.stringify(article));
    await refuse(fixture(url, 'second'));
  });
}

test('57: identical figure bytes cannot authorise another source', async () => {
  await save(fixture(url));
  await refuse(fixture(other));
});

test('57: unclaimed figure blocks replacement', async () => {
  const first = fixture(url);
  fs.mkdirSync(path.join(out, slug), { recursive: true });
  fs.writeFileSync(path.join(out, asset), first.figureBytes!);
  await refuse(fixture(other, 'second'));
});

test('57: identical orphan bytes permit retry', async () => {
  const first = fixture(url);
  fs.mkdirSync(path.join(out, slug), { recursive: true });
  fs.writeFileSync(path.join(out, asset), first.figureBytes!);
  assert.deepEqual((await save(first)).destinations, written);
  destinations.forEach(dir => check(dir, first));
});

test('57: same source cannot claim an unrelated sidecar', async () => {
  await save(fixture(url, 'first', false));
  fs.mkdirSync(path.join(out, slug), { recursive: true });
  fs.writeFileSync(path.join(out, asset), 'unrelated');
  await refuse(fixture(url, 'second'));
});

for (const source of [url, pdf, null]) {
  test('57: replay and restore ' + (source?.kind ?? 'anonymous'), async () => {
    const first = fixture(source);
    assert.equal((await save(first)).jsonPath, path.join(out, json));
    for (const dir of destinations) fs.unlinkSync(path.join(dir, asset));
    assert.deepEqual((await save(first, 'success', 'retry')).destinations, written);
    destinations.forEach(dir => check(dir, first));
    if (source) {
      const next = fixture(source, 'updated');
      assert.deepEqual((await save(next, 'success', 'another-key')).destinations, written);
      destinations.forEach(dir => check(dir, next));
    }
  });
}

test('57: review has its own owner and skips both copies', async () => {
  const first = fixture(url);
  await save(first);
  for (const version of ['initial', 'updated']) {
    const draft = fixture(other, version);
    const saved = await save(draft, 'review');
    assert.equal(saved.jsonPath, path.join(review, json));
    assert.deepEqual(saved.destinations, { output: 'written', staging: 'skipped', mirror: 'skipped' });
    check(review, draft);
    destinations.forEach(dir => check(dir, first));
  }
  await refuse(first, 'review');
});

for (const [name, blocked, healthy] of [['staging', staging, mirror], ['mirror', mirror, staging]]) {
  for (const orphan of [false, true]) {
    test('57: isolate ' + name + (orphan ? ' orphan' : ' foreign owner'), async () => {
      const first = fixture(url);
      await save(first);
      check(blocked, first);
      for (const dir of [out, healthy]) fs.rmSync(dir, { recursive: true });
      if (orphan) fs.unlinkSync(path.join(blocked, json));
      const before = snapshot();
      const next = fixture(other, 'second');
      const saved = await save(next);
      check(out, next);
      check(healthy, next);
      assert.deepEqual(saved.destinations, { ...written, [name]: 'failed' });
      assert.deepEqual(snapshot().filter(([file]) => file.startsWith(path.relative(root, blocked) + path.sep)), before);
    });
  }
}
// AUTOMETTA-CONTRACT-END
