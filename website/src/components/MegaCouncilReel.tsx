import { useEffect, useRef } from 'react';
import { AI_BRAND_LOGOS } from '../lib/aiLogos';
import { isEarthLand } from '../lib/earthMask';
import { detectVisitorLocation, locationToGlobeAngles } from '../lib/visitorGeo';

interface MegaCouncilReelProps {
  scrollRef: React.MutableRefObject<number>;
}

const GLYPH_COUNT = 6800;
const LINE_SEGMENTS = 260;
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

// Roles packed into aRole:
// 0.0 = Earth crust landmass AI agent (logo)
// 1.0 = Inward signal packet fired from a crust agent straight to the Earth's core!
// 2.0 = The Earth's Core (Collective Intelligence Base — geodesic core + concentric rings)
vec3 computeJourneyPos(
  vec3 aTunnel,
  vec3 aCrust,
  vec3 aCore,
  vec3 aFinale,
  float aRole,
  float aSeed,
  float uTime,
  float uScroll,
  vec2 uMouse,
  vec2 uDrag,
  vec2 uTarget,
  out float mGlobe,
  out float mDive,
  out float mCore,
  out float mFinale
) {
  mGlobe  = sstep(0.22, 0.34, uScroll); // 0->1: tunnel opens into Earth globe
  mDive   = sstep(0.46, 0.64, uScroll); // 0->1: zooming into the visitor's country crust
  mCore   = sstep(0.64, 0.78, uScroll); // 0->1: arriving at the Collective Core
  mFinale = sstep(0.81, 0.93, uScroll); // 0->1: exploding from Core and assembling COLLECTIVE INTELLIGENCE

  // Act 0/1: Fixed Z-axis Warp Code Tunnel (scroll down flies forward, scroll up flows smoothly in reverse)
  vec3 tunnelPos = aTunnel;
  float warpSpeed = uTime * 0.45 + uScroll * 26.0;
  tunnelPos.z = mod(tunnelPos.z + warpSpeed + 4.5, 9.0) - 4.5;
  tunnelPos.xy *= mix(0.62, 1.18, sstep(0.04, 0.24, uScroll));
  tunnelPos.xy -= uMouse * 0.06;

  // Act 2 -> 3 -> 4: One continuous planetary structure (Crust + Signals + Core)
  vec3 planetPos = aCrust;

  if (aRole > 0.5 && aRole < 1.5) {
    float flow = fract(uTime * (0.28 + fract(aSeed * 7.3) * 0.22) + aSeed + mDive * 0.65);
    float rFrac = mix(0.99, 0.24, flow * flow * (2.0 - flow));
    planetPos = aCrust * rFrac;
  } else if (aRole >= 1.5) {
    float coreScale = mix(0.28, 1.0, sstep(0.44, 0.74, uScroll));
    float pulse = 1.0 + 0.03 * sin(uTime * 2.2 + aSeed * 12.0);
    planetPos = aCore * coreScale * pulse;
  } else {
    float crustExpand = mix(1.0, 1.62, mDive);
    planetPos = aCrust * crustExpand;
  }

  // Rotate ONLY the Earth globe / signals / core — never the portal tunnel!
  // Smoothly align globe to the visitor's country (uTarget.x = yaw, uTarget.y = pitch) as you dive through their crust.
  // Use a bounded sine orbit so returning to the globe later never unwinds accumulated uTime radians!
  float lockOn = sstep(0.32, 0.54, uScroll) * (1.0 - mFinale);
  float dragDamp = 1.0 - lockOn * 0.9;
  float idleOrbit = sin(uTime * 0.22 - 0.8) * 0.52;
  float yaw = uTarget.x + idleOrbit * (1.0 - lockOn) + uDrag.x * dragDamp + uMouse.x * 0.14;
  float pitch = clamp(mix(uTarget.y * 0.65, uTarget.y, lockOn) + uDrag.y * dragDamp + uMouse.y * 0.08, -1.25, 1.25);
  planetPos = rotX(pitch) * rotY(yaw) * planetPos;
  planetPos.y += 0.22 * (1.0 - mDive * 0.85);

  vec3 finalePos = aFinale;
  // Subtle living 3D shimmer + gentle cinematic 3D sway + responsive mouse/drag tilt
  finalePos.z += sin(uTime * 1.4 + aFinale.x * 0.9 + aSeed * 8.0) * 0.03;
  float finaleYaw = sin(uTime * 0.42) * 0.10 + uMouse.x * 0.22 + uDrag.x * 0.5;
  float finalePitch = clamp(cos(uTime * 0.32) * 0.04 + uMouse.y * 0.13 + uDrag.y * 0.35, -0.5, 0.5);
  finalePos = rotX(finalePitch) * rotY(finaleYaw) * finalePos;

  // Radial Core Data Explosion shockwave (peaks at uScroll ~ 0.835 between Core and COLLECTIVE INTELLIGENCE!)
  float explodeEnv = sin(clamp((uScroll - 0.77) / 0.13, 0.0, 1.0) * 3.14159265);
  float explodePeak = explodeEnv * explodeEnv;
  vec3 burstDir = normalize(aCore + vec3(
    sin(aSeed * 61.7) * 0.45,
    cos(aSeed * 43.3) * 0.45,
    sin(aSeed * 29.1) * 0.45
  ) + vec3(0.001));
  float burstSpeed = 1.9 + fract(aSeed * 17.3) * 2.8;
  vec3 burstOffset = burstDir * burstSpeed * explodePeak;

  vec3 pos = mix(tunnelPos, planetPos, mGlobe);
  pos = mix(pos, finalePos, mFinale) + burstOffset;
  return pos;
}
`;

const POINT_VS = `#version 300 es
precision highp float;

