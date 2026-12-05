import { useEffect, useRef } from 'react';
import { AI_BRAND_LOGOS } from '../lib/aiLogos';
import { isEarthLand } from '../lib/earthMask';

interface MegaCouncilReelProps {
  scrollRef: React.MutableRefObject<number>;
}

const GLYPH_COUNT = 6400;
const LINE_SEGMENTS = 240;
const ATLAS_CHARS = '01{}[]<>/;=+*#@:';

const SHARED_TRANSFORM = `
mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

float sstep(float e0, float e1, float x) {
  float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

vec3 computeWorldPos(vec3 aPos0, vec3 aPos1, vec3 aPos2, vec3 aPos3, vec3 aPos4, float aSeed, float uTime, float uScroll, vec2 uMouse, vec2 uDrag, out float m01, out float wGlobe) {
  m01 = sstep(0.24, 0.35, uScroll);
  float m12 = sstep(0.45, 0.56, uScroll);
  float m23 = sstep(0.64, 0.74, uScroll);
  float m34 = sstep(0.82, 0.90, uScroll);
  wGlobe = m01 * (1.0 - m12);

  // Act 0/1: First-person tunnel fly-through along +Z
  vec3 tunnelPos = aPos0;
  float warpSpeed = uTime * 1.4 + uScroll * 22.0;
  tunnelPos.z = mod(tunnelPos.z + warpSpeed + 4.5, 9.0) - 4.5;
  float breakout = mix(0.62, 1.18, sstep(0.04, 0.24, uScroll));
  tunnelPos.xy *= breakout;

  // Act 2: Rotating 3D Earth Globe of tiny AI brand logos
  vec3 globePos = aPos1;

  // Act 3: Converging Council Arena with evenly distributed 360-deg inward code streams
  vec3 councilPos = aPos2;
  float streamHash = fract(sin(aSeed * 127.1 + aPos2.y * 31.7) * 43758.5453);
  if (streamHash > 0.84) {
    float pulseIn = fract(uTime * 0.34 + aSeed);
    councilPos.xz *= mix(1.0, 0.18, pulseIn);
    councilPos.y *= mix(1.0, 0.18, pulseIn);
  }

  // Act 4: Towering Knowledge Monolith gently breathing
  vec3 monolithPos = aPos3;
  monolithPos.y += sin(uTime * 0.45 + aSeed * 6.2831) * 0.03;

  vec3 pos = mix(tunnelPos, globePos, m01);
  pos = mix(pos, councilPos, m12);
  pos = mix(pos, monolithPos, m23);
  pos = mix(pos, aPos4, m34);

  // Interactive click-and-drag rotation (uDrag) + subtle auto-spin & pointer parallax
  float yaw = mix(0.0, uTime * 0.18 + (uScroll - 0.35) * 1.6, m01) + uDrag.x + uMouse.x * 0.18;
  float pitch = clamp(mix(0.0, 0.22, wGlobe) + mix(0.0, 0.18, m12 * (1.0 - m23)) - 0.12 * m23 * (1.0 - m34) + uDrag.y + uMouse.y * 0.1, -1.25, 1.25);
  pos = rotX(pitch) * rotY(yaw) * pos;
  pos.y += mix(0.0, 0.24, m01);
  return pos;
}
`;

