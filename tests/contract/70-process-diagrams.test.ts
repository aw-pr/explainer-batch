// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/70-process-diagrams.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export const sourceRef = 'Paper A, p. 12';
const cli = 'src/render-diagram.ts';

export function render(spec: object, expected?: {
  label: string; alt: string; nodes: Record<string,string>; edges: Record<string,string>;
}, noDot = false) {
  assert.ok(existsSync(cli), 'missing standalone diagram CLI');
  const dir = mkdtempSync(join(tmpdir(), 'diagram-'));
  try {
    const input = join(dir, 'input.json');
    writeFileSync(input, JSON.stringify(spec));
    const result = spawnSync(process.execPath, ['--require','ts-node/register',cli,input,dir], {
      encoding: 'utf8', timeout: 20000,
      env: { TS_NODE_TRANSPILE_ONLY: '1', PATH: noDot ? dir : process.env.PATH },
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    if (!expected) {
      assert.ok(result.status && result.status > 0, JSON.stringify(spec));
      assert.ok(result.stderr.trim());
      assert.deepEqual(readdirSync(dir), ['input.json']);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    const read = (name: string) => readFileSync(join(dir, name), 'utf8');
    assert.deepEqual(JSON.parse(read('diagram.json')), spec);
    const { label, alt, nodes, edges } = expected;
    assert.deepEqual(JSON.parse(read('metadata.json')), { sourceRef, label, alt });
    assert.equal(read('diagram.txt').trim(), [label,sourceRef,alt].join('\n'));
    const svg = read('diagram.svg').trim();
    assert.match(svg, /^<svg\s[^>]*viewBox="[^"]+"[^>]*>[\s\S]+<\/svg>$/);
    assert.match(svg, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    assert.doesNotMatch(svg, /<(script|image|foreignObject)\b|\bhref\s*=|\bon\w+\s*=/i);
    const decode = (s: string) => s.replace(/&#45;/g,'-').replace(/&gt;/g,'>')
      .replace(/&#160;/g,' ').replace(/&quot;/g,'"').replace(/&amp;/g,'&').trim();
    for (const [kind, wanted] of [['node',nodes], ['edge',edges]] as const) {
      const groups = [...svg.matchAll(new RegExp('<g\\b[^>]*class="' + kind + '"[^>]*>([\\s\\S]*?)</g>', 'g'))];
      assert.equal(groups.length, Object.keys(wanted).length, kind);
      const actual = groups.map(([,body]) => {
        const title = decode(body.match(/<title>([^<]+)<\/title>/)?.[1] ?? '');
        if (kind === 'edge') {
          assert.match(body, /<path\s/);
          assert.match(body, /<polygon\s/);
        }
        return [title, [...body.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(m => decode(m[1])).join(' ')];
      });
      assert.deepEqual(Object.fromEntries(actual), wanted);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('70: vendor sync, process and cycle', () => {
  const spec = { sourceRef, steps: ['Read & sort','Store','Ship'] };
  const nodes = { n0:'Read & sort', n1:'Store', n2:'Ship' };
  const edges = { 'n0->n1':'', 'n1->n2':'' };
  render(spec, { label:'Generated: Process steps', alt:'Read & sort → Store → Ship', nodes, edges });
  const fixture = readFileSync('tests/fixtures/diagrams/research-diagram.ts');
  assert.equal(createHash('sha256').update(fixture).digest('hex'),
    'e6bd27aa93c4d62b832fd61bda9898ab4fb6dd770e598d06db2c33c93cbde25e');
  assert.deepEqual(readFileSync('src/vendor/research-diagram.ts'), fixture);
  assert.deepEqual(readFileSync('src/vendor/LICENSE'), readFileSync('tests/fixtures/diagrams/LICENSE'));
  render({ ...spec, cycle:true }, { label:'Generated: Process cycle', alt:'Read & sort → Store → Ship → Read & sort',
    nodes, edges:{ ...edges, 'n2:e->n0:e':'' } });
});

test('70: binary branches', () => {
  render({ sourceRef, steps:[{question:'Ready?',no:'Wait'},{question:'Valid?',no:'Fix'}], yes:'Send' }, {
    label:'Generated: Decision tree', alt:'Ready? No: Wait. Yes: Valid? No: Fix. Yes: Send',
    nodes:{ n0:'Ready?', r0:'Wait', n1:'Valid?', r1:'Fix', outcome:'Send' },
    edges:{ 'n0->r0':'No', 'n0->n1':'Yes', 'n1->r1':'No', 'n1->outcome':'Yes' },
  });
});

test('70: reject invalid specs and unavailable dot without publishing', () => {
  const ok = { sourceRef, steps:['Read','Send'] };
  for (const change of [{sourceRef:' '},{sourceRef:'x'.repeat(161)}, {steps:['One']},
    {steps:Array(7).fill('X')},{steps:['A','x'.repeat(81)]},{steps:['A','<b>']},
    {yes:'Bad'}, {steps:[{question:'A?',no:'B',svg:'<svg/>'},{question:'C?',no:'D'}],yes:'End'},
    {dot:'digraph {}'}, {svg:'<svg/>'}]) render({ ...ok, ...change });
  render(ok, undefined, true);
});
// AUTOMETTA-CONTRACT-END
