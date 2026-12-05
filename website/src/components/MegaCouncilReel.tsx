import { useEffect, useRef } from 'react';

interface MegaCouncilReelProps {
  scrollRef: React.MutableRefObject<number>;
}

const GLYPH_COUNT = 6400;
const LINE_SEGMENTS = 260; // Subtle whisper-thin 3D depth threads behind code glyphs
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

vec3 computeWorldPos(vec3 aPos0, vec3 aPos1, vec3 aPos2, vec3 aPos3, vec3 aPos4, float aSeed, float uTime, float uScroll, vec2 uMouse, out float m01) {
  m01 = sstep(0.24, 0.36, uScroll);
  float m12 = sstep(0.45, 0.56, uScroll);
  float m23 = sstep(0.64, 0.74, uScroll);
  float m34 = sstep(0.82, 0.90, uScroll);

  // Act 0/1: First-person tunnel fly-through along +Z
  vec3 tunnelPos = aPos0;
  float warpSpeed = uTime * 1.4 + uScroll * 22.0;
  tunnelPos.z = mod(tunnelPos.z + warpSpeed + 4.5, 9.0) - 4.5;
  float breakout = mix(0.62, 1.18, sstep(0.04, 0.24, uScroll));
  tunnelPos.xy *= breakout;

  // Act 2: Glide forward over the vast 3D world of 120+ agent clusters
  vec3 worldPos = aPos1;
  float worldGlide = (uScroll - 0.30) * 6.5 + uTime * 0.24;
  worldPos.z = mod(worldPos.z + worldGlide + 4.5, 9.0) - 4.5;

  // Act 3: Converging Council Arena with inward streaming code pulses
  vec3 councilPos = aPos2;
  float pulseIn = fract(uTime * 0.36 + aSeed);
  if (aSeed > 0.72) {
    councilPos.xz *= mix(1.0, 0.14, pulseIn);
  }

  // Act 4: Towering Knowledge Monolith gently breathing
  vec3 monolithPos = aPos3;
  monolithPos.y += sin(uTime * 0.45 + aSeed * 6.2831) * 0.035;

  vec3 pos = mix(tunnelPos, worldPos, m01);
  pos = mix(pos, councilPos, m12);
  pos = mix(pos, monolithPos, m23);
  pos = mix(pos, aPos4, m34);

  float yaw = mix(0.0, uTime * 0.13 + uScroll * 1.4, m01) + uMouse.x * 0.24;
  float pitch = mix(0.0, 0.28, m01 * (1.0 - m23)) - 0.12 * m23 * (1.0 - m34) + uMouse.y * 0.14;
  pos = rotX(pitch) * rotY(yaw) * pos;
  pos.y += mix(0.0, 0.22, m01);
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
in float aBrand;

uniform float uTime;
uniform float uScroll;
uniform vec2 uMouse;
uniform vec2 uResolution;

out float vBrand;
out float vAlpha;
out float vBright;
out float vGlyph;

${SHARED_TRANSFORM}

void main() {
  float m01;
  vec3 pos = computeWorldPos(aPos0, aPos1, aPos2, aPos3, aPos4, aSeed, uTime, uScroll, uMouse, m01);

  float camZ = mix(3.2, 4.35, m01);
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float invZ = 1.0 / max(-viewPos.z, 0.22);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.28 * invZ;

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.2) / 10.0, -1.0, 1.0), 1.0);

  float nearFade = smoothstep(0.25, 1.15, -viewPos.z);
  float depthFactor = clamp(invZ * 2.8, 0.18, 1.45);
  float isBrand = aBrand >= 0.0 ? 1.0 : 0.0;
  float sizeBase = mix(9.5, 13.5, isBrand);
  gl_PointSize = clamp(sizeBase * depthFactor * (min(uResolution.x, uResolution.y) / 960.0 + 0.52), 6.0, 24.0);

  float tick = floor(uTime * (1.0 + fract(aSeed * 13.7) * 2.0) + aSeed * 16.0);
  vGlyph = mod(tick, 16.0);

  float bootDim = mix(0.32, 1.0, sstep(0.04, 0.16, uScroll));
  float finaleDim = mix(1.0, 0.34, sstep(0.84, 0.93, uScroll));

  vBrand = aBrand;
  vBright = clamp(depthFactor * 0.98, 0.24, 1.0);
  vAlpha = clamp(depthFactor * 0.88 * nearFade * bootDim * finaleDim, 0.05, 0.96);
}
`;

const POINT_FS = `#version 300 es
precision highp float;

