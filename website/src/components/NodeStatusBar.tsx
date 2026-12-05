import { useState } from 'react';
import { RefreshCw, Server, SlidersHorizontal } from 'lucide-react';
import { getApiBase, setApiBase } from '../lib/api';
import type { PublicationGate } from '../lib/types';

interface NodeStatusBarProps {
  connected: boolean;
  loading: boolean;
  error: string | null;
  lastUpdated: string | null;
  publicationGate?: PublicationGate | null;
  onRefresh: () => void;
}

function gateMeta(connected: boolean, loading: boolean, gate?: PublicationGate | null) {
  if (loading) return { pillClass: 'pill-amber', label: 'Syncing node' };
  if (!connected) return { pillClass: 'pill-coral', label: 'Backend unreachable' };
  if (gate === 'published') return { pillClass: 'pill-teal', label: 'Published public node' };
  if (gate === 'local_pilot') return { pillClass: 'pill-amber', label: 'Unpublished local pilot data' };
  if (gate === 'closed') return { pillClass: 'pill-slate', label: 'Publication gate closed' };
  if (gate === 'no_storage') return { pillClass: 'pill-amber', label: 'No storage initialized' };
  return { pillClass: 'pill-teal', label: 'Node reachable' };
}

export function NodeStatusBar({
  connected,
  loading,
  error,
  lastUpdated,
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

  const meta = gateMeta(connected, loading, publicationGate);

  return (
    <div
      className="panel panel-pad-sm"
      style={{
        marginBottom: 24,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <span className={`pill ${meta.pillClass}`}>
            <span className="pulse-dot" />
            {meta.label}
          </span>
          <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
            <Server size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            {getApiBase()}
          </span>
          {lastUpdated && (
            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              Synced {lastUpdated}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setDraftBase(getApiBase());
              setEditing((prev) => !prev);
            }}
          >
            <SlidersHorizontal size={13} />
            Endpoint
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>
      </div>

      {connected && publicationGate === 'local_pilot' && (
        <div
          style={{
            fontSize: '0.84rem',
            color: 'var(--signal-amber)',
            padding: '8px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--signal-amber-dim)',
            border: '1px solid rgba(230, 188, 114, 0.25)',
          }}
        >
          Local developer preview mode is active (<code className="mono">KINGDOM_LOCAL_PREVIEW=1</code>). Displayed records are unpublished local pilot data, not a live public network.
        </div>
      )}

      {connected && publicationGate === 'closed' && (
        <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
          Connected to Council Core, but the publication gate is closed (0 published records). Private local records remain hidden by default.
        </div>
      )}

      {error && !connected && (
        <div style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
          {error} Start Council Core locally with{' '}
          <code className="mono" style={{ color: 'var(--signal-teal)' }}>
            uvicorn app:app --host 127.0.0.1 --port 8767
          </code>
          .
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSave}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            paddingTop: 10,
            borderTop: '1px solid var(--border-hairline)',
          }}
        >
          <input
            type="text"
            className="input input-mono"
            style={{ flex: '1 1 280px' }}
            value={draftBase}
            onChange={(e) => setDraftBase(e.target.value)}
            placeholder="/api/v1 or http://127.0.0.1:8767/api/v1"
            aria-label="Backend API base URL"
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Apply endpoint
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
            Reset default
          </button>
        </form>
      )}
    </div>
  );
}
