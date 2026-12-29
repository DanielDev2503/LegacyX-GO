<script lang="ts">
  import { onMount } from 'svelte';

  const { label = 'Simulación en vivo · Efecto Magnus' }: { label?: string } = $props();

  let canvasEl = $state<HTMLCanvasElement | null>(null);

  onMount(() => {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 520;
    const H = 300;
    let rafId = 0;
    let visible = true;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    function drawFrame(phase: number): void {
      if (!ctx) return;
      // Dark Cyber-Pitch surface
      ctx.fillStyle = '#07101c';
      ctx.fillRect(0, 0, W, H);

      // Subtle grass stripes
      for (let i = 0; i < 10; i++) {
        if (i % 2 === 0) {
          ctx.fillStyle = 'rgba(0, 229, 255, 0.025)';
          ctx.fillRect(i * (W / 10), 0, W / 10, H);
        }
      }

      // Field outline & markings
      const px = 26;
      const py = 20;
      const pw = W - px * 2;
      const ph = H - py * 2;
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.36)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, py, pw, ph);

      ctx.beginPath();
      ctx.moveTo(W / 2, py);
      ctx.lineTo(W / 2, H - py);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 48, 0, Math.PI * 2);
      ctx.stroke();

      // Right goal net (target)
      const gy1 = H / 2 - 58;
      const gy2 = H / 2 + 58;
      ctx.fillStyle = 'rgba(46, 204, 113, 0.1)';
      ctx.fillRect(W - px, gy1, 16, gy2 - gy1);
      ctx.strokeStyle = '#2ecc71';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(W - px, gy1, 16, gy2 - gy1);

      // Left penalty area
      ctx.strokeStyle = 'rgba(255, 71, 87, 0.36)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(px, H / 2 - 66, 54, 132);

      // Striker (red) & Keeper (blue) animated along clean Magnus curve scenario
      const tNorm = phase % 1;
      const shotT = Math.min(1, Math.max(0, (tNorm - 0.12) / 0.62));
      const flashAlpha =
        tNorm > 0.72 && tNorm < 0.94 ? Math.sin(((tNorm - 0.72) / 0.22) * Math.PI) : 0;

      // Ball curve (quadratic Bezier bending into top corner)
      const x0 = 135;
      const y0 = 202;
      const cx = 315;
      const cy = 248;
      const x1 = W - px + 4;
      const y1 = gy1 + 22;

      const ballAt = (t: number) => {
        const u = 1 - t;
        return {
          x: u * u * x0 + 2 * u * t * cx + t * t * x1,
          y: u * u * y0 + 2 * u * t * cy + t * t * y1
        };
      };

      // Trail
      const trailSteps = 22;
      for (let i = 0; i < trailSteps; i++) {
        const a = shotT - (i / trailSteps) * 0.36;
        if (a < 0) continue;
        const pt = ballAt(a);
        const frac = 1 - i / trailSteps;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4 + frac * 7, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0, 229, 255, ${0.42 * frac})`;
        ctx.fill();
      }

      // Dashed preview arc
      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.2)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
      ctx.stroke();
      ctx.restore();

      // Striker disc
      const sx = x0 - 24 + Math.min(1, tNorm / 0.14) * 10;
      const sy = y0 + 6;
      ctx.beginPath();
      ctx.arc(sx, sy, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#e74c3c';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ff9aa2';
      ctx.stroke();

      // Defender / Keeper disc diving slightly late
      const ky = H / 2 + 12 + Math.sin(shotT * Math.PI) * 18 - shotT * 20;
      const kx = W - px - 28;
      ctx.beginPath();
      ctx.arc(kx, ky, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#2563eb';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#7dd3fc';
      ctx.stroke();

      // Ball
      const b = ballAt(shotT);
      ctx.beginPath();
      ctx.arc(b.x, b.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#00e5ff';
      ctx.stroke();

      // Subtle goal ring pulse
      if (flashAlpha > 0.02) {
        ctx.strokeStyle = `rgba(46, 204, 113, ${flashAlpha * 0.9})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x1, y1, 14 + (1 - flashAlpha) * 34, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(46, 204, 113, ${flashAlpha * 0.95})`;
        ctx.font = '700 18px "Space Grotesk", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('GOLAZO · MAGNUS', W / 2, 54);
      }
    }

    if (reducedMotion) {
      drawFrame(0.55);
      return;
    }

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          visible = entries.some((e) => e.isIntersecting);
        },
        { threshold: 0.05 }
      );
      io.observe(canvas);
    }

    const start = performance.now();
    const tick = (now: number) => {
      if (visible) {
        const phase = ((now - start) / 2800) % 1;
        drawFrame(phase);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      io?.disconnect();
    };
  });
</script>

<div class="pitch-preview-card">
  <canvas
    bind:this={canvasEl}
    width="520"
    height="300"
    class="pitch-preview-canvas"
    aria-label={label}
  ></canvas>
  <div class="pitch-preview-caption">
    <span class="live-dot" aria-hidden="true"></span>
    <span>{label}</span>
  </div>
</div>

<style>
  .pitch-preview-card {
    width: 100%;
    max-width: 520px;
    border-radius: 14px;
    overflow: hidden;
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(0, 229, 255, 0.34);
    box-shadow:
      0 18px 42px rgba(0, 0, 0, 0.55),
      0 0 28px rgba(0, 229, 255, 0.14);
  }

  .pitch-preview-canvas {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 520 / 300;
    background: #07101c;
  }

  .pitch-preview-caption {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.55rem 0.9rem;
    border-top: 1px solid rgba(0, 229, 255, 0.2);
    background: #080e1a;
    color: #7dd3fc;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.72rem;
    letter-spacing: 0.04em;
  }

  .live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #2ecc71;
    box-shadow: 0 0 8px #2ecc71;
  }
</style>
