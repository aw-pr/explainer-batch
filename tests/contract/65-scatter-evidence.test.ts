// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/65-scatter-evidence.md
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchSeries, pageTextFromLines } from '../../contract/chart-gate/match';

const rows = [
  'Agent   Cost (USD)   Score (%)   Budget (USD)   Recall (%)',
  'Aster   1.25         81.4        5.75           92.6',
  'Birch   2.50         76.3        6.25           87.2',
  'Cedar   3.75         69.8        7.50           83.5',
  'Table 4: ClawArena results',
];
const points = [{ x: 1.25, y: 81.4 }, { x: 2.50, y: 76.3 }, { x: 3.75, y: 69.8 }];

function verify(candidate = points, lines = rows, cost = 'USD', score = '%') {
  const page = pageTextFromLines(8, lines, true);
  return matchSeries(
    { x: { label: 'Cost', type: 'linear', unit: cost, values: [] }, y: { label: 'Score', unit: score } },
    { name: 'Agents', points: candidate, source: { kind: 'table', ref: 'Table 4', page: 8 } },
    n => n === 8 ? page : null,
  );
}

for (const count of [2, 3]) {
  test(`65: ${count} pairs above the caption`, () => {
    const result = verify(points.slice(0, count));
    assert.equal(result.pass, true, result.reason);
    assert.equal(result.page, 8);
    assert.deepEqual(result.unmatched, []);
  });
}

const negatives = {
  'swap costs across rows': () => verify([{ x: 2.50, y: 81.4 }, { x: 1.25, y: 76.3 }, points[2]]),
  'transpose coordinates': () => verify([points[0], points[1], { x: 69.8, y: 3.75 }]),
  'missing cost': () => verify([points[0], points[1], { x: 4.75, y: 69.8 }]),
  'missing score': () => verify([points[0], points[1], { x: 3.75, y: 68.8 }]),
  'budget as cost': () => verify([{ x: 5.75, y: 81.4 }, ...points.slice(1)]),
  'recall as score': () => verify([{ x: 1.25, y: 92.6 }, ...points.slice(1)]),
  'wrong cost unit': () => verify(points, rows, 'EUR'),
  'wrong score unit': () => verify(points, rows, 'USD', 'ms'),
  'pair only in another table': () => verify(points, [
    rows[0], rows[3], 'Table 3: Earlier results', rows[0], rows[1], rows[2], rows[4],
  ]),
};

for (const [name, run] of Object.entries(negatives)) {
  test(`65: reject ${name}`, () => assert.equal(run().pass, false, name));
}
// AUTOMETTA-CONTRACT-END