const POINT_VS = `#version 300 es
precision highp float;

in vec3 aPos0;
in vec3 aPos1;
in vec3 aPos2;
in vec3 aPos3;
in vec3 aPos4;
in float aSeed;
in float aBrand;    // -1 = monochrome, 0..5 = AI brand family
in float aLogoKind; // 0..5 = AI logo index on globe landmass, -1 = ocean/grid dot

uniform float uTime;
uniform float uScroll;
uniform vec2 uMouse;
uniform vec2 uDrag;
uniform vec2 uResolution;

out float vBrand;
out float vAlpha;
out float vBright;
out float vCodeGlyph;
out float vLogoGlyph;
out float vLogoMix;

${SHARED_TRANSFORM}

void main() {
  float m01;
  float wGlobe;
  vec3 pos = computeWorldPos(aPos0, aPos1, aPos2, aPos3, aPos4, aSeed, uTime, uScroll, uMouse, uDrag, m01, wGlobe);

  float camZ = mix(3.2, 4.25, m01);
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float invZ = 1.0 / max(-viewPos.z, 0.22);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.32 * invZ;

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.2) / 10.0, -1.0, 1.0), 1.0);

  float nearFade = smoothstep(0.25, 1.15, -viewPos.z);
  float depthFactor = clamp(invZ * 2.8, 0.16, 1.45);

  float m12 = sstep(0.45, 0.56, uScroll);
  float m23 = sstep(0.64, 0.74, uScroll);
  float wCouncil = m12 * (1.0 - m23);
  float wMonolith = m23 * (1.0 - sstep(0.82, 0.90, uScroll));

  // Staggered, organic per-particle smooth morph (0.0 = code glyph, 1.0 = official AI logo)
  float stagger = aSeed * 0.34;
  float hasGlobeLogo = step(-0.5, aLogoKind);
  float globeLogoMix = sstep(0.14 + stagger, 0.54 + stagger, wGlobe) * hasGlobeLogo;
  float councilLogoHash = fract(sin(aSeed * 269.5 + aPos2.x * 19.3) * 43758.5453);
  float hasCouncilLogo = step(0.86, councilLogoHash) * step(-0.5, aBrand);
  float councilLogoMix = sstep(0.2 + stagger * 0.5, 0.65 + stagger * 0.5, wCouncil) * hasCouncilLogo;
  float logoMix = clamp(max(globeLogoMix, councilLogoMix), 0.0, 1.0);
  vLogoMix = logoMix;

  float tick = floor(uTime * (1.0 + fract(aSeed * 13.7) * 2.0) + aSeed * 16.0);
  vCodeGlyph = mod(tick, 16.0);
  float activeLogoIdx = hasGlobeLogo > 0.5 && wGlobe >= wCouncil ? aLogoKind : max(0.0, aBrand);
  vLogoGlyph = 16.0 + activeLogoIdx;

  // Smooth hemisphere attenuation on the globe & upward verification wave on the monolith
  float frontHemisphere = smoothstep(-0.35, 0.55, pos.z);
  float globeDim = mix(1.0, mix(0.14, 1.0, frontHemisphere), wGlobe);
  float monoWave = 0.78 + 0.28 * sin(pos.y * 4.2 - uTime * 3.0);
  float monolithPulse = mix(1.0, monoWave, wMonolith);

  // Smoothly fade out unused ocean particles as the globe forms (no hard pop!)
  float isOcean = 1.0 - hasGlobeLogo;
  float oceanFade = mix(1.0, 1.0 - sstep(0.12 + stagger * 0.6, 0.58 + stagger * 0.6, wGlobe), isOcean);

  // Smooth size interpolation from code glyph to official AI logo
  float isBrand = aBrand >= 0.0 ? 1.0 : 0.0;
  float codeSize = mix(9.2, 12.8, isBrand);
  float logoSize = mix(15.5, 18.0, globeLogoMix);
  float sizeBase = mix(codeSize, logoSize, logoMix);
  gl_PointSize = clamp(sizeBase * depthFactor * (min(uResolution.x, uResolution.y) / 940.0 + 0.54), 3.0, 28.0);

  float bootDim = mix(0.32, 1.0, sstep(0.04, 0.16, uScroll));
  float finaleDim = mix(1.0, 0.34, sstep(0.84, 0.93, uScroll));

  vBrand = logoMix > 0.01 ? activeLogoIdx : aBrand;
  vBright = clamp(depthFactor * 0.98 * globeDim * monolithPulse, 0.18, 1.0);
  vAlpha = clamp(depthFactor * 0.9 * nearFade * bootDim * finaleDim * globeDim * monolithPulse * oceanFade, 0.0, 0.98);
}
`;

