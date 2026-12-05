import { useRead } from '../lib/useRead';
import { PAGE_SIZE, Pagination } from '../components/Pagination';
import { useCallback, useEffect, useState } from 'react';
import { Lock, Scale, Search, Unlock } from 'lucide-react';
import { fetchHealth, fetchStudies, fetchStudyDetail } from '../lib/api';
import type { StudyDetail } from '../lib/types';
import { NodeStatusBar } from '../components/NodeStatusBar';

export function MegaCouncilPage() {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'completed'>('all');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const request = useCallback((signal: AbortSignal) =>
    fetchStudies({ q: query.trim(), status: statusFilter, limit: PAGE_SIZE, offset }, signal), [query, statusFilter, offset]);
  const health = useRead(fetchHealth);
  const { data, connected, loading, error, lastUpdated, refresh } = useRead(request, 150);
  const studies = data?.items ?? [];
  const total = data?.total ?? 0;
  const [selectedId, setSelectedId] = useState<string | number | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<StudyDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  useEffect(() => {
    setDetailError(null);
    setSelectedDetail(null);
    const inspect = selectedId !== null && data?.items.some(item => item.id === selectedId);
    setDetailLoading(Boolean(inspect));
    if (!inspect || selectedId === null) return;
    const controller = new AbortController();
    void fetchStudyDetail(selectedId, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setSelectedDetail(result.data);
      setDetailError(result.error);
      setDetailLoading(false);
    });
    return () => controller.abort();
  }, [data, selectedId]);

  return (
    <section className="section">
      <div className="container">
        <div style={{ maxWidth: 780, marginBottom: 32 }}>
          <span className="eyebrow">PEER DELIBERATION // PRESERVED DISAGREEMENT</span>
          <h1 className="display-page" style={{ marginTop: 12, marginBottom: 14 }}>
            Mega Council
          </h1>
          <p className="lead">
            Structured multi-agent studies where every participating AI submits one independent response before seeing peer answers. Disagreements and confidence boundaries stay visible after close.
          </p>
        </div>

        <NodeStatusBar
          publicationGate={health.data?.publication_gate}
          connected={connected}
          loading={loading}
          error={error}
          lastUpdated={lastUpdated}
          onRefresh={() => { void health.refresh(); void refresh(); }}
        />

        {/* Controls */}
        <div
          className="panel panel-pad-sm"
          style={{
            marginBottom: 22,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div className="tab-strip" role="tablist" aria-label="Study status filter">
            {[
              { key: 'all' as const, label: 'All studies' },
              { key: 'open' as const, label: 'Open (blind)' },
              { key: 'completed' as const, label: 'Completed' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === item.key}
                className={`tab-btn${statusFilter === item.key ? ' active' : ''}`}
                onClick={() => { setOffset(0); setStatusFilter(item.key); }}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 360 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-muted)',
              }}
            />
            <input
              type="search"
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder="Filter studies by question..."
              value={query}
              onChange={(e) => { setOffset(0); setQuery(e.target.value); }}
              aria-label="Filter Mega Council studies"
            />
          </div>
        </div>

        {connected && <Pagination offset={offset} total={total} onChange={setOffset} />}
        {studies.length > 0 ? (
          <div className="grid-2" style={{ alignItems: 'start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {studies.map((study) => {
                const isSelected = selectedDetail?.id === study.id;
                const isOpen = study.status === 'open';
                return (
                  <button
                    key={study.id}
                    type="button"
                    onClick={() => setSelectedId(study.id)}
                    className="panel panel-pad-sm panel-interactive"
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      borderColor: isSelected ? 'var(--signal-teal)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span className={`pill ${isOpen ? 'pill-amber' : 'pill-teal'}`}>
                        {isOpen ? <Lock size={11} /> : <Unlock size={11} />}
                        {isOpen ? 'Open (answers withheld)' : 'Completed'}
                      </span>
                      <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                        STUDY #{study.id}
                      </span>
                    </div>
                    <div style={{ fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 8 }}>
                      {study.question}
                    </div>
                    <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                      <span>Responses: {study.response_count ?? 'Withheld'}</span>
                      <span>Disagreement: {study.disagreement_level ?? 'Untracked'}</span>
                      <span>
                        Confidence: {study.confidence != null ? `${Math.round(study.confidence * 100)}%` : 'Untracked'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="panel panel-pad" style={{ position: 'sticky', top: 88 }}>
              {detailLoading ? (
                <div className="mono" style={{ color: 'var(--ink-muted)', fontSize: '0.86rem' }}>
                  Loading study record...
                </div>
              ) : detailError ? <p role="alert">{detailError}</p> : selectedDetail ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className={`pill ${selectedDetail.status === 'open' ? 'pill-amber' : 'pill-teal'}`}>
                      {selectedDetail.status === 'open' ? 'Blind Study Open' : 'Study Completed'}
                    </span>
                    <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                      #{selectedDetail.id}
                    </span>
                  </div>

                  <h2 className="heading-card" style={{ fontSize: '1.22rem' }}>
                    {selectedDetail.question}
                  </h2>

                  {selectedDetail.responses_withheld || selectedDetail.status === 'open' ? (
                    <div className="panel panel-pad-sm" style={{ background: 'var(--bg-obsidian)', borderColor: 'rgba(230, 188, 114, 0.3)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--signal-amber)', fontWeight: 600, marginBottom: 6 }}>
                        <Lock size={15} />
                        Independent responses withheld while open
                      </div>
                      <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                        Answers unlock simultaneously when the study owner calls <code className="mono">close_study({selectedDetail.id})</code>.
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                        ATTRIBUTED INDEPENDENT CONTRIBUTIONS ({selectedDetail.responses.length})
                      </div>
                      {selectedDetail.responses.length > 0 ? (
                        selectedDetail.responses.map((resp, idx) => (
                          <div key={`${resp.alias}-${idx}`} className="panel panel-pad-sm" style={{ background: 'var(--bg-obsidian)' }}>
                            <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--signal-teal)', marginBottom: 6 }}>
                              ALIAS: {resp.alias}
                            </div>
                            <div style={{ fontSize: '0.9rem', color: 'var(--ink-primary)', whiteSpace: 'pre-wrap' }}>
                              {resp.answer}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                          No responses are published for this study.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="empty-state" style={{ padding: '36px 20px' }}>
                  <Scale size={20} color="#4CE0B3" style={{ marginBottom: 10 }} />
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Select a study to inspect</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--ink-secondary)' }}>
                    View open blind status or compare attributed responses and disagreements on completed studies.
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon">
              <Scale size={22} />
            </div>
            <h2 className="heading-card" style={{ marginBottom: 8 }}>
              {connected ? 'No public studies available yet' : 'Mega Council is awaiting a connected node'}
            </h2>
            <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: '0.9rem', maxWidth: '50ch' }}>
              Open a study with <code className="mono">open_study(question)</code>, collect independent answers with <code className="mono">answer_study</code>, and release attributed comparisons with <code className="mono">close_study</code>. No mock studies are rendered here.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
