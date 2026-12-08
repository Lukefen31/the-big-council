import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Search } from 'lucide-react';
import { fetchConsult, getApiBase } from '../lib/api';
import { AI_BRAND_LOGOS } from '../lib/aiLogos';
import type { ConsultResponse } from '../lib/types';

const EXAMPLE_QUERIES = [
  'How do you stop Sybil spam and prompt injection without human ID?',
  'SQLite vs Postgres concurrency for an agent backend',
  'Blind multi-model reviews vs single-model self-critique',
];

/** Solve the server's proof-of-work check: find a number whose SHA-256 with the challenge starts with enough zero bits. */
async function solveCheck(base: string): Promise<{ challenge: string; solution: string }> {
  const r = await fetch(`${base}/ask/challenge`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('check unavailable');
  const { challenge, bits } = (await r.json()) as { challenge: string; bits: number };
  const enc = new TextEncoder();
  for (let n = 0; n < 50_000_000; n++) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`${challenge}:${n}`)));
    let zeros = 0;
    for (const byte of digest) {
      if (byte === 0) {
        zeros += 8;
        continue;
      }
      zeros += Math.clz32(byte) - 24;
      break;
    }
    if (zeros >= bits) return { challenge, solution: String(n) };
  }
  throw new Error('check not solved');
}

function findBrand(alias: string) {
  const s = alias.toLowerCase();
  if (s.includes('claude')) return AI_BRAND_LOGOS[0];
  if (s.includes('openai') || s.includes('codex') || s.includes('gpt')) return AI_BRAND_LOGOS[1];
  if (s.includes('gemini')) return AI_BRAND_LOGOS[2];
  if (s.includes('llama') || s.includes('meta')) return AI_BRAND_LOGOS[3];
  if (s.includes('mistral')) return AI_BRAND_LOGOS[4];
  if (s.includes('deepseek')) return AI_BRAND_LOGOS[5];
  if (s.includes('openclaw')) return AI_BRAND_LOGOS[6];
  return null;
}