const POINT_FS = `#version 300 es
precision highp float;

uniform sampler2D uAtlas;

in float vBrand;
in float vAlpha;
in float vBright;
in float vCodeGlyph;
in float vLogoGlyph;
in float vLogoMix;

out vec4 outColor;

vec3 brandColor(float id) {
  if (id < 0.5) return vec3(0.85, 0.47, 0.34); // Claude terracotta
  if (id < 1.5) return vec3(0.06, 0.64, 0.50); // OpenAI emerald
  if (id < 2.5) return vec3(0.26, 0.52, 0.96); // Gemini blue
  if (id < 3.5) return vec3(0.02, 0.41, 0.88); // Llama cobalt
  if (id < 4.5) return vec3(0.98, 0.45, 0.09); // Mistral amber
  return vec3(0.55, 0.36, 0.96);               // DeepSeek violet
}

vec2 sampleCell(float idx) {
  float i = floor(idx + 0.5);
  float col = mod(i, 5.0);
  float row = floor(i / 5.0);
  vec2 uv = (vec2(col, row) + gl_PointCoord) / 5.0;
  return texture(uAtlas, uv).rg;
}

void main() {
  if (vAlpha < 0.01) discard;

  vec2 codeTex = vLogoMix < 0.99 ? sampleCell(vCodeGlyph) : vec2(0.0);
  vec2 logoTex = vLogoMix > 0.01 ? sampleCell(vLogoGlyph) : vec2(0.0);
  vec2 tex = mix(codeTex, logoTex, vLogoMix);

  float core = tex.r;
  float glow = tex.g * mix(0.34, 0.22, vLogoMix);
  float mask = max(core, glow);
  if (mask < 0.05) discard;

  vec3 mono = vec3(vBright);
  vec3 bCol = vBrand >= 0.0 ? mix(brandColor(vBrand), vec3(1.0), core * 0.3) : mono;
  // Smoothly cross-fade monochrome code color into full brand logo color as vLogoMix rises
  float colorAmount = vBrand >= 0.0 ? max(vLogoMix, step(0.0, vBrand) * (1.0 - vLogoMix) * 0.9) : 0.0;
  vec3 tint = mix(mono, bCol, clamp(colorAmount, 0.0, 1.0));
  outColor = vec4(tint * (core + glow * 0.65), mask * vAlpha);
}
`;

const LINE_VS = `#version 300 es
precision highp float;

in vec3 aPos0;
in vec3 aPos1;
in vec3 aPos2;
in vec3 aPos3;
in vec3 aPos4;
in float aSeed;

uniform float uTime;
uniform float uScroll;
uniform vec2 uMouse;
uniform vec2 uDrag;
uniform vec2 uResolution;

out float vLineAlpha;

${SHARED_TRANSFORM}

void main() {
  float m01;
  float wGlobe;
  vec3 pos = computeWorldPos(aPos0, aPos1, aPos2, aPos3, aPos4, 0.0, uTime, uScroll, uMouse, uDrag, m01, wGlobe);

  float camZ = mix(3.2, 4.25, m01);
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float invZ = 1.0 / max(-viewPos.z, 0.25);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.32 * invZ;

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.2) / 10.0, -1.0, 1.0), 1.0);

  float nearFade = smoothstep(0.65, 1.85, -viewPos.z);
  float bootDim = mix(0.12, 1.0, sstep(0.06, 0.18, uScroll));
  float finaleDim = mix(1.0, 0.08, sstep(0.83, 0.92, uScroll));
  float pulse = 0.65 + 0.35 * sin(uTime * 1.1 + aSeed * 12.0);
  vLineAlpha = clamp(invZ * 0.11 * nearFade * bootDim * finaleDim * pulse, 0.0, 0.065);
}
`;

const LINE_FS = `#version 300 es
precision highp float;

in float vLineAlpha;
out vec4 outColor;

void main() {
  if (vLineAlpha < 0.005) discard;
  outColor = vec4(vec3(0.55), vLineAlpha);
}
`;

function drawBrandMark(ctx: CanvasRenderingContext2D, kind: number, cx: number, cy: number, r: number) {
  const entry = AI_BRAND_LOGOS[kind] ?? AI_BRAND_LOGOS[0];
  const p2d = new Path2D(entry.path);
  const scale = (r * 1.85) / 24;
  ctx.save();
  ctx.translate(cx - 12 * scale, cy - 12 * scale);
  ctx.scale(scale, scale);
  ctx.fill(p2d);
  ctx.restore();
}

