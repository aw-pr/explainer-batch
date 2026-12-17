import test from 'node:test';
import assert from 'node:assert/strict';
import { ChartInput, matchSeries, pageTextFromLines, SeriesInput } from '../../contract/chart-gate/match';

function run(chart: ChartInput, series: SeriesInput, lines: string[]) {
  const page = pageTextFromLines(4, lines, true);
  return matchSeries(chart, series, n => (n === 4 ? page : null));
}

const header = '  Category              Before     After    Change';
const body = [
  '  Parser faults            10.50     12.75     +2.25 ↑',
  '  Memory faults             8.40      6.10     −2.30 ↓',
];
function changeChart(values: number[], ref: string, lines: string[], label = 'Change in faults') {
  return run(
    { x: { type: 'category', label: 'Category', values: ['Parser fault', 'Memory fault'] },
      y: { label, unit: 'faults per month' } },
    { name: label, values, source: { kind: 'table', ref, page: 4 } },
    lines,
  );
}

test('printed tables: a sentence ending in a cross-reference does not become the cited caption', () => {
  const lines = ['The categories are explained in the appendix. See', 'Table 6 for the monthly fault counts.', '',
    'Table 6: Change in monthly faults', header, ...body];
  const result = changeChart([2.25, -2.3], 'Table 6', lines);
  assert.equal(result.pass, true, result.reason);
  assert.equal(result.tier, 'A');
  assert.equal(changeChart([2.25, -2.3], 'Table 6', lines.slice(0, 2)).pass, false);
});

test('printed tables: a lowercase caption after a data row still opens the next table', () => {
  for (const next of ['Table 7 continued', 'Table 7 other categories']) {
    const lines = ['Table 6: Change in monthly faults', header, body[0], next, header, body[1]];
    assert.equal(changeChart([2.25, -2.3], 'Table 6', lines).pass, false, next);
  }
});

test('printed tables: a plural "Changes" label reads only the Change column', () => {
  const lines = ['Table 6: Changes in monthly faults', header + '     Notes',
    body[0] + '     8.40 elsewhere', body[1] + '     2.25 elsewhere'];
  assert.equal(changeChart([2.25, -2.3], 'Table 6', lines, 'Changes in faults').pass, true);
  assert.equal(changeChart([-2.3, 2.25], 'Table 6', lines, 'Changes in faults').pass, false);
});

test('printed tables: an arrow that disagrees with the printed sign is not a change cell', () => {
  const lines = ['Table 6: Change in monthly faults', header, body[0], body[1].replace('↓', '↑')];
  assert.equal(changeChart([2.25, -2.3], 'Table 6', lines).pass, false);
});

test('printed tables: a stated period must be the caption period', () => {
  const lines = ['Table 6: Change in monthly faults', header, ...body];
  const yearly = run(
    { x: { type: 'category', label: 'Category', values: ['Parser fault', 'Memory fault'] },
      y: { label: 'Change in faults', unit: 'faults per year' } },
    { name: 'Change', values: [2.25, -2.3], source: { kind: 'table', ref: 'Table 6', page: 4 } },
    lines,
  );
  assert.equal(yearly.pass, false);
});

test('printed tables: only unqualified coverage in percent and the assessed-capability share select Cov.', () => {
  const assessment = (note: string, label = 'Share of applicable capabilities assessed') => run(
    { x: { label, unit: '%', type: 'linear', values: [] },
      y: { label: 'Overall score', unit: 'points out of 100', scale: 'linear' } },
    { name: 'Releases', points: [{ x: 61, y: 28.7 }, { x: 80, y: 32.5 }], source: { kind: 'table', ref: 'Table S3', page: 4 } },
    ['Table S3: Assessment results', note, '',
      'Repository    Stars    S     Bounds    Cov. Low Commit',
      'garden/ash    1,843 28.7 25.8–40.1 61.0 yes  f32d9d223f62',
      'garden/birch  2,168 32.5 31.9–32.5 80.0      5e432a2ce717'],
  );
  const plain = assessment('Rows are flagged low for coverage below 70%.');
  assert.equal(plain.pass, true, plain.reason);
  assert.equal(assessment('Rows are flagged low for coverage below 70 percent.').pass, true);
  assert.equal(assessment('Rows are flagged low for branch coverage below 70%.').pass, false);
  assert.equal(assessment('Rows are flagged low for branch coverage below 70 percent.').pass, false);
  assert.equal(assessment('Rows are flagged low for coverage of branches below 70 percent.').pass, false);
  assert.equal(assessment('Rows are flagged low for coverage of tests below 70%.').pass, false);
  assert.equal(assessment('Rows are flagged low for coverage below 70%.', 'Branch coverage').pass, false);
  assert.equal(assessment('Rows are flagged low for coverage below 70%.', 'Coverage').pass, true);
  assert.equal(assessment('Rows are flagged low for coverage below 70%.', 'Stars assessed').pass, false);
});

