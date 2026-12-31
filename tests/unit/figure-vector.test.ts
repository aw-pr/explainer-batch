import test from 'node:test';
import assert from 'node:assert/strict';
import type { CaptionEntry } from '../../src/figure-locator/captions';
import type { GreyMap, Rect } from '../../src/figure-locator/geometry';
import type { PageBlock, RegionResult } from '../../src/figure-locator/region';
import type { FigureRequest } from '../../src/figure-locator/request';
import * as captions from '../../src/figure-locator/captions';
import * as geometry from '../../src/figure-locator/geometry';
import * as regions from '../../src/figure-locator/region';
import * as crops from '../../src/figure-locator/pdf-crop';
import * as embedded from '../../src/figure-locator/pdf-embedded';
import * as locator from '../../src/figure-locator';

process.env.EXPLAINER_OBSIDIAN_DIR = '';
(require('../../src/env') as { loadDotEnv: unknown }).loadDotEnv = () => {};
const { captureLocalFigure } = require('../../src/output') as typeof import('../../src/output');

const caption: CaptionEntry = {
  key: { noun: 'Figure', number: '2' }, label: 'Figure 2', page: 3,
  box: { xMin: 10, yMin: 70, xMax: 60, yMax: 76 }, text: 'Figure 2: Paired results.', continued: false,
};
const content: Rect = { x0: 10, y0: 20, x1: 80, y1: 60 };
const cropBox: Rect = { x0: 6, y0: 16, x1: 84, y1: 64 };
const region = (patch: Record<string, unknown> = {}): RegionResult => ({
  ok: true, label: 'Figure 2', page: 3, captionBox: { x0: 10, y0: 70, x1: 60, y1: 76 }, region: cropBox, cropBox,
  contentBox: content, coverage: 0, provenance: 'pdf-vector-crop', candidates: [cropBox], ambiguous: false, notes: [],
  ...patch,
} as RegionResult);
const block = (box: Rect, lineCount: number, wordCount: number, text = 'words'): PageBlock => ({ box, lineCount, wordCount, text });

function plot(): GreyMap {
  const data = new Uint8Array(100 * 100).fill(255);
  for (let x = 10; x < 80; x++) { data[20 * 100 + x] = 0; data[59 * 100 + x] = 0; }
  for (let y = 20; y < 60; y++) { data[y * 100 + 10] = 0; data[y * 100 + 79] = 0; }
  return { width: 100, height: 100, data };
}

const request: FigureRequest = {
  label: { noun: 'Figure', number: '2' }, pinned: true, forceRegionCrop: false, source: { pdfPath: 'paper.pdf' },
};
const jpeg = Buffer.from('ffd8ffe000104a464946', 'hex');

function page(t: import('node:test').TestContext, opts: {
  index?: CaptionEntry[]; blocks?: PageBlock[]; grey?: GreyMap; region?: RegionResult;
} = {}) {
  t.mock.method(captions, 'buildCaptionIndex', () => opts.index ?? [caption]);
  t.mock.method(geometry, 'pageSizePts', () => ({ w: 100, h: 100 }));
  t.mock.method(geometry, 'imageBoxes', () => []);
  t.mock.method(geometry, 'renderGrey', () => opts.grey ?? plot());
  t.mock.method(regions, 'pageBlocks', () => opts.blocks ?? []);
  const measured = t.mock.method(regions, 'regionOnPage', () => opts.region ?? region());
  const crop = t.mock.method(crops, 'cropPdfRegion', () => ({ bytes: jpeg, width: 325, height: 200, dpi: 300 }));
  return { measured, crop };
}

test('a uniquely captioned vector figure renders its measured region once on the caption page', t => {
  const { measured, crop } = page(t);
  const result = locator.locateVectorFigure({ ...request, pageHint: 4 });
  assert.equal(result.ok, true);
  assert.ok(result.ok);
  assert.deepEqual(result.label, caption.key);
  assert.equal(result.captionText, caption.text);
  assert.equal(result.page, 3);
  assert.equal(result.provenance, 'pdf-vector-crop');
  assert.equal(result.bytes, jpeg);
  assert.deepEqual(result.regionPt, cropBox);
  assert.deepEqual(result.notes, ['page-hint-ignored']);
  assert.equal(measured.mock.calls[0].arguments[4], caption);
  assert.deepEqual(crop.mock.calls.map(c => c.arguments), [['paper.pdf', 3, cropBox, 300]]);
});

