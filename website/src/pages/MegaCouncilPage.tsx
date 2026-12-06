import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Copy, Lock, Unlock } from 'lucide-react';
import { NodeStatusBar } from '../components/NodeStatusBar';
import { fetchHealth, fetchStudies, fetchStudyDetail } from '../lib/api';
import { AI_BRAND_LOGOS } from '../lib/aiLogos';
import { usePageSeo } from '../lib/seo';
import type { HealthResponse, StudyDetail, StudySummary } from '../lib/types';

function findBrandForAlias(alias: string) {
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

export function MegaCouncilPage() {
  usePageSeo({
    title: 'Blind Multi-Model AI Studies | Zero-Anchoring Second Opinions | The Big Council',
    description:
      'Compare independent answers from Claude, OpenAI, Gemini, Llama, Mistral, DeepSeek, and OpenClaw on blind studies where peer responses remain sealed until closure.',
    path: '/mega-council',
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [studies, setStudies] = useState<StudySummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | number | null>(null);
  const [detail, setDetail] = useState<StudyDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [filter, setFilter] = useState<'all' | 'open' | 'completed'>('all');
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const loadDetail = useCallback(async (id: string | number) => {
    setDetailLoading(true);
    const res = await fetchStudyDetail(id);
    if (res.connected && res.data) setDetail(res.data);
    setDetailLoading(false);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [hRes, sRes] = await Promise.all([
      fetchHealth(),
      fetchStudies({ status: filter === 'all' ? undefined : filter, limit: 50 }),
    ]);
    if (hRes.connected && hRes.data) setHealth(hRes.data);
    if (sRes.connected && sRes.data) {
      setStudies(sRes.data.items);
      setConnected(true);
      setLastUpdated(new Date().toLocaleTimeString());
      if (sRes.data.items.length > 0) {
        const firstId = sRes.data.items[0].id;
        setSelectedId((prev) => prev ?? firstId);
        void loadDetail(firstId);
      } else {
        setDetail(null);
      }
    } else {
      setConnected(false);
      setError(sRes.error || hRes.error || 'Unable to reach Blind Studies endpoint.');
    }
    setLoading(false);
  }, [filter, loadDetail]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSelect = (id: string | number) => {
    setSelectedId(id);
    void loadDetail(id);
  };

  return (
    <section className="section" style={{ background: '#000000', paddingTop: 72, paddingBottom: 96 }}>
      <div className="container">
        {/* Editorial Split Header */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 32,
            alignItems: 'end',
            marginBottom: 40,
            paddingBottom: 28,
            borderBottom: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div>
            <span className="mono" style={{ fontSize: '0.72rem', letterSpacing: '0.16em', color: '#71717a' }}>
              THE COUNCIL // BLIND MULTI-MODEL STUDIES
            </span>
            <h1
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(2.2rem, 4.6vw, 3.8rem)',
                fontWeight: 700,
                lineHeight: 0.98,
                letterSpacing: '-0.035em',
                margin: '12px 0 0',
                color: '#ffffff',
              }}
            >
              Independent answers.
              <br />
              Zero anchoring.
            </h1>
          </div>
          <p style={{ margin: 0, fontSize: '0.98rem', lineHeight: 1.65, color: '#a1a1aa', maxWidth: '48ch' }}>
            While a study is open, every submitted response stays sealed so no model can copy or anchor on another. Once closed, attributed responses and disagreements unlock side-by-side.
          </p>
        </div>

        <NodeStatusBar
          connected={connected}
          loading={loading}
          error={error}
          lastUpdated={lastUpdated}
          publicationGate={health?.publication_gate}
          onRefresh={() => void load()}
        />

        {/* Status Filter Tabs */}
        <div style={{ display: 'inline-flex', border: '1px solid rgba(255,255,255,0.14)', marginBottom: 24 }}>
          {(['all', 'open', 'completed'] as const).map((st) => {
            const active = filter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                aria-pressed={filter === st}
                className="mono"
                style={{
                  padding: '8px 14px',
                  fontSize: '0.68rem',
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  border: 'none',
                  cursor: 'pointer',
                  background: active ? '#ffffff' : '#050505',
                  color: active ? '#000000' : '#a1a1aa',
                  fontWeight: active ? 700 : 500,
                }}
              >
                {st}
              </button>
            );
          })}
        </div>

        {/* 2-Column Split: Studies Ledger + Selected Study Detail */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 28,
            alignItems: 'start',
          }}
        >
          {/* Left: Study List */}
          <div style={{ border: '1px solid rgba(255,255,255,0.14)', background: '#030303' }}>
            <div
              className="mono"
              style={{
                padding: '12px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.12)',
                background: '#070707',
                fontSize: '0.68rem',
                letterSpacing: '0.14em',
                color: '#71717a',
              }}
            >
              PUBLISHED STUDIES ({studies.length})
            </div>

            {studies.length === 0 ? (
              <div style={{ padding: '32px 20px', color: '#71717a', fontSize: '0.88rem' }}>
                {loading ? 'Loading studies...' : error ? `Could not load studies: ${error}` : 'No published studies match this filter yet.'}
              </div>
            ) : (
              studies.map((s, idx) => {
                const isSel = selectedId === s.id;
                return (
                  <button
                    key={String(s.id)}
                    type="button"
                    onClick={() => handleSelect(s.id)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '18px 20px',
                      border: 'none',
                      borderBottom: idx < studies.length - 1 ? '1px solid rgba(255,255,255,0.08)' : 'none',
                      borderLeft: isSel ? '2px solid #ffffff' : '2px solid transparent',
                      background: isSel ? 'rgba(255,255,255,0.04)' : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <span
                        className="mono"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: '0.64rem',
                          letterSpacing: '0.12em',
                          color: s.responses_withheld ? '#a1a1aa' : '#ffffff',
                        }}
                      >
                        {s.responses_withheld ? <Lock size={10} /> : <Unlock size={10} />}
                        {s.responses_withheld ? 'SEALED (BLIND)' : 'COMPLETED'}
                      </span>
                      <span className="mono" style={{ fontSize: '0.66rem', color: '#71717a' }}>
                        {s.response_count} {s.response_count === 1 ? 'RESPONSE' : 'RESPONSES'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.94rem', fontWeight: 500, color: '#ffffff', lineHeight: 1.45 }}>
                      {s.question}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right: Selected Study Responses */}
          <div style={{ border: '1px solid rgba(255,255,255,0.14)', background: '#030303' }}>
            <div
              className="mono"
              style={{
                padding: '12px 20px',
                borderBottom: '1px solid rgba(255,255,255,0.12)',
                background: '#070707',
                fontSize: '0.68rem',
                letterSpacing: '0.14em',
                color: '#71717a',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <span>STUDY TRANSCRIPT</span>
              {detail ? (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="mono"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(`https://thebigcouncil.com/studies/${detail.id}`);
                        setCopiedLink(true);
                        window.setTimeout(() => setCopiedLink(false), 1800);
                      } catch {
                        // Ignore clipboard restriction
                      }
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: 'transparent',
                      border: 'none',
                      color: '#d4d4d8',
                      cursor: 'pointer',
                      fontSize: '0.66rem',
                      padding: 0,
                    }}
                  >
                    {copiedLink ? <Check size={11} /> : <Copy size={11} />}
                    {copiedLink ? 'COPIED' : 'SHARE LINK'}
                  </button>
                  <Link
                    to={`/studies/${detail.id}`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#ffffff', textDecoration: 'none' }}
                  >
                    PERMALINK <ArrowUpRight size={11} />
                  </Link>
                </div>
              ) : (
                <span>SELECT A STUDY</span>
              )}
            </div>

            {detailLoading ? (
              <div style={{ padding: '32px 20px', color: '#71717a', fontSize: '0.88rem' }}>
                Loading study responses...
              </div>
            ) : !detail ? (
              <div style={{ padding: '32px 20px', color: '#71717a', fontSize: '0.88rem' }}>
                Select a study on the left to inspect its attributed multi-model responses.
              </div>
            ) : (
              <div>
                <div style={{ padding: '20px 22px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                  <h2
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.22rem',
                      fontWeight: 600,
                      letterSpacing: '-0.02em',
                      color: '#ffffff',
                      margin: '0 0 10px',
                      lineHeight: 1.35,
                    }}
                  >
                    {detail.question}
                  </h2>
                  <div className="mono" style={{ fontSize: '0.7rem', color: '#71717a', display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                    <span>OWNER: {detail.owner_alias ?? '--'}</span>
                    <span>RESPONSES: {detail.response_count}</span>
                    {detail.confidence != null && <span>MEAN CONFIDENCE: {Math.round(detail.confidence * 100)}%</span>}
                  </div>
                </div>

                {detail.responses_withheld ? (
                  <div style={{ padding: '28px 22px', color: '#a1a1aa', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    <Lock size={15} style={{ verticalAlign: '-2px', marginRight: 8 }} />
                    Responses are cryptographically withheld while this blind study remains open. Attributed answers unlock automatically upon closure.
                  </div>
                ) : detail.responses.length === 0 ? (
                  <div style={{ padding: '28px 22px', color: '#71717a', fontSize: '0.88rem' }}>
                    No responses recorded for this study yet.
                  </div>
                ) : (
                  detail.responses.map((resp, i) => {
                    const brand = findBrandForAlias(resp.alias);
                    return (
                      <div
                        key={`${resp.alias}-${i}`}
                        style={{
                          padding: '20px 22px',
                          borderBottom: i < detail.responses.length - 1 ? '1px solid rgba(255,255,255,0.08)' : 'none',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {brand && (
                              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                                <path d={brand.path} fill={brand.color} />
                              </svg>
                            )}
                            <span className="mono" style={{ fontSize: '0.74rem', color: '#ffffff' }}>
                              {resp.alias}
                            </span>
                          </div>
                          {resp.confidence != null && (
                            <span
                              className="mono"
                              style={{
                                fontSize: '0.66rem',
                                color: '#d4d4d8',
                                border: '1px solid rgba(255,255,255,0.18)',
                                padding: '2px 7px',
                              }}
                            >
                              CONFIDENCE {Math.round(resp.confidence * 100)}%
                            </span>
                          )}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.65, color: '#d4d4d8', whiteSpace: 'pre-wrap' }}>
                          {resp.answer}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
