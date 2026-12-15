// AUTOMETTA-CONTRACT-BEGIN card=stage-cards/63-blind-packets.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

function offlineCommand() {
  const env = require('./src/env');
  const load = env.loadDotEnv;
  env.loadDotEnv = () => load(process.env.HOME);
  const denied = () => { console.log('@forbidden'); throw Error('offline'); };
  globalThis.fetch = denied;
  require('node:net').Socket.prototype.connect = denied;
  require('node:child_process').spawn = denied;
  require('node:child_process').spawnSync = denied;
  const factory = require('./src/trial-subscription');
  factory.createTrialGenerator = async (provider: string, model: string) => {
    console.log('@factory ' + provider + ' ' + model);
    let n = 0;
    return async (q: any) => {
      n++;
      console.log('@call ' + n + ' ' + q.maxTokens + ' ' + JSON.stringify(q.source));
      const doc = require('./tests/unit/fixtures/v2/governed-agents.model-output.json');
      doc.hero.title = n === 1 ? 'Study of control' : 'Study of planning';
      doc.sections[0].paragraphs = ['The authors use robust regression.'];
      return { provider: n === 2 && process.env.DRIFT ? 'claude' : provider,
        route: 'subscription-cli', stage: 'synthesis', model,
        customId: 'sample', attemptId: 'private-' + n, finishReason: 'stop', text: JSON.stringify(doc),
        usage: { in: 10, out: 7, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, source: 'reported' } };
    };
  };
  require('./scripts/editorial-trial');
}

test('63: review packets need an explicit run, complete matching evidence and a fresh destination', t => {
  const manifest = JSON.parse(fs.readFileSync('package.json','utf8'));
  assert.equal(manifest.scripts.trial, 'ts-node scripts/editorial-trial.ts', '63: trial command missing');
  const home = fs.mkdtempSync(path.resolve('.packet-'));
  t.after(() => fs.rmSync(home, { force: true, recursive: true }));
  const source = 'Frozen text on controls.\n';
  const file = path.join(home,'paper.txt');
  const out = path.join(home,'round');
  const blocked = path.join(home,'production');
  fs.writeFileSync(file, source);
  const run = (args: string[], drift = false) => {
    const child = spawnSync(process.execPath, ['--require','ts-node/register','-e',
      '(' + offlineCommand.toString() + ')()', 'scripts/editorial-trial.ts', ...args], {
      encoding: 'utf8', timeout: 20000,
      env: { HOME: home, TMPDIR: home, PATH: home, TS_NODE_TRANSPILE_ONLY: '1',
        EXPLAINER_STATE_FILE: blocked + '/state.json', EXPLAINER_OUTPUT_DIR: blocked,
        WEBSITE_REPO: blocked, EXPLAINER_OBSIDIAN_DIR: blocked, ...(drift ? { DRIFT: 'yes' } : {}) },
    });
    assert.ifError(child.error);
    const log = child.stdout + child.stderr;
    assert.doesNotMatch(log, /@forbidden|private-[12]/);
    assert.equal(fs.existsSync(blocked), false);
    return { code: child.status, events: log.match(/^@.+$/gm) ?? [], log };
  };
  const args = ['--provider','openai','--model','fixture-model','--source',file,'--max-tokens','4096','--out',out];
  const plan = run(args);
  assert.equal(plan.code, 0, plan.log);
  assert.match(plan.log, /2 (?:synthesis )?calls/i);
  assert.deepEqual(plan.events, []);
  assert.equal(fs.existsSync(out), false);
  for (const bad of [args.slice(2), [...args, '--provider','claude'], [...args, '--execut'], [...args.slice(0,7),'0',...args.slice(8)]]) {
    const refused = run([...bad,'--execute']);
    assert.equal(refused.code, 1);
    assert.deepEqual(refused.events, []);
    assert.equal(fs.existsSync(out), false);
  }
  const start = [...args, '--execute'];
  const events = ['@factory openai fixture-model', ...[1,2].map(n => '@call ' + n + ' 4096 ' + JSON.stringify(source))];
  const mismatch = run(start,true);
  assert.deepEqual(mismatch.events,events);
  assert.equal(mismatch.code,1);
  assert.match(mismatch.log,/TRIAL_RECEIPT_MISMATCH/);
  assert.equal(fs.existsSync(out),false);
  const good = run(start);
  assert.equal(good.code,0,good.log);
  assert.deepEqual(good.events,events);
  assert.deepEqual(fs.readdirSync(out).sort(), ['private','reader']);
  const reader = path.join(out,'reader');
  assert.deepEqual(fs.readdirSync(reader).sort(), ['articles.json','scores.json']);
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(out,f),'utf8'));
  const articles = read('reader/articles.json');
  const scores = read('reader/scores.json');
  const audit = read('private/audit.json');
  assert.doesNotMatch(JSON.stringify([articles,scores]), /fixture-model|private-[12]|subscription-cli|banned-phrase|needs_review|promptSha256|sourceSha256|advisory|strict|relaxed/);
  assert.deepEqual(articles.map((r: any) => r.label), ['A','B','C','D']);
  assert.deepEqual(Object.keys(audit.key).sort(), ['A','B','C','D']);
  assert.equal(audit.receipts.length,2);
  const variants = new Set();
  for (const { label, article } of articles) {
    const entry = audit.key[label];
    variants.add(entry.prompt + '/' + entry.policy);
    assert.equal(entry.sourceSha256, createHash('sha256').update(source).digest('hex'));
    assert.equal(entry.status, entry.policy === 'strict' ? 'needs_review' : 'succeeded');
    const raw = audit.receipts.find((r: any) => r.attemptId === entry.attemptId);
    assert.equal(raw.model,'fixture-model');
    assert.equal(raw.usage.in,10);
    assert.equal(article.hero.title,JSON.parse(raw.text).hero.title);
    assert.equal(article.hero.title,entry.prompt === 'default' ? 'Study of control' : 'Study of planning');
    assert.deepEqual(scores[label], { clarity: null, specificity: null, repetition: null, usefulness: null,
      unsupportedClaims: [], missingCaveats: [], evidence: [] });
  }
  assert.equal(variants.size,4);
  const retry = run(start);
  assert.equal(retry.code,1);
  assert.deepEqual(retry.events,[]);
  assert.deepEqual(read('private/audit.json'), audit);
});
// AUTOMETTA-CONTRACT-END