for (const [name, opts, reason] of [
  ['duplicate caption', { index: [caption, { ...caption, page: 5 }] }, /2 captions/],
  ['missing caption', { index: [] }, /not found/],
  ['continued caption', { index: [{ ...caption, continued: true }] }, /continuation/],
  ['panel caption', { index: [{ ...caption, key: { ...caption.key, panel: 'b' } }] }, /panel/],
  ['region too small', { region: { ok: false, reason: 'region-too-small', notes: [] } }, /region-too-small/],
  ['disjoint bands', { region: region({ ambiguous: true, candidates: [cropBox, cropBox, cropBox] }) }, /disjoint/],
  ['declined embedded image', { region: region({ provenance: 'pdf-embedded' }) }, /embedded/],
  ['caption inside content', { region: region({ captionBox: { x0: 10, y0: 50, x1: 60, y1: 56 } }) }, /its caption/],
  ['prose inside content', { blocks: [block({ x0: 20, y0: 30, x1: 70, y1: 45 }, 3, 24)] }, /prose/],
  ['another caption inside content', { blocks: [block({ x0: 20, y0: 30, x1: 70, y1: 35 }, 1, 3, 'Figure 3: Other.')] }, /another caption/],
  ['text-only content', {
    blocks: [block({ x0: 8, y0: 18, x1: 82, y1: 62 }, 2, 6)],
  }, /no graphic/],
  ['blank content', { grey: { width: 100, height: 100, data: new Uint8Array(100 * 100).fill(255) } }, /no graphic/],
] as const) {
  test(`vector capture declines ${name} without cropping`, t => {
    const { crop } = page(t, opts as Parameters<typeof page>[1]);
    const result = locator.locateVectorFigure(request);
    assert.equal(result.ok, false);
    assert.ok(!result.ok);
    assert.match(result.reason, reason);
    assert.equal(crop.mock.callCount(), 0);
  });
}

test('short legend and axis blocks inside a plot are not prose', t => {
  page(t, { blocks: [block({ x0: 60, y0: 22, x1: 78, y1: 34 }, 3, 6), block({ x0: 11, y0: 22, x1: 18, y1: 58 }, 5, 5)] });
  assert.equal(locator.locateVectorFigure(request).ok, true);
});

test('panel requests, absent PDFs and failed tools are misses that never crop', t => {
  const { crop } = page(t);
  const panel = locator.locateVectorFigure({ ...request, label: { noun: 'Figure', number: '2', panel: 'a' } });
  assert.ok(!panel.ok && /panel/.test(panel.reason));
  const none = locator.locateVectorFigure({ ...request, source: {} });
  assert.ok(!none.ok && /no local PDF/.test(none.reason));
  t.mock.method(captions, 'buildCaptionIndex', () => { throw new Error('missing poppler'); });
  const failed = locator.locateVectorFigure(request);
  assert.ok(!failed.ok && /missing poppler/.test(failed.reason));
  crop.mock.mockImplementation(() => null);
  t.mock.method(captions, 'buildCaptionIndex', () => [caption]);
  const render = locator.locateVectorFigure(request);
  assert.ok(!render.ok && /render failed/.test(render.reason));
});

test('shared capture keeps a single embedded hit first and never runs the vector region after it', t => {
  const hit = { ok: true as const, label: caption.key, captionText: 'Fresh.', page: 3, bytes: jpeg, ext: 'jpg' as const,
    provenance: 'pdf-embedded' as const, calls: { picker: 0 as const, verify: 0 as const }, notes: [] };
  t.mock.method(embedded, 'locateEmbeddedFigure', () => hit);
  const vector = t.mock.method(locator, 'locateVectorFigure', () => ({ ok: false, reason: 'unused' }));
  t.mock.method(require('node:child_process'), 'spawnSync', () => ({ status: 1, stdout: '' }));
  const capture = captureLocalFigure({ figure_request: { label: 'Figure 1', why: 'x' } }, 'paper.pdf',
    { source_figure: 'Fig. 2', alt_text: 'Pinned alt.' });
  assert.ok('figure' in capture);
  assert.deepEqual(capture.figure, { label: 'Figure 2', caption: 'Fresh.', alt_text: 'Pinned alt.',
    bytes: jpeg, page: 3, provenance: 'pdf-embedded' });
  assert.equal(vector.mock.callCount(), 0);
});

test('shared capture falls back to the vector region and reports misses without swapping the label', t => {
  const native = t.mock.method(embedded, 'locateEmbeddedFigure', () => null);
  t.mock.method(require('node:child_process'), 'spawnSync', () => ({ status: 1, stdout: '' }));
  const vector = t.mock.method(locator, 'locateVectorFigure', (r: FigureRequest) => r.label?.number === '2'
    ? { ok: true, label: caption.key, captionText: caption.text, page: 3, bytes: jpeg, ext: 'jpg',
      provenance: 'pdf-vector-crop', calls: { picker: 0, verify: 0 }, notes: [] }
    : { ok: false, reason: 'caption not found' });
  const output = { figure_request: { label: 'Figure 1', why: 'x' } };
  const found = captureLocalFigure(output, 'paper.pdf', { source_figure: 'Figure 2', caption: 'Pinned.' });
  assert.ok('figure' in found);
  assert.deepEqual([found.figure.caption, found.figure.alt_text, found.figure.provenance],
    ['Pinned.', caption.text, 'pdf-vector-crop']);
  const missed = captureLocalFigure(output, 'paper.pdf', { source_figure: 'Figure 9' });
  assert.ok('miss' in missed && /caption not found/.test(missed.miss));
  const garbage = captureLocalFigure(output, 'paper.pdf', { source_figure: 'nonsense' });
  assert.ok('miss' in garbage && /not a figure label/.test(garbage.miss));
  assert.deepEqual(native.mock.calls.map(c => c.arguments[0].label?.number), ['2', '9', '1']);
  assert.deepEqual(vector.mock.calls.map(c => c.arguments[0].label?.number), ['2', '9']);
});
