import { useEffect, useRef } from 'react';

const GLYPHS = ' .:-=+*#%@01';
const AI_BRAND_COLORS = ['#D97757', '#10A37F', '#4285F4', '#0668E1', '#F97316', '#8B5CF6'];

export function AsciiKingdomHero() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pointer = { x: 0.5, y: 0.5, active: false };
    let width = 560;
    let height = 460;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      width = Math.max(320, Math.floor(rect?.width || 560));
      height = Math.max(360, Math.floor(Math.min(500, width * 0.84)));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = (e.clientX - rect.left) / Math.max(rect.width, 1);
      pointer.y = (e.clientY - rect.top) / Math.max(rect.height, 1);
      pointer.active = true;
    };
    const onLeave = () => {
      pointer.active = false;
    };
    canvas.addEventListener('pointermove', onMove, { passive: true });
    canvas.addEventListener('pointerleave', onLeave);

    // Precompute 3D geodesic sphere + equatorial ring points for crisp ASCII rasterization
    const pts: { x: number; y: number; z: number; ring: boolean; brandIdx: number }[] = [];
    for (let i = 0; i < 420; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 420);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      pts.push({
        x: Math.sin(phi) * Math.cos(theta),
        y: Math.cos(phi),
        z: Math.sin(phi) * Math.sin(theta),
        ring: false,
        brandIdx: i % 29 === 0 ? i % AI_BRAND_COLORS.length : -1,
      });
    }
    for (let i = 0; i < 140; i++) {
      const a = (i / 140) * Math.PI * 2;
      const r = 1.48;
      const tilt = 0.48;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pts.push({
        x,
        y: -z * Math.sin(tilt),
        z: z * Math.cos(tilt),
        ring: true,
        brandIdx: i % 23 === 0 ? i % AI_BRAND_COLORS.length : -1,
      });
    }

    let rafId = 0;
    const t0 = performance.now();

    const draw = (now: number) => {
      const t = prefersReduced ? 0.6 : (now - t0) * 0.001;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      const cell = width < 440 ? 11 : 12;
      const cols = Math.floor(width / cell);
      const rows = Math.floor(height / cell);
      const grid = new Float32Array(cols * rows);
      const brandGrid = new Int8Array(cols * rows).fill(-1);

      const rotY = t * 0.42 + (pointer.active ? (pointer.x - 0.5) * 1.1 : 0);
      const rotX = 0.28 + Math.sin(t * 0.35) * 0.1 + (pointer.active ? (pointer.y - 0.5) * 0.7 : 0);
      const cy = Math.cos(rotY);
      const sy = Math.sin(rotY);
      const cx = Math.cos(rotX);
      const sx = Math.sin(rotX);

      const scale = Math.min(width, height) * 0.31;

      for (const p of pts) {
        const x1 = p.x * cy + p.z * sy;
        const z1 = -p.x * sy + p.z * cy;
        const y2 = p.y * cx - z1 * sx;
        const z2 = p.y * sx + z1 * cx;

        const persp = 2.6 / (3.4 - z2);
        const sxPx = width * 0.5 + x1 * scale * persp;
        const syPx = height * 0.5 + y2 * scale * persp;
        const gx = Math.floor(sxPx / cell);
        const gy = Math.floor(syPx / cell);

        if (gx >= 1 && gx < cols - 1 && gy >= 1 && gy < rows - 1) {
          const lum = Math.max(0.15, Math.min(1, (z2 + 1.55) / 2.75));
          const idx = gy * cols + gx;
          if (lum > grid[idx]) {
            grid[idx] = lum;
            if (p.brandIdx >= 0 && z2 > 0.25) {
              brandGrid[idx] = p.brandIdx;
            }
          }
        }
      }

      ctx.font = `500 ${cell - 1}px "JetBrains Mono", "Cascadia Code", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          const v = grid[idx];
          if (v <= 0.04) {
            // Subtle background binary noise pulse on empty cells
            if ((x * 31 + y * 17 + Math.floor(t * 4)) % 197 === 0) {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
              ctx.fillText((x + y) % 2 === 0 ? '0' : '1', x * cell + cell * 0.5, y * cell + cell * 0.5);
            }
            continue;
          }

          const gIdx = Math.min(GLYPHS.length - 1, Math.floor(v * (GLYPHS.length - 1)));
          const ch = v > 0.84 ? ((x + y + Math.floor(t * 3)) % 2 === 0 ? '1' : '0') : GLYPHS[gIdx];
          const px = x * cell + cell * 0.5;
          const py = y * cell + cell * 0.5;

          const b = brandGrid[idx];
          if (b >= 0) {
            // Ultra-minimal AI brand color node pixel
            ctx.fillStyle = AI_BRAND_COLORS[b];
            ctx.fillText(ch, px, py);
          } else {
            const shade = Math.floor(70 + v * 185);
            ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
            ctx.fillText(ch, px, py);
          }
        }
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <div className="crt-stage" aria-label="Animated ASCII code-art representation of the AI Kingdom collective lattice">
      <span className="hud-corner" style={{ top: 14, left: 16 }}>
        [ASCII // CORE LATTICE]
      </span>
      <span className="hud-corner" style={{ top: 14, right: 16 }}>
        01 / 05
      </span>
      <span className="hud-corner" style={{ bottom: 14, left: 16 }}>
        MODE: MONOCHROME
      </span>
      <span className="hud-corner" style={{ bottom: 14, right: 16 }}>
        MCP + REST v1
      </span>
      <canvas ref={canvasRef} style={{ display: 'block', width: '100%' }} />
      <div className="crt-scanlines" />
      <div className="crt-vignette" />
    </div>
  );
}
