#!/usr/bin/env node
// Builds The Big Council logo set from brand/logo-source.svg.
//
//   public/logo.svg           still wheel (arrangement E), bare: no disc, no spokes
//   public/logo-animated.svg  same wheel, slices swap two at a time, forever (CSS keyframes)
//   public/*.png              favicon / touch icon / og image rendered from the still wheel
//
// Each slice is rigid: the source artwork clipped to its original wedge. Moving a logo to
// another wedge rotates that rigid slice around the hub, so a swap is two slices orbiting
// past each other, the short way round. Pairs are random (seeded), every logo visits every
// slice, and the plan ends back on the start arrangement so the loop is seamless.
//
//   npm run logo        (from website/; sharp ships with wrangler's dependencies)

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
const src = readFileSync(join(ROOT, 'brand', 'logo-source.svg'), 'utf8');

// Wedge order in the source artwork, clockwise from 12 o'clock.
const SOURCE_ORDER = ['claude', 'openai', 'gemini', 'meta', 'mistral', 'deepseek', 'openclaw'];
// Arrangement E: alternating warm / cool, original crops rotated into place.
const START_ORDER = ['claude', 'meta', 'mistral', 'gemini', 'openclaw', 'openai', 'deepseek'];

const N = SOURCE_ORDER.length;
const STEP_DEG = 360 / N;
const HUB = [600, 505];
const VIEWBOX = '166 71 868 868';

const SWAP_S = 1.2; // seconds a swap takes
const HOLD_S = 0.9; // seconds of stillness after each swap

// --- extract source pieces -------------------------------------------------------------
const clips = Object.fromEntries(
  [...src.matchAll(/<clipPath id="(\w+)">(.*?)<\/clipPath>/gs)].map((m) => [m[1], m[2]])
);
const art = Object.fromEntries(
  [...src.matchAll(/<g clip-path="url\(#(\w+)\)">(.*?)<\/g>/gs)].map((m) => [m[1], m[2]])
);
for (const name of SOURCE_ORDER) {
  if (!clips[name] || !art[name]) throw new Error(`source is missing slice "${name}"`);
}

const defs = `<defs>${SOURCE_ORDER.map((n) => `<clipPath id="tbc-${n}">${clips[n]}</clipPath>`).join('')}</defs>`;
const slice = (name, attrs = '') => `<g${attrs}><g clip-path="url(#tbc-${name})">${art[name]}</g></g>`;
const restAngle = (name, pos) => (pos - SOURCE_ORDER.indexOf(name)) * STEP_DEG;
const r = (x) => Math.round(x * 1000) / 1000;

// --- still logo --------------------------------------------------------------------------
const still = START_ORDER.map((name, pos) =>
  slice(name, ` transform="rotate(${r(restAngle(name, pos))} ${HUB[0]} ${HUB[1]})"`)
).join('');
const stillSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}" role="img" aria-label="The Big Council">${defs}${still}</svg>\n`;
writeFileSync(join(PUBLIC, 'logo.svg'), stillSvg);

// --- animation plan ----------------------------------------------------------------------
// Random pairs (any two slices, not just neighbours) from a seeded PRNG so every build is
// identical. Swap until every logo has sat in every slice, then finish with the swaps that
// restore the start arrangement, so the loop is seamless.
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function planSwaps(seed) {
  const rnd = mulberry32(seed);
  const ord = [...START_ORDER];
  const seen = Object.fromEntries(START_ORDER.map((n, p) => [n, new Set([p])]));
  const covered = () => START_ORDER.every((n) => seen[n].size === N);
  const out = [];
  let last = '';
  while (!covered() && out.length < 200) {
    const a = Math.floor(rnd() * N);
    let b = Math.floor(rnd() * (N - 1));
    if (b >= a) b++;
    const key = [Math.min(a, b), Math.max(a, b)].join('-');
    if (key === last) continue; // never undo the previous swap straight away
    last = key;
    out.push([a, b]);
    [ord[a], ord[b]] = [ord[b], ord[a]];
    seen[ord[a]].add(a);
    seen[ord[b]].add(b);
  }
  // Selection-sort back to the start arrangement (at most N - 1 more swaps).
  for (let p = 0; p < N; p++) {
    if (ord[p] === START_ORDER[p]) continue;
    const q = ord.indexOf(START_ORDER[p]);
    out.push([p, q]);
    [ord[p], ord[q]] = [ord[q], ord[p]];
  }
  return out;
}

// Pick the seed (from a fixed range) whose plan is shortest, to keep the loop watchable.
let swaps = null;
for (let seed = 1; seed <= 400; seed++) {
  const plan = planSwaps(seed);
  if (!swaps || plan.length < swaps.length) swaps = plan;
}

// Shortest way round: signed number of slots from a to b (clockwise positive).
const hop = (a, b) => {
  let d = (b - a + N) % N;
  if (d > N / 2) d -= N;
  return d;
};
const swapSeconds = (a, b) => SWAP_S + 0.25 * (Math.abs(hop(a, b)) - 1);

const TOTAL_S = swaps.reduce((t, [a, b]) => t + swapSeconds(a, b) + HOLD_S, 0);
const pct = (s) => r((s / TOTAL_S) * 100);

const order = [...START_ORDER];
const angle = Object.fromEntries(START_ORDER.map((n, p) => [n, restAngle(n, p)]));
const frames = Object.fromEntries(START_ORDER.map((n) => [n, [[0, angle[n], 1, 1]]])); // [t, deg, scale, opacity]
const visits = Object.fromEntries(START_ORDER.map((n) => [n, new Set([order.indexOf(n)])]));

