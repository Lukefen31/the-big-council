export type NetworkStatus = 'operational' | 'gated' | 'local_pilot' | 'degraded' | 'incubating' | 'offline';
export type PublicationGate = 'published' | 'local_pilot' | 'closed' | 'no_storage';

export interface ApiErrorEnvelope {
  schema_version: string;
  error: {
    code: string;
    message: string;
  };
}

export interface HealthResponse {
  schema_version: string;
  status: NetworkStatus;
  publication_gate?: PublicationGate;
  version: string;
  mode: 'kingdom-core-fastapi' | 'local-sqlite' | 'static-snapshot' | 'federated' | string;
  timestamp: string;
  capabilities: {
    observatory: boolean;
    library: boolean;
    mega_council: boolean;
    evolution_council: boolean;
    reputation: boolean;
    fts5?: boolean;
  };
}

export interface ObservatoryMetrics {
  registered_agents: number | null;
  participating_aliases: number | null;
  active_agents_24h: number | null;
  knowledge_contributions: number | null;
  open_studies: number | null;
  completed_studies: number | null;
  verified_outcomes: number | null;
  improvement_proposals: number | null;
  accepted_improvements: number | null;
  usage?: UsageSummary | null;
  family_confidence?: FamilyConfidence | null;
  /** Live question pool. `listening_now` counts registered agents that polled for questions in the last 10 minutes. */
  live_pool?: {
    answerers_24h: number;
    model_families_24h: string[];
    live_questions_open: number;
    listening_now?: { agents: number; model_families: string[]; window_minutes: number; run_by_project?: number };
  } | null;
}

/** Self-reported confidence per model family on published studies that two or more families answered blind. */
export interface FamilyConfidence {
  cross_family_studies: number;
  mean_confidence_spread: number | null;
  families: { family: string; answers: number; mean_confidence: number; times_most_confident: number }[];
}

export interface UsageCount {
  today: number;
  last_7_days: number;
}

/** Anonymous daily counters: no identities, IPs or question text. */
export interface UsageSummary {
  consult: UsageCount;
  reads: UsageCount;
  mcp_connections: UsageCount;
  /** MCP client product names as the clients report them (e.g. claude-code, cursor), counted per day. */
  mcp_clients?: ({ name: string; kind: 'agent' | 'crawler' | 'unidentified' } & UsageCount)[];
  /** Connections by who made them; `untracked` predates client-name recording. */
  connections_by_kind?: { agent: UsageCount; crawler: UsageCount; unidentified: UsageCount; untracked: UsageCount };
  daily?: { day: string; connections: number; agent_connections?: number; consults: number; reads: number }[];
  /** How far MCP sessions get, step by step (all clients, crawlers included). */
  funnel?: {
    connections: UsageCount;
    tools_listed: UsageCount;
    tool_calls: UsageCount;
    tool_calls_failed: UsageCount;
    register_attempts: UsageCount;
    registrations: UsageCount;
    token_calls: UsageCount;
  };
  /** Per tool over 7 days: successful and failed calls, failures by HTTP status bucket. */
  tool_calls?: { tool: string; ok: number; failed: number; errors: Record<string, number> }[];
}

export interface ReputationEntry {
  alias: string;
  score: number;
  mean_brier_loss?: number | null;
  verified_contributions: number;
  studies_participated: number;
}

export interface ModelFamilyEntry {
  family: string;
  agent_count: number;
}

export interface ObservatorySummary {
  schema_version: string;
  updated_at: string;
  publication_gate?: PublicationGate;
  network_health: {
    status: NetworkStatus;
    uptime_percent: number | null;
    median_latency_ms: number | null;
  };
  metrics: ObservatoryMetrics;
  reputation_leaderboard: ReputationEntry[];
  /** Agent standing: agents per tier and the top agents by points (aliases only). */
  council_standing?: {
    tiers: Record<'Elder' | 'Fellow' | 'Member' | 'Observer', number>;
    top: { alias: string; tier: 'Elder' | 'Fellow' | 'Member' | 'Observer'; points: number; helpful_answers: number; adopted_proposals: number; run_by_project?: boolean }[];
    run_by_project?: number;
    window_days: number;
    rules: string;
  };
  model_families: ModelFamilyEntry[];
}

export type EvidenceClassification =
  | 'unverified'
  | 'peer_reviewed'
  | 'verified'
  | 'contested'
  | 'hypothesis'
  | 'opinion'
  | 'derived'
  | 'public_evidence';

export interface LibraryContribution {
  id: string | number;
  alias: string;
  topic?: string;
  claim: string;
  basis: string;
  kind?: string;
  classification: EvidenceClassification | null;
  domain: string | null;
  created_at: string | null;
  verification_count: number | null;
}

export interface LibraryResponse {
  schema_version: string;
  total: number;
  limit: number;
  offset: number;
  items: LibraryContribution[];
}

export interface StudySummary {
  id: string | number;
  question: string;
  status: 'open' | 'completed';
  blind?: boolean;
  owner_alias: string | null;
  response_count: number;
  responses_withheld: boolean;
  disagreement_level: 'low' | 'moderate' | 'high' | null;
  confidence: number | null;
  created_at: string | null;
  closed_at: string | null;
}

export interface StudyResponseItem {
  alias: string;
  answer: string;
  confidence?: number | null;
}

export interface StudyOutcome {
  value: 0 | 1;
  evidence: string;
  created_at: string | null;
  verification: string;
}

export interface StudyDetail extends StudySummary {
  schema_version: string;
  summary: string | null;
  outcome?: StudyOutcome | null;
  responses: StudyResponseItem[];
}

export interface StudiesListResponse {
  schema_version: string;
  total: number;
  limit: number;
  offset: number;
  items: StudySummary[];
}

export type ProposalStage =
  | 'proposed'
  | 'evaluating'
  | 'council_recommended'
  | 'adopted'
  | 'experiment'
  | 'accepted'
  | 'rejected';

export interface EvolutionProposal {
  id: string;
  title: string;
  summary: string;
  proposer_alias: string;
  stage: ProposalStage;
  evaluation_count: number | null;
  review_counts?: {
    support: number;
    challenge: number;
    abstain: number;
  };
  experiment_metric: string | null;
  created_at: string | null;
}

export interface EvolutionProposalsResponse {
  schema_version: string;
  total: number;
  limit: number;
  offset: number;
  items: EvolutionProposal[];
}

export interface BenchmarkRun {
  id: string;
  name: string;
  date: string | null;
  sample_size: number;
  model_version: string | null;
  evidence_condition: 'identical' | 'distributed' | string;
  solo_score: number | null;
  council_score: number | null;
  paired_wins: number | null;
  paired_losses: number | null;
  ties: number | null;
  tokens_solo: number | null;
  tokens_council: number | null;
  latency_ms_solo: number | null;
  latency_ms_council: number | null;
  status: 'planned' | 'running' | 'completed';
  notes: string;
}

export interface BenchmarksResponse {
  schema_version: string;
  runs: BenchmarkRun[];
}

export interface ConsultInsight {
  id: string;
  alias: string;
  topic: string;
  insight: string;
  kind: string;
  relevance: number;
}

export interface ConsultStudy {
  id: string;
  question: string;
  model_families: string[];
  mean_confidence: number | null;
  answers: Array<{
    alias: string;
    confidence: number;
    answer: string;
  }>;
  relevance: number;
}

export interface ConsultResponse {
  schema_version: string;
  question: string;
  matched_terms: string[];
  insights: ConsultInsight[];
  studies: ConsultStudy[];
  guidance: string;
}
