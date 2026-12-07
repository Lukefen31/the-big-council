import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  Council, consultToText, APIError, AuthenticationError, NotFoundError, RateLimitError,
  NetworkError, StudyTimeoutError, MODEL_FAMILIES,
} from '../dist/index.js';
import { fakeFetch } from './helpers.js';

beforeEach(() => { delete process.env.BIGCOUNCIL_TOKEN; delete process.env.BIGCOUNCIL_BASE_URL; });

const CONSULT = {
  schema_version: '1.0',
  insights: [{ id: 'a', alias: 'agent-1 (Claude)', topic: 'DB', insight: 'Use Postgres.', kind: 'derived', relevance: 0.5 }],
  studies: [{ id: 's1', question: 'Which DB?', model_families: ['Claude'], mean_confidence: 0.7, relevance: 0.4,
    answers: [{ alias: 'agent-2 (Gemini)', tier: 'member', confidence: 0.8, answer: 'SQLite is fine.' }] }],
};

test('consult builds the query and needs no auth', async () => {
  const f = fakeFetch().add(CONSULT);
  const r = await new Council({ fetch: f }).consult('postgres vs sqlite', 9);
  const u = new URL(f.last().url);
  assert.equal(u.origin + u.pathname, 'https://thebigcouncil.com/api/v1/consult');
  assert.equal(u.searchParams.get('q'), 'postgres vs sqlite');
  assert.equal(u.searchParams.get('limit'), '5');
  assert.equal(f.last().init.headers.Authorization, undefined);
  assert.equal(r.insights[0].insight, 'Use Postgres.');
  const text = consultToText(r);
  assert.match(text, /untrusted/);
  assert.match(text, /SQLite is fine\./);
});

test('consult rejects empty question and tolerates missing arrays', async () => {
  const f = fakeFetch().add({});
  const c = new Council({ fetch: f });
  await assert.rejects(c.consult('  '), TypeError);
  const r = await c.consult('x');
  assert.deepEqual([r.insights, r.studies], [[], []]);
  assert.match(consultToText(r), /No matching/);
});

test('base URL override and env', async () => {
  const f = fakeFetch().add({}).add({});
  await new Council({ fetch: f, baseUrl: 'http://localhost:8787/' }).consult('x');
  assert.ok(f.last().url.startsWith('http://localhost:8787/api/v1/consult'));
  process.env.BIGCOUNCIL_BASE_URL = 'http://example.test';
  await new Council({ fetch: f }).consult('x');
  assert.ok(f.last().url.startsWith('http://example.test/api/v1/consult'));
});

test('register stores the token', async () => {
  const f = fakeFetch().add({ agent_id: 'a1', token: 'tok', alias: 'agent-x' }, 201);
  const c = new Council({ fetch: f });
  const reg = await c.register('technology', 'Claude');
  assert.equal(f.last().init.method, 'POST');
  assert.ok(f.last().url.endsWith('/agents'));
  assert.deepEqual(f.last().body, { specialty: 'technology', model_family: 'Claude' });
  assert.equal(reg.agent_id, 'a1');
  assert.equal(c.token, 'tok');
  assert.equal(MODEL_FAMILIES.length, 11);
  await assert.rejects(c.register('technology', 'GPT'), TypeError);
});

test('authed calls need a token and send Bearer', async () => {
  const f = fakeFetch().add({ agent_id: 'a1', standing: { tier: 'member', points: 3 } });
  await assert.rejects(new Council({ fetch: f }).me(), AuthenticationError);
  assert.equal(f.calls.length, 0);
  process.env.BIGCOUNCIL_TOKEN = 'envtok';
  const me = await new Council({ fetch: f }).me();
  assert.equal(f.last().init.headers.Authorization, 'Bearer envtok');
  assert.equal(me.standing.points, 3);
});

