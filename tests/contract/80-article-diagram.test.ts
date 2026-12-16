// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/80-article-diagram.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { ExplainerV2 } from '../../contract/explainer-v2';
import { renderDiagram } from '../../src/render-diagram';

const slug = '2026-12-16_sample_explainer';
const article = ExplainerV2.parse({
  version:2, metadata:{ slug, date_created:'2026-12-16', model:'unknown', provider:'unknown',
    route:'unknown', contract_revision:1, quality:{ issues:[], dropped:[] } },
  hero:{ title:'Café', headline:'Two steps', subtitle:'A synthetic study.' },
  top_block:{ kind:'takeaway', label:'Summary', body:'Read then send.' },
  sections:[{ label:'Method', paragraphs:['Read then send.'] }], charts:[],
  references:[{ authors:[{family:'Example'}], title:'Steps', origin:'model' }],
});
const raw = JSON.stringify(article, null, 2) + '\r\n';
const sourceRef = 'Study, p. 2';
const linear = { sourceRef, steps:['Read & sort','Send'] };
const cycle = { ...linear, cycle:true };
const decision = { sourceRef, steps:[{question:'Ready?',no:'Wait'},{question:'Valid?',no:'Fix'}], yes:'Send' };
const architecture = { sourceRef, components:['UI','API'], relationships:[{from:0,to:1,label:'calls'}] };
const cases = [
  [linear, 'Read & sort → Send', 1],
  [cycle, 'Read & sort → Send → Read & sort', 2],
  [decision, 'Ready? No: Wait. Yes: Valid? No: Fix. Yes: Send', 4],
  [{sourceRef:'s'.repeat(160), steps:['A'.repeat(80),'B','C','D','E','F'], cycle:false},
    'A'.repeat(80) + ' → B → C → D → E → F', 5],
] as const;

test('80: offline article attachment, replay and refusal', t => {
  const cli = resolve('src/attach-diagram.ts');
  assert.ok(fs.existsSync(cli), '80: missing explicit article attachment CLI');
  const root = fs.mkdtempSync(resolve('.offline80-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const doc = join(root, slug+'.json'), input = join(root,'spec.json');
  const assets = join(root,slug), sidecar = join(assets,'diagram.json');
  const read = (p:string) => fs.readFileSync(p,'utf8');
  function run(spec:unknown, success=false, bytes=raw, path=process.env.PATH, args=[doc,input]) {
    const data = JSON.stringify(spec);
    fs.writeFileSync(doc,bytes);
    fs.writeFileSync(input,data);
    const result = spawnSync(process.execPath, ['--require',require.resolve('ts-node/register'),cli,...args], {
      cwd:root, encoding:'utf8', timeout:20000, env:{HOME:root, PATH:path, TS_NODE_TRANSPILE_ONLY:'1',
        TS_NODE_PROJECT:resolve('tsconfig.json'), EXPLAINER_OUTPUT_DIR:join(root,'unused'),
        EXPLAINER_OBSIDIAN_DIR:'', WEBSITE_REPO:''},
    });
    assert.ifError(result.error);
    assert.equal(result.signal,null);
    assert.equal(read(doc),bytes);
    assert.equal(read(input),data);
    if (success) assert.equal(result.status,0,result.stderr);
    else {
      assert.ok(result.status && result.status > 0, 'accepted '+data);
      assert.ok(result.stderr.trim());
    }
    return result.stderr;
  }
  for (const [spec,alt,edges] of cases) {
    if (spec !== linear) {
      fs.mkdirSync(assets);
      fs.writeFileSync(join(assets,'figure.png'),'keep');
    }
    run(spec,true);
    assert.deepEqual(fs.readdirSync(root).sort(),[slug,slug+'.json','spec.json'].sort());
    const stored = JSON.parse(read(sidecar));
    assert.deepEqual(stored,{version:1,articleSha256:createHash('sha256').update(raw).digest('hex'),spec});
    const replay = renderDiagram(stored.spec);
    assert.equal(replay.sourceRef,spec.sourceRef);
    assert.equal(replay.alt,alt);
    assert.match(replay.svg,/^<svg [^>]*viewBox=/);
    assert.equal(replay.svg.match(/class="edge"/g)?.length,edges);
    if (spec === linear) {
      const before = read(sidecar);
      for (const [candidate,bytes] of [[linear,raw],[cycle,raw],[linear,raw+' ']] as const) {
        run(candidate,false,bytes);
        assert.equal(read(sidecar),before);
      }
    } else assert.equal(read(join(assets,'figure.png')),'keep');
    assert.deepEqual(fs.readdirSync(assets).sort(),spec === linear ? ['diagram.json'] : ['diagram.json','figure.png']);
    fs.rmSync(assets,{recursive:true});
  }

  fs.mkdirSync(assets);
  function empty() { assert.deepEqual(fs.readdirSync(assets),[]); }
  for (const spec of [architecture, {steps:linear.steps}, ...[
    {sourceRef:' '},{sourceRef:'s'.repeat(161)},{sourceRef:'<b>'},{steps:['A']},
    {steps:Array(7).fill('A')},{steps:['A',' ']},{steps:['A','B'.repeat(81)]},
    {steps:['A','<svg/>']},{steps:['A','B\nC']},{steps:['A',decision.steps[0]]},
    {cycle:1},{yes:'End'},{dot:'digraph {}'},{svg:'<svg/>'},{html:'<p>x</p>'},
  ].map(change => ({...linear,...change})), {...decision,yes:undefined}, {...decision,cycle:false},
    {...decision,steps:[{...decision.steps[0],html:'x'},decision.steps[1]]}]) {
    run(spec);
    empty();
  }
  for (const bytes of ['{', JSON.stringify({...article,sections:[]}),
    raw.replace(slug,'2026-12-16_other_explainer')]) {
    run(linear,false,bytes);
    empty();
  }
  for (const args of [[],[doc],[doc,input,root]]) {
    run(linear,false,raw,process.env.PATH,args);
    empty();
  }
  assert.match(run(linear,false,raw,root),/dot|Graphviz/i);
  empty();
  // A successful executable and valid measurement still cannot excuse active SVG.
  fs.writeFileSync(join(root,'dot'),`#!/bin/sh
case "$1" in
  -Tplain) echo 'node n0 1 1 2 1' ;;
  -Tsvg) echo '<svg viewBox="0 0 1 1"><script>bad</script></svg>' ;;
esac
`,{mode:0o755});
  assert.match(run(linear,false,raw,root),/active|unsafe|svg/i);
  empty();
  fs.writeFileSync(sidecar,'broken');
  run(linear);
  assert.equal(read(sidecar),'broken');
  fs.unlinkSync(sidecar);
  fs.symlinkSync(join(root,'missing'),sidecar);
  run(linear);
  assert.equal(fs.readlinkSync(sidecar),join(root,'missing'));
  assert.ok(!fs.existsSync(join(root,'missing')));
  fs.unlinkSync(sidecar);
  fs.rmdirSync(assets);
  fs.mkdirSync(join(root,'elsewhere'));
  fs.symlinkSync(join(root,'elsewhere'),assets);
  run(linear);
  assert.deepEqual(fs.readdirSync(join(root,'elsewhere')),[]);
  assert.equal(fs.readlinkSync(assets),join(root,'elsewhere'));
  assert.match(read(resolve('README.md')), /src\/attach-diagram\.ts/);
});
// AUTOMETTA-CONTRACT-END
