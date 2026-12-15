import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'explainer-route-costs-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const stateFile = path.join(tmp, 'state.json');
process.env.EXPLAINER_STATE_FILE = stateFile;

const { printStatus } = require('../../src/batch');

function rowFor(input: string, request: Record<string, unknown>): string {
  fs.writeFileSync(stateFile, JSON.stringify({ batches: [{
    id: 'b', provider: 'openai', model: 'm', submitted_at: '2026-12-15T00:00:00Z', status: 'ended',
    requests: { r: { type: 'explainer', input, output: null, error: null, ...request } },
  }] }));
  const lines: string[] = [];
  const log = console.log;
  try {
    console.log = (...args: unknown[]) => { lines.push(args.join(' ')); };
    printStatus('openai');
  } finally { console.log = log; }
  return lines.find(line => line.includes(input))!;
}

test('a request with no returned call adds nothing to the cost', () => {
  for (const result of ['pending', 'errored']) {
    assert.match(rowFor('https://example.org/' + result, { result }),
      /Synthesis\+repair charge=\$0\.0000 equivalent=\$0\.0000 saving=\$0\.0000 known=\$0\.0000$/);
  }
});

test('a saved article without a ledger makes its cost unknown', () => {
  assert.match(rowFor('https://example.org/legacy', { result: 'succeeded', output: 'old.json' }),
    /Synthesis\+repair charge=unknown equivalent=unknown saving=unknown known=\$0\.0000$/);
});
