import { useEffect, useRef } from 'react';

interface MegaCouncilReelProps {
  scrollRef: React.MutableRefObject<number>;
}

const GLYPH_COUNT = 5400;
const ATLAS_CHARS = '01{}[]<>/;=+*#@:';

const VERTEX_SHADER = `#version 300 es
precision highp float;

in vec3 aPos0; // Act 1: Wide Horizon Nebula
in vec3 aPos1; // Act 2: 7 Orbiting 3D Council Spheres (1 Core + 6 AI Families)
in vec3 aPos2; // Act 3: Symmetrical Divergence Wings + Central Blind Vault
in vec3 aPos3; // Act 4: 3D Isometric Study Card -> 4 Data Curtains -> Server Rack
in vec3 aPos4; // Act 5: Deep Quiet Code-Field behind Anamorphic Wordmark
in float aSeed;
in float aBrand; // -1 = pure monochrome, 0..5 = minimal AI brand accent glyph

uniform float uTime;
uniform float uScroll; // 0.0 .. 1.0 across the sticky cinema track
uniform vec2 uMouse;
uniform vec2 uResolution;

out float vBrand;
out float vAlpha;
out float vBright;
out float vGlyph;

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

void main() {
  float m01 = sstep(0.24, 0.36, uScroll);
  float m12 = sstep(0.44, 0.56, uScroll);
  float m23 = sstep(0.62, 0.74, uScroll);
  float m34 = sstep(0.82, 0.91, uScroll);

  vec3 pos = mix(aPos0, aPos1, m01);
  pos = mix(pos, aPos2, m12);
  pos = mix(pos, aPos3, m23);
  pos = mix(pos, aPos4, m34);

  float wireframeLock = sstep(0.66, 0.74, uScroll) * (1.0 - sstep(0.81, 0.88, uScroll));
  float driftAmp = mix(0.032, 0.006, wireframeLock);
  float ph = aSeed * 6.283185 + uTime * (0.45 + fract(aSeed * 17.3) * 0.4);
  pos += vec3(sin(ph + pos.y * 1.4), cos(ph * 0.8 + pos.x * 1.2), sin(ph * 0.65 + pos.z)) * driftAmp;

  float spinY = mix(uTime * 0.14 + uScroll * 2.4, 0.12 * sin(uTime * 0.35), wireframeLock) + uMouse.x * 0.24;
  float spinX = mix(0.18 + uMouse.y * 0.16, 0.16 + uMouse.y * 0.08, wireframeLock);
  pos = rotX(spinX) * rotY(spinY) * pos;

  // Lift formation into upper 58% of viewport so lower-third typography stays crisp
  pos.y += 0.28;

  float bootReveal = mix(0.26, 1.0, sstep(0.06, 0.18, uScroll));
  float finaleDim = mix(1.0, 0.36, sstep(0.84, 0.93, uScroll));

  float camZ = 4.55;
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float invZ = 1.0 / max(-viewPos.z, 0.3);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.22 * invZ;

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.5) / 10.0, -1.0, 1.0), 1.0);

  float depthFactor = clamp(invZ * 2.85, 0.22, 1.35);
  float isBrand = aBrand >= 0.0 ? 1.0 : 0.0;
  float sizeBase = mix(9.5, 13.5, isBrand);
  gl_PointSize = clamp(sizeBase * depthFactor * (min(uResolution.x, uResolution.y) / 1000.0 + 0.52), 6.0, 22.0);

  // Live mutating code character index (0..15)
  float tick = floor(uTime * (0.8 + fract(aSeed * 11.3) * 1.8) + aSeed * 16.0);
  vGlyph = mod(tick, 16.0);

  vBrand = aBrand;
  vBright = clamp(depthFactor * 0.95, 0.26, 1.0);
  vAlpha = clamp(depthFactor * 0.85 * bootReveal * finaleDim, 0.08, 0.96);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D uAtlas;

in float vBrand;
in float vAlpha;
in float vBright;
in float vGlyph;

out vec4 outColor;

vec3 brandColor(float id) {
  if (id < 0.5) return vec3(0.85, 0.47, 0.34); // Claude terracotta
  if (id < 1.5) return vec3(0.06, 0.64, 0.50); // OpenAI emerald
  if (id < 2.5) return vec3(0.26, 0.52, 0.96); // Gemini blue
  if (id < 3.5) return vec3(0.02, 0.41, 0.88); // Llama cobalt
  if (id < 4.5) return vec3(0.98, 0.45, 0.09); // Mistral amber
  return vec3(0.55, 0.36, 0.96);               // DeepSeek violet
}

void main() {
  float idx = floor(vGlyph + 0.5);
  float col = mod(idx, 4.0);
  float row = floor(idx / 4.0);
  vec2 atlasUv = (vec2(col, row) + gl_PointCoord) / 4.0;

  float mask = texture(uAtlas, atlasUv).r;
  if (mask < 0.08) discard;

  vec3 mono = vec3(vBright);
  vec3 tint = vBrand >= 0.0 ? mix(brandColor(vBrand), vec3(1.0), mask * 0.25) : mono;

  outColor = vec4(tint * mask, mask * vAlpha);
}
`;

