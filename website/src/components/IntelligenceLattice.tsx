import { useEffect, useRef } from 'react';

interface NodePoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  tier: 'core' | 'relay' | 'edge';
  phase: number;
}

interface PulsePacket {
  from: number;
  to: number;
  t: number;
  speed: number;
  color: string;
}

export function IntelligenceLattice() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let animId = 0;

    const pointer = { x: -9999, y: -9999, active: false };
    const nodes: NodePoint[] = [];
    const packets: PulsePacket[] = [];

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      width = rect ? rect.width : window.innerWidth;
      height = rect ? rect.height : 760;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (nodes.length === 0) {
        const count = Math.min(54, Math.max(26, Math.floor((width * height) / 22000)));
        for (let i = 0; i < count; i++) {
          const r = Math.random();
          const tier: NodePoint['tier'] = r < 0.14 ? 'core' : r < 0.45 ? 'relay' : 'edge';
          // Bias density slightly toward the right side of the hero on desktop
          const biasX = width > 900 ? width * (0.28 + Math.random() * 0.7) : width * (0.06 + Math.random() * 0.88);
          nodes.push({
            x: biasX,
            y: height * (0.08 + Math.random() * 0.84),
            vx: (Math.random() - 0.5) * 0.28,
            vy: (Math.random() - 0.5) * 0.28,
            radius: tier === 'core' ? 3.4 : tier === 'relay' ? 2.2 : 1.4,
            tier,
            phase: Math.random() * Math.PI * 2,
          });
        }
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };

    const onLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);

    const spawnPacket = (maxDist: number) => {
      if (packets.length > 18 || nodes.length < 4) return;
      const from = Math.floor(Math.random() * nodes.length);
      let bestTo = -1;
      let bestDist = maxDist;
      for (let j = 0; j < nodes.length; j++) {
        if (j === from) continue;
        const dx = nodes[from].x - nodes[j].x;
        const dy = nodes[from].y - nodes[j].y;
        const d = Math.hypot(dx, dy);
        if (d < bestDist && d > 48) {
          bestDist = d;
          bestTo = j;
        }
      }
      if (bestTo !== -1) {
        packets.push({
          from,
          to: bestTo,
          t: 0,
          speed: 0.008 + Math.random() * 0.011,
          color: Math.random() < 0.72 ? '#4CE0B3' : '#E6BC72',
        });
      }
    };

    let frame = 0;
    const render = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);

      // Subtle architectural orbital arcs centered in the right-hand field
      const cx = width > 900 ? width * 0.72 : width * 0.5;
      const cy = height * 0.48;
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.04)';
      ctx.lineWidth = 1;
      for (const rad of [140, 245, 360]) {
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      const maxDist = Math.min(210, Math.max(135, width * 0.16));

      // Update positions
      if (!prefersReduced) {
        for (const n of nodes) {
          n.x += n.vx;
          n.y += n.vy;
          n.phase += 0.018;

          if (pointer.active) {
            const dx = pointer.x - n.x;
            const dy = pointer.y - n.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 180 && dist > 20) {
              n.x += (dx / dist) * 0.18;
              n.y += (dy / dist) * 0.18;
            }
          }

          if (n.x < 18 || n.x > width - 18) n.vx *= -1;
          if (n.y < 18 || n.y > height - 18) n.vy *= -1;
        }
      }

      // Draw connections
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < maxDist) {
            const alpha = (1 - d / maxDist) * 0.24;
            const isCoreLink = a.tier === 'core' || b.tier === 'core';
            ctx.strokeStyle = isCoreLink
              ? `rgba(76, 224, 179, ${alpha.toFixed(3)})`
              : `rgba(180, 198, 220, ${(alpha * 0.72).toFixed(3)})`;
            ctx.lineWidth = isCoreLink ? 1.1 : 0.75;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Spawn & advance signal packets
      if (!prefersReduced && frame % 18 === 0) {
        spawnPacket(maxDist);
      }

      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i];
        p.t += p.speed;
        if (p.t >= 1) {
          packets.splice(i, 1);
          continue;
        }
        const a = nodes[p.from];
        const b = nodes[p.to];
        const px = a.x + (b.x - a.x) * p.t;
        const py = a.y + (b.y - a.y) * p.t;

        ctx.save();
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw nodes
      for (const n of nodes) {
        const pulse = 0.75 + Math.sin(n.phase) * 0.25;
        if (n.tier === 'core') {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + 5.5 * pulse, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(76, 224, 179, ${(0.22 * pulse).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
          ctx.fillStyle = '#4CE0B3';
          ctx.fill();
        } else if (n.tier === 'relay') {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(242, 244, 248, 0.82)';
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(154, 165, 180, 0.55)';
          ctx.fill();
        }
      }

      if (!prefersReduced) {
        animId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <div className="hero-canvas-layer" aria-hidden="true">
      <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
    </div>
  );
}