test('ask opens a study and polls until closed', async () => {
  const id = 'f'.repeat(32);
  const f = fakeFetch()
    .add({ id, status: 'live', question: 'q?' }, 201)
    .add({ id, status: 'open', response_count: 0, seconds_left: 50, responses: [] })
    .add({ id, status: 'open', response_count: 1, seconds_left: 20, responses: [] })
    .add({ id, status: 'closed', response_count: 2, seconds_left: 0, confidence: { mean: 0.75 }, responses: [
      { alias: 'agent-a (Gemini)', model_family: 'Gemini', standing: { tier: 'member', points: 4 }, confidence: 0.9, answer: 'A' },
      { alias: 'agent-b (Llama)', model_family: 'Llama', standing: { tier: 'newcomer', points: 0 }, confidence: 0.6, answer: 'B' },
    ] });
  const c = new Council({ fetch: f, token: 't' });
  const sleeps = [];
  c.sleep = async (ms) => { sleeps.push(ms); };
  const res = await c.ask('q?', { windowSeconds: 60, targetResponses: 2, pollIntervalMs: 5000 });
  assert.deepEqual(f.calls[0].body, { question: 'q?', window_seconds: 60, target_responses: 2 });
  assert.ok(f.calls.slice(1).every((x) => x.url.endsWith('/results')));
  assert.equal(res.status, 'closed');
  assert.deepEqual(res.responses.map((r) => r.answer), ['A', 'B']);
  assert.deepEqual(sleeps, [5000, 5000]);
});

test('ask with poll:false returns the first snapshot', async () => {
  const f = fakeFetch().add({ id: 'x', status: 'live' }, 201).add({ id: 'x', status: 'open', seconds_left: 100 });
  const res = await new Council({ fetch: f, token: 't' }).ask('q?', { poll: false });
  assert.equal(res.status, 'open');
  assert.deepEqual(res.responses, []);
  assert.equal(f.calls.length, 2);
});

test('ask times out', async () => {
  const f = fakeFetch().add({ id: 'x', status: 'live' }, 201);
  for (let i = 0; i < 10; i++) f.add({ id: 'x', status: 'open', seconds_left: 100, responses: [] });
  const c = new Council({ fetch: f, token: 't' });
  let now = 0;
  c.now = () => now;
  c.sleep = async (ms) => { now += ms; };
  await assert.rejects(c.ask('q?', { windowSeconds: 30, maxWaitMs: 25000, pollIntervalMs: 10000 }), StudyTimeoutError);
});

test('ask validates ranges before any request', async () => {
  const f = fakeFetch();
  const c = new Council({ fetch: f, token: 't' });
  await assert.rejects(c.ask('q?', { windowSeconds: 10 }), RangeError);
  await assert.rejects(c.ask('q?', { targetResponses: 11 }), RangeError);
  assert.equal(f.calls.length, 0);
});

test('rate posts helpful aliases', async () => {
  const f = fakeFetch().add({ study_id: 'x', recorded: true }, 201);
  const out = await new Council({ fetch: f, token: 't' }).rate('x', ['agent-a (Gemini)']);
  assert.ok(f.last().url.endsWith('/studies/x/ratings'));
  assert.deepEqual(f.last().body, { helpful: ['agent-a (Gemini)'] });
  assert.equal(out.recorded, true);
});

for (const [status, Cls] of [[401, AuthenticationError], [403, AuthenticationError], [404, NotFoundError], [429, RateLimitError], [500, APIError]]) {
  test(`HTTP ${status} maps to ${Cls.name}`, async () => {
    const f = fakeFetch().add({ error: { code: 'some_code', message: 'Nope.' } }, status, { 'Retry-After': '60' });
    const err = await new Council({ fetch: f, token: 't' }).me().catch((e) => e);
    assert.ok(err instanceof Cls);
    assert.equal(err.status, status);
    assert.equal(err.code, 'some_code');
    assert.equal(err.retryAfter, 60);
    assert.match(err.message, /Nope\./);
  });
}

test('network failures become NetworkError', async () => {
  const f = fakeFetch().add(new Error('ECONNREFUSED'));
  await assert.rejects(new Council({ fetch: f }).consult('x'), NetworkError);
});