test('printed tables: a time denominator other than the caption period is a different unit', () => {
  const lines = ['Table 6: Change in monthly faults', header, ...body];
  const rate = (unit: string) => run(
    { x: { type: 'category', label: 'Category', values: ['Parser fault', 'Memory fault'] },
      y: { label: 'Change in faults', unit } },
    { name: 'Change', values: [2.25, -2.3], source: { kind: 'table', ref: 'Table 6', page: 4 } },
    lines,
  ).pass;
  assert.equal(rate('faults per month'), true);
  for (const unit of ['faults per second', 'faults per millisecond', 'faults per fortnight', 'faults per quarter', 'faults/s']) {
    assert.equal(rate(unit), false, unit);
  }
});

test('printed tables: a lowercase caption after prose without reference language opens the next table', () => {
  const lines = ['Table 6: Change in monthly faults', header, body[0],
    'Other categories are reported in the following table', 'Table 7 monthly faults for other categories', header, body[1]];
  assert.equal(changeChart([2.25, -2.3], 'Table 6', lines).pass, false);
});

test('printed tables: a change rate may add only the caption period and the averaging unit, once each', () => {
  const lines = ['Table 6: Change in monthly faults', header, ...body];
  const rate = (unit: string) => run(
    { x: { type: 'category', label: 'Category', values: ['Parser fault', 'Memory fault'] },
      y: { label: 'Change in faults', unit } },
    { name: 'Change', values: [2.25, -2.3], source: { kind: 'table', ref: 'Table 6', page: 4 } },
    lines,
  );
  for (const unit of ['faults per repository per month', 'faults/repository/month', 'faults per month']) {
    const result = rate(unit);
    assert.equal(result.pass, true, unit);
    assert.equal(result.tier, 'A', unit);
  }
  for (const unit of ['faults per 1000 lines of code per month', 'faults per repository per line of code per month',
    'faults per repository per kilogram per month', 'faults per KLOC per month', 'faults/1000 LOC/month', 'faults/kg/month',
    'faults per 100 repositories per month', 'faults per repository per repository per month', 'faults per month per month',
    'faults per month normalised by KLOC', 'faults per repository-month', 'faults per repository per month normalised',
    'faults per month (%)', '% faults per month', 'faults per repository per month %']) {
    const result = rate(unit);
    assert.equal(result.pass, false, unit);
    assert.equal(result.tier, undefined, unit);
  }
});

test('printed tables: a definition of another coverage metric is not Cov. evidence', () => {
  const assessment = (note: string, label = 'Applicable capabilities assessed') => run(
    { x: { label, unit: '%', type: 'linear', values: [] },
      y: { label: 'Overall score', unit: 'points out of 100', scale: 'linear' } },
    { name: 'Releases', points: [{ x: 61, y: 28.7 }, { x: 80, y: 32.5 }], source: { kind: 'table', ref: 'Table S3', page: 4 } },
    ['Table S3: Assessment results', note, '',
      'Repository    Stars    S     Bounds    Cov. Low Commit',
      'garden/ash    1,843 28.7 25.8–40.1 61.0 yes  f32d9d223f62',
      'garden/birch  2,168 32.5 31.9–32.5 80.0      5e432a2ce717'],
  );
  const flag = ' Rows are flagged low below 70 percent or for fewer than 20 counted capabilities.';
  for (const label of ['Applicable capabilities assessed', 'Coverage: share of applicable capabilities assessed']) {
    for (const object of ['branches', 'tests']) {
      const result = assessment(`Coverage is the percentage of ${object}.${flag}`, label);
      assert.equal(result.pass, false, object);
      assert.equal(result.tier, undefined, object);
    }
    const good = assessment(`Coverage is the percentage of applicable capabilities assessed.${flag}`, label);
    assert.equal(good.pass, true, good.reason);
    assert.equal(good.tier, 'A');
  }
  for (const note of ['Coverage is the percentage of branches. Rows are flagged low for coverage below 70%.',
    'Coverage, the percentage of branches, flags rows below 70 percent.', 'Coverage was measured over branches.',
    'Coverage is the share of tests assessed. Coverage below 70% is flagged.', 'Branch tests determine coverage.',
    'We report coverage as the share of branches.',
    'Branch coverage is reported in the Cov. column. Rows are flagged low for coverage below 70%.',
    'Coverage here means branch coverage. Rows are flagged low for coverage below 70%.',
    'Coverage (branches exercised) is flagged below 70 percent.',
    'Cov. is the percentage of branches. Rows are flagged low for coverage below 70%.']) {
    assert.equal(assessment(note).pass, false, note);
  }
  for (const label of ['Coverage: share of branches', 'Coverage (% of tests)', 'Coverage: branches assessed']) {
    assert.equal(assessment('Rows are flagged low for coverage below 70%.', label).pass, false, label);
  }
  assert.equal(assessment('Coverage is the percentage assessed. Rows are flagged low.').pass, true);
  assert.equal(assessment('Rows are flagged low for coverage below 70%.', 'Coverage, %').pass, true);
});

