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

// A layout extraction can put the percent unit in the caption alone.
const printedHead = 'Repository       Stars   S    Bounds Cov. Low Commit      Agent target     Licence';
const printedRows = [
  'orchard/ash    4,998  46.5  40.1–46.5 97.4     20c5512c5d22 core    MIT',
  'orchard/birch  9,110  53.1  42.2–56.1 81.2     a64cc35c62b0 main    MIT',
  'orchard/cedar  6,209  62.7  53.3–66.7 88.6     6246a1122655 cedar   Apache-2.0',
];
const printedTail = [
  'orchard/elm    1,122  75.3  70.3–76.1 92.5     1937ac4525ae tree    MIT',
  'orchard/fir    5,145  34.8  22.1–42.3 77.1 yes 43354cbb1214 core    MIT',
  'orchard/oak    3,233  62.7  53.1–71.2 88.6     9c946a768912 oak     MIT',
];
function printed(candidate: typeof points, x: string, y: string, unit: string) {
  const a = pageTextFromLines(43, ['Table S18: Repository assessment results',
    'Coverage is the percentage assessed. Scores run from zero to one hundred.',
    '', printedHead, ...printedRows, '', '           43'], true);
  const b = pageTextFromLines(44, ['Table S18: (continued)', '', printedHead.replaceAll('   ', '  '),
    ...printedTail, '', 'Table S19: Additional results', printedHead, printedTail[0].replace('75.3', '46.5')], true);
  return matchSeries({
    x: { label: x, type: 'linear', unit: '%', values: [] },
    y: { label: y, unit, scale: 'linear' },
  }, { name: 'Releases', points: candidate, source: { kind: 'table', ref: 'Table S18', page: 43 } },
    n => n === 43 ? a : n === 44 ? b : null);
}
for (const [x, y, unit] of [
  ['Coverage: share of applicable capabilities assessed', 'Headline score S (0 to 100)', 'points'],
  ['Applicable capabilities assessed', 'Overall engineering score', 'points out of 100'],
]) {
  test('76: printed percentage column and explicit scale for ' + y, () => {
    const good = printed(points, x, y, unit);
    assert.equal(good.pass, true, good.reason);
    assert.equal(good.page, 43);
    assert.deepEqual(good.unmatched, []);
    assert.equal(printed([{x: 92.5, y: 46.5}, ...points.slice(1)], x, y, unit).pass, false);
    assert.equal(printed(points, x, y, 'seconds').pass, false);
  });
}
// AUTOMETTA-CONTRACT-END
