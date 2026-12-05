import { useEffect, useRef } from 'react';

interface KingdomCosmosProps {
  scrollProgressRef: React.MutableRefObject<number>;
}

const PARTICLE_COUNT = 7500;

const VERTEX_SHADER = `#version 300 es
precision highp float;

in vec3 aPos0; // Act 1: Sovereign Geodesic Sphere + Equatorial Ring
in vec3 aPos1; // Act 2: 5 Isolated Silo Clusters
in vec3 aPos2; // Act 3: Concentric Council Amphitheater Torus
in vec3 aPos3; // Act 4: Ascending Evolution Double-Helix Lattice
in vec3 aPos4; // Act 5: Immersive Portal Starfield
in float aSeed;
in float aGroup; // 0 = alabaster, 1 = teal signal, 2 = tungsten gold

uniform float uTime;
uniform float uScroll; // 0.0 .. 1.0
uniform vec2 uMouse;   // -1 .. 1
uniform vec2 uResolution;

out float vGroup;
out float vAlpha;
out float vDepth;

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

float smoothMix(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

void main() {
  // 5-Act continuous scroll-scrubbed morphing
  float m01 = smoothMix(0.06, 0.28, uScroll);
  float m12 = smoothMix(0.30, 0.52, uScroll);
  float m23 = smoothMix(0.55, 0.76, uScroll);
  float m34 = smoothMix(0.78, 0.96, uScroll);

  vec3 pos = mix(aPos0, aPos1, m01);
  pos = mix(pos, aPos2, m12);
  pos = mix(pos, aPos3, m23);
  pos = mix(pos, aPos4, m34);

  // Living organic harmonic drift (breathing intelligence)
  float phase = aSeed * 6.283185 + uTime * (0.45 + fract(aSeed * 13.7) * 0.4);
  vec3 drift = vec3(
    sin(phase + pos.y * 1.6),
    cos(phase * 0.85 + pos.x * 1.4),
    sin(phase * 0.7 + pos.z * 1.5)
  ) * (0.045 + 0.025 * sin(uTime * 0.35 + aSeed * 19.0));
  pos += drift;

  // Global sculptural rotation + scroll torque + cursor parallax
  float spinY = uTime * 0.11 + uScroll * 2.8 + uMouse.x * 0.38;
  float spinX = 0.22 + sin(uTime * 0.14) * 0.08 + uMouse.y * 0.24 - uScroll * 0.35;
  pos = rotX(spinX) * rotY(spinY) * pos;

  // Subtle camera offset so composition shifts cinematically across acts
  float camZ = 4.35 - sin(uScroll * 3.14159) * 0.45;
  vec3 viewPos = pos - vec3(0.0, 0.0, camZ);

  // Perspective projection
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float fov = 1.15;
  float invZ = 1.0 / max(-viewPos.z, 0.25);
  vec2 clip = vec2(viewPos.x / aspect, viewPos.y) * fov * invZ;

  // Cursor gravitational resonance in screen space
  vec2 toMouse = clip - uMouse;
  float mDist = length(toMouse);
  float pull = exp(-mDist * 3.6) * 0.075;
  clip += normalize(toMouse + vec2(0.0001)) * pull * sin(uTime * 2.4 + aSeed * 12.0);

  gl_Position = vec4(clip, clamp((-viewPos.z - 0.5) / 10.0, -1.0, 1.0), 1.0);

  float depthFade = clamp(invZ * 2.6, 0.15, 1.35);
  float baseSize = aGroup > 0.5 ? (aGroup > 1.5 ? 4.2 : 3.4) : 2.1;
  float pulse = 0.82 + 0.28 * sin(uTime * 1.9 + aSeed * 31.4);
  gl_PointSize = clamp(baseSize * depthFade * pulse * (min(uResolution.x, uResolution.y) / 900.0 + 0.55), 1.2, 9.5);

  vGroup = aGroup;
  vDepth = depthFade;
  vAlpha = clamp(depthFade * 0.72, 0.12, 0.95);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in float vGroup;
in float vAlpha;
in float vDepth;

out vec4 outColor;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv);
  if (d > 0.5) discard;

  // Sharp luminous core + soft optical bloom halo
  float core = exp(-d * d * 28.0);
  float halo = exp(-d * d * 7.0) * 0.45;
  float intensity = core + halo;

  vec3 colAlabaster = vec3(0.84, 0.90, 0.96);
  vec3 colTeal = vec3(0.30, 0.91, 0.73);
  vec3 colGold = vec3(0.92, 0.75, 0.45);

  vec3 color = colAlabaster;
  if (vGroup > 1.5) {
    color = colGold;
  } else if (vGroup > 0.5) {
    color = colTeal;
  }

  // Hot white-tinted center for crisp optical sparkle
  color = mix(color, vec3(1.0), core * 0.55);

  outColor = vec4(color * intensity, intensity * vAlpha);
}
`;

