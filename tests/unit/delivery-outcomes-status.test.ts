import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-status-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const stateFile = path.join(tmp, 'state.json');
process.env.EXPLAINER_STATE_FILE = stateFile;

const { printStatus } = require('../../src/batch');

function request(input: string, extra: Record<string, unknown>) {
  return { type: 'explainer', input, output: null, result: 'succeeded', error: null, ...extra };
}

function statusLines(requests: Record<string, unknown>): string[] {
  fs.writeFileSync(stateFile, JSON.stringify({ batches: [{
    id: 'sync_claude_1', provider: 'claude', model: 'm', submitted_at: '2026-12-15T00:00:00Z',
    status: 'ended', requests,
  }] }));
  const lines: string[] = [];
  const log = console.log;
  try {
    console.log = (...args: unknown[]) => { lines.push(args.join(' ')); };
    printStatus('claude');
  } finally { console.log = log; }
  return lines;
}

test('status counts editorial and delivery outcomes independently', () => {
  const lines = statusLines({
    review: request('https://example.org/review', {
      output: 'review/a.json', editorial: 'needs_review',
      destinations: { output: 'written', staging: 'skipped', mirror: 'skipped' },
    }),
    staging: request('https://example.org/staging', {
      output: 'b.json', editorial: 'succeeded',
      destinations: { output: 'written', staging: 'failed', mirror: 'written' },
    }),
    both: request('https://example.org/both', {
      output: 'c.json', editorial: 'succeeded',
      destinations: { output: 'written', staging: 'failed', mirror: 'failed' },
    }),
  });
  const summary = lines.find(line => line.includes('Explainers:'))!;
  assert.match(summary, /3 succeeded, 0 errored/);
  assert.match(summary, /\b2 ready, 1 needs_review\b/);
  assert.doesNotMatch(summary, /unknown/);
  assert.ok(summary.includes('2 delivery failures'), summary);
  const row = lines.find(line => line.includes('https://example.org/staging'))!;
  assert.ok(row.includes('editorial=succeeded staging=failed mirror=written'), row);
});

test('legacy and errored rows never read as ready or delivered', () => {
  const lines = statusLines({
    legacy: request('https://example.org/legacy', { output: 'old.json' }),
    errored: request('https://example.org/errored', { result: 'errored', error: 'INVALID_JSON: bad' }),
  });
  const summary = lines.find(line => line.includes('Explainers:'))!;
  assert.match(summary, /\b0 ready, 0 needs_review, 1 unknown\b/);
  assert.ok(summary.includes('0 delivery failures'), summary);
  const legacy = lines.find(line => line.includes('https://example.org/legacy'))!;
  assert.ok(legacy.includes('editorial=unknown staging=unknown mirror=unknown'), legacy);
  const errored = lines.find(line => line.includes('https://example.org/errored'))!;
  assert.doesNotMatch(errored, /editorial=|staging=|mirror=/);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')).batches[0].requests.legacy;
  assert.equal('editorial' in saved || 'destinations' in saved, false);
});
