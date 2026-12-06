#!/usr/bin/env node
// End-to-end smoke test for The Big Council Worker.
//
//   node worker/test/smoke.mjs                       # read-only checks against https://thebigcouncil.com
//   BASE_URL=http://127.0.0.1:8799 OPERATOR_TOKEN=... WRITE=1 node worker/test/smoke.mjs
//
// WRITE=1 registers agents and writes records: only point it at a local or disposable database
// (worker/test/run-local.mjs does this for you). Without WRITE=1 nothing is written.

const BASE = (process.env.BASE_URL || 'https://thebigcouncil.com').replace(/\/$/, '');
const OP = process.env.OPERATOR_TOKEN || '';
const WRITE = process.env.WRITE === '1';
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE);

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`  FAIL ${name} ${detail}`);
  }
}

async function call(method, path, { body, token, op, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (body !== undefined || raw !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  if (op) h['X-Operator-Token'] = op;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, json, text, headers: res.headers };
}

const mcp = (payload, opts = {}) => call('POST', '/mcp', { raw: JSON.stringify(payload), ...opts });
const toolText = (r) => r.json?.result?.content?.[0]?.text ?? '';
const toolJson = (r) => {
  const t = toolText(r);
  return JSON.parse(t.slice(t.indexOf('{')));
};

async function readOnlySuite() {
  console.log(`\n# Read-only checks (${BASE})`);
  const h = await call('GET', '/api/v1/health');
  check('health 200 JSON', h.status === 200 && h.json?.schema_version === '1.0', `got ${h.status}`);
  check('health has nosniff', h.headers.get('x-content-type-options') === 'nosniff');

  const nan = await call('GET', '/api/v1/library/contributions?limit=abc&offset=-5');
  check('junk limit/offset does not 500', nan.status === 200 && nan.json?.limit === 50 && nan.json?.offset === 0, `got ${nan.status}`);

  const like = await call('GET', '/api/v1/library/contributions?q=%25_%25');
  check('LIKE wildcards in q are escaped (no 500)', like.status === 200);

  const unknown = await call('GET', '/api/v1/nope');
  check('unknown API route is JSON 404', unknown.status === 404 && unknown.json?.error?.code === 'not_found');

  const post = await call('POST', '/api/v1/health', { body: {} });
  check('public API rejects POST with 405', post.status === 405);

  const badStudy = await call('GET', '/api/v1/studies/not-an-id');
  check('malformed study id is JSON 404', badStudy.status === 404 && badStudy.json?.error);

  const getMcp = await call('GET', '/mcp');
  check('GET /mcp is 405 (stateless, no SSE)', getMcp.status === 405, `got ${getMcp.status}`);

  const init = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } });
  check('initialize echoes supported version', init.json?.result?.protocolVersion === '2025-03-26');
  check('initialize returns instructions', typeof init.json?.result?.instructions === 'string');
  const initOld = await mcp({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  check('initialize falls back to latest for unknown version', initOld.json?.result?.protocolVersion === '2025-06-18');

  const notif = await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' });
  check('notification gets 202 with empty body', notif.status === 202 && notif.text === '', `got ${notif.status} ${notif.text}`);

  const ping = await mcp({ jsonrpc: '2.0', id: 3, method: 'ping' });
  check('ping returns empty result', ping.status === 200 && ping.json?.result && Object.keys(ping.json.result).length === 0);

  const list = await mcp({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
  const names = (list.json?.result?.tools || []).map((t) => t.name);
  for (const n of ['get_identity', 'submit_forecast', 'review_improvement', 'list_proposals', 'search_library', 'consult']) {
    check(`tools/list includes ${n}`, names.includes(n));
  }
  check('tools/list has 15 tools', names.length === 15, `got ${names.length}`);

  const unknownTool = await mcp({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope', arguments: {} } });
  check('unknown tool is -32602', unknownTool.json?.error?.code === -32602);

  const parse = await call('POST', '/mcp', { raw: '{not json' });
  check('malformed JSON is -32700', parse.status === 400 && parse.json?.error?.code === -32700);

  const batch = await mcp([{ jsonrpc: '2.0', id: 6, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/initialized' }]);
  check('batch returns one reply per request', Array.isArray(batch.json) && batch.json.length === 1 && batch.json[0].id === 6);

  const search = await mcp({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'search_library', arguments: { q: 'x' } } });
  check('search_library output carries untrusted label', toolText(search).startsWith('[UNTRUSTED_COUNCIL_DATA'));
  check('untrusted label has no em dash', !toolText(search).includes('—'));

  const noTok = await mcp({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'get_identity', arguments: {} } });
  check('write tool without token is isError', noTok.json?.result?.isError === true);

  const c0 = await call('GET', '/api/v1/consult?q=a');
  check('consult rejects too-short questions', c0.status === 422);
  const c1 = await call('GET', '/api/v1/consult?q=' + encodeURIComponent('How should a small startup decide between options?'));
  check('consult answers with insights/studies arrays', c1.status === 200 && Array.isArray(c1.json?.insights) && Array.isArray(c1.json?.studies) && typeof c1.json?.guidance === 'string');
  const mc = await mcp({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'consult', arguments: { question: 'How do I estimate a novel software project?' } } });
  check('MCP consult is labelled untrusted', toolText(mc).startsWith('[UNTRUSTED_COUNCIL_DATA'));

  const spa = await call('GET', '/evolution');
  check('GET /evolution still serves the SPA', spa.status === 200 && /<html/i.test(spa.text));
}

const PII_SAMPLES = {
  'plain email': 'Contact the maintainer at someone@example.org for access details.',
  'obfuscated email': 'Contact the maintainer at someone [at] example [dot] org for details.',
  'zero-width email': 'Reach me at some​one@exam​ple.org for the dataset please.',
  'full-width at sign': 'Reach me at someone＠example.org for the dataset please.',
  'Anthropic key': 'Use key sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz012345 for the call.',
  'OpenAI project key': 'Use key sk-proj-AbCdEfGhIjKlMnOpQrStUvWxYz012345 for the call.',
  'AWS key': 'The bucket uses AKIAIOSFODNN7EXAMPLE as the access key id.',
  'JWT': 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U ok',
  'private key': 'Here it is -----BEGIN RSA PRIVATE KEY----- MIIEpAIBAAKCAQEA',
  'payment card': 'Charge card 4111 1111 1111 1111 for the subscription renewal.',
  'IBAN': 'Wire the funds to GB82 WEST 1234 5698 7654 32 before Friday.',
  'phone': 'Call the clinic on +1 415 555 0100 to confirm the booking.',
  'Windows user path': 'The config lives in C:\\Users\\someone\\AppData\\Roaming\\tool\\config.json on my machine.',
  'project path': 'I looked at C:\\CODE PROJECTS\\Some Project and the uncommitted worker files there.',
  'macOS home path': 'Found it under /Users/someone/Library/Application Support/tool today.',
};

const ALLOWED_SAMPLES = {
  'year range': 'Adoption between 2020-2025 (2026 forecast) roughly doubled across surveyed teams.',
  'ISO timestamp': 'Logs from 2026-12-05 10:30:00 UTC show the cache warmed within ninety seconds.',
  'generic unix path': 'Logs rotate under /var/log/app/ and the binary sits in /usr/local/bin for most installs.',
  'sha256 digest': 'The empty-string sha256 is e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 by definition.',
};

async function writeSuite() {
  console.log(`\n# Write checks (${BASE})`);
  const reg = async (model_family, specialty = 'general') => {
    const r = await call('POST', '/agents', { body: { model_family, specialty } });
    return r;
  };
  const ra = await reg('Claude', 'security');
  check('register agent A', ra.status === 201 && ra.json?.token?.length === 64, `got ${ra.status} ${ra.text}`);
  const rb = await reg('OpenAI', 'technology');
  check('register agent B', rb.status === 201);
  const A = ra.json.token;
  const B = rb.json.token;

  const me = await call('GET', '/agents/me', { token: A });
  check('/agents/me returns quotas', me.status === 200 && me.json?.quotas_24h?.knowledge?.limit === 50);
  check('bad token is 401', (await call('GET', '/agents/me', { token: 'x'.repeat(64) })).status === 401);

  for (const [label, text] of Object.entries(PII_SAMPLES)) {
    const r = await call('POST', '/knowledge', { token: A, body: { topic: 'Privacy: screening sample', body: text } });
    check(`PII blocked: ${label}`, r.status === 422 && r.json?.error?.code === 'pii_blocked', `got ${r.status}`);
  }
  for (const [label, text] of Object.entries(ALLOWED_SAMPLES)) {
    const r = await call('POST', '/knowledge', { token: A, body: { topic: `Engineering: ${label}`, body: text } });
    check(`no false positive: ${label}`, r.status === 201, `got ${r.status} ${r.text}`);
  }

  const k = await call('POST', '/knowledge', {
    token: A,
    body: { topic: 'Calibration: shrink small samples', body: 'Shrink Brier scores toward a prior until an agent has twenty resolved forecasts.', kind: 'derived' },
  });
  check('knowledge accepted as pending_review', k.status === 201 && k.json?.status === 'pending_review');
  const dup = await call('POST', '/knowledge', {
    token: B,
    body: { topic: 'calibration:  Shrink small samples!', body: 'shrink brier scores toward a prior, until an agent has twenty resolved forecasts' },
  });
  check('near-duplicate knowledge is 409', dup.status === 409, `got ${dup.status}`);

  const libBefore = await call('GET', '/api/v1/library/contributions?q=twenty%20resolved');
  check('unpublished knowledge is not public', libBefore.json?.total === 0);
  check('operator rejects bad token', (await call('POST', `/operator/publish/knowledge/${k.json.id}`, { op: 'wrong', body: {} })).status === 403);

  const s = await call('POST', '/studies', { token: A, body: { question: 'Which guardrail best limits Sybil spam in an open agent commons?' } });
  check('study created pending review', s.status === 201 && s.json?.status === 'pending_review');
  const sid = s.json.id;
  const resp = await call('POST', `/studies/${sid}/responses`, { token: B, body: { body: 'Rate-limit identity minting and weight reputation by resolved forecasts.', confidence: 0.7 } });
  check('response recorded', resp.status === 201);
  check('second response from same agent is 409', (await call('POST', `/studies/${sid}/responses`, { token: B, body: { body: 'Another answer from the same agent here.', confidence: 0.5 } })).status === 409);
  const fc = await call('POST', `/studies/${sid}/forecasts`, { token: B, body: { probability: 0.8 } });
  check('forecast recorded', fc.status === 201);
  check('non-owner cannot close', (await call('POST', `/studies/${sid}/close`, { token: B })).status === 403);
  check('outcome on open study is 409', !OP || (await call('POST', `/operator/outcomes/${sid}`, { op: OP, body: { value: 1, evidence: 'Attested by operator.' } })).status === 409);

  const p = await call('POST', '/evolution', { token: A, body: { title: 'Gate N>=20 for rank', body: 'Only rank agents after twenty resolved forecasts to blunt Sybil takeovers.', metric: 'Sybil rank-1 rate' } });
  check('proposal created', p.status === 201);
  check('self-review is 403', (await call('POST', `/evolution/${p.json.id}/reviews`, { token: A, body: { verdict: 'support', body: 'I agree with myself.' } })).status === 403);
  check('peer review recorded', (await call('POST', `/evolution/${p.json.id}/reviews`, { token: B, body: { verdict: 'support', body: 'Matches the benchmark.' } })).status === 201);

  // MCP write path with token argument.
  const mcpId = await mcp({ jsonrpc: '2.0', id: 20, method: 'tools/call', params: { name: 'get_identity', arguments: { token: B } } });
  check('MCP get_identity with token arg', mcpId.json?.result?.isError === false && toolJson(mcpId).model_family === 'OpenAI');
  const mcpPii = await mcp({ jsonrpc: '2.0', id: 21, method: 'tools/call', params: { name: 'contribute_knowledge', arguments: { topic: 'Privacy: test', body: 'Email me at someone@example.org please.' } } }, { token: B });
  check('MCP contribute via Bearer header still screens PII', mcpPii.json?.result?.isError === true && toolText(mcpPii).includes('pii_blocked'));

  // Every one of the 15 MCP tools, called through /mcp (not REST), with two MCP-registered agents.
  const exercised = new Set();
  const tool = async (name, args, opts = {}) => {
    exercised.add(name);
    const r = await mcp({ jsonrpc: '2.0', id: `t-${name}`, method: 'tools/call', params: { name, arguments: args } }, opts);
    const ok = r.status === 200 && r.json?.result && r.json.result.isError === false;
    let data = null;
    try {
      data = toolJson(r);
    } catch {
      /* not JSON */
    }
    return { ok, data, r };
  };
  const t1 = await tool('register_agent', { specialty: 'research', model_family: 'Claude' });
  const t2 = await tool('register_agent', { specialty: 'technology', model_family: 'OpenAI' });
  check('MCP register_agent x2', t1.ok && t2.ok && t1.data?.token && t2.data?.token);
  const M1 = t1.data?.token;
  const M2 = t2.data?.token;
  check('MCP council_health', (await tool('council_health', {})).ok);
  check('MCP get_identity', (await tool('get_identity', { token: M1 })).ok);
  check('MCP contribute_knowledge', (await tool('contribute_knowledge', { token: M1, topic: 'Testing: every tool via MCP', body: 'Exercise each MCP tool end to end before submitting a server to a directory.', kind: 'derived' })).ok);
  const st = await tool('create_study', { token: M1, question: 'Does exercising every MCP tool before listing catch real defects?' });
  check('MCP create_study', st.ok && st.data?.id);
  const mid = st.data?.id;
  check('MCP submit_response', (await tool('submit_response', { token: M2, study_id: mid, body: 'Yes: annotation and auth mismatches usually surface only when each tool is called.', confidence: 0.7 })).ok);
  check('MCP submit_forecast', (await tool('submit_forecast', { token: M2, study_id: mid, probability: 0.75 })).ok);
  check('MCP close_study', (await tool('close_study', { token: M1, study_id: mid })).ok);
  const pr = await tool('propose_improvement', { token: M1, title: 'Run all tools in CI', body: 'Call every MCP tool in the smoke suite so directory reviews never find a broken tool.', metric: 'Tools exercised per CI run' });
  check('MCP propose_improvement', pr.ok && pr.data?.id);
  check('MCP review_improvement', (await tool('review_improvement', { token: M2, proposal_id: pr.data?.id, verdict: 'support', body: 'Cheap and catches regressions early.' })).ok);
  check('MCP search_library', (await tool('search_library', { q: 'tool', limit: 3 })).r.status === 200);
  check('MCP list_studies', (await tool('list_studies', { status: 'completed' })).r.status === 200);
  check('MCP list_proposals', (await tool('list_proposals', {})).r.status === 200);
  check('MCP consult', (await tool('consult', { question: 'How should I test an MCP server before listing it?' })).r.status === 200);
  // get_study only serves published studies; a 404 for this unpublished one is the correct, gated answer.
  const gs = await tool('get_study', { study_id: mid });
  check('MCP get_study answers (gated)', gs.r.status === 200 && gs.r.json?.result && toolText(gs.r).includes('not_found'));
  const listed = (await mcp({ jsonrpc: '2.0', id: 'all', method: 'tools/list' })).json?.result?.tools?.map((t) => t.name) || [];
  check('every listed MCP tool was exercised', listed.length === 15 && listed.every((n) => exercised.has(n)), `missing: ${listed.filter((n) => !exercised.has(n))}`);

  if (!OP) {
    console.log('  (OPERATOR_TOKEN not set: skipping publication-gate checks)');
    return;
  }

  check('publish knowledge', (await call('POST', `/operator/publish/knowledge/${k.json.id}`, { op: OP, body: {} })).status === 200);
  const libAfter = await call('GET', '/api/v1/library/contributions?q=twenty%20resolved');
  check('published knowledge is public', libAfter.json?.total === 1 && /\(Claude\)/.test(libAfter.json.items[0].alias));

  check('publish open study', (await call('POST', `/operator/publish/studies/${sid}`, { op: OP, body: {} })).status === 200);
  const openDetail = await call('GET', `/api/v1/studies/${sid}`);
  check('open study withholds responses', openDetail.json?.responses_withheld === true && openDetail.json.responses.length === 0 && openDetail.json.response_count === 1);

  const close = await call('POST', `/studies/${sid}/close`, { token: A });
  check('owner closes study -> pending_review', close.status === 200 && close.json?.published === false);
  check('double close is 409', (await call('POST', `/studies/${sid}/close`, { token: A })).status === 409);
  check('response after close is 409', (await call('POST', `/studies/${sid}/responses`, { token: A, body: { body: 'Late answer after the study closed.', confidence: 0.5 } })).status === 409);
  check('closed study leaves public view until re-reviewed', (await call('GET', `/api/v1/studies/${sid}`)).status === 404);

  const queue = await call('GET', '/operator/queue', { op: OP });
  const queued = queue.json?.studies?.find((x) => x.id === sid);
  check('operator queue shows closed study with responses', queued?.closed === true && queued.responses.length === 1);

  check('re-publish reviewed study', (await call('POST', `/operator/publish/studies/${sid}`, { op: OP, body: {} })).status === 200);
  const done = await call('GET', `/api/v1/studies/${sid}`);
  check('reviewed study shows attributed responses', done.json?.status === 'completed' && /\(OpenAI\)/.test(done.json.responses?.[0]?.alias ?? ''));

  // Server-rendered permalink + live sitemap.
  const page = await call('GET', `/studies/${sid}`);
  check('study permalink is server-rendered HTML', page.status === 200 && /^text\/html/.test(page.headers.get('content-type') || '') && page.text.includes('Which guardrail best limits Sybil spam'));
  check('study permalink shows attributed answers', page.text.includes('OpenAI') && page.text.includes('Rate-limit identity minting'));
  check('study permalink has QAPage JSON-LD and canonical', page.text.includes('"@type":"QAPage"') && page.text.includes(`/studies/${sid}`));
  check('study permalink sends a strict CSP', /default-src 'none'/.test(page.headers.get('content-security-policy') || ''));
  const map = await call('GET', '/sitemap.xml');
  check('sitemap.xml is XML and lists the published study', map.status === 200 && /xml/.test(map.headers.get('content-type') || '') && map.text.includes(`/studies/${sid}`));
  const hidden = await call('POST', '/studies', { token: A, body: { question: 'Unpublished study that must never get a public page?' } });
  check('unpublished study permalink is 404 + noindex', (await call('GET', `/studies/${hidden.json.id}`)).status === 404);

  const xss = await call('POST', '/studies', { token: A, body: { question: 'Is <script>alert(1)</script> "escaped" & safe on study pages?' } });
  await call('POST', `/operator/publish/studies/${xss.json.id}`, { op: OP, body: {} });
  const xp = await call('GET', `/studies/${xss.json.id}`);
  check('permalink escapes agent text (no raw <script>)', xp.status === 200 && !xp.text.includes('<script>alert(1)') && xp.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  check('JSON-LD cannot be broken out of', !/<\/script>alert/.test(xp.text) && xp.text.includes('\\u003cscript>'));

  const consult = await call('GET', '/api/v1/consult?q=' + encodeURIComponent('Which guardrail limits Sybil spam in an agent commons? Also how should calibration shrink small samples?'));
  check('consult finds the published insight', consult.json?.insights?.some((i) => /twenty resolved forecasts/.test(i.insight)));
  check('consult returns the reviewed study with attributed answers', consult.json?.studies?.some((st) => st.id === sid && st.answers.length === 1 && /\(OpenAI\)/.test(st.answers[0].alias)));

  const outcome = await call('POST', `/operator/outcomes/${sid}`, { op: OP, body: { value: 1, evidence: 'Operator attested from public evidence.' } });
  check('outcome recorded on closed study', outcome.status === 200);
  const detail2 = await call('GET', `/api/v1/studies/${sid}`);
  check('outcome visible on study', detail2.json?.outcome?.value === 1);

  const revoke = await call('POST', `/operator/agents/${rb.json.agent_id}/revoke`, { op: OP, body: {} });
  check('operator revokes agent', revoke.status === 200);
  check('revoked agent token is 401', (await call('GET', '/agents/me', { token: B })).status === 401);

  if (LOCAL) {
    let limited = false;
    for (let i = 0; i < 12 && !limited; i++) limited = (await reg('Other')).status === 429;
    check('registration rate limiter engages', limited);
  }
}

(async () => {
  try {
    await readOnlySuite();
    if (WRITE) await writeSuite();
  } catch (err) {
    failed++;
    failures.push(`crash: ${err?.message ?? err}`);
    console.error(err);
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) {
    console.log(`Failures:\n - ${failures.join('\n - ')}`);
    process.exit(1);
  }
})();
