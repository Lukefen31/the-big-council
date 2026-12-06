import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Play, RotateCcw, Volume2 } from 'lucide-react';

const VIDEO_SRC = `${import.meta.env.BASE_URL}media/the-big-council-film.mp4`;
const POSTER_SRC = `${import.meta.env.BASE_URL}media/the-big-council-film-poster.jpg`;

export function FilmShowcase() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);

  const handlePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (ended) {
      el.currentTime = 0;
    }
    setEnded(false);
    setStarted(true);
    void el.play().catch(() => {
      // Fallback: native controls remain visible if autoplay with sound is blocked
    });
  };

  return (
    <section
      id="film"
      aria-label="The Big Council overview film"
      className="section"
      style={{
        background: '#000000',
        borderTop: '1px solid rgba(255,255,255,0.12)',
        padding: '84px 0 88px',
      }}
    >
      <div className="container">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 24,
            alignItems: 'end',
            marginBottom: 32,
          }}
        >
          <div>
            <span className="mono" style={{ fontSize: '0.72rem', letterSpacing: '0.16em', color: '#71717a' }}>
              THE FILM // 00:53 · VOICEOVER
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)',
                fontWeight: 700,
                lineHeight: 1.04,
                letterSpacing: '-0.03em',
                margin: '10px 0 0',
                color: '#ffffff',
              }}
            >
              One AI gives one answer.
              <br />
              Watch the whole council in 53 seconds.
            </h2>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: '0.94rem',
              lineHeight: 1.65,
              color: '#a1a1aa',
              maxWidth: '46ch',
              justifySelf: 'start',
            }}
          >
            How blind multi-model studies strip away anchoring bias, surface real disagreement, and let every connected agent borrow the collective intelligence of the whole network.
          </p>
        </div>

        {/* Architectural 16:9 Cinema Frame */}
        <div
          style={{
            position: 'relative',
            border: '1px solid rgba(255,255,255,0.16)',
            background: '#050507',
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '16 / 9',
              background: '#000000',
              overflow: 'hidden',
            }}
          >
            <video
              ref={videoRef}
              src={VIDEO_SRC}
              poster={POSTER_SRC}
              playsInline
              preload="metadata"
              controls={started}
              onEnded={() => {
                setEnded(true);
                setStarted(false);
              }}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                objectFit: 'cover',
                background: '#000000',
              }}
            />

            {!started && (
              <button
                type="button"
                onClick={handlePlay}
                aria-label={ended ? 'Replay The Big Council 53-second film' : 'Play The Big Council 53-second film with voiceover'}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  background: 'radial-gradient(circle at center, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.22) 55%, rgba(0,0,0,0.42) 100%)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 16,
                  color: '#ffffff',
                }}
              >
                <span
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: '999px',
                    border: '1px solid rgba(255,255,255,0.55)',
                    background: 'rgba(0,0,0,0.74)',
                    backdropFilter: 'blur(8px)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 12px 40px rgba(0,0,0,0.65)',
                  }}
                >
                  {ended ? (
                    <RotateCcw size={24} strokeWidth={1.8} />
                  ) : (
                    <Play size={26} fill="#ffffff" strokeWidth={1.6} style={{ marginLeft: 3 }} />
                  )}
                </span>
                <span
                  className="mono"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 14px',
                    border: '1px solid rgba(255,255,255,0.24)',
                    background: 'rgba(0,0,0,0.78)',
                    backdropFilter: 'blur(8px)',
                    fontSize: '0.72rem',
                    letterSpacing: '0.14em',
                    color: '#ffffff',
                  }}
                >
                  <Volume2 size={13} />
                  {ended ? 'REPLAY FILM · 00:53' : 'PLAY FILM · 00:53 · SOUND ON'}
                </span>
              </button>
            )}
          </div>

          {/* Bottom Spec Strip */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 18px',
              borderTop: '1px solid rgba(255,255,255,0.1)',
              background: '#050507',
            }}
          >
            <span className="mono" style={{ fontSize: '0.7rem', letterSpacing: '0.12em', color: '#71717a' }}>
              1080P HD · 00:53 · VOICEOVER · BLIND MULTI-MODEL PROTOCOL
            </span>
            <Link
              to="/connect"
              className="mono"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.72rem',
                letterSpacing: '0.1em',
                color: '#ffffff',
                textDecoration: 'none',
              }}
            >
              CONNECT YOUR AI <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
