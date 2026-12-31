// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/68-v2-reextract.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ExplainerV2 } from '../../contract/explainer-v2';

const slug = '2026-12-15_smith_governed-agents_explainer';
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000020000000108020000007b40e8dd' +
  '0000000d49444154789c63f8cfc000440008fe01ffc69e79f70000000049454e44ae426082', 'hex');
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const asset = (n: string) => slug + '/figure-' + n + '.png';
const harness = `
  require('./src/env').loadDotEnv = () => {};
  const forbidden = () => { console.error('68: forbidden vision or network'); process.exit(86); };
  global.fetch = forbidden;
  require('./src/figure-vlm').extractFigureViaVlm = forbidden;
  require('./src/figure-locator/pdf-embedded').locateEmbeddedFigure = request => {
    console.log('CAPTURE ' + JSON.stringify(request));
    if (!['1','2'].includes(request.label?.number)) return null;
    return { ok: true, label: request.label, captionText: 'Fresh local caption.', page: 7,
      provenance: 'pdf-embedded', bytes: Buffer.from(process.env.PNG, 'hex'),
      ext: 'png', width: 2, height: 1, notes: [], calls: { picker: 0, verify: 0 } };
  };
  require(process.argv[1]);
`;

for (const name of ['refresh', 'pin', 'first', 'foreign', 'miss', 'bad pin', 'no target', 'wrong PDF',
  'missing PDF', 'URL', 'migrated', 'invalid v2', 'wrong filename']) {
  test('68: ' + name, t => {
    const root = fs.mkdtempSync(path.resolve('.offline68-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const file = (s: string) => path.join(root, s);
    const json = file('chosen/' + (name === 'wrong filename' ? 'other' : slug) + '.json');
    const pdf = file('source files/paper.pdf');
    fs.mkdirSync(path.dirname(pdf));
    fs.mkdirSync(file('chosen/' + slug), { recursive: true });
    if (name !== 'missing PDF') fs.writeFileSync(pdf, '%PDF-1.4\n%%EOF');
    fs.writeFileSync(file('chosen/other.json'), 'untouched');
    const wire = JSON.parse(fs.readFileSync('tests/unit/fixtures/v2/governed-agents.model-output.json', 'utf8'));
    const old = Buffer.from('prior bytes');
    const article: any = JSON.parse(JSON.stringify({
      ...wire, citation: undefined, version: 2,
      references: [{ ...wire.citation, origin: 'model' }],
      metadata: { date_created: '2026-12-15', slug, model: 'fixture', provider: 'openai', route: 'sync',
        contract_revision: 1, quality: { issues: [], dropped: ['prior note'] },
        source: { kind: 'pdf', ref: name === 'wrong PDF' ? 'other.pdf' : 'paper.pdf' } },
      figure_request: { label: 'Figure 1', why: 'Architecture.' },
      lead_figure: { label: 'Figure 1', asset: asset('1'), sha256: hash(old), page: 3,
        caption: 'Old caption.', alt_text: 'Old alt.', provenance: 'vlm-crop' },
    }, (_, v) => v === null ? undefined : v));
    if (name === 'no target') { delete article.figure_request; delete article.lead_figure; }
    if (name === 'first') delete article.lead_figure;
    if (name === 'migrated') article.metadata.migrated_from = 1;
    if (name === 'invalid v2') delete article.hero;
    assert.equal(ExplainerV2.safeParse(article).success, name !== 'invalid v2');
    fs.writeFileSync(json, JSON.stringify(article));
    if (article.lead_figure) fs.writeFileSync(file('chosen/' + asset('1')), old);
    if (name === 'foreign') fs.writeFileSync(file('chosen/' + asset('2')), 'someone else');
    function snapshot() {
      return Object.fromEntries(fs.readdirSync(root, { recursive: true }).map(String)
        .filter(f => fs.statSync(file(f)).isFile()).map(f => [f, fs.readFileSync(file(f), 'hex')]));
    }
    const before = snapshot();
    const pinned = name === 'pin' || name === 'foreign';
    const args = pinned ? ['Fig. 2', '--page', '4', '--caption', 'Pinned caption.', '--alt', 'Pinned alt.']
      : name === 'miss' ? ['Figure 9'] : name === 'bad pin' ? ['nonsense'] : [];
    const run = spawnSync(process.execPath, ['-r', 'ts-node/register', '-e', harness,
      './scripts/reextract-figure.ts', json, name === 'URL' ? 'https://example.invalid/paper.pdf' : pdf, ...args],
      { encoding: 'utf8', timeout: 20000, env: { TS_NODE_TRANSPILE_ONLY: '1', HOME: root, PATH: root,
        PNG: png.toString('hex'), EXPLAINER_INPUT_DIR: file('input'), EXPLAINER_STATE_FILE: file('state.json'),
        EXPLAINER_OUTPUT_DIR: file('output'), WEBSITE_REPO: file('site'), EXPLAINER_OBSIDIAN_DIR: file('mirror') } });
    assert.ifError(run.error);
    assert.notEqual(run.status, 86, run.stderr);
    const success = ['refresh', 'pin', 'first'].includes(name);
    const number = pinned ? '2' : name === 'miss' ? '9' : '1';
    const captures = run.stdout.split('\n').filter(line => line.startsWith('CAPTURE '));
    if (success || name === 'miss' || name === 'foreign') {
      assert.equal(captures.length, 1, run.stderr);
      const r = JSON.parse(captures[0].slice(8));
      assert.equal(r.source.pdfPath, pdf);
      assert.deepEqual(r.label, { noun: 'Figure', number });
      assert.equal(r.pinned, pinned || name === 'miss');
      if (pinned) assert.equal(r.pageHint, 4);
    } else assert.deepEqual(captures, []);
    if (!success) {
      assert.equal(run.status, 1);
      assert.match(run.stderr, /\S/);
      assert.doesNotMatch(run.stderr, /Cannot find module|TypeError:|ReferenceError:|SyntaxError:|TSError:/);
      assert.deepEqual(snapshot(), before);
      return;
    }
    assert.equal(run.status, 0, run.stderr);
    const saved = JSON.parse(fs.readFileSync(json, 'utf8'));
    ExplainerV2.parse(saved);
    assert.deepEqual(saved, { ...article, lead_figure: {
      label: 'Figure ' + number, page: 7, provenance: 'pdf-embedded', asset: asset(number),
      width: 2, height: 1, sha256: hash(png),
      caption: pinned ? 'Pinned caption.' : 'Fresh local caption.',
      alt_text: pinned ? 'Pinned alt.' : 'Fresh local caption.',
    } });
    assert.deepEqual(snapshot(), { ...before, [path.relative(root, json)]: fs.readFileSync(json, 'hex'),
      ['chosen/' + asset(number)]: png.toString('hex') });
  });
}
// AUTOMETTA-CONTRACT-END
