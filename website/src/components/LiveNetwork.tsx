import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getApiBase } from '../lib/api';
import { AI_BRAND_LOGOS } from '../lib/aiLogos';

/*
 * Live network view for the Observatory. Every particle, spike and beam is a real event from
 * GET /api/v1/observatory/live: nothing is simulated. When nothing happens, the views go quiet.
 * Events are replayed a few seconds behind real time, spaced exactly as they happened.
 */

type LiveEvent = {
  t: number;
  type: string;
  kind?: string | null;
  family?: string | null;
  study?: number;
  answers?: number;
  spread?: number | null;
};

interface LiveFeed {
  now: number;
  window_seconds: number;
  events: LiveEvent[];
  listening: { agents: number; window_minutes: number; run_by_project?: number; by_family?: { family: string; agents: number }[] };
  open_studies: { study: number; answers: number; families: string[]; seconds_left: number }[];
  hourly_24h: { hour: number; agent: number; crawler: number; other: number }[];
}

const POLL_MS = 5000;
const REPLAY_DELAY_S = 6;
const SEISMO_SPAN_S = 300;

const FAMILIES = ['Claude', 'OpenAI', 'Gemini', 'Other'] as const;
type Fam = (typeof FAMILIES)[number];
const brand = (name: string, fallback: string) => AI_BRAND_LOGOS.find((l) => l.name === name)?.color ?? fallback;
const FAM_COLOR: Record<Fam, string> = {
  Claude: brand('Claude', '#D97757'),
  OpenAI: brand('OpenAI', '#10A37F'),
  Gemini: brand('Gemini', '#4285F4'),
  Other: '#a1a1aa',
};

function famOf(f?: string | null): Fam {
  const x = (f || '').toLowerCase();
  if (x.includes('claude') || x.includes('anthropic')) return 'Claude';
  if (x.includes('openai') || x.includes('gpt') || x.includes('codex')) return 'OpenAI';
  if (x.includes('gemini') || x.includes('google')) return 'Gemini';
  return 'Other';
}

const evKey = (e: LiveEvent) => `${e.t}|${e.type}|${e.kind ?? ''}|${e.family ?? ''}|${e.study ?? ''}`;

/** Polls the live feed and exposes events with their local replay time. */
function useLiveFeed() {
  const [feed, setFeed] = useState<LiveFeed | null>(null);
  const [error, setError] = useState(false);
  const eventsRef = useRef<(LiveEvent & { playAt: number })[]>([]);
  const seenRef = useRef<Set<string>>(new Set());
  const sinceRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const tick = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const q = sinceRef.current ? `?since=${sinceRef.current - 30}` : '';
          const res = await fetch(`${getApiBase()}/observatory/live${q}`, { headers: { Accept: 'application/json' } });
          if (!res.ok) throw new Error(String(res.status));
          const data = (await res.json()) as LiveFeed;
          if (!alive) return;
          const offset = Date.now() / 1000 - data.now;
          if (startRef.current === null) startRef.current = data.now;
          for (const e of data.events) {
            const k = evKey(e);
            if (seenRef.current.has(k)) continue;
            seenRef.current.add(k);
            eventsRef.current.push({ ...e, playAt: e.t + offset + REPLAY_DELAY_S });
          }
          eventsRef.current.sort((a, b) => a.playAt - b.playAt);
          const cutoff = Date.now() / 1000 - data.window_seconds - REPLAY_DELAY_S;
          eventsRef.current = eventsRef.current.filter((e) => e.playAt > cutoff);
          if (seenRef.current.size > 5000) seenRef.current = new Set(eventsRef.current.map(evKey));
          sinceRef.current = data.now;
          setFeed(data);
          setError(false);
        } catch {
          if (alive) setError(true);
        }
      }
      if (alive) timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  /** Events whose replay time has come since `after` (local seconds). Only events newer than the first poll animate. */
  const due = useCallback((after: number, now: number) => {
    const out: LiveEvent[] = [];
    for (const e of eventsRef.current) {
      if (e.playAt > now) break;
      if (e.playAt > after && startRef.current !== null && e.t > startRef.current - REPLAY_DELAY_S) out.push(e);
    }
    return out;
  }, []);

  return { feed, error, eventsRef, due };
}

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const set = () => setReduce(mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  }, []);
  return reduce;
}