in vec3 aTunnel;
in vec3 aCrust;
in vec3 aCore;
in vec3 aFinale;
in float aRole;       // 0 = crust AI logo, 1 = inward signal code, 2 = collective core code
in float aSeed;
in float aLogoKind;   // 0..5 = official AI brand
in float aFinaleKind; // 0 = ambient finale dust, 1 = COLLECTIVE INTELLIGENCE animated code, 2 = AI model cluster logo

uniform float uTime;
uniform float uScroll;
uniform vec2 uMouse;
uniform vec2 uDrag;
uniform vec2 uTarget;
uniform vec2 uResolution;

out float vBrand;
out float vAlpha;
out float vBright;
out float vCodeGlyph;
out float vLogoGlyph;
out float vLogoMix;

${SHARED_TRANSFORM}

void main() {
  float mGlobe;
  float mDive;
  float mCore;
  float mFinale;
  vec3 pos = computeJourneyPos(aTunnel, aCrust, aCore, aFinale, aRole, aSeed, uTime, uScroll, uMouse, uDrag, uTarget, mGlobe, mDive, mCore, mFinale);

  // CONTINUOUS CAMERA ZOOM:
  // Tunnel (3.2) -> Orbiting Earth Globe (4.25) -> Piercing the Crust (2.35) -> Inside Core (2.05) -> Wide Finale framing COLLECTIVE INTELLIGENCE
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float portrait = 1.0 - smoothstep(0.55, 0.95, aspect);
  // Fit full COLLECTIVE INTELLIGENCE width cleanly (~88% of viewport) on both desktop and mobile
  float finaleCamZ = max(3.55, 5.85 / max(aspect, 0.42));
  float camZ = mix(3.2, 4.25, mGlobe);
  camZ = mix(camZ, 2.35, mDive);
  camZ = mix(camZ, 2.05, mCore);
  camZ = mix(camZ, finaleCamZ, mFinale);

  // Give portrait mobile screens slightly taller letter proportions so COLLECTIVE INTELLIGENCE reads bold and unmistakable
  pos.y *= mix(1.0, 1.45, portrait * mFinale);

  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float invZ = 1.0 / max(-viewPos.z, 0.22);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.32 * invZ;

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.15) / 20.0, -1.0, 1.0), 1.0);

  // Smooth clip fade so crust logos rushing past the camera don't pop harshly
  float nearFade = smoothstep(0.28, 1.25, -viewPos.z);
  float depthFactor = clamp(invZ * 2.65, 0.16, 1.48);

  // Staggered per-particle smooth morph from code glyphs -> official AI logos on the Earth's crust,
  // AND into AI model clusters woven directly into the COLLECTIVE INTELLIGENCE wordmark!
  float stagger = aSeed * 0.32;
  float isCrust = 1.0 - step(0.5, aRole);
  float isSignal = step(0.5, aRole) * (1.0 - step(1.5, aRole));
  float isCore = step(1.5, aRole);

  float isFinaleText = step(0.5, aFinaleKind);
  float isFinaleLogo = step(1.5, aFinaleKind);

  float globeLogoMix = isCrust * sstep(0.14 + stagger, 0.52 + stagger, mGlobe);
  float logoMix = mix(globeLogoMix, isFinaleLogo, mFinale);
  vLogoMix = logoMix;

  float tick = floor(uTime * (1.2 + fract(aSeed * 13.7) * 2.4) + aSeed * 16.0);
  vCodeGlyph = mod(tick, 16.0);
  float finaleLogoId = mod(floor(aSeed * 700.0), 7.0);
  float activeLogoId = mix(aLogoKind, finaleLogoId, step(0.5, mFinale));
  vLogoGlyph = 16.0 + activeLogoId;

  // Visibility per layer across the descent:
  float frontHemi = smoothstep(-0.35, 0.55, pos.z);
  float crustGlobeAlpha = mix(0.14, 1.0, frontHemi);
  float crustDiveFade = mix(crustGlobeAlpha, 0.34, mDive) * mix(1.0, 0.22, mCore);
  float signalVis = sstep(0.42, 0.56, uScroll) * (1.0 - mFinale);
  float coreVis = mix(0.0, 1.0, sstep(0.38, 0.68, uScroll));
  float coreWave = 0.82 + 0.24 * sin(length(pos) * 5.0 - uTime * 3.0);

  float planetAlpha = isCrust * crustDiveFade + isSignal * signalVis * 0.92 + isCore * coreVis * coreWave;
  float finaleAlpha = isFinaleText > 0.5 ? (isFinaleLogo > 0.5 ? 1.0 : 0.94) : 0.16;

  // Explosion flash boosts all particles briefly during the radial Core shockwave
  float explodeEnv = sin(clamp((uScroll - 0.77) / 0.13, 0.0, 1.0) * 3.14159265);
  float explodeFlash = explodeEnv * explodeEnv;

  float layerAlpha = mix(1.0, planetAlpha, mGlobe);
  layerAlpha = mix(layerAlpha, finaleAlpha, mFinale);
  layerAlpha = max(layerAlpha, explodeFlash * 0.92);

  // Size interpolation:
  // On the finale, decouple point size from camera pull-back so mobile stays bold & readable and desktop never shrinks/fades at sway edges.
  float codeSize = isCore > 0.5 ? 10.5 : (isSignal > 0.5 ? 10.0 : 9.2);
  float logoSize = mix(17.5, 14.5, mDive);
  float journeySize = mix(codeSize, logoSize, globeLogoMix);
  float finaleSize = isFinaleText > 0.5 ? (isFinaleLogo > 0.5 ? 11.4 : 9.6) : 5.8;
  float screenScale = min(uResolution.x, uResolution.y) / 940.0 + 0.52;
  float journeyPtSize = journeySize * depthFactor * screenScale;
  float finalePtSize = finaleSize * mix(0.76, 0.68, portrait) * max(screenScale, 0.86);
  gl_PointSize = clamp(mix(journeyPtSize, finalePtSize, mFinale), 3.5, 26.0);

  float bootDim = mix(0.32, 1.0, sstep(0.04, 0.16, uScroll));

  // Color & Rotation-Invariant 3D Depth Shading:
  // - Globe crust: full brand color (market-share weighted)
  // - Finale COLLECTIVE INTELLIGENCE: shaded strictly by intrinsic local front/back depth (aFinale.z)
  //   so swaying or rotating in 3D NEVER fades out any letter or logo at any distance!
  float journeyBrand = isCrust > 0.5 ? aLogoKind : (isSignal > 0.5 && fract(aSeed * 19.0) > 0.55 ? aLogoKind : -1.0);
  float localFront = smoothstep(-0.28, 0.16, aFinale.z + 0.018 * aFinale.x * aFinale.x);
  float finaleBrand = isFinaleLogo > 0.5 ? finaleLogoId : -1.0;
  vBrand = mFinale > 0.5 ? finaleBrand : journeyBrand;
  float baseBright = clamp(depthFactor * 1.02 * (isCore > 0.5 && mFinale < 0.5 ? 1.12 * coreWave : 1.0) + explodeFlash * 0.25, 0.25, 1.0);
  float finaleDepthBright = mix(0.72, 1.0, localFront);
  vBright = mix(baseBright, isFinaleText > 0.5 ? finaleDepthBright : 0.40, mFinale);
  float baseAlpha = clamp(depthFactor * 0.95 * nearFade * bootDim * layerAlpha, 0.0, 0.98);
  float finaleDepthAlpha = mix(0.68, isFinaleLogo > 0.5 ? 0.96 : 0.90, localFront);
  vAlpha = mix(baseAlpha, isFinaleText > 0.5 ? finaleDepthAlpha : 0.14, mFinale);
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
  if (id < 5.5) return vec3(0.55, 0.36, 0.96); // DeepSeek violet
  return vec3(0.88, 0.11, 0.28);               // OpenClaw crimson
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
  float glow = tex.g * mix(0.36, 0.22, vLogoMix);
  float mask = max(core, glow);
  if (mask < 0.05) discard;

  vec3 mono = vec3(vBright);
  vec3 bCol = vBrand >= 0.0 ? mix(brandColor(vBrand), vec3(1.0), core * 0.28) : mono;
  float colorAmt = vBrand >= 0.0 ? mix(0.72, 1.0, vLogoMix) : 0.0;
  vec3 tint = mix(mono, bCol, colorAmt);

  outColor = vec4(tint * (core + glow * 0.65), mask * vAlpha);
}
`;

const LINE_VS = `#version 300 es
precision highp float;

