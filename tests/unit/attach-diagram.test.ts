import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExplainerV2 } from '../../contract/explainer-v2';
import { attachDiagram } from '../../src/attach-diagram';

const slug = '2026-12-16_unit_explainer';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'attach-diagram-unit-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const articlePath = path.join(root, slug + '.json');
const specPath = path.join(root, 'spec.json');
const assetDir = path.join(root, slug);
fs.writeFileSync(articlePath, JSON.stringify(ExplainerV2.parse({
  version: 2, metadata: { slug, date_created: '2026-12-16', model: 'unknown', provider: 'unknown',
    route: 'unknown', contract_revision: 1, quality: { issues: [], dropped: [] } },
  hero: { title: 'Unit', headline: 'Two steps', subtitle: 'A synthetic study.' },
  top_block: { kind: 'takeaway', label: 'Summary', body: 'Read then send.' },
  sections: [{ label: 'Method', paragraphs: ['Read then send.'] }], charts: [],
  references: [{ authors: [{ family: 'Example' }], title: 'Steps', origin: 'model' }],
})));

// With no dot on PATH, any refusal that names something other than Graphviz was decided before rendering.
function refusedWithoutGraphviz(spec: unknown, expected: RegExp) {
  fs.writeFileSync(specPath, JSON.stringify(spec));
  const savedPath = process.env.PATH;
  process.env.PATH = root;
  try {
    assert.throws(() => attachDiagram(articlePath, specPath), expected);
  } finally {
    process.env.PATH = savedPath;
  }
}

test('architecture specs are refused before rendering and create no asset directory', () => {
  refusedWithoutGraphviz({ sourceRef: 'Paper, p. 1', components: ['UI', 'API'], relationships: [{ from: 0, to: 1, label: 'calls' }] },
    /Architecture diagrams cannot be attached/);
  assert.equal(fs.existsSync(assetDir), false);
});

test('an existing destination is refused before rendering and left untouched', () => {
  fs.mkdirSync(assetDir);
  fs.writeFileSync(path.join(assetDir, 'diagram.json'), 'kept');
  try {
    refusedWithoutGraphviz({ sourceRef: 'Paper, p. 1', steps: ['Read', 'Send'] }, /Refusing to replace .*diagram\.json/);
    assert.equal(fs.readFileSync(path.join(assetDir, 'diagram.json'), 'utf8'), 'kept');
  } finally {
    fs.rmSync(assetDir, { recursive: true });
  }
});

test('a valid spec with no Graphviz is refused at the render gate without publishing', () => {
  refusedWithoutGraphviz({ sourceRef: 'Paper, p. 1', steps: ['Read', 'Send'] }, /Graphviz dot was not found/);
  assert.equal(fs.existsSync(assetDir), false);
});