/** A DPR-aware canvas that runs `draw` every frame while visible (once a second with reduced motion). */
function LiveCanvas({ draw, reduce, style }: { draw: (ctx: CanvasRenderingContext2D, w: number, h: number, now: number) => void; reduce: boolean; style?: React.CSSProperties }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let w = 0;
    let h = 0;
    let raf = 0;
    let visible = true;
    let last = 0;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    resize();
    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.visibilityState !== 'visible' || w === 0) return;
      if (reduce && ms - last < 1000) return;
      last = ms;
      drawRef.current(ctx, w, h, Date.now() / 1000);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, [reduce]);
  return <canvas ref={ref} style={{ display: 'block', width: '100%', height: '100%', ...style }} aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// 1. The Council Chamber
// ---------------------------------------------------------------------------

type Particle =
  | { k: 'path'; r0: number; r1: number; a: number; t0: number; dur: number; color: string; size: number; back?: boolean }
  | { k: 'beam'; fam: Fam; a: number; study?: number; t0: number; dur: number }
  | { k: 'burst'; study: number; n: number; spread: number; t0: number }
  | { k: 'ring'; t0: number; color: string }
  | { k: 'flash'; fam: Fam; t0: number };

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const FAM_ARC: Record<Fam, number> = { Claude: -Math.PI * 0.75, OpenAI: -Math.PI * 0.25, Gemini: Math.PI * 0.25, Other: Math.PI * 0.75 };
const ARC_HALF = Math.PI * 0.21;

