// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/82-quantity-forms.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintStyle } from '../../src/style-lint';

const headline = 'hero.headline';
const lead = 'top_block.pills[0].lead';
const text = 'top_block.pills[0].text';

function check(path: typeof headline | typeof lead | typeof text, claim: string, body: string, missing?: string) {
  test(`82: ${missing ? 'block' : 'allow'} ${path} "${claim}" against "${body}"`, () => {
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
    if (claim === '7 companies and 8 teams') assert.doesNotMatch(issues[0].message, /\b7\b/);
    assert.ok(issues[0].message.includes(missing), issues[0].message);
  });
}

for (const [word, digit] of [
  ['Two', '2'], ['three', '3'], ['four', '4'], ['five', '5'],
  ['six', '6'], ['seven', '7'], ['eight', '8'], ['nine', '9'],
]) check(headline, digit + ' companies', word + ' companies participated.');
check(lead, '3 firms', 'We surveyed three firms.');
check(text, '9 teams', 'Nine teams responded.');
for (const body of [
  'Eight companies participated.', 'Seven teams responded.', 'Seven participated.',
  'Seventeen companies.', 'Twenty-seven companies.', 'Twenty seven companies.',
  'One point seven companies.', 'Seven million companies.', 'Seven percent of companies.',
  'Seven-year companies.', 'Minus seven companies.', '−seven companies.',
]) check(headline, '7 companies', body, '7');
check(lead, '1 company', 'One company responded.', '1');
check(lead, '10 teams', 'Ten teams responded.', '10');
check(text, '+7 companies', 'Seven companies responded.', '+7');
check(text, '7%', 'Seven companies responded.', '7%');
check(text, '7 vs Alpha', 'Seven companies responded.', '7 vs Alpha');
check(text, '7 companies and 8 teams', 'Seven companies responded.', '8');

const range = 'Rates were 13.2–53.3%.';
check(headline, '13.2% to 53.3%', range);
check(lead, '13.2–53.3%', 'Rates were 13.2% and 53.3%.');
check(text, '13.2 cases', range, '13.2');
check(text, '13.2–53.3%', 'Rates were 13.2 cases and 53.3%.', '13.2');
check(lead, '13.2%', 'Rates were 13.21–53.3%.', '13.2%');
check(lead, '13.2%', 'Rates were 13.2–53.3 pp.', '13.2%');
check(lead, '13.2%', 'Rates were 13.2 ms vs 53.3%.', '13.2%');
check(lead, '13.2%', 'Rates were 13.2 and 53.3%.', '13.2%');
check(lead, '13.2%', 'Rates were 13.2. Later 53.3%.', '13.2%');
check(lead, '+13.2%', 'Rates were −13.2–53.3%.', '+13.2%');
check(lead, '-13.2%', 'Rates were −13.2–53.3%.');
check(text, '13.2% vs Alpha', range, '13.2% vs Alpha');
check(text, '53.4%', range, '53.4%');

const pair = 'Rates were 10% vs 33%.';
check(headline, '10% vs 33%', pair);
check(lead, '10 vs 33%', pair);
check(text, '10% vs 33', pair);
check(headline, '10% vs 33%', 'Rates were 10 vs 33%.');
check(headline, '10% vs 33%', 'Rates were 10% vs 33.');
check(text, '10% vs. 33%', 'Rates were 10 vs. 33%.');
check(lead, '10 cases', 'Rates were 10 vs 33%.', '10');
check(lead, '33 cases', 'Rates were 10% vs 33.', '33');
check(lead, '10%', 'Rates were 10 vs 33.', '10%');
check(lead, '33%', 'Rates were 10% vs 33 companies.', '33%');
check(lead, '33%', 'Rates were 10% vs 33 ms.', '33%');
check(lead, '10%', 'Rates were $10 vs 33%.', '10%');
check(lead, '10%', 'Rates were 10 cases vs 33%.', '10%');
check(text, '10% vs 33%', 'Rates were 10 vs 34%. Another rate was 33%.', '10% vs 33');
check(text, '10% vs 33%', 'Rates were 10% vs 33 ms. Another rate was 33%.', '10% vs 33');
check(text, '10% vs Alpha', 'Rates were 10 vs 33%.', '10% vs Alpha');
check(text, '+10%', 'Rates were -10 vs 33%.', '+10%');
check(text, '-33%', pair, '-33%');
// AUTOMETTA-CONTRACT-END
