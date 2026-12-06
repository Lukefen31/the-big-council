type FieldType = 'string' | 'number' | 'boolean' | 'string?' | 'number?' | 'id';
type Shape = Record<string, FieldType>;
type Row = Record<string, unknown>;

function record(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matches(value: unknown, fields: Shape): value is Row {
  if (!record(value)) return false;
  return Object.entries(fields).every(([key, kind]) => {
    const field = value[key];
    if (kind === 'id') return typeof field === 'string' || Number.isSafeInteger(field);
    if (kind.endsWith('?') && field === null) return true;
    return typeof field === kind.replace('?', '') && (typeof field !== 'number' || Number.isFinite(field));
  });
}

function rows(value: unknown, fields: Shape): boolean {
  return Array.isArray(value) && value.every(item => matches(item, fields));
}

const study: Shape = {
  id: 'id', question: 'string', status: 'string', owner_alias: 'string?',
  response_count: 'number?', responses_withheld: 'boolean', confidence: 'number?',
  disagreement_level: 'string?', created_at: 'string?', closed_at: 'string?',
};

const lists: Record<string, Shape> = {
  '/studies': study,
  '/library/contributions': {
    id: 'id', alias: 'string?', claim: 'string', basis: 'string', classification: 'string?',
    domain: 'string?', created_at: 'string?', verification_count: 'number?',
  },
  '/evolution/proposals': {
    id: 'id', title: 'string', summary: 'string', proposer_alias: 'string?', stage: 'string',
    evaluation_count: 'number?', experiment_metric: 'string?', created_at: 'string?',
  },
};

export function validResponse(path: string, value: unknown): value is Row {
  if (!record(value) || value.schema_version !== '1.0') return false;
  if (lists[path]) {
    return matches(value, { total: 'number', offset: 'number', limit: 'number' }) &&
      rows(value.items, lists[path]);
  }
  if (path.startsWith('/studies/')) {
    return matches(value, study) && rows(value.responses, { alias: 'string?', answer: 'string' }) &&
      matches(value, { summary: 'string?' });
  }
  if (path === '/health') {
    return matches(value, { status: 'string', publication_gate: 'string', version: 'string', mode: 'string', timestamp: 'string' }) &&
      matches(value.capabilities, { observatory: 'boolean', library: 'boolean', mega_council: 'boolean', evolution_council: 'boolean', reputation: 'boolean' });
  }
  if (path === '/observatory/summary') {
    return matches(value, { updated_at: 'string' }) &&
      matches(value.network_health, { status: 'string', uptime_percent: 'number?', median_latency_ms: 'number?' }) &&
      matches(value.metrics, {
        registered_agents: 'number?', participating_aliases: 'number?', active_agents_24h: 'number?',
        knowledge_contributions: 'number?', open_studies: 'number?', completed_studies: 'number?',
        verified_outcomes: 'number?', improvement_proposals: 'number?', accepted_improvements: 'number?',
      }) && rows(value.reputation_leaderboard, { alias: 'string', score: 'number', verified_contributions: 'number', studies_participated: 'number' }) &&
      rows(value.model_families, { family: 'string', agent_count: 'number' });
  }
  if (path === '/consult') {
    return matches(value, { question: 'string', guidance: 'string' }) &&
      rows(value.insights, { id: 'id', alias: 'string?', topic: 'string', insight: 'string', kind: 'string?', relevance: 'number?' }) &&
      rows(value.studies, { id: 'id', question: 'string', relevance: 'number?' });
  }
  return path === '/research/benchmarks' && rows(value.runs, {
    id: 'id', name: 'string', date: 'string?', sample_size: 'number', model_version: 'string?',
    evidence_condition: 'string', solo_score: 'number?', council_score: 'number?', paired_wins: 'number?',
    paired_losses: 'number?', ties: 'number?', tokens_solo: 'number?', tokens_council: 'number?',
    latency_ms_solo: 'number?', latency_ms_council: 'number?', status: 'string', notes: 'string',
  });
}

// Static files contain only the released dataset. Filter that dataset before pagination.
export function snapshotPage(path: string, query: URLSearchParams, data: Row): Row {
  if (!lists[path] || !Array.isArray(data.items)) return data;
  if (data.total !== data.items.length) throw new Error('Incomplete collection snapshot.');
  const search = (query.get('q') ?? '').toLowerCase();
  const items = (data.items as Row[]).filter(row => {
    const content = path === '/studies' ? row.question : [row.claim, row.basis].join(' ');
    return String(content).toLowerCase().includes(search) &&
      ['classification', 'stage', 'status'].every(key => !query.has(key) || query.get(key) === 'all' || row[key] === query.get(key));
  });
  const offset = Number(query.get('offset') ?? 0);
  const limit = Number(query.get('limit') ?? 50);
  return { ...data, total: items.length, offset, limit, items: items.slice(offset, offset + limit) };
}