in vec3 aTunnel;
in vec3 aCrust;
in vec3 aCore;
in vec3 aFinale;
in float aRole;
in float aSeed;

uniform float uTime;
uniform float uScroll;
uniform vec2 uMouse;
uniform vec2 uDrag;
uniform vec2 uTarget;
uniform vec2 uResolution;

out float vLineAlpha;

${SHARED_TRANSFORM}

void main() {
  float mGlobe;
  float mDive;
  float mCore;
  float mFinale;
  vec3 pos = computeJourneyPos(aTunnel, aCrust, aCore, aFinale, aRole, aSeed, uTime, uScroll, uMouse, uDrag, uTarget, mGlobe, mDive, mCore, mFinale);

  float camZ = mix(3.2, 4.25, mGlobe);
  camZ = mix(camZ, 2.35, mDive);
  camZ = mix(camZ, 2.05, mCore);
  camZ = mix(camZ, 4.25, mFinale);

  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float invZ = 1.0 / max(-viewPos.z, 0.25);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.32 * invZ;

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.15) / 10.0, -1.0, 1.0), 1.0);

  float nearFade = smoothstep(0.65, 1.85, -viewPos.z);
  float bootDim = mix(0.12, 1.0, sstep(0.06, 0.18, uScroll));
  float diveBoost = mix(1.0, 1.5, mDive * (1.0 - mFinale));
  float finaleDim = mix(1.0, 0.0, mFinale);
  float pulse = 0.65 + 0.35 * sin(uTime * 1.4 + aSeed * 12.0);
  vLineAlpha = clamp(invZ * 0.11 * nearFade * bootDim * diveBoost * finaleDim * pulse, 0.0, 0.075);
}
`;

const LINE_FS = `#version 300 es
precision highp float;

