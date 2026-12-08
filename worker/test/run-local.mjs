#!/usr/bin/env node
// Boots the Worker under `wrangler dev` against a throwaway local D1, applies the schema,
// runs the full read + write smoke suite, then shuts everything down.
//
//   node worker/test/run-local.mjs          (from the repo root; needs website/node_modules and website/dist)

import { spawn, spawnSync } from 'node:child_process';
import { rmSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WRANGLER = join(ROOT, 'website', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
// Unique per run so a still-running `wrangler dev` holding an older state dir never blocks the suite.
const STATE = join(ROOT, '.wrangler', `smoke-state-${process.pid}-${Date.now()}`);
const PORT = process.env.SMOKE_PORT || '8799';
const BASE = `http://127.0.0.1:${PORT}`;
const OPERATOR_TOKEN = randomBytes(24).toString('hex');

if (!existsSync(WRANGLER)) {
  console.error('wrangler not found: run `npm --prefix website install` first.');
  process.exit(2);
}
if (!existsSync(join(ROOT, 'website', 'dist', 'index.html'))) {
  console.error('website/dist missing: run `npm --prefix website run build` first.');
  process.exit(2);
}

rmSync(STATE, { recursive: true, force: true });

const schema = spawnSync(
  process.execPath,
  [WRANGLER, 'd1', 'execute', 'the-big-council-db', '--local', '--persist-to', STATE, '--file', 'worker/schema.sql'],
  { cwd: ROOT, stdio: 'inherit', env: { ...process.env, CI: '1' } }
);
if (schema.status !== 0) process.exit(schema.status ?? 1);

const dev = spawn(
  process.execPath,
  [
    WRANGLER, 'dev', '--local', '--ip', '127.0.0.1', '--port', PORT, '--persist-to', STATE,
    '--var', `OPERATOR_TOKEN:${OPERATOR_TOKEN}`, '--var', 'ALIAS_SECRET:smoke-test-alias-secret', '--var', 'STANDING_RATER_MIN_AGE:0', '--var', 'WEB_ASK_POW_BITS:8', '--var', 'WEB_ASK_SKIP_MINUTE_LIMIT:1',
  ],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } }
);
let devLog = '';
dev.stdout.on('data', (d) => (devLog += d));
dev.stderr.on('data', (d) => (devLog += d));

function stop() {
  if (dev.exitCode === null) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(dev.pid), '/T', '/F'], { stdio: 'ignore' });
    else dev.kill('SIGTERM');
  }
  try {
    rmSync(STATE, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* best effort: the OS may still hold the SQLite file for a moment */
  }
}
process.on('exit', stop);
process.on('SIGINT', () => process.exit(130));

async function waitReady(timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (dev.exitCode !== null) throw new Error(`wrangler dev exited early:\n${devLog}`);
    try {
      const r = await fetch(`${BASE}/api/v1/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`wrangler dev did not become ready in ${timeoutMs} ms:\n${devLog}`);
}

try {
  await waitReady();
  const run = spawnSync(process.execPath, [join(ROOT, 'worker', 'test', 'smoke.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, BASE_URL: BASE, OPERATOR_TOKEN, WRITE: '1' },
  });
  stop();
  if (run.status !== 0 && /Error|exception/i.test(devLog)) console.log(`\n--- wrangler dev log ---\n${devLog.slice(-4000)}`);
  process.exit(run.status ?? 1);
} catch (err) {
  console.error(err.message);
  stop();
  process.exit(1);
}
