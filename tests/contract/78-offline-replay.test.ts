// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/78-offline-replay.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ExplainerV2 } from '../../contract/explainer-v2';
import { sweepCharts } from '../../src/chart-gate';
import { lintStyle } from '../../src/style-lint';

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function paper() {
  const text = (x: number, y: number, s: string) => `BT /F 10 Tf ${x} ${y} Td (${s}) Tj ET`;
  const stream = [
    ...[560,548,536].flatMap(y => [40,330].map(x => text(x,y,'Nearby prose about the study and its methods.'))),
    '50 410 170 105 re S 50 410 m 220 515 l S', text(40,390,'Figure 2: Paired results.'),
    text(40,300,'Table 2: Task results'),
    ...['Task Score','Reading 75.8','Reasoning 30.3','Translation 62.4','Grammar 81.7'].map((row,i) =>
      text(40,280-15*i,row.split(' ')[0]) + ' ' + text(140,280-15*i,row.split(' ')[1])),
  ].join('\n');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((obj, i) => {
    const offset = pdf.length;
    pdf += `${i+1} 0 obj\n${obj}\nendobj\n`;
    return String(offset).padStart(10,'0') + ' 00000 n \n';
  });
  return pdf + 'xref\n0 6\n0000000000 65535 f \n' + offsets.join('') +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}

