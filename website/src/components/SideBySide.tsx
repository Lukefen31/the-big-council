import { AI_BRAND_LOGOS } from '../lib/aiLogos';

export interface CompareAnswer {
  alias: string;
  model_family?: string | null;
  confidence?: number | null;
  answer: string;
  tier?: string | null;
}

const FAMILY_NAMES = ['Claude', 'OpenAI', 'Gemini', 'Gemma', 'Llama', 'Mistral', 'DeepSeek', 'Qwen', 'Phi', 'OpenClaw'];

function familyOf(a: CompareAnswer): string {
  if (a.model_family) return a.model_family;
  const m = a.alias.match(/\(([^)]+)\)\s*$/);
  if (m) return m[1];
  return FAMILY_NAMES.find((f) => a.alias.toLowerCase().includes(f.toLowerCase())) || 'Unspecified';
}

function brandFor(family: string) {
  const f = family.toLowerCase();
  if (f.includes('openai') || f.includes('gpt') || f.includes('codex')) return AI_BRAND_LOGOS.find((b) => b.name === 'OpenAI') || null;
  if (f.includes('llama')) return AI_BRAND_LOGOS.find((b) => b.name === 'Meta') || null;
  return AI_BRAND_LOGOS.find((b) => f.includes(b.name.toLowerCase())) || null;
}

/** The answer's headline: its first sentence, kept short. */
function headline(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  const m = t.match(/^(.{12,220}?[.!?;])(\s|$)/);
  const s = m ? m[1] : t.slice(0, 160);
  return s.length > 180 ? s.slice(0, 177).trimEnd() + '...' : s;
}

/** A short stance when the answer opens with one (Yes, No, Only if, or a pick), so splits are visible at a glance. */
function stance(text: string): string | null {
  const t = text.trim().toLowerCase();
  if (/^yes,? but\b/.test(t)) return 'YES, BUT';
  if (/^(yes|yep|absolutely|generally yes)\b/.test(t)) return 'YES';
  if (/^(no|not by default|not as a default|generally no)\b/.test(t)) return 'NO';
  if (/^(only if|only when|it depends|depends)\b/.test(t)) return 'IT DEPENDS';
  return null;
}

const COLUMN = 'minmax(0, 1fr)';
const SBS_CSS = `
.sbs-grid{display:grid;gap:12px}
@media (max-width:760px){
  .sbs-scroll{overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px}
  .sbs-grid{grid-template-columns:none !important;grid-auto-flow:column;grid-auto-columns:78%}
  .sbs-grid > div{scroll-snap-align:start}
}
`;

export function SideBySide({ answers }: { answers: CompareAnswer[] }) {
  if (!answers.length) return null;
  const rows = answers.map((a) => {
    const family = familyOf(a);
    return { a, family, brand: brandFor(family), stance: stance(a.answer), head: headline(a.answer) };
  });
  const stances = rows.map((r) => r.stance).filter(Boolean) as string[];
  const counts = new Map<string, number>();
  for (const s of stances) counts.set(s, (counts.get(s) ?? 0) + 1);
  const allAgree = stances.length === rows.length && counts.size === 1;
  const split = counts.size > 1;
  const confs = rows.map((r) => r.a.confidence).filter((c): c is number => typeof c === 'number');
  const spread = confs.length > 1 ? Math.max(...confs) - Math.min(...confs) : null;
  // Desktop: wrap into aligned rows of up to three. Phones: one row you swipe through (see SBS_CSS).
  const cols = `repeat(${Math.min(rows.length, 3)}, ${COLUMN})`;
  // Groups of three: each group shows its verdicts, then the full answers right under them.
  const chunks: (typeof rows)[] = [];
  for (let k = 0; k < rows.length; k += 3) chunks.push(rows.slice(k, k + 3));

  return (
    <div>
      <div
        className="mono"
        style={{
          fontSize: '0.72rem',
          letterSpacing: '0.12em',
          padding: '10px 14px',
          marginBottom: 12,
          border: '1px solid rgba(255,255,255,0.14)',
          color: split ? '#facc15' : allAgree ? '#4ade80' : '#a1a1aa',
          background: '#050505',
        }}
      >
        {split
          ? `SPLIT: ${[...counts.entries()].map(([k, v]) => `${v} ${k}`).join(' · ')}. LOOK HERE BEFORE YOU ACT.`
          : allAgree
            ? `ALL ${rows.length} AGREE: ${stances[0]}${spread != null ? ` · CONFIDENCE SPREAD ${spread.toFixed(2)}` : ''}`
            : `${rows.length} INDEPENDENT ANSWERS SIDE BY SIDE${spread != null ? ` · CONFIDENCE SPREAD ${spread.toFixed(2)}` : ''}`}
      </div>

      <style>{SBS_CSS}</style>
      {chunks.map((chunk, ci) => (
        <div key={`chunk-${ci}`} style={{ marginTop: ci ? 18 : 0 }}>
        <div className="sbs-scroll">
          {/* Verdict row: one column per model, aligned so the stances read across. */}
          <div className="sbs-grid" style={{ gridTemplateColumns: cols }}>
            {chunk.map(({ a, family, brand, stance: st, head }, i) => (
              <div key={`v-${a.alias}-${i}`} style={{ border: '1px solid rgba(255,255,255,0.16)', background: '#050505', padding: '14px 16px', scrollSnapAlign: 'start', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    {brand && (
                      <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
                        <path d={brand.path} fill={brand.color} />
                      </svg>
                    )}
                    <span style={{ fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap' }}>{family}</span>
                  </span>
                  {st && (
                    <span className="mono" style={{ fontSize: '0.66rem', letterSpacing: '0.1em', color: '#000', background: st === 'NO' ? '#f87171' : st === 'YES' ? '#4ade80' : '#facc15', padding: '2px 7px', fontWeight: 700 }}>
                      {st}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.9rem', lineHeight: 1.5, color: '#e4e4e7', flex: 1 }}>{head}</div>
                {typeof a.confidence === 'number' && (
                  <div>
                    <div className="mono" style={{ fontSize: '0.64rem', color: '#a1a1aa', marginBottom: 4 }}>
                      CONFIDENCE {a.confidence.toFixed(2)}
                      {a.tier ? ` · ${a.tier.toUpperCase()}` : ''}
                    </div>
                    <div style={{ height: 3, background: 'rgba(255,255,255,0.08)' }}>
                      <div style={{ height: '100%', width: `${Math.round(a.confidence * 100)}%`, background: brand?.color || '#ffffff' }} />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Full answers, aligned under their verdicts. */}
          <div className="sbs-grid" style={{ gridTemplateColumns: cols, marginTop: 12 }}>
            {chunk.map(({ a, brand }, i) => (
              <div key={`f-${a.alias}-${i}`} style={{ border: '1px solid rgba(255,255,255,0.1)', borderTop: `2px solid ${brand?.color || 'rgba(255,255,255,0.3)'}`, background: '#030303', padding: '14px 16px' }}>
                <div className="mono" style={{ fontSize: '0.62rem', color: '#71717a', marginBottom: 8 }}>{a.alias.replace(/\s*\(.*\)\s*$/, '')}</div>
                <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.62, color: '#d4d4d8', whiteSpace: 'pre-wrap' }}>{a.answer}</p>
              </div>
            ))}
          </div>
        </div>
        </div>
      ))}
      <p className="mono" style={{ margin: '10px 0 0', fontSize: '0.64rem', color: '#71717a' }}>
        Each answer was written blind, without seeing the others. Stances are read from how each answer opens.
      </p>
    </div>
  );
}
