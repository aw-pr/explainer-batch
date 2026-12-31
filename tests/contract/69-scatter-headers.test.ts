// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/69-scatter-headers.md
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchSeries, pageTextFromLines } from '../../contract/chart-gate/match';

const header = 'Model                    TCR TPP ROC WPP MCA S MS Cost ($)                            Rounds';
const first = 'aster-v2.3               72.1   78.4   97.8   48.2     96.9       61.2     91.7      194/260';
const table = [
  header,
  'Group A',
  first,
  'birch-3.2-fast           68.9   70.1   94.8   46.5     95.7       54.9     24.6      181/260',
  'cedar-5                  64.3   78.9   98.1   46.4     94.6       52.1     42.2      165/260',
  'dahlia-4                 62.1   76.4   97.7   41.8     96.5       48.6     18.4      162/260',
  'elm-3.4-pro              64.4   75.3   96.2   35.5     91.8       48.5     21.6      168/260',
  'fir-4-7                  60.5   76.2   98.3   42.1     94.1       47.4     38.6      158/260',
  'Group B',
  'gorse-5.3                65.2   66.3   94.3   43.3     95.6       51.5     21.8      172/260',
  'hazel-k2.8               63.2   75.7   91.9   40.8     92.8       48.0     27.6      167/260',
  'iris-v4                  57.8   72.8   97.4   45.2     95.4       45.3      1.6      151/260',
  'juniper3.8-28b           61.8   71.4   94.6   39.6     95.1       45.3     14.9      156/260',
  'kelp-4-32b               55.5   78.9   96.6   36.8     94.4       42.8      3.4      145/260',
  'larch-4.8-fast           33.4   21.3   84.7   10.6     56.1       14.2      0.7       88/260',
  '',
  'Table 7: Manager leaderboard (%), twelve models across 42 scenarios,',
  'sorted by S MS within each group. Cost ($) is per run. Rounds counts passes out of 260.',
  '',
  '',
  'Subagent-Management Score (%)   61.2    88.8',
];
const points = [
  { x: 91.7, y: 61.2 }, { x: 24.6, y: 54.9 }, { x: 42.2, y: 52.1 },
  { x: 18.4, y: 48.6 }, { x: 21.6, y: 48.5 }, { x: 38.6, y: 47.4 },
  { x: 21.8, y: 51.5 }, { x: 27.6, y: 48.0 }, { x: 1.6, y: 45.3 },
  { x: 14.9, y: 45.3 }, { x: 3.4, y: 42.8 }, { x: 0.7, y: 14.2 },
];

function verify(lines = table, candidate = points, usd = 'USD', percent = '%') {
  const page = pageTextFromLines(9, lines, true);
  return matchSeries({
    x: { label: 'Estimated main-agent API cost per run', type: 'log', unit: usd, values: [] },
    y: { label: 'Subagent-Management Score', unit: percent, scale: 'linear' },
  }, {
    name: 'Manager models', points: candidate, source: { kind: 'table', ref: 'Table 7', page: 9 },
  }, n => n === 9 ? page : null);
}

const replace = (from: string, to: string) => table.map(line => line.replace(from, to));
const reordered = replace('MCA S MS', 'S MS MCA').map(line =>
  line.replace(/(\d+\.\d)       (\d+\.\d)(?= +\d+\.\d +\d+\/260$)/, '$2       $1'));

for (const [name, lines] of [['compressed', table], ['score before MCA', reordered]] as const) {
  test(`69: ${name} matches all twelve pairs`, () => {
    const result = verify(lines);
    assert.equal(result.pass, true, result.reason);
    assert.equal(result.page, 9);
    assert.deepEqual(result.unmatched, []);
  });
}

const substitute = (x: number, y: number) => verify(table, [{ x, y }, ...points.slice(1)]);
const negatives = {
  'swap two costs': () => verify(table, [{ x: 24.6, y: 61.2 }, { x: 91.7, y: 54.9 }, ...points.slice(2)]),
  'transpose axes': () => substitute(61.2, 91.7),
  'invent final score': () => verify(table, [...points.slice(0, 11), { x: 0.7, y: 16.7 }]),
  'MCA as score': () => substitute(91.7, 96.9),
  'rounds as cost': () => substitute(194, 61.2),
  'unrelated plot': () => substitute(88.8, 61.2),
  'missing row': () => verify(table.filter(line => line !== first)),
  'missing cost cell': () => verify(replace('91.7', '    ')),
  'extra unlabelled metric': () => verify(replace('96.9', '96.9  93.4')),
  'score header moved without its data': () => verify(replace('MCA S MS', 'S MS MCA')),
  'duplicate score header': () => verify(replace('MCA S MS', 'S MS S MS')),
  'unrelated score header': () => verify(replace('MCA S MS', 'MCA A BC')),
  'wrong currency': () => verify(table, points, 'EUR'),
  'wrong score unit': () => verify(table, points, 'USD', 'ms'),
  'no table percentage': () => verify(replace('leaderboard (%)', 'leaderboard')),
};
for (const [name, run] of Object.entries(negatives)) {
  test(`69: reject ${name}`, () => assert.equal(run().pass, false, name));
}
// AUTOMETTA-CONTRACT-END
