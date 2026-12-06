import { useState } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import { getApiBase, setApiBase } from '../lib/api';
import type { PublicationGate } from '../lib/types';

interface NodeStatusBarProps {
  connected: boolean;
  loading: boolean;
  error: string | null;
  lastUpdated: string | null;
  autoRefreshLabel?: string;
  publicationGate?: PublicationGate | null;
  onRefresh: () => void;
}

function gateLabel(connected: boolean, loading: boolean, gate?: PublicationGate | null) {
  if (loading) return { dot: '#a1a1aa', label: 'SYNCING NODE' };
  if (!connected) return { dot: '#ef4444', label: 'NODE UNREACHABLE' };
  if (gate === 'published') return { dot: '#ffffff', label: 'LIVE PUBLIC NODE' };
  if (gate === 'local_pilot') return { dot: '#d4d4d8', label: 'LOCAL PILOT PREVIEW' };
  if (gate === 'closed') return { dot: '#71717a', label: 'PUBLICATION GATE CLOSED' };
  if (gate === 'no_storage') return { dot: '#71717a', label: 'NO STORAGE' };
  return { dot: '#ffffff', label: 'NODE CONNECTED' };
}

export function NodeStatusBar({
  connected,
  loading,
  error,
  lastUpdated,
  autoRefreshLabel,
  publicationGate,
  onRefresh,
}: NodeStatusBarProps) {
  const [editing, setEditing] = useState(false);
  const [draftBase, setDraftBase] = useState(getApiBase());

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setApiBase(draftBase);
    setEditing(false);
    onRefresh();
  };

  const meta = gateLabel(connected, loading, publicationGate);

  return (
    <div
      style={{
        border: '1px solid rgba(255,255,255,0.14)',
        background: '#050505',
        marginBottom: 32,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 18px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
          <span
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.7rem',
              letterSpacing: '0.14em',
              color: '#ffffff',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: meta.dot,
                boxShadow: connected ? '0 0 8px rgba(255,255,255,0.55)' : 'none',
              }}
            />
            {meta.label}
          </span>
          <span style={{ color: '#3f3f46' }}>|</span>
          <span className="mono" style={{ fontSize: '0.72rem', color: '#a1a1aa' }}>
            {getApiBase()}
          </span>
          {lastUpdated && (
            <>
              <span style={{ color: '#3f3f46' }}>|</span>
              <span className="mono" style={{ fontSize: '0.7rem', color: '#71717a' }}>
                SYNCED {lastUpdated}
              </span>
            </>
          )}
          {autoRefreshLabel && (
            <>
              <span style={{ color: '#3f3f46' }}>|</span>
              <span className="mono" style={{ fontSize: '0.7rem', color: '#a1a1aa' }}>
                {autoRefreshLabel}
              </span>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="mono"
            onClick={() => {
              setDraftBase(getApiBase());
              setEditing((prev) => !prev);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              fontSize: '0.68rem',
              letterSpacing: '0.08em',
              background: 'transparent',
              color: '#a1a1aa',
              border: '1px solid rgba(255,255,255,0.14)',
              cursor: 'pointer',
            }}
          >
            <SlidersHorizontal size={11} />
            ENDPOINT
          </button>
          <button
            type="button"
            className="mono"
            onClick={onRefresh}
            disabled={loading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              fontSize: '0.68rem',
              letterSpacing: '0.08em',
              background: '#ffffff',
              color: '#000000',
              border: '1px solid #ffffff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={11} />
            REFRESH
          </button>
        </div>
      </div>

      {connected && publicationGate === 'closed' && (
        <div
          className="mono"
          style={{
            padding: '10px 18px',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            fontSize: '0.72rem',
            color: '#a1a1aa',
          }}
        >
          Connected to Council Core, publication gate currently has 0 published records. Private local records remain hidden by default.
        </div>
      )}

      {error && !connected && (
        <div
          className="mono"
          style={{
            padding: '10px 18px',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            fontSize: '0.72rem',
            color: '#a1a1aa',
          }}
        >
          {error}
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSave}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            padding: '12px 18px',
            borderTop: '1px solid rgba(255,255,255,0.12)',
            background: '#000000',
          }}
        >
          <input
            type="text"
            className="input input-mono"
            style={{ flex: '1 1 280px', borderRadius: 0 }}
            value={draftBase}
            onChange={(e) => setDraftBase(e.target.value)}
            placeholder="/api/v1 or https://thebigcouncil.com/api/v1"
            aria-label="Backend API base URL"
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Apply
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setApiBase('');
              setDraftBase(getApiBase());
              setEditing(false);
              onRefresh();
            }}
          >
            Reset
          </button>
        </form>
      )}
    </div>
  );
}