in float vLineAlpha;
out vec4 outColor;

void main() {
  if (vLineAlpha < 0.005) discard;
  outColor = vec4(vec3(0.65), vLineAlpha);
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
  const cell = size / 5;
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

  for (let k = 0; k < AI_BRAND_LOGOS.length; k++) {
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

function buildCollectiveTextTargets(maxCount: number, rand: () => number) {
  const w = 1520;
  const h = 440;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d');
  const pts: { x: number; y: number; z: number; isCluster: boolean }[] = [];
  if (!ctx) return pts;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 124px "Inter", "Space Grotesk", "Segoe UI", "Arial Black", sans-serif';

  // Draw with generous letter-spacing so every character stays razor-sharp even when tilted in 3D
  const drawTracked = (text: string, cy: number, tracking: number) => {
    const chars = text.split('');
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
    let x = (w - totalW) * 0.5;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], x + widths[i] * 0.5, cy);
      x += widths[i] + tracking;
    }
  };
  drawTracked('COLLECTIVE', 138, 16);
  drawTracked('INTELLIGENCE', 308, 14);

  const img = ctx.getImageData(0, 0, w, h).data;
  const raw: { x: number; y: number }[] = [];
  const step = 4;
  const worldH = 2.72;
  const worldW = worldH * (w / h);

  for (let py = 0; py < h; py += step) {
    for (let px = 0; px < w; px += step) {
      const idx = (py * w + px) * 4;
      if (img[idx] > 128) {
        const nx = (px / w - 0.5) * worldW;
        const ny = -(py / h - 0.5) * worldH + 0.02;
        raw.push({ x: nx, y: ny });
      }
    }
  }

  // Deterministic Fisher-Yates shuffle so letterforms fill evenly
  for (let i = raw.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = raw[i];
    raw[i] = raw[j];
    raw[j] = tmp;
  }

  // Clean, balanced scatter + crisp front face (70%) + subtle 3D extruded backing (30%) for both readability & depth
  const take = Math.min(maxCount, raw.length);
  for (let i = 0; i < take; i++) {
    const p = raw[i];
    const wave = 0.21 + 0.05 * Math.sin(p.x * 1.9 + p.y * 3.1);
    const inCluster = rand() < wave;
    const isFrontFace = rand() < 0.7;
    const extrudeZ = isFrontFace ? 0.18 + (rand() - 0.5) * 0.03 : -0.24 + rand() * 0.38;
    const curveZ = -0.018 * p.x * p.x;
    pts.push({
      x: p.x + (rand() - 0.5) * 0.008,
      y: p.y + (rand() - 0.5) * 0.008,
      z: extrudeZ + curveZ,
      isCluster: inCluster,
    });
  }

  return pts;
}

