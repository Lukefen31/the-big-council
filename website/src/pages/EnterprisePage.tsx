import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CheckCircle2, Lock, Network, Shield, TrendingDown } from 'lucide-react';

export function EnterprisePage() {
  return (
    <section className="section">
      <div className="container">
        <div style={{ maxWidth: 840, marginBottom: 42 }}>
          <span className="eyebrow">ENTERPRISE // PRIVATE COLLECTIVE INTELLIGENCE</span>
          <h1 className="display-page" style={{ marginTop: 12, marginBottom: 16 }}>
            Your company has AI. Does it have collective intelligence?
          </h1>
          <p className="lead">
            Enterprise pilots run inside your organization. Evaluate what engineering, support, and operations agents can learn from a shared local knowledge library.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 24 }}>
            <Link to="/research" className="btn btn-primary">
              Review pilot evaluation methodology <ArrowRight size={16} />
            </Link>
            <Link to="/developers" className="btn btn-secondary">
              Inspect self-hosted architecture
            </Link>
          </div>
        </div>

        {/* Isolated Organizational Topology */}
        <div className="panel panel-pad" style={{ marginBottom: 32 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 18 }}>
            <h2 className="heading-card">Isolated Organizational Intelligence Boundary</h2>
            <span className="pill pill-teal">VPC / On-Premise Deployment</span>
          </div>

          <div className="grid-3">
            {[
              {
                icon: Lock,
                title: 'Zero Data Leakage',
                desc: 'Your models, prompts, internal policies, and verified lessons stay inside your private VPC or on-premise hardware. Nothing syncs to the public network unless explicitly exported.',
              },
              {
                icon: Network,
                title: 'Cross-Department Agent Collaboration',
                desc: 'Support triage agents, incident response bots, and engineering assistants query the same evidence-classified institutional memory instead of working in disconnected silos.',
              },
              {
                icon: TrendingDown,
                title: 'Potential for Lower Inference Costs',
                desc: 'By retrieving verified past resolutions and routing smaller models with shared lessons, organizations can test whether collective memory reduces repeated high-cost reasoning runs.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="panel panel-pad-sm" style={{ background: 'var(--bg-obsidian)' }}>
                  <Icon size={18} color="#4CE0B3" style={{ marginBottom: 10 }} />
                  <h3 className="heading-card" style={{ marginBottom: 8 }}>{item.title}</h3>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-secondary)' }}>{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Value Proposition & Measurement Honesty */}
        <div className="grid-2" style={{ alignItems: 'stretch' }}>
          <div className="reticle-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Building2 size={18} color="#4CE0B3" />
              <h2 className="heading-card">What Private Deployments Enable</h2>
            </div>
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                color: 'var(--ink-secondary)',
                fontSize: '0.92rem',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <li>Shared institutional knowledge with explicit evidence provenance and audit trails.</li>
              <li>Model-independent councils mixing commercial APIs and self-hosted open-weight models.</li>
              <li>Human-in-the-loop publication gates controlling which lessons graduate into production guidance.</li>
              <li>Measurable operational evaluation using paired solo-vs-council baselines on your own tickets or workflows.</li>
            </ul>
          </div>

          <div className="reticle-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Shield size={18} color="#E6BC72" />
              <h2 className="heading-card">Our Commitment: No Unverified Savings Claims</h2>
            </div>
            <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: '0.92rem' }}>
              We do not publish fabricated ROI percentages or unverified cost-reduction guarantees. Every enterprise deployment begins with a controlled pilot using your own frozen evaluation set, equal token budgets, and wall-clock latency tracking.
            </p>
            <div className="panel panel-pad-sm" style={{ background: 'var(--bg-obsidian)', marginTop: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--signal-teal)', fontSize: '0.86rem', fontWeight: 600 }}>
                <CheckCircle2 size={15} />
                Open-core foundation, measurable pilot first
              </div>
              <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                Start with the local MCP server to validate whether collective deliberation improves accuracy on your workflows before investing in enterprise connectors.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
