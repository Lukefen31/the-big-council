#!/usr/bin/env node
// Builds The Big Council logo set from brand/logo-source.svg.
//
//   public/logo.svg       still wheel (arrangement E), bare: no disc, no spokes. Favicon,
//                         og image and the reduced-motion fallback.
//   public/logo-spin.svg  the animated logo: the seven wedge windows spin as one pie while
//                         each AI logo stays fixed underneath, so every window sweeps across
//                         its own logo. SMIL, so it animates inside a plain <img>.
//   public/*.png          favicon / touch icon / og image rendered from the still wheel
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

// --- animated logo: spinning pie, fixed logos ---------------------------------------------
// The seven wedge windows rotate together while every logo stays put underneath, so each
// window sweeps across a different part of its own logo. SMIL so it animates inside <img>.
const SPIN_S = 1; // seconds per revolution (chosen by Luke on the speed bar, 2026-12-06)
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

console.log(`logo.svg ${stillSvg.length} B, logo-spin.svg ${spinSvg.length} B, spin ${SPIN_S} s/turn`);