uniform sampler2D uAtlas;

in float vBrand;
in float vAlpha;
in float vBright;
in float vGlyph;

out vec4 outColor;

vec3 brandColor(float id) {
  if (id < 0.5) return vec3(0.85, 0.47, 0.34);
  if (id < 1.5) return vec3(0.06, 0.64, 0.50);
  if (id < 2.5) return vec3(0.26, 0.52, 0.96);
  if (id < 3.5) return vec3(0.02, 0.41, 0.88);
  if (id < 4.5) return vec3(0.98, 0.45, 0.09);
  return vec3(0.55, 0.36, 0.96);
}

void main() {
  float idx = floor(vGlyph + 0.5);
  float col = mod(idx, 4.0);
  float row = floor(idx / 4.0);
  vec2 atlasUv = (vec2(col, row) + gl_PointCoord) / 4.0;

  vec2 tex = texture(uAtlas, atlasUv).rg;
  float core = tex.r;
  float glow = tex.g * 0.38;
  float mask = max(core, glow);
  if (mask < 0.04) discard;

  vec3 mono = vec3(vBright);
  vec3 tint = vBrand >= 0.0 ? mix(brandColor(vBrand), vec3(1.0), core * 0.28) : mono;
  outColor = vec4(tint * (core + glow * 0.7), mask * vAlpha);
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
uniform vec2 uResolution;

out float vLineAlpha;

${SHARED_TRANSFORM}

void main() {
  float m01;
  vec3 pos = computeWorldPos(aPos0, aPos1, aPos2, aPos3, aPos4, 0.0, uTime, uScroll, uMouse, m01);

  float camZ = mix(3.2, 4.35, m01);
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float invZ = 1.0 / max(-viewPos.z, 0.25);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.28 * invZ;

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

function createGlyphAtlas(gl: WebGL2RenderingContext): WebGLTexture | null {
  const size = 1024;
  const cell = size / 4;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 162px "JetBrains Mono", "Cascadia Code", "Consolas", monospace';

  // Green channel = soft OLED phosphor halo, Red channel = razor-sharp glyph core
  for (let i = 0; i < 16; i++) {
    const c = i % 4;
    const r = Math.floor(i / 4);
    const x = c * cell + cell * 0.5;
    const y = r * cell + cell * 0.52;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 255, 0, 0.9)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = 'rgb(0, 220, 0)';
    ctx.fillText(ATLAS_CHARS[i], x, y);
    ctx.restore();

    ctx.fillStyle = 'rgb(255, 255, 0)';
    ctx.fillText(ATLAS_CHARS[i], x, y);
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

  let s = 20261205;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const agentCount = 120;
  const agents: { x: number; y: number; z: number; brand: number }[] = [];
  for (let a = 0; a < agentCount; a++) {
    agents.push({
      x: (rand() - 0.5) * 6.4,
      y: (rand() - 0.5) * 2.1 - 0.12,
      z: (rand() - 0.5) * 9.0,
      brand: a % 6,
    });
  }

  for (let i = 0; i < pointCount; i++) {
    const i3 = i * 3;
    const u = rand();
    const v = rand();
    seeds[i] = u;
    brands[i] = i % 25 === 0 ? i % 6 : -1.0;

    // 00/01: Warp Code Tunnel
    const tAngle = u * Math.PI * 2;
    const rib = 1.44 + (i % 8 === 0 ? 0.0 : (v - 0.5) * 0.52);
    pos0[i3] = Math.cos(tAngle) * rib;
    pos0[i3 + 1] = Math.sin(tAngle) * rib;
    pos0[i3 + 2] = (rand() - 0.5) * 9.0;

    // 02: Vast 3D World of 120+ Agents
    if (i < pointCount * 0.84) {
      const ag = agents[i % agentCount];
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.07 + Math.cbrt(rand()) * 0.14;
      pos1[i3] = ag.x + r * Math.sin(phi) * Math.cos(theta);
      pos1[i3 + 1] = ag.y + r * Math.cos(phi);
      pos1[i3 + 2] = ag.z + r * Math.sin(phi) * Math.sin(theta);
      if (i % 16 === 0) brands[i] = ag.brand;
    } else {
      const lane = (Math.floor(u * 14) / 14 - 0.5) * 6.8;
      pos1[i3] = i % 2 === 0 ? lane : (v - 0.5) * 6.8;
      pos1[i3 + 1] = -1.25;
      pos1[i3 + 2] = i % 2 === 0 ? (v - 0.5) * 9.0 : lane;
    }

    // 03: 360-deg Multi-Tiered Council Arena
    if (i < pointCount * 0.18) {
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.42 + (rand() - 0.5) * 0.04;
      pos2[i3] = r * Math.sin(phi) * Math.cos(theta);
      pos2[i3 + 1] = r * Math.cos(phi);
      pos2[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    } else {
      const tier = i % 4;
      const radius = 1.15 + tier * 0.52 + (v - 0.5) * 0.09;
      const tierY = -0.65 + tier * 0.42 + (rand() - 0.5) * 0.07;
      const ang = u * Math.PI * 2;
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

  // --- Synchronized 3D Architectural Filament Lines (GL_LINES) ---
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

    // 00/01: Octagonal tunnel depth rings & longitudinal rails
    const ring = i % 16;
    const zRing = (ring / 16 - 0.5) * 9.0;
    const a0 = ((i % 8) / 8) * Math.PI * 2;
    const a1 = (((i + 1) % 8) / 8) * Math.PI * 2;
    const rT = 1.44;
    setSeg(l0, i, Math.cos(a0) * rT, Math.sin(a0) * rT, zRing, Math.cos(a1) * rT, Math.sin(a1) * rT, zRing);

    // 02: Neural links connecting nearby agents in the 120-agent world
    const aIdx = i % agentCount;
    const bIdx = (aIdx + 1 + (i % 5)) % agentCount;
    const A = agents[aIdx];
    const B = agents[bIdx];
    setSeg(l1, i, A.x, A.y, A.z, B.x, B.y, B.z);

    // 03: Radial deliberation beams from 4-tier amphitheater straight to central core
    const tier = i % 4;
    const rad = 1.15 + tier * 0.52;
    const ty = -0.65 + tier * 0.42;
    const ang = (i / lineSegs) * Math.PI * 2 * 6.0;
    setSeg(l2, i, Math.cos(ang) * rad, ty, Math.sin(ang) * rad, 0, 0, 0);

    // 04: Architectural wireframe edges of the 12-stratum Knowledge Monolith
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
    setSeg(l4, i, Math.cos(fa) * fr, Math.sin(fa) * fr, -0.5, Math.cos(fa) * (fr + 0.35), Math.sin(fa) * (fr + 0.35), -0.5);
  }

  return {
    points: { pos0, pos1, pos2, pos3, pos4, seeds, brands },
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

    const atlasTex = createGlyphAtlas(gl);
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
      res: gl.getUniformLocation(pointProg, 'uResolution'),
      atlas: gl.getUniformLocation(pointProg, 'uAtlas'),
    };
    const lUniforms = {
      time: gl.getUniformLocation(lineProg, 'uTime'),
      scroll: gl.getUniformLocation(lineProg, 'uScroll'),
      mouse: gl.getUniformLocation(lineProg, 'uMouse'),
      res: gl.getUniformLocation(lineProg, 'uResolution'),
    };

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouseTarget = { x: 0, y: 0 };
    const mouseSmooth = { x: 0, y: 0 };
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

    const onPointer = (e: PointerEvent) => {
      mouseTarget.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseTarget.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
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

      gl.clear(gl.COLOR_BUFFER_BIT);

      // Pass 1: 1px 3D Architectural Filaments
      gl.useProgram(lineProg);
      gl.bindVertexArray(lineVao);
      gl.uniform1f(lUniforms.time, elapsed);
      gl.uniform1f(lUniforms.scroll, smoothScroll);
      gl.uniform2f(lUniforms.mouse, mouseSmooth.x, mouseSmooth.y);
      gl.uniform2f(lUniforms.res, canvas.width, canvas.height);
      gl.drawArrays(gl.LINES, 0, lines.vertexCount);

      // Pass 2: 6,400 Crisp OLED Monospace Code Glyphs
      gl.useProgram(pointProg);
      gl.bindVertexArray(pointVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(pUniforms.atlas, 0);
      gl.uniform1f(pUniforms.time, elapsed);
      gl.uniform1f(pUniforms.scroll, smoothScroll);
      gl.uniform2f(pUniforms.mouse, mouseSmooth.x, mouseSmooth.y);
      gl.uniform2f(pUniforms.res, canvas.width, canvas.height);
      gl.drawArrays(gl.POINTS, 0, GLYPH_COUNT);

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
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