const warningLabels = ['Naming conventions', 'Code hygiene', 'Logic errors'];
const warningChanges = [21.32, 16.15, 2.09];
const warningHeader = '  Category                         Pre Mean   Post Mean   Change          Discussion';
const warningRows = [
  '  Naming Conventions                   12.15      33.48   +21.32 ↑        16.15 elsewhere',
  '  Code Hygiene                          6.58      22.72   +16.15 ↑        21.32 elsewhere',
  '  Logic Error                           7.57       9.66    +2.09 ↑',
];
const warningCaption = [
  'Table 3: Change in monthly new warnings by category.                     The next section discusses examples.',
  'The averages describe the period before and after adoption. See         Other results follow.',
  'Table 5 for the definition of each category.                             See also Table 9.',
  '',
];
function warnings(unit: string, caption = warningCaption) {
  return run(
    { x: { type: 'category', label: 'Warning category', values: warningLabels },
      y: { label: 'Change in new warnings', unit } },
    { name: 'Change in monthly warnings', values: warningChanges, source: { kind: 'table', ref: 'Table 3', page: 4 } },
    [...caption, warningHeader, ...warningRows],
  );
}

test('printed tables: the change unit counts only the measured phrase of the cited caption', () => {
  for (const caption of [warningCaption, warningCaption.filter((_, index) => index !== 2)]) {
    for (const unit of ['warnings per repository per month', 'warnings per month', 'new warnings per month',
      'new warnings/repository/month', 'monthly new warnings']) {
      const result = warnings(unit, caption);
      assert.equal(result.pass, true, `${unit}: ${result.reason}`);
      assert.equal(result.tier, 'A', unit);
    }
    for (const unit of ['category per month', 'category/month', 'period per month', 'definition per month',
      'category warnings per month', 'adoption per month', 'examples per month', 'warnings per category per month']) {
      const result = warnings(unit, caption);
      assert.equal(result.pass, false, unit);
      assert.equal(result.tier, undefined, unit);
    }
    const yearly = caption.map(line => line.replace('the period before', 'the year before'));
    assert.equal(warnings('warnings per year', yearly).tier, undefined);
    assert.equal(warnings('warnings per year', yearly).pass, false);
    assert.equal(warnings('warnings per month', yearly).tier, 'A');
  }
});

test('printed tables: a caption wrapped inside its measured phrase keeps it', () => {
  for (const wrapped of [['Table 3: Change in monthly new', 'warnings by category.'],
    ['Table 3: Change in monthly new warn-', 'ings by category.']]) {
    const caption = [...wrapped, 'The averages describe the year before and after adoption.', ''];
    const result = warnings('new warnings per repository per month', caption);
    assert.equal(result.pass, true, result.reason);
    assert.equal(result.tier, 'A');
    assert.equal(warnings('category warnings per month', caption).pass, false);
    assert.equal(warnings('warnings per year', caption).pass, false);
  }
  assert.equal(warnings('warnings per month', ['Table 3: Monthly new warnings by category.', '']).pass, false);
});

test('printed tables: the measured phrase ends at an unpunctuated title line and at punctuation', () => {
  for (const caption of [['Table 3: Change in monthly new warnings', 'Each row is one category', ''],
    ['Table 3: Change in monthly new warnings, category level', ''],
    ['Table 3: Change in monthly new warnings (category level)', ''],
    ['Table 3: Change in monthly new warnings — category level', '']]) {
    const result = warnings('warnings per month', caption);
    assert.equal(result.pass, true, `${caption[0]}: ${result.reason}`);
    assert.equal(result.tier, 'A', caption[0]);
    for (const unit of ['category per month', 'level per month', 'category level per month']) {
      assert.equal(warnings(unit, caption).pass, false, `${caption[0]}: ${unit}`);
      assert.equal(warnings(unit, caption).tier, undefined, `${caption[0]}: ${unit}`);
    }
  }
});

