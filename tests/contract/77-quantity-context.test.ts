// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/77-quantity-context.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintStyle } from '../../src/style-lint';

const headline = 'hero.headline';
const lead = 'top_block.pills[0].lead';
const text = 'top_block.pills[0].text';

function check(path: typeof headline | typeof lead | typeof text, claim: string, body: string, missing?: string) {
  test(`77: ${missing ? 'block' : 'allow'} ${path} "${claim}" against "${body}"`, () => {
    const issues = lintStyle({
      hero: { headline: path === headline ? claim : 'Survey results' },
      top_block: { kind: 'pills', pills: [{
        lead: path === lead ? claim : 'Survey',
        text: path === text ? claim : 'Results by group',
      }] },
      sections: [{ paragraphs: [body] }],
    });
    if (!missing) return assert.deepEqual(issues, []);
    assert.deepEqual(issues.map(i => [i.check, i.path]), [['number-not-in-body', path]]);
    assert.ok(issues[0].message.includes(missing), issues[0].message);
    if (missing === '12') assert.doesNotMatch(issues[0].message, /\b100\b/);
  });
}

check(headline, 'Output +281.3%', 'Teams produced 281.3% more output.');
check(lead, '+30.3%', 'Teams finished 30.3% more tasks.');
check(text, 'Throughput +41.6%', 'Teams shipped 41.6% more units.');
check(text, 'Output +8.7%', 'Teams produced 8.7% more output.');
check(lead, '+30.3%', 'Change was +30.3%.');
check(headline, 'Share 281.3%', 'The ratio was 281.3%.');

for (const body of [
  'Teams produced 281.3% less output.',
  'The increase was not 281.3% more output.',
  'Change was -281.3%.',
  'Teams produced −281.3% more output.',
  'The ratio was 281.3%.',
  'The ratio was 281.3%. Teams produced 30.3% more output.',
  'Teams produced 281.3% moreish samples.',
  'Teams gained 281.3 percentage points.',
  'Teams took 281.3 ms more time.',
  'Teams produced 281.31% more output.',
  'Teams produced 281.2% more output.',
]) check(headline, 'Output +281.3%', body, '+281.3%');
check(lead, '-30.3%', 'Teams finished 30.3% more tasks.', '-30.3%');
check(text, 'Output +41.6%', 'Teams shipped 41.6% fewer units.', '+41.6%');
check(lead, '+30.3%', 'Teams gained 30.3 percentage points more.', '+30.3%');

check(headline, 'Fortune 100 firms', 'Large firms participated.');
check(lead, 'Fortune 100', 'Large firms participated.');
check(text, 'Fortune 100 firms hired 12 people', 'Firms hired 12 people.');
check(text, 'Fortune 100 firms hired 12 people', 'Firms hired 11 people.', '12');
check(headline, '100 firms', 'Fortune 100 firms participated.', '100');
check(headline, '100 firms', 'We surveyed 100 firms.');
check(lead, '100 firms', 'Large firms participated.', '100');
check(lead, 'Fortune 101', 'Large firms participated.', '101');
check(text, 'Fortune 100% growth', 'Large firms participated.', '100%');
check(text, 'Fortune 1001 firms', 'Large firms participated.', '1001');
check(text, 'MisFortune 100 firms', 'Large firms participated.', '100');
// AUTOMETTA-CONTRACT-END