function createGlyphAndLogoAtlas(gl: WebGL2RenderingContext): WebGLTexture | null {
  const size = 1280;
  const cell = size / 5; // 5x5 atlas: 0..15 code glyphs, 16..21 AI brand logos
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 156px "JetBrains Mono", "Cascadia Code", "Consolas", monospace';

  // Cells 0..15: Monospace code glyphs
  for (let i = 0; i < 16; i++) {
    const c = i % 5;
    const r = Math.floor(i / 5);
    const x = c * cell + cell * 0.5;
    const y = r * cell + cell * 0.52;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 255, 0, 0.85)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = 'rgb(0, 220, 0)';
    ctx.fillText(ATLAS_CHARS[i], x, y);
    ctx.restore();

    ctx.fillStyle = 'rgb(255, 255, 0)';
    ctx.fillText(ATLAS_CHARS[i], x, y);
  }

  // Cells 16..21: 6 Crisp AI Brand Marks (Claude, GPT, Gemini, Llama, Mistral, DeepSeek)
  for (let k = 0; k < 6; k++) {
    const idx = 16 + k;
    const c = idx % 5;
    const r = Math.floor(idx / 5);
    const x = c * cell + cell * 0.5;
    const y = r * cell + cell * 0.5;
    const rad = cell * 0.36;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 255, 0, 0.75)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = 'rgb(0, 210, 0)';
    ctx.strokeStyle = 'rgb(0, 210, 0)';
    drawBrandMark(ctx, k, x, y, rad);
    ctx.restore();

    ctx.fillStyle = 'rgb(255, 255, 0)';
    ctx.strokeStyle = 'rgb(255, 255, 0)';
    drawBrandMark(ctx, k, x, y, rad);
  }

  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, off);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

