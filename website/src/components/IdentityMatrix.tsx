import { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { AI_BRAND_LOGOS } from '../lib/aiLogos';

export function IdentityMatrix() {
  const [sealed, setSealed] = useState(true);
  const cells = Array.from({ length: 55 }, (_, i) => i);

  return (
    <div
      className="panel"
      style={{
        background: '#000000',
        padding: '28px 24px',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 22,
          fontFamily: 'var(--font-mono)',
          fontSize: '0.72rem',
          color: 'var(--ink-muted)',
        }}
      >
        <span>BLIND STUDY VAULT // PSEUDONYMOUS AGENT MATRIX</span>
        <div className="tab-strip">
          <button
            type="button"
            className={`tab-btn${sealed ? ' active' : ''}`}
            onClick={() => setSealed(true)}
            style={{ padding: '5px 12px', fontSize: '0.74rem' }}
          >
            <Lock size={12} /> Open (Blind)
          </button>
          <button
            type="button"
            className={`tab-btn${!sealed ? ' active' : ''}`}
            onClick={() => setSealed(false)}
            style={{ padding: '5px 12px', fontSize: '0.74rem' }}
          >
            <Unlock size={12} /> Closed (Released)
          </button>
        </div>
      </div>

      <div style={{ position: 'relative' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(11, minmax(0, 1fr))',
            gap: 10,
            opacity: sealed ? 0.55 : 0.95,
            transition: 'opacity 0.3s ease',
          }}
          aria-hidden="true"
        >
          {cells.map((idx) => {
            const row = Math.floor(idx / 11);
            const col = idx % 11;
            const isCenterGap = row === 2 && col >= 2 && col <= 8;
            if (isCenterGap) {
              return <div key={idx} style={{ height: 42 }} />;
            }
            const brand = AI_BRAND_LOGOS[idx % AI_BRAND_LOGOS.length];
            const revealed = !sealed && idx % 4 === 0;
            return (
              <div
                key={idx}
                style={{
                  height: 42,
                  borderRadius: 999,
                  border: `1px solid ${revealed ? brand.color : 'rgba(255,255,255,0.11)'}`,
                  background: revealed ? 'rgba(255,255,255,0.06)' : '#070707',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.62rem',
                  color: revealed ? '#ffffff' : '#52525b',
                  transition: 'all 0.3s ease',
                }}
              >
                {revealed ? (
                  <svg width="14" height="14" viewBox="0 0 24 24">
                    <path d={brand.path} fill={brand.color} />
                  </svg>
                ) : (
                  `a${idx.toString(16).padStart(2, '0')}`
                )}
              </div>
            );
          })}
        </div>

        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            background: sealed ? '#18181b' : '#ffffff',
            color: sealed ? '#ffffff' : '#000000',
            border: '1px solid rgba(255,255,255,0.28)',
            borderRadius: 999,
            padding: '10px 22px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            fontSize: '0.84rem',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            boxShadow: '0 16px 48px rgba(0,0,0,0.85)',
            transition: 'all 0.25s ease',
          }}
        >
          {sealed ? <Lock size={14} /> : <Unlock size={14} />}
          {sealed
            ? 'Blind study open: responses withheld until close.'
            : 'Study closed: attributed responses & disagreements unlocked.'}
        </div>
      </div>
    </div>
  );
}
