// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/64-table-evidence.md
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchSeries, pageTextFromLines } from '../../contract/chart-gate/match';

function score(labels: string[], values: number[]) {
  const page = pageTextFromLines(7, [
    'Table 2: RuBench results',
    'Task         Score',
    'Reading      75.8',
    'Reasoning    30.3',
    'Translation  62.4',
    'Grammar      81.7',
  ], true);
  return matchSeries(
    { x: { values: labels } },
    { name: 'Score', values, source: { kind: 'table', ref: 'Table 2', page: 7 } },
    n => n === 7 ? page : null,
  );
}

const tasks = ['Reading', 'Reasoning', 'Translation', 'Grammar'];

test('64: correct rows retain tier A', () => {
  const result = score(tasks, [75.8, 30.3, 62.4, 81.7]);
  assert.equal(result.pass, true);
  assert.equal(result.tier, 'A');
});

test('64: moving labels and values together retains tier A', () => {
  const result = score(['Reasoning', 'Reading', 'Translation', 'Grammar'], [30.3, 75.8, 62.4, 81.7]);
  assert.equal(result.pass, true);
  assert.equal(result.tier, 'A');
});

test('64: fully unrecognised x labels retain the precise tier B fallback', () => {
  const result = score(['L1', 'L2', 'L3', 'L4'], [30.3, 75.8, 62.4, 81.7]);
  assert.equal(result.pass, true);
  assert.equal(result.tier, 'B');
});

test('64: exchanging only the scores of two known rows fails', () => {
  const result = score(tasks, [30.3, 75.8, 62.4, 81.7]);
  assert.equal(result.pass, false, `exchanged scores accepted at tier ${result.tier}`);
});
// AUTOMETTA-CONTRACT-END