function buildFormations(count: number) {
  const pos0 = new Float32Array(count * 3);
  const pos1 = new Float32Array(count * 3);
  const pos2 = new Float32Array(count * 3);
  const pos3 = new Float32Array(count * 3);
  const pos4 = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const groups = new Float32Array(count);

  // Deterministic PRNG for clean repeatable art direction
  let s = 20261205;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // 5 isolated cluster centers for Act II
  const clusters = [
    [-1.65, 0.85, -0.35],
    [1.65, 0.78, 0.3],
    [-1.35, -0.82, 0.5],
    [1.45, -0.78, -0.45],
    [0.0, 0.08, 0.15],
  ];

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const u = rand();
    const v = rand();
    const w = rand();
    seeds[i] = u;

    // Color distribution: 52% alabaster, 34% emerald-teal, 14% tungsten gold
    const grp = w < 0.52 ? 0 : w < 0.86 ? 1 : 2;
    groups[i] = grp;

    // --- ACT 1: Sovereign Geodesic Sphere + Tilted Equatorial Crown Ring ---
    if (i < count * 0.62) {
      // Fibonacci-like spherical shell with latitude bands
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 1.48 + (rand() - 0.5) * 0.18;
      pos0[i3] = r * Math.sin(phi) * Math.cos(theta);
      pos0[i3 + 1] = r * Math.cos(phi);
      pos0[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    } else {
      // Sweeping orbital crown ring
      const angle = u * Math.PI * 2;
      const ringR = 2.05 + (v - 0.5) * 0.65;
      const tilt = 0.42;
      const x = Math.cos(angle) * ringR;
      const z = Math.sin(angle) * ringR;
      const y = (rand() - 0.5) * 0.12;
      pos0[i3] = x;
      pos0[i3 + 1] = y * Math.cos(tilt) - z * Math.sin(tilt);
      pos0[i3 + 2] = y * Math.sin(tilt) + z * Math.cos(tilt);
    }

    // --- ACT 2: 5 Isolated Silo Spheres + Thin Connecting Bridges ---
    if (i < count * 0.86) {
      const c = clusters[i % clusters.length];
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const rad = Math.cbrt(rand()) * 0.52;
      pos1[i3] = c[0] + rad * Math.sin(phi) * Math.cos(theta);
      pos1[i3 + 1] = c[1] + rad * Math.cos(phi);
      pos1[i3 + 2] = c[2] + rad * Math.sin(phi) * Math.sin(theta);
    } else {
      // Luminous bridge streams pulling isolated clusters toward the central vault
      const src = clusters[i % 4];
      const dst = clusters[4];
      const t = rand();
      pos1[i3] = src[0] + (dst[0] - src[0]) * t + (rand() - 0.5) * 0.08;
      pos1[i3 + 1] = src[1] + (dst[1] - src[1]) * t + (rand() - 0.5) * 0.08;
      pos1[i3 + 2] = src[2] + (dst[2] - src[2]) * t + (rand() - 0.5) * 0.08;
    }

    // --- ACT 3: Concentric Council Amphitheater (Double Torus + Core Prism) ---
    if (i < count * 0.78) {
      const majorR = i % 2 === 0 ? 1.85 : 1.15;
      const minorR = i % 2 === 0 ? 0.34 : 0.22;
      const a = u * Math.PI * 2;
      const b = v * Math.PI * 2;
      pos2[i3] = (majorR + minorR * Math.cos(b)) * Math.cos(a);
      pos2[i3 + 1] = minorR * Math.sin(b) + (i % 2 === 0 ? -0.15 : 0.25);
      pos2[i3 + 2] = (majorR + minorR * Math.cos(b)) * Math.sin(a);
    } else {
      // Central illuminated council core
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = Math.cbrt(rand()) * 0.42;
      pos2[i3] = r * Math.sin(phi) * Math.cos(theta);
      pos2[i3 + 1] = r * Math.cos(phi);
      pos2[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }

    // --- ACT 4: Ascending Evolution Double-Helix Lattice ---
    const tHelix = (i / count) * 2.0 - 1.0; // -1 .. 1
    const strand = i % 2 === 0 ? 0 : Math.PI;
    const turns = 3.2;
    const hAngle = tHelix * Math.PI * turns + strand;
    if (i % 7 === 0) {
      // Cross-rung connecting the two strands
      const rungT = rand() * 2.0 - 1.0;
      const rAngle = tHelix * Math.PI * turns;
      pos3[i3] = Math.cos(rAngle) * 1.15 * rungT;
      pos3[i3 + 1] = tHelix * 2.15;
      pos3[i3 + 2] = Math.sin(rAngle) * 1.15 * rungT;
    } else {
      const hRad = 1.15 + (rand() - 0.5) * 0.22;
      pos3[i3] = Math.cos(hAngle) * hRad;
      pos3[i3 + 1] = tHelix * 2.15 + (rand() - 0.5) * 0.08;
      pos3[i3 + 2] = Math.sin(hAngle) * hRad;
    }

    // --- ACT 5: Immersive Sovereign Portal Ring & Deep Starfield ---
    if (i < count * 0.55) {
      const a = u * Math.PI * 2;
      const r = 1.65 + (v - 0.5) * 0.55;
      pos4[i3] = Math.cos(a) * r;
      pos4[i3 + 1] = Math.sin(a) * r;
      pos4[i3 + 2] = (rand() - 0.5) * 0.9;
    } else {
      const a = u * Math.PI * 2;
      const r = 0.8 + rand() * 3.4;
      pos4[i3] = Math.cos(a) * r;
      pos4[i3 + 1] = (v - 0.5) * 4.2;
      pos4[i3 + 2] = (rand() - 0.5) * 3.6;
    }
  }

  return { pos0, pos1, pos2, pos3, pos4, seeds, groups };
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

export function KingdomCosmos({ scrollProgressRef }: KingdomCosmosProps) {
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

    const data = buildFormations(PARTICLE_COUNT);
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
      bindAttr('aGroup', data.groups, 1),
    ];

    const uTime = gl.getUniformLocation(program, 'uTime');
    const uScroll = gl.getUniformLocation(program, 'uScroll');
    const uMouse = gl.getUniformLocation(program, 'uMouse');
    const uResolution = gl.getUniformLocation(program, 'uResolution');

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouseTarget = { x: 0, y: 0 };
    const mouseSmooth = { x: 0, y: 0 };
    let smoothScroll = scrollProgressRef.current;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    window.addEventListener('resize', resize);

    const onPointerMove = (e: PointerEvent) => {
      mouseTarget.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseTarget.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.clearColor(0, 0, 0, 0);

    let rafId = 0;
    const t0 = performance.now();

    const frame = (now: number) => {
      const elapsed = prefersReduced ? 0 : (now - t0) * 0.001;
      smoothScroll += (scrollProgressRef.current - smoothScroll) * 0.085;
      mouseSmooth.x += (mouseTarget.x - mouseSmooth.x) * 0.06;
      mouseSmooth.y += (mouseTarget.y - mouseSmooth.y) * 0.06;

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uScroll, smoothScroll);
      gl.uniform2f(uMouse, mouseSmooth.x, mouseSmooth.y);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      for (const b of buffers) {
        if (b) gl.deleteBuffer(b);
      }
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [scrollProgressRef]);

  return (
    <div className="cosmos-fixed-stage" aria-hidden="true">
      <canvas ref={canvasRef} className="cosmos-canvas" />
      <div className="cosmos-atmosphere" />
    </div>
  );
}
