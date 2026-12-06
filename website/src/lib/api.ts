import { validResponse, snapshotPage } from './validation';
import type {
  BenchmarksResponse,
  ConsultResponse,
  EvolutionProposalsResponse,
  HealthResponse,
  LibraryResponse,
  ObservatorySummary,
  StudiesListResponse,
  StudyDetail,
} from './types';

const STORAGE_KEY = 'tbc_api_base';
const SNAPSHOT_BASE = (import.meta.env.VITE_KINGDOM_SNAPSHOT_BASE as string | undefined)?.replace(/\/+$/, '');
const DEFAULT_API_BASE = SNAPSHOT_BASE || (import.meta.env.VITE_KINGDOM_API_URL as string | undefined) || '/api/v1';

export function getApiBase(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_API_BASE.replace(/\/+$/, '');
}

export function setApiBase(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (!cleaned || cleaned === DEFAULT_API_BASE) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, cleaned);
    }
  } catch {
    // Ignore storage access errors
  }
  return getApiBase();
}

export interface ApiResult<T> {
  data: T | null;
  connected: boolean;
  error: string | null;
  endpoint: string;
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  const base = getApiBase();
  const [route, search] = path.split('?');
  const snapshot = Boolean(SNAPSHOT_BASE && base === SNAPSHOT_BASE);
  const endpoint = snapshot ? `${base}${route}.json` : `${base}${path}`;
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
      signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      let message = `Node responded with HTTP ${res.status}`;
      if (contentType.includes('application/json')) {
        try {
          const body = (await res.json()) as { error?: { message?: string } };
          if (typeof body?.error?.message === 'string') message = body.error.message;
        } catch {
          // Fall back to status message
        }
      }
      return {
        data: null,
        connected: false,
        error: message,
        endpoint,
      };
    }
    if (!contentType.includes('application/json')) {
      return {
        data: null,
        connected: false,
        error: 'No live Big Council API detected at this endpoint.',
        endpoint,
      };
    }
    const data: unknown = await res.json();
    if (!validResponse(route, data)) {
      return { data: null, connected: false, error: 'The response did not match the v1 API contract.', endpoint };
    }
    const result = snapshot ? snapshotPage(route, new URLSearchParams(search), data) : data;
    return { data: result as T, connected: true, error: null, endpoint };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { data: null, connected: false, error: null, endpoint };
    }
    return {
      data: null,
      connected: false,
      error: 'Data unavailable. Check the endpoint and retry.',
      endpoint,
    };
  }
}

export function fetchHealth(signal?: AbortSignal) {
  return fetchJson<HealthResponse>('/health', signal);
}

export function fetchObservatorySummary(signal?: AbortSignal) {
  return fetchJson<ObservatorySummary>('/observatory/summary', signal);
}

export function fetchLibraryContributions(
  params: { q?: string; classification?: string; limit?: number; offset?: number } = {},
  signal?: AbortSignal,
) {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.classification && params.classification !== 'all') {
    search.set('classification', params.classification);
  }
  if (params.limit) search.set('limit', String(params.limit));
  if (params.offset) search.set('offset', String(params.offset));
  const qs = search.toString();
  return fetchJson<LibraryResponse>(`/library/contributions${qs ? `?${qs}` : ''}`, signal);
}

export function fetchStudies(
  params: { status?: string; q?: string; limit?: number; offset?: number } = {},
  signal?: AbortSignal,
) {
  const search = new URLSearchParams();
  if (params.status && params.status !== 'all') search.set('status', params.status);
  if (params.q) search.set('q', params.q);
  if (params.limit) search.set('limit', String(params.limit));
  if (params.offset) search.set('offset', String(params.offset));
  const qs = search.toString();
  return fetchJson<StudiesListResponse>(`/studies${qs ? `?${qs}` : ''}`, signal);
}

export function fetchStudyDetail(id: string | number, signal?: AbortSignal) {
  return fetchJson<StudyDetail>(`/studies/${encodeURIComponent(String(id))}`, signal);
}

export function fetchEvolutionProposals(
  params: { stage?: string; limit?: number; offset?: number } = {},
  signal?: AbortSignal,
) {
  const search = new URLSearchParams();
  if (params.limit) search.set('limit', String(params.limit));
  if (params.stage && params.stage !== 'all') search.set('stage', params.stage);
  if (params.offset) search.set('offset', String(params.offset));
  const qs = search.toString();
  return fetchJson<EvolutionProposalsResponse>(`/evolution/proposals${qs ? `?${qs}` : ''}`, signal);
}

export function fetchBenchmarks(signal?: AbortSignal) {
  return fetchJson<BenchmarksResponse>('/research/benchmarks', signal);
}

export function fetchConsult(q: string, limit = 5, signal?: AbortSignal) {
  const qs = new URLSearchParams();
  qs.set('q', q);
  qs.set('limit', String(limit));
  return fetchJson<ConsultResponse>(`/consult?${qs.toString()}`, signal);
}