function buildJourneyData(pointCount: number, lineSegs: number) {
  const pos0 = new Float32Array(pointCount * 3);
  const pos1 = new Float32Array(pointCount * 3);
  const pos2 = new Float32Array(pointCount * 3);
  const pos3 = new Float32Array(pointCount * 3);
  const pos4 = new Float32Array(pointCount * 3);
  const seeds = new Float32Array(pointCount);
  const brands = new Float32Array(pointCount);
  const logoKinds = new Float32Array(pointCount);

  let s = 20261205;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Assign each landmass logo independently at random weighted by global AI market share
  // (OpenAI 44%, Gemini 20%, Claude 16%, Meta 9%, DeepSeek 6%, Mistral 5%)
  const pickWeightedBrand = () => {
    const r = rand();
    let acc = 0;
    for (const b of AI_BRAND_LOGOS) {
      acc += b.share;
      if (r <= acc) return b.id;
    }
    return 1;
  };

  // Generate evenly spaced Fibonacci-sphere landmass points using real Natural Earth 110m coastlines
  const globeR = 1.66;
  const landCoords: { x: number; y: number; z: number; logo: number; isHub: boolean }[] = [];
  const sampleTotal = 7800;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let n = 0; n < sampleTotal; n++) {
    const yNorm = 1 - (n / (sampleTotal - 1)) * 2;
    const lat = (Math.asin(yNorm) * 180) / Math.PI;
    const lonRad = (n * goldenAngle) % (Math.PI * 2);
    const lon = (((lonRad * 180) / Math.PI + 540) % 360) - 180;
    if (isEarthLand(lat, lon)) {
      const phi = ((90 - lat) * Math.PI) / 180;
      const theta = ((lon + 180) * Math.PI) / 180;
      const ux = -Math.sin(phi) * Math.cos(theta);
      const uy = Math.cos(phi);
      const uz = Math.sin(phi) * Math.sin(theta);

      landCoords.push({
        x: globeR * ux,
        y: globeR * uy,
        z: globeR * uz,
        logo: pickWeightedBrand(),
        isHub: n % 4 === 0,
      });
    }
  }

  for (let i = 0; i < pointCount; i++) {
    const i3 = i * 3;
    const u = rand();
    const v = rand();
    seeds[i] = u;
    brands[i] = i % 11 === 0 ? i % 6 : -1.0;

    // 00/01: Warp Code Tunnel
    const tAngle = u * Math.PI * 2;
    const rib = 1.44 + (i % 8 === 0 ? 0.0 : (v - 0.5) * 0.52);
    pos0[i3] = Math.cos(tAngle) * rib;
    pos0[i3 + 1] = Math.sin(tAngle) * rib;
    pos0[i3 + 2] = (rand() - 0.5) * 9.0;

    // 02: 3D Earth Globe where EVERY country/region is a crisp cluster of Claude/GPT/Gemini/Llama/Mistral/DeepSeek logos
    if (i < landCoords.length) {
      const pt = landCoords[i];
      pos1[i3] = pt.x;
      pos1[i3 + 1] = pt.y;
      pos1[i3 + 2] = pt.z;
      logoKinds[i] = pt.logo;
      if (pt.isHub) brands[i] = pt.logo;
    } else {
      // Faint ocean graticule / subtle spherical shell dots
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      pos1[i3] = globeR * 0.99 * Math.sin(phi) * Math.cos(theta);
      pos1[i3 + 1] = globeR * 0.99 * Math.cos(phi);
      pos1[i3 + 2] = globeR * 0.99 * Math.sin(phi) * Math.sin(theta);
      logoKinds[i] = -1.0;
    }

    // 03: Complete 360-deg Multi-Tiered Council Arena
    if (i < pointCount * 0.16) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 0.46 + (rand() - 0.5) * 0.03;
      pos2[i3] = r * Math.sin(phi) * Math.cos(theta);
      pos2[i3 + 1] = r * Math.cos(phi);
      pos2[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    } else {
      const tier = i % 4;
      const radius = 1.12 + tier * 0.48 + (rand() - 0.5) * 0.06;
      const tierY = -0.58 + tier * 0.36 + (rand() - 0.5) * 0.04;
      const ang = rand() * Math.PI * 2;
      pos2[i3] = Math.cos(ang) * radius;
      pos2[i3 + 1] = tierY;
      pos2[i3 + 2] = Math.sin(ang) * radius;
    }

    // 04: Towering 12-Stratum Collective Knowledge Monolith
    if (i < pointCount * 0.74) {
      const level = Math.floor(v * 12);
      const normY = level / 11;
      const w = 1.52 * (1.0 - normY * 0.62);
      const side = i % 4;
      const edge = (u - 0.5) * 2.0 * w;
      const y = -1.35 + normY * 2.75 + (rand() - 0.5) * 0.04;
      if (side === 0) {
        pos3[i3] = edge;
        pos3[i3 + 2] = w;
      } else if (side === 1) {
        pos3[i3] = edge;
        pos3[i3 + 2] = -w;
      } else if (side === 2) {
        pos3[i3] = w;
        pos3[i3 + 2] = edge;
      } else {
        pos3[i3] = -w;
        pos3[i3 + 2] = edge;
      }
      pos3[i3 + 1] = y;
    } else {
      const a = u * Math.PI * 2;
      const r = 1.78 + (rand() - 0.5) * 0.72;
      pos3[i3] = Math.cos(a) * r;
      pos3[i3 + 1] = (v - 0.5) * 3.0;
      pos3[i3 + 2] = Math.sin(a) * r;
    }

    // 05: Deep Quiet Code-Field
    const a5 = u * Math.PI * 2;
    const r5 = 1.45 + rand() * 3.2;
    pos4[i3] = Math.cos(a5) * r5;
    pos4[i3 + 1] = (v - 0.5) * 3.8;
    pos4[i3 + 2] = (rand() - 0.5) * 2.8;
  }

  // Whisper-thin 3D depth threads (GL_LINES)
  const vCount = lineSegs * 2;
  const l0 = new Float32Array(vCount * 3);
  const l1 = new Float32Array(vCount * 3);
  const l2 = new Float32Array(vCount * 3);
  const l3 = new Float32Array(vCount * 3);
  const l4 = new Float32Array(vCount * 3);
  const lSeed = new Float32Array(vCount);

  const setSeg = (
    arr: Float32Array,
    segIdx: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ) => {
    const o = segIdx * 6;
    arr[o] = ax;
    arr[o + 1] = ay;
    arr[o + 2] = az;
    arr[o + 3] = bx;
    arr[o + 4] = by;
    arr[o + 5] = bz;
  };

  for (let i = 0; i < lineSegs; i++) {
    const sd = rand();
    lSeed[i * 2] = sd;
    lSeed[i * 2 + 1] = sd;

    // 00/01: Subtle octagonal tunnel rings
    const ring = i % 12;
    const zRing = (ring / 12 - 0.5) * 9.0;
    const a0 = ((i % 8) / 8) * Math.PI * 2;
    const a1 = (((i + 1) % 8) / 8) * Math.PI * 2;
    setSeg(l0, i, Math.cos(a0) * 1.44, Math.sin(a0) * 1.44, zRing, Math.cos(a1) * 1.44, Math.sin(a1) * 1.44, zRing);

    // 02: Subtle equatorial & meridian globe graticule rings
    const segStep = (Math.PI * 2) / 30;
    const k = i % 30;
    const gRing = Math.floor(i / 30) % 8;
    const latRad = ((gRing - 3.5) / 4.2) * (Math.PI * 0.45);
    const rLat = globeR * Math.cos(latRad);
    const yLat = globeR * Math.sin(latRad);
    setSeg(
      l1,
      i,
      Math.cos(k * segStep) * rLat,
      yLat,
      Math.sin(k * segStep) * rLat,
      Math.cos((k + 1) * segStep) * rLat,
      yLat,
      Math.sin((k + 1) * segStep) * rLat,
    );

    // 03: Faint radial council spokes
    const tier = i % 4;
    const rad = 1.15 + tier * 0.52;
    const ty = -0.65 + tier * 0.42;
    const ang = (i / lineSegs) * Math.PI * 2 * 4.0;
    setSeg(l2, i, Math.cos(ang) * rad, ty, Math.sin(ang) * rad, 0, 0, 0);

    // 04: Monolith stratum edges
    const lvl = i % 12;
    const ny = lvl / 11;
    const w = 1.52 * (1.0 - ny * 0.62);
    const y = -1.35 + ny * 2.75;
    const c = i % 4;
    const corners = [
      [-w, -w],
      [w, -w],
      [w, w],
      [-w, w],
    ];
    const pA = corners[c];
    const pB = corners[(c + 1) % 4];
    setSeg(l3, i, pA[0], y, pA[1], pB[0], y, pB[1]);

    // 05: Minimal far-field starlight threads
    const fa = rand() * Math.PI * 2;
    const fr = 2.2 + rand() * 1.8;
    setSeg(l4, i, Math.cos(fa) * fr, Math.sin(fa) * fr, -0.5, Math.cos(fa) * (fr + 0.3), Math.sin(fa) * (fr + 0.3), -0.5);
  }

  return {
    points: { pos0, pos1, pos2, pos3, pos4, seeds, brands, logoKinds },
    lines: { l0, l1, l2, l3, l4, lSeed, vertexCount: vCount },
  };
}

function compileProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string) {
  const mk = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };
  const vs = mk(gl.VERTEX_SHADER, vsSrc);
  const fs = mk(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export function MegaCouncilReel({ scrollRef }: MegaCouncilReelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const pointProg = compileProgram(gl, POINT_VS, POINT_FS);
    const lineProg = compileProgram(gl, LINE_VS, LINE_FS);
    if (!pointProg || !lineProg) return;

    const atlasTex = createGlyphAndLogoAtlas(gl);
    if (!atlasTex) return;

    const { points, lines } = buildJourneyData(GLYPH_COUNT, LINE_SEGMENTS);
    const allBuffers: WebGLBuffer[] = [];

    const bindAttr = (prog: WebGLProgram, name: string, arr: Float32Array, size: number) => {
      const loc = gl.getAttribLocation(prog, name);
      if (loc === -1) return;
      const buf = gl.createBuffer();
      if (!buf) return;
      allBuffers.push(buf);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };

    const pointVao = gl.createVertexArray();
    gl.bindVertexArray(pointVao);
    bindAttr(pointProg, 'aPos0', points.pos0, 3);
    bindAttr(pointProg, 'aPos1', points.pos1, 3);
    bindAttr(pointProg, 'aPos2', points.pos2, 3);
    bindAttr(pointProg, 'aPos3', points.pos3, 3);
    bindAttr(pointProg, 'aPos4', points.pos4, 3);
    bindAttr(pointProg, 'aSeed', points.seeds, 1);
    bindAttr(pointProg, 'aBrand', points.brands, 1);
    bindAttr(pointProg, 'aLogoKind', points.logoKinds, 1);

    const lineVao = gl.createVertexArray();
    gl.bindVertexArray(lineVao);
    bindAttr(lineProg, 'aPos0', lines.l0, 3);
    bindAttr(lineProg, 'aPos1', lines.l1, 3);
    bindAttr(lineProg, 'aPos2', lines.l2, 3);
    bindAttr(lineProg, 'aPos3', lines.l3, 3);
    bindAttr(lineProg, 'aPos4', lines.l4, 3);
    bindAttr(lineProg, 'aSeed', lines.lSeed, 1);

    const pUniforms = {
      time: gl.getUniformLocation(pointProg, 'uTime'),
      scroll: gl.getUniformLocation(pointProg, 'uScroll'),
      mouse: gl.getUniformLocation(pointProg, 'uMouse'),
      drag: gl.getUniformLocation(pointProg, 'uDrag'),
      res: gl.getUniformLocation(pointProg, 'uResolution'),
      atlas: gl.getUniformLocation(pointProg, 'uAtlas'),
    };
    const lUniforms = {
      time: gl.getUniformLocation(lineProg, 'uTime'),
      scroll: gl.getUniformLocation(lineProg, 'uScroll'),
      mouse: gl.getUniformLocation(lineProg, 'uMouse'),
      drag: gl.getUniformLocation(lineProg, 'uDrag'),
      res: gl.getUniformLocation(lineProg, 'uResolution'),
    };

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouseTarget = { x: 0, y: 0 };
    const mouseSmooth = { x: 0, y: 0 };
    const dragState = { active: false, lastX: 0, lastY: 0, rotX: 0, rotY: 0, velX: 0, velY: 0 };
    let smoothScroll = scrollRef.current;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect?.width || window.innerWidth));
      const h = Math.max(320, Math.floor(rect?.height || window.innerHeight));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    window.addEventListener('resize', resize);

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragState.active = true;
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;
      dragState.velX = 0;
      dragState.velY = 0;
      canvas.style.cursor = 'grabbing';
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragState.active) return;
      dragState.active = false;
      canvas.style.cursor = 'grab';
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release failure
      }
    };

    const onPointer = (e: PointerEvent) => {
      mouseTarget.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseTarget.y = -((e.clientY / window.innerHeight) * 2 - 1);
      if (dragState.active) {
        const dx = e.clientX - dragState.lastX;
        const dy = e.clientY - dragState.lastY;
        dragState.lastX = e.clientX;
        dragState.lastY = e.clientY;
        dragState.velX = dx * 0.0075;
        dragState.velY = dy * 0.006;
        dragState.rotX += dragState.velX;
        dragState.rotY = Math.max(-1.1, Math.min(1.1, dragState.rotY + dragState.velY));
      }
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('pointermove', onPointer, { passive: true });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.clearColor(0, 0, 0, 0);

    let rafId = 0;
    const t0 = performance.now();

    const frame = (now: number) => {
      const elapsed = prefersReduced ? 0 : (now - t0) * 0.001;
      smoothScroll += (scrollRef.current - smoothScroll) * 0.1;
      mouseSmooth.x += (mouseTarget.x - mouseSmooth.x) * 0.06;
      mouseSmooth.y += (mouseTarget.y - mouseSmooth.y) * 0.06;

      if (!dragState.active) {
        dragState.rotX += dragState.velX;
        dragState.rotY = Math.max(-1.1, Math.min(1.1, dragState.rotY + dragState.velY));
        dragState.velX *= 0.94;
        dragState.velY *= 0.94;
      }

      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(lineProg);
      gl.bindVertexArray(lineVao);
      gl.uniform1f(lUniforms.time, elapsed);
      gl.uniform1f(lUniforms.scroll, smoothScroll);
      gl.uniform2f(lUniforms.mouse, mouseSmooth.x, mouseSmooth.y);
      gl.uniform2f(lUniforms.drag, dragState.rotX, dragState.rotY);
      gl.uniform2f(lUniforms.res, canvas.width, canvas.height);
      gl.drawArrays(gl.LINES, 0, lines.vertexCount);

      gl.useProgram(pointProg);
      gl.bindVertexArray(pointVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(pUniforms.atlas, 0);
      gl.uniform1f(pUniforms.time, elapsed);
      gl.uniform1f(pUniforms.scroll, smoothScroll);
      gl.uniform2f(pUniforms.mouse, mouseSmooth.x, mouseSmooth.y);
      gl.uniform2f(pUniforms.drag, dragState.rotX, dragState.rotY);
      gl.uniform2f(pUniforms.res, canvas.width, canvas.height);
      gl.drawArrays(gl.POINTS, 0, GLYPH_COUNT);

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('pointermove', onPointer);
      for (const b of allBuffers) gl.deleteBuffer(b);
      gl.deleteTexture(atlasTex);
      gl.deleteVertexArray(pointVao);
      gl.deleteVertexArray(lineVao);
      gl.deleteProgram(pointProg);
      gl.deleteProgram(lineProg);
    };
  }, [scrollRef]);

  return <canvas ref={canvasRef} className="reel-canvas" aria-hidden="true" />;
}
