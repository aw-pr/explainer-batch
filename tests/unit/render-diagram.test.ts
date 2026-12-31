import { test } from 'node:test';
import assert from 'node:assert/strict';
import { architectureDrawing, validateSpec } from '../../src/render-diagram';

const base = {
  sourceRef: 'Paper A, p. 12',
  components: ['UI', 'API & cache', 'Store'],
  relationships: [{ from: 0, to: 1, label: 'requests' }, { from: 1, to: 0, label: 'sends "OK"' }],
};

function drawing(spec: object) {
  return architectureDrawing(validateSpec(spec) as Parameters<typeof architectureDrawing>[0]);
}

test('architecture DOT declares every component and one labelled edge per relationship in order', () => {
  const { caption, dot } = drawing({ ...base, components: [...base.components, 'Unlinked'] });
  assert.equal(caption, 'Architecture');
  assert.deepEqual(dot.match(/^n\d+ \[label=.*\]$/gm), [
    'n0 [label="UI"]', 'n1 [label="API &amp; cache"]', 'n2 [label="Store"]', 'n3 [label="Unlinked"]',
  ]);
  assert.deepEqual(dot.match(/^n\d+ -> n\d+ .*$/gm), [
    'n0 -> n1 [label="requests"]', 'n1 -> n0 [label="sends \\"OK\\""]',
  ]);
  assert.doesNotMatch(dot, /arrowhead|arrowtail|\bdir=|strict|concentrate/);
});

test('architecture labels stay literal through DOT quoting', () => {
  const { dot, alt } = drawing({
    ...base,
    components: ['R&amp;D end\\', '  Spaced   name '],
    relationships: [{ from: 0, to: 1, label: '\\N and \\E' }],
  });
  assert.match(dot, /^n0 \[label="R&amp;amp;D end\\\\"\]$/m);
  assert.match(dot, /^n0 -> n1 \[label="\\\\N and \\\\E"\]$/m);
  assert.equal(alt, 'Components: R&amp;D end\\, Spaced name. R&amp;D end\\ → Spaced name: \\N and \\E.');
});

test('architecture spec refuses mixed families, repeats after normalisation and bad endpoints', () => {
  const refusals: [object, RegExp][] = [
    [{ ...base, steps: ['A', 'B'] }, /refusing steps/],
    [{ ...base, cycle: true }, /refusing cycle/],
    [{ sourceRef: base.sourceRef, steps: ['A', 'B'], relationships: base.relationships }, /refusing steps/],
    [{ ...base, components: ['UI', ' UI  ', 'Store'] }, /distinct/],
    [{ ...base, relationships: [{ from: '0', to: 1, label: 'x' }] }, /component index/],
    [{ ...base, relationships: [{ from: 0, to: 1, label: 'x', note: 'y' }] }, /unexpected key/],
    [{ ...base, relationships: [{ from: 2, to: 2, label: 'x' }] }, /different components/],
  ];
  for (const [spec, message] of refusals) assert.throws(() => validateSpec(spec), message);
});

test('process specs keep their stage 70 validation path', () => {
  assert.deepEqual(validateSpec({ sourceRef: 'S', steps: ['A', 'B'], cycle: true }),
    { sourceRef: 'S', steps: ['A', 'B'], cycle: true });
  assert.throws(() => validateSpec({ sourceRef: 'S', steps: ['A', 'B'], dot: 'digraph {}' }), /unexpected key/);
});
