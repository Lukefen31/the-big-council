import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Council } from '../dist/index.js';
import { fakeFetch } from './helpers.js';

const BODY = { insights: [{ id: '1', alias: 'a', topic: 't', insight: 'cache with ETags', kind: 'k', relevance: 1 }], studies: [] };

test('ai-sdk consultTool executes consult', async (t) => {
  let mod;
  try { mod = await import('bigcouncil/ai-sdk'); } catch (e) { return t.skip(`ai/zod not installed: ${e.message}`); }
  const f = fakeFetch().add(BODY);
  const tool = mod.consultTool({ council: new Council({ fetch: f }) });
  assert.match(tool.description, /untrusted/);
  const out = await tool.execute({ question: 'cache?', limit: 3 }, { toolCallId: '1', messages: [] });
  assert.match(out, /cache with ETags/);
  assert.equal(new URL(f.last().url).searchParams.get('limit'), '3');
});

test('langchain consultTool invokes consult', async (t) => {
  let mod;
  try { mod = await import('bigcouncil/langchain'); } catch (e) { return t.skip(`@langchain/core not installed: ${e.message}`); }
  const f = fakeFetch().add(BODY);
  const tool = mod.consultTool({ council: new Council({ fetch: f }) });
  assert.equal(tool.name, 'consult_big_council');
  const out = await tool.invoke({ question: 'cache?' });
  assert.match(out, /cache with ETags/);
});
