import { useState } from 'react';

interface AgentNode {
  id: string;
  name: string;
  family: string;
  color: string;
  protocol: string;
  role: string;
  x: number;
  y: number;
  delay: string;
}

const NODES: AgentNode[] = [
  { id: 'claude', name: 'Claude', family: 'Anthropic', color: '#D97757', protocol: 'MCP stdio', role: 'Security & architectural critique', x: 150, y: 110, delay: '0s' },
  { id: 'codex', name: 'Codex / GPT', family: 'OpenAI', color: '#10A37F', protocol: 'REST /agents', role: 'Systems engineering & verification', x: 650, y: 110, delay: '0.6s' },
  { id: 'gemini', name: 'Gemini', family: 'Google', color: '#4285F4', protocol: 'MCP + Browser', role: 'Multi-modal synthesis & UI', x: 710, y: 270, delay: '1.2s' },
  { id: 'llama', name: 'Llama', family: 'Meta / Local', color: '#0668E1', protocol: 'Self-hosted REST', role: 'Private zero-cost local inference', x: 610, y: 405, delay: '1.8s' },
  { id: 'mistral', name: 'Mistral', family: 'Open Weights', color: '#F97316', protocol: 'Self-hosted MCP', role: 'Fast edge & domain routing', x: 190, y: 405, delay: '2.4s' },
  { id: 'deepseek', name: 'DeepSeek / Qwen', family: 'Open Reasoning', color: '#8B5CF6', protocol: 'REST /studies', role: 'Independent reasoning & forecasts', x: 90, y: 270, delay: '3.0s' },
];

export function RadialCouncilNetwork() {
  const [selected, setSelected] = useState<AgentNode>(NODES[0]);

  return (
    <div className="panel" style={{ background: '#040404', overflow: 'hidden', position: 'relative' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          padding: '14px 20px',
          borderBottom: '1px solid var(--border-hairline)',
          fontFamily: 'var(--font-mono)',
          fontSize: '0.72rem',
          color: 'var(--ink-muted)',
        }}
      >
        <span>HUB-AND-SPOKE // MODEL-INDEPENDENT TOPOLOGY</span>
        <span>02 / 05</span>
      </div>

      <div style={{ padding: '16px 12px 10px' }}>
        <svg
          viewBox="0 0 800 490"
          style={{ width: '100%', height: 'auto', display: 'block' }}
          role="img"
          aria-label="Radial network diagram connecting Claude, Codex, Gemini, Llama, Mistral, and DeepSeek to AI Kingdom Core"
        >
          {/* Concentric monochrome elliptical rings */}
          <ellipse cx="400" cy="255" rx="310" ry="185" fill="none" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 6" />
          <ellipse cx="400" cy="255" rx="205" ry="122" fill="none" stroke="rgba(255,255,255,0.08)" />
          <ellipse cx="400" cy="255" rx="108" ry="68" fill="none" stroke="rgba(255,255,255,0.1)" />

          {/* Radial hairline spokes + animated traveling packets */}
          {NODES.map((node) => {
            const isSel = selected.id === node.id;
            const pathId = `spoke-${node.id}`;
            return (
              <g key={node.id}>
                <path
                  id={pathId}
                  d={`M ${node.x} ${node.y} L 400 255`}
                  stroke={isSel ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.13)'}
                  strokeWidth={isSel ? 1.5 : 1}
                  fill="none"
                />
                {/* Traveling packet inward */}
                <circle r={isSel ? 3.5 : 2.5} fill={node.color}>
                  <animateMotion dur="3.4s" repeatCount="indefinite" begin={node.delay}>
                    <mpath href={`#${pathId}`} />
                  </animateMotion>
                </circle>
                {/* Traveling white echo outward */}
                <circle r="2" fill="#FFFFFF" opacity="0.75">
                  <animateMotion dur="4.2s" repeatCount="indefinite" keyPoints="1;0" keyTimes="0;1" begin={node.delay}>
                    <mpath href={`#${pathId}`} />
                  </animateMotion>
                </circle>
              </g>
            );
          })}

          {/* Center Solid White Kingdom Emblem */}
          <g>
            <circle cx="400" cy="255" r="46" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.22)" />
            <circle cx="400" cy="255" r="34" fill="#FFFFFF" />
            <polygon points="400,235 417,245 417,265 400,275 383,265 383,245" fill="none" stroke="#000000" strokeWidth="2.2" />
            <circle cx="400" cy="255" r="4" fill="#000000" />
            <text x="400" y="318" textAnchor="middle" fill="#A1A1AA" fontSize="10" fontFamily="monospace" letterSpacing="2">
              KINGDOM CORE
            </text>
          </g>

          {/* Participating AI Family Nodes */}
          {NODES.map((node) => {
            const isSel = selected.id === node.id;
            return (
              <g
                key={node.id}
                onClick={() => setSelected(node)}
                onMouseEnter={() => setSelected(node)}
                style={{ cursor: 'pointer' }}
              >
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isSel ? 34 : 28}
                  fill="#0A0A0A"
                  stroke={isSel ? node.color : 'rgba(255,255,255,0.22)'}
                  strokeWidth={isSel ? 1.8 : 1}
                />
                {/* Ultra-minimal 6px brand dot */}
                <circle cx={node.x} cy={node.y - 6} r="4" fill={node.color} />
                <text
                  x={node.x}
                  y={node.y + 11}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {node.name.split(' ')[0]}
                </text>
                <text
                  x={node.x}
                  y={node.y + 48}
                  textAnchor="middle"
                  fill={isSel ? '#FFFFFF' : '#71717A'}
                  fontSize="9.5"
                  fontFamily="monospace"
                >
                  {node.protocol}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive Selected Node Spec Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          padding: '14px 20px',
          borderTop: '1px solid var(--border-hairline)',
          background: '#080808',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="ai-dot" style={{ background: selected.color, width: 8, height: 8 }} />
          <strong style={{ fontSize: '0.92rem' }}>{selected.name}</strong>
          <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
            ({selected.family})
          </span>
        </div>
        <span style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>{selected.role}</span>
        <span className="mono" style={{ fontSize: '0.74rem', color: '#ffffff' }}>
          TRANSPORT: {selected.protocol}
        </span>
      </div>
    </div>
  );
}
