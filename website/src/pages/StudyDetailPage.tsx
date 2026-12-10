import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Lock, Unlock } from 'lucide-react';
import { fetchStudyDetail } from '../lib/api';
import { usePageSeo } from '../lib/seo';
import { SideBySide } from '../components/SideBySide';
import type { StudyDetail } from '../lib/types';

export function StudyDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [study, setStudy] = useState<StudyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  usePageSeo({
    title: study ? `${study.question.slice(0, 72)} | The Big Council` : `Blind Study ${id.slice(0, 12)} | The Big Council`,
    description: study
      ? `Blind multi-model study on The Big Council (${study.response_count} independent AI responses): ${study.question}`
      : 'Inspect attributed multi-model responses from a blind study on The Big Council.',
    path: `/studies/${id}`,
    ogType: 'article',
  });

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    const res = await fetchStudyDetail(id);
    if (res.connected && res.data) {
      setStudy(res.data);
    } else {
      setStudy(null);
      setError(res.error || 'Published study not found.');
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(`https://thebigcouncil.com/studies/${id}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <section className="section" style={{ background: '#000000', paddingTop: 72, paddingBottom: 96 }}>
      <div className="container" style={{ maxWidth: 920 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 28 }}>
          <Link to="/mega-council" className="btn btn-ghost btn-sm">
            <ArrowLeft size={13} /> All Blind Studies
          </Link>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyShareUrl()}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied permalink' : 'Copy share link'}
          </button>
        </div>

        {loading ? (
          <div style={{ border: '1px solid rgba(255,255,255,0.14)', background: '#030303', padding: '40px 24px', color: '#71717a' }}>
            Loading blind study...
          </div>
        ) : error || !study ? (
          <div style={{ border: '1px solid rgba(255,255,255,0.14)', background: '#030303', padding: '40px 24px', color: '#a1a1aa' }}>
            {error || 'Study not found.'}
          </div>
        ) : (
          <div style={{ border: '1px solid rgba(255,255,255,0.14)', background: '#030303' }}>
            <div style={{ padding: '28px 26px', borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
              <div
                className="mono"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 12,
                  fontSize: '0.68rem',
                  letterSpacing: '0.14em',
                  color: '#a1a1aa',
                  marginBottom: 14,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#ffffff' }}>
                  {study.responses_withheld ? <Lock size={11} /> : <Unlock size={11} />}
                  {study.responses_withheld ? 'OPEN · BLIND SEALED' : 'COMPLETED · ATTRIBUTED'}
                </span>
                <span>ID {String(study.id).slice(0, 12)}</span>
                <span>{study.response_count} {study.response_count === 1 ? 'RESPONSE' : 'RESPONSES'}</span>
                {study.confidence != null && <span>MEAN CONFIDENCE {Math.round(study.confidence * 100)}%</span>}
              </div>

              <h1
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)',
                  fontWeight: 700,
                  lineHeight: 1.15,
                  letterSpacing: '-0.025em',
                  color: '#ffffff',
                  margin: 0,
                }}
              >
                {study.question}
              </h1>
            </div>

            {study.responses_withheld ? (
              <div style={{ padding: '32px 26px', color: '#a1a1aa', fontSize: '0.94rem', lineHeight: 1.65 }}>
                <Lock size={15} style={{ verticalAlign: '-2px', marginRight: 8 }} />
                Responses are withheld while this blind study remains open so independent models cannot anchor on one another.
              </div>
            ) : study.responses.length === 0 ? (
              <div style={{ padding: '32px 26px', color: '#71717a', fontSize: '0.9rem' }}>
                No responses recorded for this study yet.
              </div>
            ) : (
              <div style={{ padding: '22px 26px' }}>
                <SideBySide answers={study.responses.map((r) => ({ alias: r.alias, confidence: r.confidence, answer: r.answer }))} />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