const assessmentHeader = 'Repository                Stars    S     Bounds    Cov. Low Commit';
function coverageNote(note: string | string[], label: string, score: string, unit: string) {
  return run(
    { x: { label, unit: '%', type: 'linear', values: [] }, y: { label: score, unit, scale: 'linear' } },
    { name: 'Releases', points: [{ x: 61, y: 28.7 }, { x: 80, y: 32.5 }], source: { kind: 'table', ref: 'Table S3', page: 4 } },
    ['Table S3: Assessment results listed by repository.', 'The headline score S appears with its bounds.', ...[note].flat(),
      'The commit is abbreviated.', '', assessmentHeader,
      'garden/ash                1,843 28.7 25.8–40.1 61.0 yes  f32d9d223f62',
      'garden/birch             22,168 32.5 31.9–32.5 80.0      5e432a2ce717'],
  );
}

test('printed tables: every coverage clause must be a complete supported form', () => {
  for (const [label, score, unit] of [
    ['Applicable capabilities assessed', 'Overall engineering score', 'points out of 100'],
    ['Coverage: share of applicable capabilities assessed', 'Headline score S (0 to 100)', 'points'],
  ]) {
    for (const note of ['The table uses a low flag for coverage below 70% or fewer than 20 counted capabilities.',
      ['The table uses a low flag for coverage below', '70% or fewer than 20 counted capabilities.'],
      ['Rows are flagged low for cover-', 'age below 70 percent.'],
      'Coverage is the percentage assessed.', 'Coverage is the percentage of applicable capabilities assessed.',
      'Rows with coverage below 70 percent are flagged low.', 'Coverage below 70% is flagged.',
      'Coverage is the percentage assessed; rows are flagged low for coverage below 70%.']) {
      const result = coverageNote(note, label, score, unit);
      assert.equal(result.pass, true, `${note}: ${result.reason}`);
      assert.equal(result.tier, 'A', note);
    }
    for (const note of ['Coverage is reported in percent, using branches as the denominator.',
      'Coverage is the percentage assessed, namely branches exercised.',
      'Coverage below 70%, measured over branches, is flagged.',
      ['Coverage below 70%, measured over', 'branches, is flagged.'],
      ['Rows are flagged low for branch cover-', 'age below 70 percent.'],
      'Coverage is the percentage assessed; it measures branches exercised.',
      'Coverage is the percentage assessed; It measures branches exercised.',
      'Coverage is the percentage assessed. It measures branches exercised.',
      'Coverage is the percentage assessed (branches exercised).',
      'Coverage is the percentage assessed: branches exercised.',
      'The table uses a low flag for coverage below 70% of branches.',
      'The table uses a low flag for coverage below 170%.']) {
      const result = coverageNote(note, label, score, unit);
      assert.equal(result.pass, false, note);
      assert.equal(result.tier, undefined, note);
    }
  }
});

test('printed tables: title case wrapping preserves the complete measure independently of the unit', () => {
  for (const remainder of [warningCaption.slice(1), [warningCaption[1], '']]) {
    for (const lines of [
      ['Table 3: Change in Monthly New Warnings by Category.'],
      ['Table 3: Change in Monthly New', 'Warnings by Category.'],
      ['Table 3: Change in Monthly', 'New Warnings', 'By Category.'],
      ['Table 3: Change in Monthly New', 'Warnings'],
    ]) {
      const caption = [...lines, ...remainder];
      for (const unit of ['warnings per repository per month', 'new warnings per month']) {
        assert.equal(warnings(unit, caption).tier, 'A', JSON.stringify([caption, unit]));
      }
      for (const unit of ['new per month', 'category per month', 'warnings per year', 'period per month']) {
        const result = warnings(unit, caption);
        assert.equal(result.pass, false, JSON.stringify([caption, unit]));
        assert.equal(result.tier, undefined);
      }
    }
  }
});

test('printed tables: adjacent definitions retain the coverage population across sentences', () => {
  for (const [label, score, unit] of [
    ['Applicable capabilities assessed', 'Overall engineering score', 'points out of 100'],
    ['Coverage: share of applicable capabilities assessed', 'Headline score S (0 to 100)', 'points'],
  ]) {
    const check = (tail: string) => coverageNote('Coverage is the percentage assessed. ' + tail, label, score, unit);
    for (const tail of ['The percentage measures branches exercised.', 'The denominator is branches exercised.',
      'The percentage is calculated over projects.', 'Denominator: files processed.',
      'The percentage of applicable capabilities assessed is based on other projects.']) {
      const result = check(tail);
      assert.equal(result.pass, false, tail);
      assert.equal(result.tier, undefined);
    }
    for (const tail of ['The denominator is the number of applicable capabilities.',
      'The percentage measures the share of applicable capabilities assessed.',
      'The licence and commit are recorded separately.', 'Rows are flagged low below 70 percent.']) {
      assert.equal(check(tail).tier, 'A', tail);
    }
  }
});