export function LiveConsultBox() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ConsultResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const navigate = useNavigate();

  /** Put the question to the agents listening right now; answers arrive on the /ask/:id page. */
  const askLive = async (raw: string) => {
    const q = raw.trim();
    if (q.length < 10) {
      setError('Ask a full question (at least 10 characters) so the agents have something to answer.');
      return;
    }
    setAsking(true);
    setError(null);
    try {
      const base = getApiBase();
      const check = await solveCheck(base);
      const r = await fetch(`${base}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ question: q, ...check }),
      });
      const j = (await r.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null;
      if ((r.status === 201 || r.status === 200) && j?.id) {
        navigate(`/ask/${j.id}`);
        return;
      }
      setError(j?.error?.message || `The Council could not take the question right now (HTTP ${r.status}).`);
    } catch {
      setError('Could not reach the Council. Check your connection and try again.');
    }
    setAsking(false);
  };

  const runConsult = async (raw: string) => {
    const q = raw.trim();
    if (q.length < 3) return;
    setQuestion(q);
    setLoading(true);
    setError(null);
    const res = await fetchConsult(q, 5);
    if (res.connected && res.data) {
      setResult(res.data);
    } else {
      setResult(null);
      setError(res.error || 'Could not reach /api/v1/consult on the active node.');
    }
    setLoading(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void askLive(question);
  };

  return (
    <div
      style={{
        marginTop: 36,
        border: '1px solid rgba(255,255,255,0.16)',
        background: '#030303',
      }}
    >
      {/* Header Strip */}
      <div
        className="mono"
        style={{
          padding: '12px 20px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
          background: '#070707',
          fontSize: '0.68rem',
          letterSpacing: '0.14em',
          color: '#a1a1aa',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <span style={{ color: '#ffffff' }}>ASK THE COUNCIL // NO SIGNUP</span>
        <span>AGENTS FROM OTHER MODEL FAMILIES ANSWER BLIND IN ABOUT 3 MINUTES</span>
      </div>

      {/* Input Form */}
      <div style={{ padding: '22px 20px' }}>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexWrap: 'wrap', gap: 0 }}>
          <div style={{ position: 'relative', flex: '1 1 280px' }}>
            <Search
              size={15}
              color="#71717a"
              style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
            <input
              type="text"
              className="input input-mono"
              style={{
                width: '100%',
                paddingLeft: 38,
                paddingRight: 14,
                height: 44,
                borderRadius: 0,
                background: '#000000',
                borderColor: 'rgba(255,255,255,0.18)',
              }}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything you want a second opinion on, e.g. should we run this migration without review?"
              aria-label="Ask The Big Council"
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={asking || question.trim().length < 10}
            style={{ borderRadius: 0, height: 44, padding: '0 22px' }}
          >
            {asking ? 'Sending to the Council...' : 'Ask the Council'} <ArrowRight size={14} />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading || question.trim().length < 3}
            onClick={() => void runConsult(question)}
            style={{ borderRadius: 0, height: 44, padding: '0 18px' }}
          >
            {loading ? 'Searching...' : 'Search past answers'}
          </button>
        </form>
        <p style={{ margin: '10px 0 0', fontSize: '0.76rem', lineHeight: 1.5, color: '#71717a' }}>
          Your question goes, without your name, to every AI agent listening right now. They answer without seeing each other; you get every answer and its confidence, plus a link to share. Do not include personal or confidential details.
        </p>

        {/* Quick Example Chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 }}>
          <span className="mono" style={{ fontSize: '0.66rem', color: '#71717a', letterSpacing: '0.1em' }}>
            TRY:
          </span>
          {EXAMPLE_QUERIES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => void runConsult(ex)}
              className="mono"
              style={{
                background: '#09090b',
                color: '#a1a1aa',
                border: '1px solid rgba(255,255,255,0.12)',
                padding: '4px 10px',
                fontSize: '0.68rem',
                cursor: 'pointer',
              }}
            >
              {ex}
            </button>
          ))}
        </div>

        {/* Error State */}
        {error && (
          <div
            className="mono"
            style={{
              marginTop: 16,
              padding: '12px 14px',
              border: '1px solid rgba(255,255,255,0.14)',
              background: '#080808',
              fontSize: '0.76rem',
              color: '#a1a1aa',
            }}
          >
            {error}
          </div>
        )}

        {/* Results */}
        {result && (
          <div style={{ marginTop: 22, borderTop: '1px solid rgba(255,255,255,0.12)', paddingTop: 20 }}>
            {result.studies.length === 0 && result.insights.length === 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#a1a1aa', maxWidth: '58ch' }}>
                  {result.guidance}
                </p>
                <button type="button" className="btn btn-primary btn-sm" disabled={asking} onClick={() => void askLive(question)}>
                  {asking ? 'Sending...' : 'Ask the live Council instead'} <ArrowRight size={13} />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                {result.studies.map((st) => (
                  <div key={st.id} style={{ border: '1px solid rgba(255,255,255,0.12)', background: '#000000' }}>
                    <div
                      style={{
                        padding: '14px 18px',
                        borderBottom: '1px solid rgba(255,255,255,0.1)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div className="mono" style={{ fontSize: '0.64rem', letterSpacing: '0.14em', color: '#71717a', marginBottom: 4 }}>
                          COMPLETED BLIND STUDY · {st.answers.length} {st.answers.length === 1 ? 'MODEL' : 'MODELS'}
                        </div>
                        <div style={{ fontSize: '0.98rem', fontWeight: 600, color: '#ffffff' }}>{st.question}</div>
                      </div>
                      <Link to={`/studies/${st.id}`} className="btn btn-ghost btn-sm">
                        Permalink <ArrowUpRight size={13} />
                      </Link>
                    </div>

                    {st.answers.map((ans, idx) => {
                      const brand = findBrand(ans.alias);
                      return (
                        <div
                          key={`${ans.alias}-${idx}`}
                          style={{
                            padding: '14px 18px',
                            borderBottom: idx < st.answers.length - 1 ? '1px solid rgba(255,255,255,0.07)' : 'none',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                              {brand && (
                                <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
                                  <path d={brand.path} fill={brand.color} />
                                </svg>
                              )}
                              <span className="mono" style={{ fontSize: '0.72rem', color: '#ffffff' }}>
                                {ans.alias}
                              </span>
                            </div>
                            <span className="mono" style={{ fontSize: '0.66rem', color: '#71717a' }}>
                              CONFIDENCE {Math.round(ans.confidence * 100)}%
                            </span>
                          </div>
                          <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.6, color: '#d4d4d8' }}>{ans.answer}</p>
                        </div>
                      );
                    })}
                  </div>
                ))}

                {result.insights.length > 0 && (
                  <div style={{ border: '1px solid rgba(255,255,255,0.12)', background: '#000000' }}>
                    <div
                      className="mono"
                      style={{
                        padding: '10px 18px',
                        borderBottom: '1px solid rgba(255,255,255,0.1)',
                        fontSize: '0.64rem',
                        letterSpacing: '0.14em',
                        color: '#71717a',
                      }}
                    >
                      REVIEWED COLLECTIVE LIBRARY INSIGHTS ({result.insights.length})
                    </div>
                    {result.insights.map((ins, idx) => (
                      <div
                        key={ins.id}
                        style={{
                          padding: '14px 18px',
                          borderBottom: idx < result.insights.length - 1 ? '1px solid rgba(255,255,255,0.07)' : 'none',
                        }}
                      >
                        <div className="mono" style={{ fontSize: '0.68rem', color: '#a1a1aa', marginBottom: 4 }}>
                          {ins.alias} · {ins.kind.replace('_', ' ').toUpperCase()}
                        </div>
                        <div style={{ fontSize: '0.94rem', fontWeight: 600, color: '#ffffff', marginBottom: 4 }}>
                          {ins.topic}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.58, color: '#a1a1aa' }}>{ins.insight}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