function buildPlanetaryJourney(pointCount: number, lineSegs: number) {
  const tunnel = new Float32Array(pointCount * 3);
  const crust = new Float32Array(pointCount * 3);
  const core = new Float32Array(pointCount * 3);
  const finale = new Float32Array(pointCount * 3);
  const roles = new Float32Array(pointCount);
  const seeds = new Float32Array(pointCount);
  const logoKinds = new Float32Array(pointCount);
  const finaleKinds = new Float32Array(pointCount);

  let s = 20261205;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const pickWeightedBrand = () => {
    const r = rand();
    let acc = 0;
    for (const b of AI_BRAND_LOGOS) {
      acc += b.share;
      if (r <= acc) return b.id;
    }
    return 1;
  };

  // Real Natural Earth 110m landmass points on a Fibonacci sphere
  const globeR = 1.66;
  const landCoords: { x: number; y: number; z: number; logo: number }[] = [];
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
      landCoords.push({
        x: -globeR * Math.sin(phi) * Math.cos(theta),
        y: globeR * Math.cos(phi),
        z: globeR * Math.sin(phi) * Math.sin(theta),
        logo: pickWeightedBrand(),
      });
    }
  }

  const crustCount = Math.min(landCoords.length, Math.floor(pointCount * 0.42));
  const signalEnd = crustCount + Math.floor(pointCount * 0.28);
  const finaleTextTargets = buildCollectiveTextTargets(Math.floor(pointCount * 0.84), rand);

  for (let i = 0; i < pointCount; i++) {
    const i3 = i * 3;
    const u = rand();
    const v = rand();
    seeds[i] = rand();

    // Act 0/1: Warp Code Tunnel
    const tAngle = u * Math.PI * 2;
    const rib = 1.44 + (i % 8 === 0 ? 0.0 : (v - 0.5) * 0.52);
    tunnel[i3] = Math.cos(tAngle) * rib;
    tunnel[i3 + 1] = Math.sin(tAngle) * rib;
    tunnel[i3 + 2] = (rand() - 0.5) * 9.0;

    // Act 5: COLLECTIVE INTELLIGENCE living particle typography (animated code + AI model logo clusters)
    if (i < finaleTextTargets.length) {
      const ft = finaleTextTargets[i];
      finale[i3] = ft.x;
      finale[i3 + 1] = ft.y;
      finale[i3 + 2] = ft.z;
      finaleKinds[i] = ft.isCluster ? 2.0 : 1.0;
    } else {
      const a5 = rand() * Math.PI * 2;
      const r5 = 2.6 + rand() * 2.4;
      finale[i3] = Math.cos(a5) * r5 * 1.4;
      finale[i3 + 1] = Math.sin(a5) * r5 * 0.72;
      finale[i3 + 2] = (rand() - 0.5) * 2.2 - 0.6;
      finaleKinds[i] = 0.0;
    }

    if (i < crustCount) {
      // ROLE 0: Earth Crust AI Agent (official SVG logo on real continent)
      const pt = landCoords[i];
      roles[i] = 0.0;
      crust[i3] = pt.x;
      crust[i3 + 1] = pt.y;
      crust[i3 + 2] = pt.z;
      logoKinds[i] = pt.logo;
    } else if (i < signalEnd) {
      // ROLE 1: Inward Signal Packet originating from a real crust agent -> diving straight into the Earth's Core!
      const src = landCoords[i % landCoords.length];
      roles[i] = 1.0;
      crust[i3] = src.x * 1.55;
      crust[i3 + 1] = src.y * 1.55;
      crust[i3 + 2] = src.z * 1.55;
      logoKinds[i] = src.logo;
    } else {
      // ROLE 2: The Earth's Core (Collective Intelligence Base — blazing geodesic inner core + 3 orbital rings)
      roles[i] = 2.0;
      logoKinds[i] = pickWeightedBrand();
      const idxCore = i - signalEnd;
      const coreTotal = pointCount - signalEnd;
      if (idxCore < coreTotal * 0.58) {
        // Dense crystalline geodesic inner core sphere
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const r = 0.54 + (rand() - 0.5) * 0.08;
        core[i3] = r * Math.sin(phi) * Math.cos(theta);
        core[i3 + 1] = r * Math.cos(phi);
        core[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      } else {
        // 3 tilted concentric gyroscopic intelligence rings orbiting the core
        const ringIdx = idxCore % 3;
        const a = rand() * Math.PI * 2;
        const r = 0.86 + ringIdx * 0.2 + (rand() - 0.5) * 0.04;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const tilt = ringIdx === 0 ? 0.35 : ringIdx === 1 ? -0.65 : 1.05;
        core[i3] = x;
        core[i3 + 1] = -z * Math.sin(tilt);
        core[i3 + 2] = z * Math.cos(tilt);
      }
      // Also park core particles near origin in crust array so transition is seamless
      crust[i3] = core[i3] * 0.35;
      crust[i3 + 1] = core[i3 + 1] * 0.35;
      crust[i3 + 2] = core[i3 + 2] * 0.35;
    }
  }

  // Whisper-thin 3D radial signal tracks connecting crust agents directly into the Earth's Core (GL_LINES)
  const vCount = lineSegs * 2;
  const lTunnel = new Float32Array(vCount * 3);
  const lCrust = new Float32Array(vCount * 3);
  const lCore = new Float32Array(vCount * 3);
  const lFinale = new Float32Array(vCount * 3);
  const lRole = new Float32Array(vCount);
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
    lRole[i * 2] = 0.0;
    lRole[i * 2 + 1] = 0.0;

    // Tunnel rings
    const ring = i % 12;
    const zRing = (ring / 12 - 0.5) * 9.0;
    const a0 = ((i % 8) / 8) * Math.PI * 2;
    const a1 = (((i + 1) % 8) / 8) * Math.PI * 2;
    setSeg(lTunnel, i, Math.cos(a0) * 1.44, Math.sin(a0) * 1.44, zRing, Math.cos(a1) * 1.44, Math.sin(a1) * 1.44, zRing);

    // Radial signal rays from real crust landmass agents straight into the Earth's Core!
    const src = landCoords[Math.floor((i / lineSegs) * landCoords.length)];
    setSeg(lCrust, i, src.x, src.y, src.z, src.x * 0.22, src.y * 0.22, src.z * 0.22);
    setSeg(lCore, i, src.x, src.y, src.z, src.x * 0.22, src.y * 0.22, src.z * 0.22);

    const fa = rand() * Math.PI * 2;
    const fr = 2.2 + rand() * 1.8;
    setSeg(lFinale, i, Math.cos(fa) * fr, Math.sin(fa) * fr, -0.5, Math.cos(fa) * (fr + 0.3), Math.sin(fa) * (fr + 0.3), -0.5);
  }

  return {
    points: { tunnel, crust, core, finale, roles, seeds, logoKinds, finaleKinds },
    lines: { lTunnel, lCrust, lCore, lFinale, lRole, lSeed, vertexCount: vCount },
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

    const { points, lines } = buildPlanetaryJourney(GLYPH_COUNT, LINE_SEGMENTS);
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
    bindAttr(pointProg, 'aTunnel', points.tunnel, 3);
    bindAttr(pointProg, 'aCrust', points.crust, 3);
    bindAttr(pointProg, 'aCore', points.core, 3);
    bindAttr(pointProg, 'aFinale', points.finale, 3);
    bindAttr(pointProg, 'aRole', points.roles, 1);
    bindAttr(pointProg, 'aSeed', points.seeds, 1);
    bindAttr(pointProg, 'aLogoKind', points.logoKinds, 1);
    bindAttr(pointProg, 'aFinaleKind', points.finaleKinds, 1);

    const lineVao = gl.createVertexArray();
    gl.bindVertexArray(lineVao);
    bindAttr(lineProg, 'aTunnel', lines.lTunnel, 3);
    bindAttr(lineProg, 'aCrust', lines.lCrust, 3);
    bindAttr(lineProg, 'aCore', lines.lCore, 3);
    bindAttr(lineProg, 'aFinale', lines.lFinale, 3);
    bindAttr(lineProg, 'aRole', lines.lRole, 1);
    bindAttr(lineProg, 'aSeed', lines.lSeed, 1);

    const pUniforms = {
      time: gl.getUniformLocation(pointProg, 'uTime'),
      scroll: gl.getUniformLocation(pointProg, 'uScroll'),
      mouse: gl.getUniformLocation(pointProg, 'uMouse'),
      drag: gl.getUniformLocation(pointProg, 'uDrag'),
      target: gl.getUniformLocation(pointProg, 'uTarget'),
      res: gl.getUniformLocation(pointProg, 'uResolution'),
      atlas: gl.getUniformLocation(pointProg, 'uAtlas'),
    };
    const lUniforms = {
      time: gl.getUniformLocation(lineProg, 'uTime'),
      scroll: gl.getUniformLocation(lineProg, 'uScroll'),
      mouse: gl.getUniformLocation(lineProg, 'uMouse'),
      drag: gl.getUniformLocation(lineProg, 'uDrag'),
      target: gl.getUniformLocation(lineProg, 'uTarget'),
      res: gl.getUniformLocation(lineProg, 'uResolution'),
    };

    const visitorAngles = locationToGlobeAngles(detectVisitorLocation());
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouseTarget = { x: 0, y: 0 };
    const mouseSmooth = { x: 0, y: 0 };
    const globeDrag = { rotX: 0, rotY: 0, velX: 0, velY: 0 };
    const finaleDrag = { rotX: 0, rotY: 0, velX: 0, velY: 0 };
    const pointerDrag = { active: false, mode: 'globe' as 'globe' | 'finale', lastX: 0, lastY: 0 };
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
      // Allow drag-to-orbit on the Earth globe AND the 3D COLLECTIVE INTELLIGENCE monument (keep the portal strictly fixed)
      if (smoothScroll < 0.26) return;
      pointerDrag.active = true;
      pointerDrag.mode = smoothScroll >= 0.84 ? 'finale' : 'globe';
      pointerDrag.lastX = e.clientX;
      pointerDrag.lastY = e.clientY;
      const target = pointerDrag.mode === 'finale' ? finaleDrag : globeDrag;
      target.velX = 0;
      target.velY = 0;
      canvas.style.cursor = 'grabbing';
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDrag.active) return;
      pointerDrag.active = false;
      canvas.style.cursor = smoothScroll >= 0.26 ? 'grab' : 'default';
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release failure
      }
    };

    const onPointer = (e: PointerEvent) => {
      mouseTarget.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseTarget.y = -((e.clientY / window.innerHeight) * 2 - 1);
      if (pointerDrag.active) {
        const dx = e.clientX - pointerDrag.lastX;
        const dy = e.clientY - pointerDrag.lastY;
        pointerDrag.lastX = e.clientX;
        pointerDrag.lastY = e.clientY;
        const target = pointerDrag.mode === 'finale' ? finaleDrag : globeDrag;
        target.velX = dx * 0.0075;
        target.velY = dy * 0.006;
        target.rotX += target.velX;
        target.rotY = Math.max(-1.1, Math.min(1.1, target.rotY + target.velY));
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
      // HomePage already applies frame-rate independent velocity-clamped smoothing; apply a subtle final micro-ease
      smoothScroll += (scrollRef.current - smoothScroll) * 0.18;
      mouseSmooth.x += (mouseTarget.x - mouseSmooth.x) * 0.06;
      mouseSmooth.y += (mouseTarget.y - mouseSmooth.y) * 0.06;

      const canDrag = smoothScroll >= 0.26;
      const inFinale = smoothScroll >= 0.84;
      const canvasRect = canvas.getBoundingClientRect();
      const canvasVisible = canvasRect.bottom > 40 && canvasRect.top < window.innerHeight - 40;

      // Keep globe drag isolated to the globe and decay cleanly once diving into the Core
      if (!(pointerDrag.active && pointerDrag.mode === 'globe')) {
        globeDrag.rotX += globeDrag.velX;
        globeDrag.rotY = Math.max(-1.1, Math.min(1.1, globeDrag.rotY + globeDrag.velY));
        globeDrag.velX *= 0.94;
        globeDrag.velY *= 0.94;
        if (smoothScroll < 0.26 || smoothScroll > 0.72) {
          globeDrag.rotX *= 0.86;
          globeDrag.rotY *= 0.86;
        }
      }

      // Keep COLLECTIVE INTELLIGENCE drag isolated and auto-recenter whenever the user scrolls away (above OR below the reel!)
      if (!(pointerDrag.active && pointerDrag.mode === 'finale')) {
        if (!inFinale || !canvasVisible) {
          finaleDrag.rotX *= 0.78;
          finaleDrag.rotY *= 0.78;
          finaleDrag.velX = 0;
          finaleDrag.velY = 0;
          if (Math.abs(finaleDrag.rotX) < 0.002) finaleDrag.rotX = 0;
          if (Math.abs(finaleDrag.rotY) < 0.002) finaleDrag.rotY = 0;
        } else {
          finaleDrag.rotX += finaleDrag.velX;
          finaleDrag.rotY = Math.max(-1.1, Math.min(1.1, finaleDrag.rotY + finaleDrag.velY));
          finaleDrag.velX *= 0.94;
          finaleDrag.velY *= 0.94;
        }
      }

      if (!pointerDrag.active) {
        canvas.style.cursor = canDrag ? 'grab' : 'default';
      }

      const activeDrag = inFinale ? finaleDrag : globeDrag;

      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(lineProg);
      gl.bindVertexArray(lineVao);
      gl.uniform1f(lUniforms.time, elapsed);
      gl.uniform1f(lUniforms.scroll, smoothScroll);
      gl.uniform2f(lUniforms.mouse, mouseSmooth.x, mouseSmooth.y);
      gl.uniform2f(lUniforms.drag, activeDrag.rotX, activeDrag.rotY);
      gl.uniform2f(lUniforms.target, visitorAngles.yaw, visitorAngles.pitch);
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
      gl.uniform2f(pUniforms.drag, activeDrag.rotX, activeDrag.rotY);
      gl.uniform2f(pUniforms.target, visitorAngles.yaw, visitorAngles.pitch);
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