function createGlyphAtlas(gl: WebGL2RenderingContext): WebGLTexture | null {
  const size = 512;
  const cell = size / 4; // 4x4 grid = 16 crisp monospace glyphs
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 84px "JetBrains Mono", "Cascadia Code", "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < 16; i++) {
    const c = i % 4;
    const r = Math.floor(i / 4);
    ctx.fillText(ATLAS_CHARS[i], c * cell + cell * 0.5, r * cell + cell * 0.52);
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

function buildReelFormations(count: number) {
  const pos0 = new Float32Array(count * 3);
  const pos1 = new Float32Array(count * 3);
  const pos2 = new Float32Array(count * 3);
  const pos3 = new Float32Array(count * 3);
  const pos4 = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const brands = new Float32Array(count);

  let s = 20261205;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const orbitAngles = [0, 1, 2, 3, 4, 5].map((k) => (k / 6) * Math.PI * 2);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const u = rand();
    const v = rand();
    seeds[i] = u;

    brands[i] = i % 27 === 0 ? i % 6 : -1.0;

    // --- ACT 1: Wide Horizontal Code Nebula + Crisp Horizon Line ---
    if (i < count * 0.14) {
      pos0[i3] = (u - 0.5) * 4.8;
      pos0[i3 + 1] = (v - 0.5) * 0.03;
      pos0[i3 + 2] = (rand() - 0.5) * 0.15;
    } else {
      const spreadX = (u - 0.5) * 4.4;
      const bell = Math.exp(-spreadX * spreadX * 0.28);
      pos0[i3] = spreadX;
      pos0[i3 + 1] = (v - 0.5) * 1.45 * bell + (rand() - 0.5) * 0.25;
      pos0[i3 + 2] = (rand() - 0.5) * 1.4 * bell;
    }

    // --- ACT 2: 7-Sphere Multi-Agent Orbital Code Ring ---
    if (i < count * 0.26) {
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.62 + (rand() - 0.5) * 0.05;
      pos1[i3] = r * Math.sin(phi) * Math.cos(theta);
      pos1[i3 + 1] = r * Math.cos(phi);
      pos1[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    } else if (i < count * 0.84) {
      const k = i % 6;
      const ang = orbitAngles[k];
      const cx = Math.cos(ang) * 1.72;
      const cz = Math.sin(ang) * 1.72;
      const cy = Math.sin(ang * 2.0) * 0.18;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.34 + (rand() - 0.5) * 0.03;
      pos1[i3] = cx + r * Math.sin(phi) * Math.cos(theta);
      pos1[i3 + 1] = cy + r * Math.cos(phi);
      pos1[i3 + 2] = cz + r * Math.sin(phi) * Math.sin(theta);
      if (i % 19 === 0) brands[i] = k;
    } else {
      const a = u * Math.PI * 2;
      const r = 1.72 + (v - 0.5) * 0.06;
      pos1[i3] = Math.cos(a) * r;
      pos1[i3 + 1] = Math.sin(a * 2.0) * 0.18;
      pos1[i3 + 2] = Math.sin(a) * r;
    }

    // --- ACT 3: Symmetrical Divergence Code Wings Flanking Sealed Central Vault ---
    if (i < count * 0.22) {
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = Math.cbrt(rand()) * 0.44;
      pos2[i3] = r * Math.sin(phi) * Math.cos(theta);
      pos2[i3 + 1] = r * Math.cos(phi);
      pos2[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    } else {
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 0.65 + u * 1.85;
      const fanY = (v - 0.5) * (0.35 + dist * 0.58);
      const waveZ = Math.sin(dist * 2.4) * 0.35 + (rand() - 0.5) * 0.35;
      pos2[i3] = side * dist;
      pos2[i3 + 1] = fanY;
      pos2[i3 + 2] = waveZ;
    }

    // --- ACT 4: 3D Isometric Study Card -> 4 Vertical Code Curtains -> Server Rack ---
    if (i < count * 0.34) {
      const px = -1.78 + (u - 0.5) * 1.05;
      const rowBand = Math.floor(v * 14) / 14;
      const py = (rowBand - 0.5) * 1.45 + (rand() - 0.5) * 0.025;
      const pz = (u - 0.5) * 0.35;
      pos3[i3] = px;
      pos3[i3 + 1] = py;
      pos3[i3 + 2] = pz;
    } else if (i < count * 0.62) {
      const slice = i % 4;
      const sx = -0.68 + slice * 0.44 + (rand() - 0.5) * 0.03;
      const sy = (u - 0.5) * 1.55;
      const sz = (v - 0.5) * 0.72;
      pos3[i3] = sx;
      pos3[i3 + 1] = sy;
      pos3[i3 + 2] = sz;
    } else {
      const face = i % 3;
      const rx = 1.65;
      if (face === 0) {
        const blade = Math.floor(v * 10) / 10;
        pos3[i3] = rx + (u - 0.5) * 0.85;
        pos3[i3 + 1] = (blade - 0.5) * 1.65;
        pos3[i3 + 2] = 0.42;
      } else if (face === 1) {
        pos3[i3] = rx + 0.425;
        pos3[i3 + 1] = (u - 0.5) * 1.65;
        pos3[i3 + 2] = (v - 0.5) * 0.84;
      } else {
        const pillar = i % 4;
        pos3[i3] = rx + (pillar % 2 === 0 ? -0.425 : 0.425);
        pos3[i3 + 1] = (u - 0.5) * 1.65;
        pos3[i3 + 2] = pillar < 2 ? -0.42 : 0.42;
      }
    }

    // --- ACT 5: Quiet Code Starfield behind Anamorphic Wordmark ---
    const a5 = u * Math.PI * 2;
    const r5 = 1.15 + rand() * 3.2;
    pos4[i3] = Math.cos(a5) * r5;
    pos4[i3 + 1] = (v - 0.5) * 3.6;
    pos4[i3 + 2] = (rand() - 0.5) * 2.8;
  }

  return { pos0, pos1, pos2, pos3, pos4, seeds, brands };
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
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

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    const atlasTex = createGlyphAtlas(gl);
    if (!atlasTex) return;

    const data = buildReelFormations(GLYPH_COUNT);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const bindAttr = (name: string, arr: Float32Array, size: number) => {
      const loc = gl.getAttribLocation(program, name);
      if (loc === -1) return null;
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return buf;
    };

    const buffers = [
      bindAttr('aPos0', data.pos0, 3),
      bindAttr('aPos1', data.pos1, 3),
      bindAttr('aPos2', data.pos2, 3),
      bindAttr('aPos3', data.pos3, 3),
      bindAttr('aPos4', data.pos4, 3),
      bindAttr('aSeed', data.seeds, 1),
      bindAttr('aBrand', data.brands, 1),
    ];

    const uTime = gl.getUniformLocation(program, 'uTime');
    const uScroll = gl.getUniformLocation(program, 'uScroll');
    const uMouse = gl.getUniformLocation(program, 'uMouse');
    const uResolution = gl.getUniformLocation(program, 'uResolution');
    const uAtlas = gl.getUniformLocation(program, 'uAtlas');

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
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(uAtlas, 0);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uScroll, smoothScroll);
      gl.uniform2f(uMouse, mouseSmooth.x, mouseSmooth.y);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.drawArrays(gl.POINTS, 0, GLYPH_COUNT);

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      for (const b of buffers) {
        if (b) gl.deleteBuffer(b);
      }
      gl.deleteTexture(atlasTex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [scrollRef]);

  return <canvas ref={canvasRef} className="reel-canvas" aria-hidden="true" />;
}
