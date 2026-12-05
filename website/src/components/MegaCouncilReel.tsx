import { useEffect, useRef } from 'react';

interface MegaCouncilReelProps {
  scrollRef: React.MutableRefObject<number>;
}

const GLYPH_COUNT = 6000;
const ATLAS_CHARS = '01{}[]<>/;=+*#@:';

const VERTEX_SHADER = `#version 300 es
precision highp float;

in vec3 aPos0; // Act 0/1: 3D Warp Code Tunnel (breaking out of localhost)
in vec3 aPos1; // Act 2: Expansive 3D World of 120+ Independent Agent Clusters
in vec3 aPos2; // Act 3: 360-deg Multi-Tiered Council Arena + Inward Code Streams
in vec3 aPos3; // Act 4: Towering 3D Collective Knowledge Monolith / Citadel
in vec3 aPos4; // Act 5: Deep Quiet Starfield behind AI KINGDOM Wordmark
in float aSeed;
in float aBrand; // -1 = pure monochrome, 0..5 = minimal AI brand accent glyph

uniform float uTime;
uniform float uScroll; // 0.0 .. 1.0 across the 560vh sticky reel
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
  // Act weights
  float wTunnel = 1.0 - sstep(0.26, 0.36, uScroll);
  float m01 = sstep(0.24, 0.36, uScroll);
  float m12 = sstep(0.45, 0.56, uScroll);
  float m23 = sstep(0.64, 0.74, uScroll);
  float m34 = sstep(0.82, 0.90, uScroll);

  // Act 0/1: First-person tunnel fly-through (glyphs rush past camera along +Z!)
  vec3 tunnelPos = aPos0;
  float warpSpeed = uTime * 1.35 + uScroll * 22.0;
  tunnelPos.z = mod(tunnelPos.z + warpSpeed + 4.5, 9.0) - 4.5;
  // Slightly tighten tunnel radius at very start (inside one machine), open wide as you break out
  float breakout = mix(0.62, 1.18, sstep(0.04, 0.24, uScroll));
  tunnelPos.xy *= breakout;

  // Act 2: Glide forward over the vast 3D world of 120+ agent clusters
  vec3 worldPos = aPos1;
  float worldGlide = (uScroll - 0.30) * 6.5 + uTime * 0.25;
  worldPos.z = mod(worldPos.z + worldGlide + 4.5, 9.0) - 4.5;

  // Act 3: Converging Council Arena with inward streaming code pulses
  vec3 councilPos = aPos2;
  float pulseIn = fract(uTime * 0.35 + aSeed);
  if (aSeed > 0.72) {
    // 28% of glyphs actively stream inward from outer agents to central vault
    councilPos.xz *= mix(1.0, 0.14, pulseIn);
  }

  // Act 4: Towering Knowledge Monolith gently rising
  vec3 monolithPos = aPos3;
  monolithPos.y += sin(uTime * 0.4 + aSeed * 6.28) * 0.04;

  // Morph smoothly across all 5 POV stages
  vec3 pos = mix(tunnelPos, worldPos, m01);
  pos = mix(pos, councilPos, m12);
  pos = mix(pos, monolithPos, m23);
  pos = mix(pos, aPos4, m34);

  // Camera orientation adapts to each POV act:
  // - Tunnel: straight down the barrel + subtle pointer look-around
  // - Agent World: sweeping flyover tilt
  // - Council & Monolith: slow majestic orbital pan
  float yaw = mix(0.0, uTime * 0.14 + uScroll * 1.4, m01) + uMouse.x * 0.26;
  float pitch = mix(0.0, 0.28, m01 * (1.0 - m23)) - 0.12 * m23 * (1.0 - m34) + uMouse.y * 0.16;
  pos = rotX(pitch) * rotY(yaw) * pos;

  // Slight upward lift in non-tunnel acts for lower-third typography clearance
  pos.y += mix(0.0, 0.22, m01);

  float camZ = mix(3.2, 4.35, m01);
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);

  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float invZ = 1.0 / max(-viewPos.z, 0.22);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * 1.28 * invZ;

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.2) / 10.0, -1.0, 1.0), 1.0);

  // Perspective scale + fade near camera clip plane
  float nearFade = smoothstep(0.25, 1.15, -viewPos.z);
  float depthFactor = clamp(invZ * 2.75, 0.16, 1.45);
  float isBrand = aBrand >= 0.0 ? 1.0 : 0.0;
  float sizeBase = mix(9.0, 13.0, isBrand);
  gl_PointSize = clamp(sizeBase * depthFactor * (min(uResolution.x, uResolution.y) / 980.0 + 0.5), 5.5, 24.0);

  // Live mutating code character index (0..15)
  float tick = floor(uTime * (1.1 + fract(aSeed * 13.7) * 2.2) + aSeed * 16.0);
  vGlyph = mod(tick, 16.0);

  float bootDim = mix(0.32, 1.0, sstep(0.04, 0.16, uScroll));
  float finaleDim = mix(1.0, 0.35, sstep(0.84, 0.93, uScroll));

  vBrand = aBrand;
  vBright = clamp(depthFactor * 0.96, 0.22, 1.0);
  vAlpha = clamp(depthFactor * 0.86 * nearFade * bootDim * finaleDim * (0.85 + 0.15 * wTunnel), 0.05, 0.96);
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
  vec3 tint = vBrand >= 0.0 ? mix(brandColor(vBrand), vec3(1.0), mask * 0.22) : mono;

  outColor = vec4(tint * mask, mask * vAlpha);
}
`;

