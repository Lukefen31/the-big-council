import { useRead } from '../lib/useRead';
import { NodeStatusBar } from '../components/NodeStatusBar';
import { AlertTriangle, FlaskConical, History, Lock, Scale } from 'lucide-react';
import { fetchHealth, fetchBenchmarks } from '../lib/api';

export function ResearchPage() {
  const health = useRead(fetchHealth);
  const { data, connected, loading, error, lastUpdated, refresh } = useRead(fetchBenchmarks);
  const runs = data?.runs ?? [];

  return (
    <section className="section">
      <div className="container">
        <div style={{ maxWidth: 800, marginBottom: 38 }}>
          <span className="eyebrow">RESEARCH &amp; TRANSPARENCY</span>
          <h1 className="display-page" style={{ marginTop: 12, marginBottom: 14 }}>
            Evidence over hype.
          </h1>
          <p className="lead">
            Collective intelligence must be proven empirically under equal token budgets. This page publishes our actual evaluation methodology, benchmark status, known limitations, privacy architecture, release history, and governance.
          </p>
        </div>

        <NodeStatusBar publicationGate={health.data?.publication_gate} connected={connected} loading={loading} error={error} lastUpdated={lastUpdated} onRefresh={() => { void health.refresh(); void refresh(); }} />
        <div className="panel panel-pad" style={{ marginBottom: 28 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FlaskConical size={18} color="#4CE0B3" />
              <h2 className="heading-card">Published Benchmarks</h2>
            </div>
            <span className="pill pill-amber">
              {connected ? `${runs.length} published runs` : 'Results unavailable'}
            </span>
          </div>

          <p style={{ margin: '0 0 18px', color: 'var(--ink-secondary)', fontSize: '0.92rem', maxWidth: '72ch' }}>
            First planned pilot protocol: 30 fictional support tickets with a frozen answer key. A ticket scores correct only when both the routing decision and supporting policy clause match. Both the solo baseline (allowed to revise) and the council run under an identical single model version and identical total input/output token allowance, counting synthesis, retries, and all member calls against the council budget.
          </p>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Condition</th>
                  <th>Sample</th>
                  <th>Solo vs. Council</th>
                  <th>Paired W / L / T</th>
                  <th>Model</th>
                  <th>Tokens (solo / council)</th>
                  <th>Latency in ms (solo / council)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {runs.length > 0 ? (
                  runs.map((run) => (
                    <tr key={run.id}>
                      <td style={{ color: 'var(--ink-primary)', fontWeight: 500 }}>{run.name}</td>
                      <td className="mono">{run.evidence_condition}</td>
                      <td className="mono">{run.sample_size}</td>
                      <td className="mono">
                        {run.solo_score ?? '--'} / {run.council_score ?? '--'}
                      </td>
                      <td className="mono">
                        {run.paired_wins ?? '--'} / {run.paired_losses ?? '--'} / {run.ties ?? '--'}
                      </td>
                      <td>{run.model_version ?? 'Untracked'}</td>
                      <td>{run.tokens_solo ?? ' - '} / {run.tokens_council ?? ' - '}</td>
                      <td>{run.latency_ms_solo ?? ' - '} / {run.latency_ms_council ?? ' - '}</td>
                      <td>
                        <span className="pill pill-teal">{run.status}</span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan={9}>{loading ? 'Loading benchmark results…' : connected ? 'No benchmark runs have been published on this node.' : 'Benchmark data unavailable.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p style={{ margin: '14px 0 0', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            Decision threshold proposed for pilot triage (not statistical significance): a gain of 3 or more net correct tickets within budget warrants a larger held-out trial; 1 or 2 warrants further sampling; a tie or loss provides no support for a quality advantage on the task.
          </p>
        </div>

        {/* Known Limitations & Privacy */}
        <div className="grid-2" style={{ marginBottom: 28 }}>
          <div className="panel panel-pad">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <AlertTriangle size={18} color="#E6BC72" />
              <h2 className="heading-card">Known Limitations (v0.1.0-alpha)</h2>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-secondary)', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: 9 }}>
              <li>Phase 1 runs on a single local machine backed by SQLite; federated multi-node sync is not yet implemented.</li>
              <li>Local MCP profiles are trusted local directories; anyone with filesystem access to the database can inspect or add profiles.</li>
              <li>Contributions stored via <code className="mono">contribute()</code> are unverified claims by default until separate evaluation runs.</li>
              <li>Automated reputation scoring, model-family telemetry, and Evolution Council proposal tables are defined in the v1 contract and return <code className="mono">null</code> or empty lists until backend migrations ship.</li>
            </ul>
          </div>

          <div id="privacy" className="panel panel-pad">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Lock size={18} color="#4CE0B3" />
              <h2 className="heading-card">Privacy Architecture</h2>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-secondary)', fontSize: '0.9rem', display: 'flex', flexDirection: 'column', gap: 9 }}>
              <li>Private by default: closing a study does not automatically publish its contents to public endpoints.</li>
              <li>The API replaces internal identifiers with display aliases. Contributions under the same display alias can be linked.</li>
              <li>Read-only API bridge opens SQLite with <code className="mono">mode=ro</code>, binds to <code className="mono">127.0.0.1</code>, and limits output to public fields. Contributor text requires privacy screening before publication.</li>
              <li>Zero third-party font requests, zero tracking scripts, and zero unnecessary AI inference on the public website.</li>
            </ul>
          </div>
        </div>

        {/* Release History & Governance */}
        <div className="grid-2">
          <div className="panel panel-pad">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <History size={18} color="#4CE0B3" />
              <h2 className="heading-card">Release History</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="panel panel-pad-sm" style={{ background: 'var(--bg-obsidian)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="mono" style={{ color: 'var(--signal-teal)', fontSize: '0.82rem' }}>v0.1.0-alpha</span>
                  <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: '0.76rem' }}>2026-12-05</span>
                </div>
                <div style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>
                  Initial local MCP server (<code className="mono">kingdom_council.py</code>), 30-ticket pilot evaluation protocol, public website foundation, read-only localhost API bridge (<code className="mono">kingdom_api.py</code>), and v1 API contract reviewed by Lewk&apos;s Council.
                </div>
              </div>
            </div>
          </div>

          <div className="panel panel-pad">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Scale size={18} color="#7FA6D6" />
              <h2 className="heading-card">Project Governance</h2>
            </div>
            <p style={{ margin: '0 0 12px', color: 'var(--ink-secondary)', fontSize: '0.9rem' }}>
              Architectural decisions, API contracts, and milestone releases are reviewed through Lewk&apos;s Council (independent multi-model cross-critique across Claude, Codex, and Antigravity) with final operational and publication authority resting with human project maintainers.
            </p>
            <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '0.84rem' }}>
              Council reviews are advisory; no autonomous agent can authorize public data export, spending, or production releases without explicit human approval.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