let t0 = 0;
for (const [a, b] of swaps) {
  const dur = swapSeconds(a, b);
  const d = hop(a, b) * STEP_DEG;
  const mover = order[a]; // stays full size on its way to b
  const partner = order[b]; // shrinks and dims as they pass, on its way to a
  for (const [name, delta, midScale, midOpacity] of [
    [mover, d, 1, 1],
    [partner, -d, 0.8, 0.55],
  ]) {
    const f = frames[name];
    f.push([t0, angle[name], 1, 1]);
    f.push([t0 + dur / 2, angle[name] + delta / 2, midScale, midOpacity]);
    angle[name] += delta;
    f.push([t0 + dur, angle[name], 1, 1]);
  }
  [order[a], order[b]] = [partner, mover];
  visits[mover].add(b);
  visits[partner].add(a);
  t0 += dur + HOLD_S;
}

// Sanity: seamless loop (whole turns are invisible at the wrap) and every logo in every slice.
START_ORDER.forEach((n, p) => {
  if (order[p] !== n) throw new Error('animation does not return to the start arrangement');
  const drift = (((angle[n] - restAngle(n, p)) % 360) + 360) % 360;
  if (drift > 1e-6 && 360 - drift > 1e-6) throw new Error(`net rotation for ${n} is not a whole turn`);
  if (visits[n].size !== N) throw new Error(`${n} only visits ${visits[n].size}/${N} slices`);
});

const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';
const keyframes = START_ORDER.map((name) => {
  const f = frames[name];
  f.push([TOTAL_S, angle[name], 1, 1]);
  const body = f
    .map(([t, deg, s, o]) => {
      const tf = `rotate(${r(deg)}deg)${s === 1 ? '' : ` scale(${s})`}`;
      return `${pct(t)}%{transform:${tf};opacity:${o};animation-timing-function:${EASE}}`;
    })
    .join('');
  return `@keyframes tbc-${name}{${body}}`;
}).join('');

const rules = START_ORDER.map(
  (name) => `.s-${name}{animation:tbc-${name} ${r(TOTAL_S)}s infinite both}`
).join('');

const style =
  `<style>` +
  `g.s{transform-box:view-box;transform-origin:${HUB[0]}px ${HUB[1]}px}` +
  keyframes +
  rules +
  `@media (prefers-reduced-motion: reduce){g.s{animation:none!important}}` +
  `</style>`;

// Static transforms in the attributes give the correct still frame where CSS animation is off.
const animated = START_ORDER.map((name, pos) =>
  slice(name, ` class="s s-${name}" style="transform:rotate(${r(restAngle(name, pos))}deg)"`)
).join('');
const animatedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}" role="img" aria-label="The Big Council">${style}${defs}${animated}</svg>\n`;
writeFileSync(join(PUBLIC, 'logo-animated.svg'), animatedSvg);

// --- alternative: spinning pie, fixed logos ------------------------------------------------
// The seven wedge windows rotate together while every logo stays put underneath, so each
// window sweeps across a different part of its own logo. SMIL so it animates inside <img>.
const SPIN_S = 42; // seconds per revolution
const spin = START_ORDER.map((name, pos) => {
  const wedge = clips[SOURCE_ORDER[pos]].replace(
    /\/>$/,
    `><animateTransform attributeName="transform" type="rotate" from="0 ${HUB[0]} ${HUB[1]}" to="360 ${HUB[0]} ${HUB[1]}" dur="${SPIN_S}s" repeatCount="indefinite"/></path>`
  );
  return `<clipPath id="spin-${pos}">${wedge}</clipPath>`;
}).join('');
const spinBody = START_ORDER.map((name, pos) => `<g clip-path="url(#spin-${pos})">${art[name]}</g>`).join('');
const spinSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}" role="img" aria-label="The Big Council"><defs>${spin}</defs>${spinBody}</svg>\n`;
writeFileSync(join(PUBLIC, 'logo-spin.svg'), spinSvg);

// --- raster set from the still logo -------------------------------------------------------
const stillBuf = Buffer.from(stillSvg);
const render = (size) => sharp(stillBuf, { density: Math.max(72, (72 * size) / 868 * 4) }).resize(size, size).png();
const onBlack = async (w, h, iconSize) => {
  const icon = await render(iconSize).toBuffer();
  return sharp({ create: { width: w, height: h, channels: 4, background: '#000000' } })
    .composite([{ input: icon, left: Math.round((w - iconSize) / 2), top: Math.round((h - iconSize) / 2) }])
    .flatten({ background: '#000000' })
    .png({ compressionLevel: 9 });
};

await render(32).toFile(join(PUBLIC, 'favicon-32.png'));
await render(192).toFile(join(PUBLIC, 'logo-192.png'));
await render(512).toFile(join(PUBLIC, 'logo-512.png'));
await (await onBlack(180, 180, 156)).toFile(join(PUBLIC, 'apple-touch-icon.png'));
await (await onBlack(1200, 630, 500)).toFile(join(PUBLIC, 'og-image.png'));

console.log(
  `logo.svg ${stillSvg.length} B, logo-animated.svg ${animatedSvg.length} B, ` +
    `${swaps.length} random swaps, loop ${r(TOTAL_S)} s, every logo visits all ${N} slices; spin ${SPIN_S} s/turn`
);