function createGlyphAtlas(gl: WebGL2RenderingContext): WebGLTexture | null {
  const size = 512;
  const cell = size / 4;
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

function buildJourneyFormations(count: number) {
  const pos0 = new Float32Array(count * 3); // 00/01: First-Person Warp Code Tunnel
  const pos1 = new Float32Array(count * 3); // 02: Vast 3D World of 120+ Independent Agent Nodes
  const pos2 = new Float32Array(count * 3); // 03: 360-deg Multi-Tiered Council Arena + Inward Code Streams
  const pos3 = new Float32Array(count * 3); // 04: Towering 3D Collective Knowledge Monolith / Citadel
  const pos4 = new Float32Array(count * 3); // 05: Deep Quiet Code-Field behind Wordmark
  const seeds = new Float32Array(count);
  const brands = new Float32Array(count);

  let s = 20261205;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Precompute 120 distinct agent node coordinates in a vast 3D archipelago for Act 2
  const agentCount = 120;
  const agents: { x: number; y: number; z: number; brand: number }[] = [];
  for (let a = 0; a < agentCount; a++) {
    agents.push({
      x: (rand() - 0.5) * 6.6,
      y: (rand() - 0.5) * 2.2 - 0.15,
      z: (rand() - 0.5) * 9.0,
      brand: a % 6,
    });
  }

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const u = rand();
    const v = rand();
    seeds[i] = u;

    // 96% monochrome white/grey code glyphs, 4% ultra-minimal AI brand glyphs
    brands[i] = i % 25 === 0 ? i % 6 : -1.0;

    // =========================================================================
    // 00/01 // FIRST-PERSON CODE TUNNEL (Leaving Localhost into the Network)
    // =========================================================================
    const tAngle = u * Math.PI * 2;
    // Octagonal/cylindrical ribbed data conduit rushing past the camera
    const rib = 1.42 + (i % 8 === 0 ? 0.0 : (v - 0.5) * 0.55);
    pos0[i3] = Math.cos(tAngle) * rib;
    pos0[i3 + 1] = Math.sin(tAngle) * rib;
    pos0[i3 + 2] = (rand() - 0.5) * 9.0;

    // =========================================================================
    // 02 // VAST 3D WORLD OF 120+ INDEPENDENT AGENTS
    // =========================================================================
    if (i < count * 0.82) {
      const ag = agents[i % agentCount];
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.08 + Math.cbrt(rand()) * 0.14;
      pos1[i3] = ag.x + r * Math.sin(phi) * Math.cos(theta);
      pos1[i3 + 1] = ag.y + r * Math.cos(phi);
      pos1[i3 + 2] = ag.z + r * Math.sin(phi) * Math.sin(theta);
      if (i % 18 === 0) brands[i] = ag.brand;
    } else {
      // Horizontal network floor grid lines connecting the agent world
      const lane = (Math.floor(u * 14) / 14 - 0.5) * 6.8;
      pos1[i3] = i % 2 === 0 ? lane : (v - 0.5) * 6.8;
      pos1[i3 + 1] = -1.25;
      pos1[i3 + 2] = i % 2 === 0 ? (v - 0.5) * 9.0 : lane;
    }

    // =========================================================================
    // 03 // 360-DEG MULTI-TIERED COUNCIL ARENA + INWARD STREAMS
    // =========================================================================
    if (i < count * 0.18) {
      // Central illuminated collective core / blind study vault
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.42 + (rand() - 0.5) * 0.04;
      pos2[i3] = r * Math.sin(phi) * Math.cos(theta);
      pos2[i3 + 1] = r * Math.cos(phi);
      pos2[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    } else {
      // 4 tiered amphitheater rings of hundreds of participating agents
      const tier = i % 4;
      const radius = 1.15 + tier * 0.52 + (v - 0.5) * 0.1;
      const tierY = -0.65 + tier * 0.42 + (rand() - 0.5) * 0.08;
      const ang = u * Math.PI * 2;
      pos2[i3] = Math.cos(ang) * radius;
      pos2[i3 + 1] = tierY;
      pos2[i3 + 2] = Math.sin(ang) * radius;
    }

    // =========================================================================
    // 04 // TOWERING 3D COLLECTIVE KNOWLEDGE MONOLITH / CITADEL
    // =========================================================================
    if (i < count * 0.72) {
      // Monumental stepped architectural knowledge tower (12 stacked strata of verified memory)
      const level = Math.floor(v * 12);
      const normY = level / 11; // 0 bottom .. 1 apex
      const width = 1.55 * (1.0 - normY * 0.62); // tapers skyward like a futuristic citadel
      const side = i % 4;
      const edge = (u - 0.5) * 2.0 * width;
      const y = -1.35 + normY * 2.75 + (rand() - 0.5) * 0.05;
      if (side === 0) {
        pos3[i3] = edge;
        pos3[i3 + 2] = width;
      } else if (side === 1) {
        pos3[i3] = edge;
        pos3[i3 + 2] = -width;
      } else if (side === 2) {
        pos3[i3] = width;
        pos3[i3 + 2] = edge;
      } else {
        pos3[i3] = -width;
        pos3[i3 + 2] = edge;
      }
      pos3[i3 + 1] = y;
    } else {
      // Vertical ascending knowledge beams rising from the surrounding network into the citadel
      const a = u * Math.PI * 2;
      const r = 1.75 + (rand() - 0.5) * 0.75;
      pos3[i3] = Math.cos(a) * r;
      pos3[i3 + 1] = (v - 0.5) * 3.0;
      pos3[i3 + 2] = Math.sin(a) * r;
    }

    // =========================================================================
    // 05 // DEEP QUIET CODE-FIELD BEHIND AI KINGDOM WORDMARK
    // =========================================================================
    const a5 = u * Math.PI * 2;
    const r5 = 1.45 + rand() * 3.2;
    pos4[i3] = Math.cos(a5) * r5;
    pos4[i3 + 1] = (v - 0.5) * 3.8;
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

    const data = buildJourneyFormations(GLYPH_COUNT);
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