test('78: replay all drafts without saving', t => {
  const cli = 'scripts/offline-replay.ts';
  assert.ok(fs.existsSync(cli), '78: offline replay CLI missing');
  const home = fs.mkdtempSync(path.resolve('.replay78-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const articles = home + '/articles', pdfs = home + '/pdfs';
  fs.mkdirSync(articles);
  fs.mkdirSync(pdfs);
  const pdf = pdfs + '/scores.pdf';
  fs.writeFileSync(pdf, paper());
  fs.writeFileSync(home + '/outside.pdf', paper());
  fs.symlinkSync('../outside.pdf', pdfs + '/escape.pdf');
  const chart = {
    kind: 'bar', title: 'Scores', caption: 'Test scores.',
    x: { type: 'category', label: 'Task', values: ['Reading','Reasoning','Translation','Grammar'] },
    y: { label: 'Score', scale: 'linear', unit: 'points' },
    series: [{ name: 'Score', values: [75.8,30.3,62.4,81.7], source: { kind: 'table', ref: 'Table 2', page: 1 } }],
  };
  const swapped = structuredClone(chart);
  swapped.series[0].values = [30.3,75.8,62.4,81.7];
  const uniform = structuredClone(chart);
  uniform.series[0].values = [11,11,11,11];
  function add(name: string, ref: string, charts: unknown[], label: string, headline: string) {
    const doc = structuredClone(require('../unit/fixtures/v2/alenezi-agentic-ai-architecture.stored.json'));
    delete doc.lead_figure;
    doc.metadata.slug = '2026-05-01_' + name + '_explainer';
    doc.metadata.source = { kind: 'pdf', ref };
    doc.charts = charts;
    doc.figure_request = { label, why: 'Comparison.' };
    doc.hero.headline = headline;
    doc.hero.emphasis = headline.split(" ")[0];
    doc.top_block.pills.forEach((p: any) => Object.assign(p,{ lead: 'Survey', text: 'Results by group' }));
    doc.sections[0].paragraphs = ['Teams produced 281.3% more output.'];
    const article = ExplainerV2.parse(doc);
    const file = doc.metadata.slug + '.json';
    fs.writeFileSync(path.join(articles,file), JSON.stringify(article));
    return { file, article };
  }
  const missing = add('missing','absent.pdf',[chart],'Figure 2','Output 987.6%');
  const good = add('good','scores.pdf',[chart,swapped,uniform],'Figure 2','Output +281.3%');
  const empty = add('empty','scores.pdf',[],'Figure 9','Survey');
  const escape = add('escape','escape.pdf',[chart],'Figure 2','Survey');
  const rows = sweepCharts({ articlesDir: articles, pdfDir: pdfs });
  assert.deepEqual(rows.map(r => r.verdict), ['unavailable','matched','mismatch','rejected','unavailable']);
  process.env.EXPLAINER_OBSIDIAN_DIR = '';
  require('../../src/env').loadDotEnv = () => {};
  const { captureLocalFigure } = require('../../src/output');
  const { figure } = captureLocalFigure(good.article, pdf);
  assert.equal(figure?.label, 'Figure 2');
  assert.equal(figure.page, 1);
  assert.ok(figure.bytes.length);
  assert.ok(captureLocalFigure(empty.article, pdf).miss);
  const blockers = lintStyle(missing.article).filter(i => i.check === 'number-not-in-body');
  assert.deepEqual(blockers.map(i => i.path), ['hero.headline']);
  assert.match(blockers[0].message, /987\.6%/);
  const snapshot = () => fs.readdirSync(home,{ recursive: true, encoding: 'utf8' }).sort().map(f => {
    const full = path.join(home,f), stat = fs.lstatSync(full);
    return [f, stat.isFile() ? [hash(fs.readFileSync(full)),stat.mtimeMs] :
      stat.isSymbolicLink() ? fs.readlinkSync(full) : 'dir'];
  });
  const args = ['--articles',articles,'--pdf-dir',pdfs];
  function run(argv: string[], code: number) {
    const before = snapshot();
    const result = spawnSync(process.execPath,['-r','ts-node/register','-e',`
      require('./src/env').loadDotEnv = () => {};
      const deny = () => process.exit(86);
      global.fetch = require('node:net').Socket.prototype.connect = deny;
      require('./src/figure-vlm').extractFigureViaVlm = deny;
      const output = require('./src/output');
      output.persistInDirectory = deny;
      const capture = output.captureLocalFigure;
      output.captureLocalFigure = (article, file, ...rest) => {
        if (file !== process.env.HOME + '/pdfs/scores.pdf') deny();
        console.error('CAPTURE ' + article.figure_request.label);
        return capture(article, file, ...rest);
      };
      require('./' + process.argv[1]);
    `,cli,...argv], { encoding: 'utf8', timeout: 30000, env: {
      HOME: home, TMPDIR: home, PATH: process.env.PATH, DISABLE_V8_COMPILE_CACHE: '1',
      TS_NODE_TRANSPILE_ONLY: '1', EXPLAINER_OUTPUT_DIR: articles, EXPLAINER_INPUT_DIR: pdfs,
      EXPLAINER_STATE_FILE: home + '/state.json', EXPLAINER_OBSIDIAN_DIR: home + '/mirror',
      WEBSITE_REPO: home + '/site',
    } });
    assert.ifError(result.error);
    assert.equal(result.status,code,result.stderr);
    assert.deepEqual(snapshot(),before);
    if (!code) assert.deepEqual(result.stderr.split(/\r?\n/).filter(l => l.startsWith('CAPTURE ')).sort(),
      ['CAPTURE Figure 2','CAPTURE Figure 9']);
    if (code) assert.equal(result.stdout,'');
    return result.stdout;
  }
  const report = run(args,0);
  assert.equal(run(args,0),report);
  const available = { status: 'available', label: 'Figure 2', page: 1, sha256: hash(figure.bytes) };
  assert.deepEqual(JSON.parse(report), [empty,escape,good,missing].map(({ file }) => ({
    file, charts: rows.filter(r => r.file === file),
    figure: file === good.file ? available : { status: 'unavailable' },
    blockers: file === missing.file ? blockers : [],
  })));
  run(args.slice(0,2),2);
  run(args.slice(2),2);
  const before = snapshot();
  fs.writeFileSync(articles + '/z_explainer.json','{}');
  assert.notDeepEqual(snapshot(),before);
  run(args,1);
});
// AUTOMETTA-CONTRACT-END