function Chamber({ live, reduce }: { live: ReturnType<typeof useLiveFeed>; reduce: boolean }) {
  const particles = useRef<Particle[]>([]);
  const lastRef = useRef(Date.now() / 1000);
  const orbs = useRef<Map<number, { a: number; answers: number; fams: Fam[]; born: number }>>(new Map());
  const corePulse = useRef(0);

  const spawn = useCallback((e: LiveEvent, now: number) => {
    const a = Math.random() * Math.PI * 2;
    const P = particles.current;
    switch (e.type) {
      case 'connect':
        if (e.kind === 'crawler') P.push({ k: 'path', r0: 1.4, r1: 1.0, a, t0: now, dur: 2.4, color: 'rgba(161,161,170,0.55)', size: 1.6, back: true });
        else P.push({ k: 'path', r0: 1.4, r1: 0.96, a, t0: now, dur: 1.8, color: '#ffffff', size: 2.4 });
        break;
      case 'list':
        P.push({ k: 'path', r0: 1.0, r1: 0.78, a, t0: now, dur: 1.4, color: 'rgba(255,255,255,0.85)', size: 2 });
        break;
      case 'call':
        P.push({ k: 'path', r0: 1.0, r1: 0.58, a, t0: now, dur: 1.6, color: '#ffffff', size: 2.4 });
        break;
      case 'call_fail':
        P.push({ k: 'path', r0: 1.0, r1: 0.62, a, t0: now, dur: 1.4, color: '#f87171', size: 2.2, back: true });
        break;
      case 'register':
      case 'token':
        P.push({ k: 'path', r0: 1.0, r1: 0.4, a, t0: now, dur: 1.8, color: '#4ade80', size: 2.8 });
        break;
      case 'consult':
        P.push({ k: 'path', r0: 1.0, r1: 0.12, a, t0: now, dur: 1.6, color: '#ffffff', size: 3, back: true });
        corePulse.current = now + 0.8;
        break;
      case 'poll':
        P.push({ k: 'flash', fam: famOf(e.family), t0: now });
        break;
      case 'study_open':
        if (e.study != null && !orbs.current.has(e.study)) orbs.current.set(e.study, { a: Math.random() * Math.PI * 2, answers: 0, fams: [], born: now });
        P.push({ k: 'ring', t0: now, color: '#ffffff' });
        break;
      case 'answer': {
        const fam = famOf(e.family);
        P.push({ k: 'beam', fam, a: FAM_ARC[fam] + (Math.random() - 0.5) * ARC_HALF * 1.6, study: e.study, t0: now, dur: 1.6 });
        const o = e.study != null ? orbs.current.get(e.study) : undefined;
        if (o) {
          o.answers += 1;
          o.fams.push(fam);
        }
        break;
      }
      case 'study_close':
        if (e.study != null) P.push({ k: 'burst', study: e.study, n: Math.max(1, e.answers ?? 1), spread: e.spread ?? 0, t0: now });
        break;
    }
  }, []);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, now: number) => {
      const feed = live.feed;
      // Seed orbs for studies that were already open when the page loaded.
      for (const s of feed?.open_studies ?? []) {
        if (!orbs.current.has(s.study)) orbs.current.set(s.study, { a: (s.study * 2.39996) % (Math.PI * 2), answers: s.answers, fams: s.families.map(famOf), born: now - 10 });
      }
      if (!reduce) for (const e of live.due(lastRef.current, now)) spawn(e, now);
      lastRef.current = now;

      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.38;
      const pol = (r: number, a: number) => [cx + Math.cos(a) * r * R, cy + Math.sin(a) * r * R] as const;
      ctx.clearRect(0, 0, w, h);

      // Funnel rings: connected wall, listed the tools, called a tool, registered.
      const rings: [number, string][] = [
        [1.0, 'CONNECT'],
        [0.78, 'TOOLS'],
        [0.58, 'CALL'],
        [0.4, 'REGISTER'],
      ];
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      for (const [r, label] of rings) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * R, 0, Math.PI * 2);
        ctx.strokeStyle = r === 1 ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.07)';
        ctx.lineWidth = 1;
        ctx.setLineDash(r === 1 ? [] : [2, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(113,113,122,0.9)';
        ctx.fillText(label, cx, cy - r * R + 12);
      }

      // Family arcs with listening seats.
      const byFam = new Map<Fam, number>();
      for (const f of feed?.listening.by_family ?? []) byFam.set(famOf(f.family), (byFam.get(famOf(f.family)) ?? 0) + f.agents);
      const flashes = particles.current.filter((p) => p.k === 'flash') as Extract<Particle, { k: 'flash' }>[];
      for (const fam of FAMILIES) {
        const mid = FAM_ARC[fam];
        const lit = flashes.some((f) => f.fam === fam && now - f.t0 < 0.9);
        const seats = byFam.get(fam) ?? 0;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.06, mid - ARC_HALF, mid + ARC_HALF);
        ctx.strokeStyle = FAM_COLOR[fam];
        ctx.globalAlpha = seats > 0 || lit ? 0.95 : 0.28;
        ctx.lineWidth = lit ? 5 : 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
        const shown = Math.min(seats, 12);
        for (let i = 0; i < shown; i++) {
          const a = mid - ARC_HALF + ((i + 0.5) / 12) * ARC_HALF * 2;
          const [x, y] = pol(1.14, a);
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fillStyle = FAM_COLOR[fam];
          ctx.fill();
        }
        const [lx, ly] = pol(1.3, mid);
        ctx.fillStyle = seats > 0 ? '#ffffff' : 'rgba(161,161,170,0.8)';
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`${fam.toUpperCase()} · ${seats}`, lx, ly + 3);
      }

      // Open studies orbit the core as sealed orbs.
      const openIds = new Set((feed?.open_studies ?? []).map((s) => s.study));
      const orbPos = new Map<number, readonly [number, number]>();
      for (const [id, o] of orbs.current) {
        if (feed && !openIds.has(id) && now - o.born > 30 && !particles.current.some((p) => p.k === 'burst' && p.study === id && now - p.t0 < 1.5)) {
          orbs.current.delete(id);
          continue;
        }
        const a = o.a + (reduce ? 0 : now * 0.12);
        const p = pol(0.26, a);
        orbPos.set(id, p);
        const r = 5 + Math.min(10, o.answers * 2);
        ctx.beginPath();
        ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        o.fams.slice(-6).forEach((f, i) => {
          const fa = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(p[0] + Math.cos(fa) * r, p[1] + Math.sin(fa) * r, 2, 0, Math.PI * 2);
          ctx.fillStyle = FAM_COLOR[f];
          ctx.fill();
        });
      }

      // Core.
      const pulse = Math.max(0, corePulse.current - now);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * (0.16 + pulse * 0.08));
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, R * (0.16 + pulse * 0.08), 0, Math.PI * 2);
      ctx.fill();

      // Particles.
      const keep: Particle[] = [];
      for (const p of particles.current) {
        const age = now - p.t0;
        if (p.k === 'path') {
          if (age > p.dur) continue;
          keep.push(p);
          const u = age / p.dur;
          const prog = p.back ? (u < 0.55 ? ease(u / 0.55) : 1 - ease((u - 0.55) / 0.45)) : ease(u);
          const r = p.r0 + (p.r1 - p.r0) * prog;
          const [x, y] = pol(r, p.a);
          const fade = p.back ? 1 : 1 - Math.max(0, (u - 0.7) / 0.3);
          ctx.globalAlpha = fade;
          ctx.beginPath();
          ctx.arc(x, y, p.size, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();
          const [tx, ty] = pol(r + (p.r0 - p.r1) * 0.05 * (p.back && u >= 0.55 ? -1 : 1), p.a);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * 0.7;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else if (p.k === 'beam') {
          if (age > p.dur) continue;
          keep.push(p);
          const [sx, sy] = pol(1.06, p.a);
          const target = (p.study != null && orbPos.get(p.study)) || ([cx, cy] as const);
          const u = ease(age / p.dur);
          const x = sx + (target[0] - sx) * u;
          const y = sy + (target[1] - sy) * u;
          const grad = ctx.createLinearGradient(sx, sy, x, y);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, FAM_COLOR[p.fam]);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fillStyle = FAM_COLOR[p.fam];
          ctx.fill();
        } else if (p.k === 'burst') {
          if (age > 2.2) continue;
          keep.push(p);
          const origin = orbPos.get(p.study) || ([cx, cy] as const);
          const u = ease(age / 2.2);
          const spreadRad = Math.PI * (0.15 + Math.min(1, p.spread) * 0.85);
          const base = Math.atan2(origin[1] - cy, origin[0] - cx);
          for (let i = 0; i < p.n; i++) {
            const a = base + (p.n === 1 ? 0 : -spreadRad / 2 + (i / (p.n - 1)) * spreadRad);
            ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - u)})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(origin[0], origin[1]);
            ctx.lineTo(origin[0] + Math.cos(a) * R * 0.45 * u, origin[1] + Math.sin(a) * R * 0.45 * u);
            ctx.stroke();
          }
        } else if (p.k === 'ring') {
          if (age > 1.6) continue;
          keep.push(p);
          ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - age / 1.6)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, R * (0.12 + 0.2 * ease(age / 1.6)), 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.k === 'flash') {
          if (age > 0.9) continue;
          keep.push(p);
        }
      }
      particles.current = keep.length > 1500 ? keep.slice(-1500) : keep;
    },
    [live, reduce, spawn]
  );

  return <LiveCanvas draw={draw} reduce={reduce} />;
}

