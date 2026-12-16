// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/76-scatter-continuation.md
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchSeries, pageTextFromLines } from '../../contract/chart-gate/match';

const header = 'Repository Stars S Bounds Cov. Low Commit';
const first = [
  'ash      720  46.5  [41,51]  97.4%  12.3  abcd',
  'birch    610  53.1  [50,56]  81.2%  17.6  bcde',
  'cedar    500  62.7  [60,65]  88.6%  20.5  cdef',
];
const next = [
  'elm      430  75.3  [70,79]  92.5%  26.4  defa',
  'fir      390  34.8  [30,39]  77.1%  31.2  efab',
  'oak      270  62.7  [59,66]  88.6%  15.1  fabc',
];
const points = [
  { x: 97.4, y: 46.5 }, { x: 81.2, y: 53.1 }, { x: 88.6, y: 62.7 },
  { x: 92.5, y: 75.3 }, { x: 77.1, y: 34.8 }, { x: 88.6, y: 62.7 },
];

function verify({
  id = 'S13', start = 17, offset = 1, title = 'Table ' + id + ' (continued)',
  head = header, repeat = head, tail = next, candidate = points,
  x = 'Coverage', y = 'Headline score', unit = '0 to 100',
} = {}) {
  const a = pageTextFromLines(start, ['Table ' + id + ': Repository results', head, ...first], true);
  const b = pageTextFromLines(start + offset, [title, repeat, ...tail], true);
  return matchSeries({
    x: { label: x, type: 'linear', unit: '%', values: [] },
    y: { label: y, unit, scale: 'linear' },
  }, {
    name: 'Repositories', points: candidate, source: { kind: 'table', ref: 'Table ' + id, page: start },
  }, n => n === a.page ? a : n === b.page ? b : null);
}

for (const options of [
  { id: 'S13', start: 17, candidate: points, repeat: header },
  { id: 'S4', start: 8, candidate: [...points].reverse(), repeat: header.replaceAll(' ', '   ') },
]) {
  test('76: join Table ' + options.id + ' with two witnesses for the repeated pair', () => {
    const result = verify(options);
    assert.equal(result.pass, true, result.reason);
    assert.equal(result.page, options.start);
    assert.deepEqual(result.unmatched, []);
  });
}

const negatives = {
  '92.5 with 46.5 instead of 97.4': { candidate: [{ x: 92.5, y: 46.5 }, ...points.slice(1)] },
  'exchange coverages preserving both marginals': {
    candidate: [{ x: 92.5, y: 46.5 }, points[1], points[2], { x: 97.4, y: 75.3 }, ...points.slice(4)],
  },
  'reuse one row despite equal total row count': { tail: [...next.slice(0, 2), next[2].replace('88.6%', '85.6%')] },
  'Low as score': { candidate: [...points.slice(0, 5), { x: 88.6, y: 15.1 }] },
  'missing final score': { tail: [...next.slice(0, 2), next[2].replace('62.7', '')] },
  'next table supplies final pair': { tail: [...next.slice(0, 2), 'Table S14: Others', header, next[2]] },
  'same caption without continuation': { title: 'Table S13: Repository results' },
  'wrong continued identifier': { title: 'Table S130 (continued)' },
  'no caption': { title: '' },
  'nonadjacent page': { offset: 2 },
  'missing repeated header': { repeat: '' },
  'incompatible repeated header': { repeat: header.replace('Stars', 'Forks') },
  'reordered continuation': { repeat: header.replace('S Bounds', 'Bounds S') },
  'unknown coverage column': { head: header.replace('Cov.', 'Cvx.') },
  'unknown score column': { head: header.replace(' S ', ' Q ') },
  'unrelated coverage label': { x: 'Covariance' },
  'unrelated score label': { y: 'Speed' },
  'wrong score unit': { unit: 'ms' },
};
for (const [name, options] of Object.entries(negatives)) {
  test('76: reject ' + name, () => assert.equal(verify(options).pass, false, name));
}
// AUTOMETTA-CONTRACT-END
