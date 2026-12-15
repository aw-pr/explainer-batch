// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/54-relaxed-prompt.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildSystemPrompt } from '../../src/prompt';

const baseline = buildSystemPrompt();
const relaxed = buildSystemPrompt('relaxed');
const boundary = baseline.indexOf('## Headline rules');

test('54: default remains byte stable after opt-in', () => {
  for (const text of [baseline, buildSystemPrompt()]) {
    assert.equal(createHash('sha256').update(text).digest('hex'),
      'a4ae3b4a7bb0a2c616e5c0eda724af4e2c80bb8f9c8d44ca2245ce0f98706895');
  }
  assert.ok(buildSystemPrompt('relaxed') === relaxed);
});

test('54: keep format, provenance, citation, figures and the generated schema once', () => {
  const block = readFileSync('skill.md', 'utf8').split('<!-- CONTRACT-V2-BEGIN -->\n')[1]
    .split('<!-- CONTRACT-V2-END -->')[0].trim();
  assert.ok(block.length > 1000 && boundary > block.length);
  assert.equal(relaxed.split(block).length, 2);
  assert.doesNotMatch(relaxed, /CONTRACT-V2-|^---\nname:/);
  assert.ok(relaxed.startsWith(baseline.slice(0, boundary)));
});

test('54: retain factual limits and accessible writing', () => {
  const tail = relaxed.slice(boundary);
  for (const rule of [
    'State only what the paper supports.', 'No invented statistics, quotes, metaphors or conclusions.',
    "Match the paper's own confidence and hedges.", 'Headlines and pills claim no more than the body.',
    'Every number in them appears in the body.', 'Write for an intelligent reader from outside the field.',
    'British English',
  ]) assert.ok(tail.includes(rule), rule);
});

test('54: replace ranked choreography and duplicate checklist with a short editorial brief', () => {
  const tail = relaxed.slice(boundary);
  assert.ok(tail.length > 0 && tail.length <= 1200, '54: editorial tail length ' + tail.length);
  assert.doesNotMatch(tail, /Headline rules|ranked order|28 words|Lead each section|End a section|Templates are capped|X, but Y|Banned words|Pre-delivery checklist|\[ \]|^\d+\. /im);
  assert.match(tail, /\b(?:vary|adapt|choose)\b[^.\n]*(?:structure|rhythm|order|pace)/i);
});
// AUTOMETTA-CONTRACT-END