// ---------------------------------------------------------------------------
// 2. The Funnel River
// ---------------------------------------------------------------------------

const STAGES = [
  { label: 'CONNECTED', short: 'CONNECT', match: (e: LiveEvent) => e.type === 'connect' && e.kind !== 'crawler' },
  { label: 'LISTED TOOLS', short: 'TOOLS', match: (e: LiveEvent) => e.type === 'list' },
  { label: 'CALLED A TOOL', short: 'CALL', match: (e: LiveEvent) => e.type === 'call' || e.type === 'consult' },
  { label: 'REGISTERED', short: 'REGISTER', match: (e: LiveEvent) => e.type === 'register' },
  { label: 'ACTED WITH TOKEN', short: 'TOKEN', match: (e: LiveEvent) => e.type === 'token' || e.type === 'answer' || e.type === 'study_open' },
];
const isCrawler = (e: LiveEvent) => e.type === 'connect' && e.kind === 'crawler';

function FunnelRiver({ live, reduce }: { live: ReturnType<typeof useLiveFeed>; reduce: boolean }) {
  const parts = useRef<{ stage: number; crawler: boolean; t0: number; y: number }[]>([]);
  const lastRef = useRef(Date.now() / 1000);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, now: number) => {
      if (!reduce)
        for (const e of live.due(lastRef.current, now)) {
          const stage = isCrawler(e) ? 0 : STAGES.findIndex((s) => s.match(e));
          if (stage >= 0) parts.current.push({ stage, crawler: isCrawler(e), t0: now, y: Math.random() * 2 - 1 });
        }
      lastRef.current = now;
      const played = live.eventsRef.current.filter((e) => e.playAt <= now);
      const counts = STAGES.map((s) => played.filter(s.match).length);
      const crawlers = played.filter(isCrawler).length;
      const max = Math.max(1, counts[0] + crawlers, ...counts);
      const padX = 14;
      const top = 22;
      const mid = top + (h - top - 40) * 0.42;
      const maxHalf = (h - top - 40) * 0.36;
      const colW = (w - padX * 2) / STAGES.length;
      const half = (n: number) => (n > 0 ? 2 + Math.sqrt(n / max) * maxHalf : 1);
      ctx.clearRect(0, 0, w, h);

      // Crawler branch peeling off the first stage, downward.
      const ch = half(crawlers);
      ctx.fillStyle = 'rgba(161,161,170,0.12)';
      ctx.beginPath();
      ctx.moveTo(padX, mid - ch * 0.2);
      ctx.bezierCurveTo(padX + colW * 0.7, mid, padX + colW * 0.9, h - 30, padX + colW * 1.25, h - 18);
      ctx.lineTo(padX + colW * 1.25, h - 18 + 4);
      ctx.bezierCurveTo(padX + colW * 0.7, h - 20, padX + colW * 0.4, mid + ch, padX, mid + ch);
      ctx.closePath();
      ctx.fill();

      // Main river: thickness per stage, smoothed between stage centres.
      const xs = STAGES.map((_, i) => padX + colW * (i + 0.5));
      const hs = counts.map(half);
      const pts: [number, number][] = [[padX, hs[0]], ...xs.map((x, i) => [x, hs[i]] as [number, number]), [w - padX, hs[hs.length - 1]]];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], mid - pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        const [px, ph] = pts[i - 1];
        const [x, hh] = pts[i];
        const cm = (px + x) / 2;
        ctx.bezierCurveTo(cm, mid - ph, cm, mid - hh, x, mid - hh);
      }
      ctx.lineTo(pts[pts.length - 1][0], mid + pts[pts.length - 1][1]);
      for (let i = pts.length - 2; i >= 0; i--) {
        const [nx, nh] = pts[i + 1];
        const [x, hh] = pts[i];
        const cm = (nx + x) / 2;
        ctx.bezierCurveTo(cm, mid + nh, cm, mid + hh, x, mid + hh);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Stage labels and counts.
      ctx.textAlign = 'center';
      STAGES.forEach((s, i) => {
        ctx.fillStyle = 'rgba(113,113,122,1)';
        ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(colW < 96 ? s.short : s.label, xs[i], 12);
        ctx.fillStyle = counts[i] > 0 ? '#ffffff' : 'rgba(113,113,122,1)';
        ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(String(counts[i]), xs[i], h - 22);
      });
      ctx.fillStyle = 'rgba(161,161,170,0.9)';
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${crawlers} CRAWLERS PEEL OFF`, padX + colW * 1.3, h - 8);

      // Particles flowing through their stage.
      const keep: typeof parts.current = [];
      for (const p of parts.current) {
        const age = now - p.t0;
        const dur = p.crawler ? 2.2 : 1.8;
        if (age > dur) continue;
        keep.push(p);
        const u = ease(age / dur);
        let x: number;
        let y: number;
        if (p.crawler) {
          x = padX + colW * 0.2 + u * colW;
          y = mid + u * (h - 30 - mid);
        } else {
          x = xs[p.stage] - colW * 0.45 + u * colW * 0.9;
          y = mid + p.y * hs[p.stage] * 0.7;
        }
        ctx.globalAlpha = 1 - Math.max(0, (age / dur - 0.7) / 0.3);
        ctx.fillStyle = p.crawler ? 'rgba(161,161,170,0.8)' : p.stage >= 3 ? '#4ade80' : '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, p.crawler ? 1.6 : 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      parts.current = keep.slice(-800);
    },
    [live, reduce]
  );
  return <LiveCanvas draw={draw} reduce={reduce} />;
}

// ---------------------------------------------------------------------------
// 4. The Seismograph
// ---------------------------------------------------------------------------

const SPIKE: Record<string, number> = {
  poll: 0.12,
  list: 0.22,
  call: 0.38,
  call_fail: 0.3,
  consult: 0.58,
  register: 0.7,
  token: 0.62,
  study_open: 0.8,
  answer: 0.9,
  study_close: 1,
};

function Seismograph({ live, reduce }: { live: ReturnType<typeof useLiveFeed>; reduce: boolean }) {
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, now: number) => {
      ctx.clearRect(0, 0, w, h);
      const pad = 12;
      const lineH = h * 0.56;
      const base = 18 + lineH * 0.82;
      const amp = lineH * 0.72;
      const xOf = (t: number) => pad + ((t - (now - SEISMO_SPAN_S)) / SEISMO_SPAN_S) * (w - pad * 2);

      // Grid: one tick per minute.
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.fillStyle = 'rgba(113,113,122,1)';
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      for (let m = 0; m <= 5; m++) {
        const x = xOf(now - m * 60);
        ctx.beginPath();
        ctx.moveTo(x, 18);
        ctx.lineTo(x, base);
        ctx.stroke();
        ctx.fillText(m === 0 ? 'NOW' : `-${m}M`, x, 12);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(pad, base);
      ctx.lineTo(w - pad, base);
      ctx.stroke();

      const evs = live.eventsRef.current.filter((e) => e.playAt <= now && e.playAt > now - SEISMO_SPAN_S);
      for (const e of evs) {
        const x = xOf(e.playAt);
        const ht = e.type === 'connect' ? (e.kind === 'crawler' ? 0.14 : 0.34) : SPIKE[e.type] ?? 0.2;
        const color =
          e.type === 'connect' && e.kind === 'crawler'
            ? 'rgba(161,161,170,0.7)'
            : e.type === 'answer' || e.type === 'poll'
              ? FAM_COLOR[famOf(e.family)]
              : e.type === 'call_fail'
                ? '#f87171'
                : e.type === 'register' || e.type === 'token'
                  ? '#4ade80'
                  : '#ffffff';
        const fresh = Math.max(0, 1 - (now - e.playAt) / 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4 + fresh * 1.2;
        ctx.beginPath();
        ctx.moveTo(x - 3, base);
        ctx.lineTo(x, base - ht * amp);
        ctx.lineTo(x + 3, base);
        ctx.stroke();
        if (e.type === 'study_open' || e.type === 'study_close') {
          ctx.beginPath();
          ctx.arc(x, base - ht * amp - 4, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        }
      }
      if (!reduce) {
        // Live write head.
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(xOf(now), base, 2.5 + Math.sin(now * 4) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // 24h hourly bars underneath.
      const hours = live.feed?.hourly_24h ?? [];
      const barTop = base + 18;
      const barH = h - barTop - 16;
      const maxH = Math.max(1, ...hours.map((x) => x.agent + x.crawler + x.other));
      const bw = (w - pad * 2) / 24;
      hours.forEach((hr, i) => {
        const x = pad + i * bw + 1;
        let y = barTop + barH;
        for (const [n, c] of [
          [hr.crawler, 'rgba(161,161,170,0.35)'],
          [hr.other, 'rgba(255,255,255,0.45)'],
          [hr.agent, '#ffffff'],
        ] as [number, string][]) {
          const hh = (n / maxH) * barH;
          ctx.fillStyle = c;
          ctx.fillRect(x, y - hh, bw - 2, hh);
          y -= hh;
        }
      });
      ctx.fillStyle = 'rgba(113,113,122,1)';
      ctx.textAlign = 'left';
      ctx.fillText('-24H', pad, h - 4);
      ctx.textAlign = 'right';
      ctx.fillText('NOW', w - pad, h - 4);
      ctx.textAlign = 'center';
      ctx.fillText('LAST 24 HOURS · CRAWLERS GREY · AGENTS WHITE', w / 2, h - 4);
    },
    [live, reduce]
  );
  return <LiveCanvas draw={draw} reduce={reduce} />;
}

// ---------------------------------------------------------------------------

function Head({ title, note }: { title: string; note: string }) {
  return (
    <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.1)', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
      <span className="mono" style={{ fontSize: '0.66rem', letterSpacing: '0.14em', color: '#ffffff' }}>{title}</span>
      <span className="mono" style={{ fontSize: '0.62rem', color: '#71717a', textAlign: 'right' }}>{note}</span>
    </div>
  );
}

const LEGEND: [string, string][] = [
  ['rgba(161,161,170,0.8)', 'Crawler touches the wall and leaves'],
  ['#ffffff', 'Agent connects, lists tools or calls one'],
  ['#4ade80', 'Registers or acts with a token'],
  ['#ffffff', 'Consult travels to the core'],
];

export function LiveNetwork() {
  const live = useLiveFeed();
  const reduce = useReducedMotion();
  const [clock, setClock] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now() / 1000), 1000);
    return () => window.clearInterval(id);
  }, []);

  const stats = useMemo(() => {
    const evs = live.eventsRef.current.filter((e) => e.playAt <= clock);
    const lastAgent = [...evs].reverse().find((e) => !(e.type === 'connect' && e.kind === 'crawler'));
    return {
      total: evs.length,
      crawlers: evs.filter(isCrawler).length,
      sinceLast: lastAgent ? Math.round(clock - lastAgent.playAt) : null,
    };
  }, [clock, live.eventsRef]);

  const f = live.feed;
  const quiet = stats.sinceLast === null ? 'No agent activity in the last 15 minutes' : stats.sinceLast < 60 ? `Last agent event ${stats.sinceLast}s ago` : `Last agent event ${Math.round(stats.sinceLast / 60)}m ago`;

  return (
    <div className="obs-panel obs-live">
      <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.12)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span className="mono" style={{ fontSize: '0.7rem', letterSpacing: '0.14em', color: '#ffffff', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 7, height: 7, borderRadius: 7, background: live.error ? '#f87171' : '#4ade80', display: 'inline-block' }} />
          LIVE NETWORK
        </span>
        <span className="mono" style={{ fontSize: '0.66rem', color: '#71717a' }}>
          {live.error ? 'FEED UNREACHABLE' : `${stats.total} EVENTS · 15 MIN · ${stats.crawlers} FROM CRAWLERS · REPLAYED ${REPLAY_DELAY_S}S BEHIND`}
        </span>
      </div>
      <div className="obs-live-grid">
        <div className="obs-live-chamber">
          <Head title="THE CHAMBER" note={`${f?.listening.agents ?? 0} LISTENING${f?.listening.run_by_project ? ` (${f.listening.run_by_project} OURS)` : ''} · ${f?.open_studies.length ?? 0} OPEN STUDIES`} />
          <div style={{ position: 'relative', flex: 1, minHeight: 380 }}>
            <Chamber live={live} reduce={reduce} />
            <div className="mono" style={{ position: 'absolute', left: 14, bottom: 10, fontSize: '0.62rem', color: '#71717a' }}>{quiet.toUpperCase()}</div>
          </div>
          <div className="obs-live-legend">
            {LEGEND.map(([c, t]) => (
              <span key={t}>
                <i style={{ background: c }} />
                {t}
              </span>
            ))}
            <span>
              <i style={{ background: 'transparent', border: '1px solid #fff' }} />
              Sealed study; coloured beams are blind answers by model family
            </span>
          </div>
        </div>
        <div className="obs-live-side">
          <div className="obs-live-cell">
            <Head title="FUNNEL RIVER" note="EVENTS PER STAGE · 15 MIN" />
            <div style={{ flex: 1, minHeight: 170 }}>
              <FunnelRiver live={live} reduce={reduce} />
            </div>
          </div>
          <div className="obs-live-cell">
            <Head title="SEISMOGRAPH" note="EVERY EVENT · LAST 5 MIN" />
            <div style={{ flex: 1, minHeight: 210 }}>
              <Seismograph live={live} reduce={reduce} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const LIVE_NETWORK_CSS = `
.obs-live{margin-bottom:28px}
.obs-live-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}
.obs-live-chamber{display:flex;flex-direction:column;border-right:1px solid rgba(255,255,255,0.1);min-height:520px}
.obs-live-side{display:grid;grid-template-rows:1fr 1.2fr}
.obs-live-cell{display:flex;flex-direction:column;min-width:0}
.obs-live-cell + .obs-live-cell{border-top:1px solid rgba(255,255,255,0.1)}
.obs-live-legend{display:flex;flex-wrap:wrap;gap:6px 16px;padding:12px 16px;border-top:1px solid rgba(255,255,255,0.1);font-size:0.7rem;color:#a1a1aa}
.obs-live-legend span{display:inline-flex;align-items:center;gap:6px}
.obs-live-legend i{display:inline-block;width:8px;height:8px;border-radius:8px}
@media (max-width:960px){.obs-live-grid{grid-template-columns:1fr}.obs-live-chamber{border-right:none;border-bottom:1px solid rgba(255,255,255,0.1);min-height:440px}}
`;
