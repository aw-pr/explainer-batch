// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/83-visual-review.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ExplainerV2 } from '../../contract/explainer-v2';
import { buildCaptionIndex } from '../../src/figure-locator/captions';
import { renderPdfPage } from '../../src/figure-locator/geometry';

function paper() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (const [i, caption] of ['Figure 1: Early <pilot> results.', 'Figure 2: Final comparison.'].entries()) {
    const stream = `50 220 ${100 + i * 150} 140 re f BT /F 12 Tf 40 190 Td (${caption}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 500] /Resources << /Font << /F 3 0 R >> >> /Contents ${5+i*2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((obj,i) => {
    const offset = pdf.length;
    pdf += `${i+1} 0 obj\n${obj}\nendobj\n`;
    return String(offset).padStart(10,'0') + ' 00000 n \n';
  });
  return pdf + 'xref\n0 8\n0000000000 65535 f \n' + offsets.join('') +
    `trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}

test('83: compare the requested visual with real alternate pages offline', t => {
  const home = fs.mkdtempSync(path.resolve('.review83-'));
  t.after(() => fs.rmSync(home,{recursive:true,force:true}));
  const pdf = home + '/source.pdf', article = home + '/draft.json';
  fs.writeFileSync(pdf,paper());
  const captions = ['Figure 1: Early <pilot> results.', 'Figure 2: Final comparison.'];
  assert.deepEqual(buildCaptionIndex(pdf).map(c => [c.page,c.text]),[[1,captions[0]],[2,captions[1]]]);
  const images = [1,2].map(page => {
    const file = renderPdfPage(pdf,page,900,home);
    assert.ok(file);
    const png = fs.readFileSync(file,'base64');
    fs.unlinkSync(file);
    return png;
  });
  assert.ok(images[0] && images[1] && images[0] !== images[1]);
  const doc = structuredClone(require('../unit/fixtures/v2/alenezi-agentic-ai-architecture.stored.json'));
  delete doc.lead_figure;
  doc.metadata.source = {kind:'pdf',ref:'unused.pdf'};
  doc.hero.headline = 'Comparing groups safely';
  doc.hero.emphasis = 'Comparing';
  doc.figure_request = {label:'Figure 2',why:'Shows gains clearly.'};
  doc.charts = ['Scores by task','Scores by team'].map(title => ({
    kind:'bar', title, caption:'Test scores.',
    x:{type:'category',label:'Group',values:['A','B']}, y:{label:'Score',scale:'linear',unit:'points'},
    series:[{name:'Score',values:[10,20],source:{kind:'table',ref:'Table 2',page:1}}],
  }));
  fs.writeFileSync(article,JSON.stringify(ExplainerV2.parse(doc)));
  delete doc.figure_request;
  doc.charts = [];
  const bare = JSON.stringify(ExplainerV2.parse(doc));
  const snapshot = () => fs.readdirSync(home,{recursive:true,encoding:'utf8'}).sort().map(f => {
    const file = path.join(home,f), stat = fs.lstatSync(file);
    return [f, stat.mtimeMs, stat.isFile() ? fs.readFileSync(file) : null];
  });
  const cli = 'scripts/visual-review.ts';
  assert.ok(fs.existsSync(cli),'83: offline visual review CLI missing');
  function run(args:string[], code:number) {
    const before = snapshot();
    const result = spawnSync(process.execPath,['-r','ts-node/register','-e',`
      require('./src/env').loadDotEnv = () => {};
      const deny = () => process.exit(86);
      global.fetch = require('node:net').Socket.prototype.connect = deny;
      require('./src/figure-vlm').extractFigureViaVlm = deny;
      require('./src/output').persistInDirectory = deny;
      require('./' + process.argv[1]);
    `,cli,...args],{encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,env:{
      HOME:home,TMPDIR:home,PATH:process.env.PATH,DISABLE_V8_COMPILE_CACHE:'1',TS_NODE_TRANSPILE_ONLY:'1',
      EXPLAINER_STATE_FILE:home+'/state.json',EXPLAINER_INPUT_DIR:home,EXPLAINER_OUTPUT_DIR:home,
      EXPLAINER_OBSIDIAN_DIR:home+'/mirror',WEBSITE_REPO:home+'/site',
    }});
    assert.ifError(result.error);
    assert.equal(result.status,code,result.stderr);
    assert.deepEqual(snapshot(),before);
    if (code) assert.equal(result.stdout,'');
    return result.stdout;
  }
  const args = ['--article',article,'--pdf',pdf];
  const visible = (s:string) => s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()
    .replaceAll('&lt;','<').replaceAll('&gt;','>');
  function sheet() {
    const html = run(args,0);
    assert.doesNotMatch(html,/<(?:script|iframe|link|object|embed|form|base|pilot)\b|\s(?:href|srcset|on\w+)\s*=|url\s*\(|@import|file:\/\//i);
    assert.ok(!html.includes(home));
    const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
    assert.ok(body);
    assert.equal(visible(body.match(/<h1\b[^>]*>(.*?)<\/h1>/is)?.[1] ?? ''),doc.hero.headline);
    assert.match(visible(body),/Keep none/i);
    const figures = [...body.matchAll(/<figure\b[^>]*>(.*?)<\/figure>/gis)].map(m => m[1]);
    assert.equal(figures.length,2);
    assert.equal(html.match(/<img\b/gi)?.length,2);
    captions.forEach((caption,i) => {
      const figure = figures.find(f => visible(f).includes(caption));
      assert.ok(figure,caption);
      assert.match(visible(figure),new RegExp('Page ' + (i+1) + '\\b','i'));
      const src = figure.match(/<img\b[^>]*\ssrc=["']data:image\/png;base64,([^"']+)["']/i)?.[1];
      assert.ok(src === images[i], 'wrong source preview for '+caption);
    });
    return visible(body.replace(/<figure\b[^>]*>.*?<\/figure>/gis,''));
  }
  const full = sheet();
  assert.match(full,/Requested figure: Figure 2/i);
  assert.ok(full.includes('Shows gains clearly.'));
  assert.match(full,/Generated charts: 2/i);
  for (const title of ['Scores by task','Scores by team']) assert.ok(full.includes(title));
  run(args.slice(0,2),2);
  run(args.slice(2),2);
  const before = snapshot();
  fs.writeFileSync(article,bare);
  assert.notDeepEqual(snapshot(),before);
  const empty = sheet();
  assert.match(empty,/Requested figure: none/i);
  assert.match(empty,/Generated charts: 0/i);
  assert.doesNotMatch(empty,/Scores by|Shows gains/);
  fs.writeFileSync(article,'{}');
  run(args,1);
});
// AUTOMETTA-CONTRACT-END
