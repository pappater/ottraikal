import { useEffect, useRef } from 'react';
import type { ProceduralPreset } from '../types/archive';

interface ProceduralVisualProps {
  preset: ProceduralPreset;
  className?: string;
}

export function ProceduralVisual({ preset, className = '' }: ProceduralVisualProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isCanvasPreset =
    preset === 'moire-interference' ||
    preset === 'lissajous-oscillator' ||
    preset === 'topographic-wave' ||
    preset === 'pendulum-harmonograph' ||
    preset === 'gravity-orbit-trails' ||
    preset === 'chladni-morph-loop' ||
    preset === 'spiral-vortex-mesh';

  useEffect(() => {
    if (!isCanvasPreset) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    let rafId = 0;
    let time = 0;

    const renderFrame = (t: number) => {
      const width = (canvas.width = 640);
      const height = (canvas.height =
        preset === 'topographic-wave'
          ? 360
          : preset === 'lissajous-oscillator' || preset === 'gravity-orbit-trails'
          ? 480
          : 640);

      ctx.fillStyle = '#09090B';
      ctx.fillRect(0, 0, width, height);

      if (preset === 'moire-interference') {
        const cx1 = width * 0.5 + Math.cos(t * 0.8) * 64;
        const cy1 = height * 0.5 + Math.sin(t * 0.6) * 48;
        const cx2 = width * 0.5 - Math.cos(t * 0.7) * 64;
        const cy2 = height * 0.5 - Math.sin(t * 0.9) * 48;

        ctx.lineWidth = 1.6;
        for (let r = 12; r < 520; r += 11) {
          ctx.strokeStyle = 'rgba(244, 244, 245, 0.72)';
          ctx.beginPath();
          ctx.arc(cx1, cy1, r, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(220, 38, 38, 0.45)';
          ctx.beginPath();
          ctx.arc(cx2, cy2, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (preset === 'lissajous-oscillator') {
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        for (let x = 40; x < width; x += 40) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = 40; y < height; y += 40) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        const cx = width * 0.5;
        const cy = height * 0.5;
        const rx = width * 0.38;
        const ry = height * 0.36;

        ctx.strokeStyle = '#F4F4F5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const steps = 420;
        for (let i = 0; i <= steps; i += 1) {
          const a = (i / steps) * Math.PI * 2;
          const x = cx + Math.sin(3 * a + t * 0.9) * rx;
          const y = cy + Math.sin(4 * a + t * 0.35) * ry;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        const px = cx + Math.sin(t * 2.2) * rx;
        const py = cy + Math.sin((4 / 3) * t * 2.2 + t * 0.35) * ry;
        ctx.fillStyle = '#E11D48';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (preset === 'topographic-wave') {
        const rows = 26;
        const cols = 72;
        for (let r = 0; r < rows; r += 1) {
          const baseY = 48 + (r / (rows - 1)) * (height - 84);
          ctx.strokeStyle =
            r % 5 === 0 ? 'rgba(225, 29, 72, 0.78)' : 'rgba(244, 244, 245, 0.65)';
          ctx.lineWidth = r % 5 === 0 ? 1.8 : 1.1;
          ctx.beginPath();
          for (let c = 0; c <= cols; c += 1) {
            const x = (c / cols) * width;
            const normX = c / cols - 0.5;
            const envelope = Math.exp(-normX * normX * 9);
            const wave =
              Math.sin(c * 0.24 - t * 1.4 + r * 0.35) * 26 * envelope +
              Math.cos(c * 0.12 + t * 0.8 - r * 0.2) * 10;
            const y = baseY - wave;
            if (c === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else if (preset === 'pendulum-harmonograph') {
        const cx = width * 0.5;
        const cy = height * 0.5;
        ctx.strokeStyle = 'rgba(244, 244, 245, 0.45)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        const steps = 650;
        for (let i = 0; i <= steps; i += 1) {
          const s = i * 0.045;
          const decay = Math.exp(-s * 0.032);
          const x = cx + Math.sin(s * 2.01 + t * 0.75) * 230 * decay + Math.cos(s * 3.0 + t * 0.2) * 40 * decay;
          const y = cy + Math.sin(s * 3.02 - t * 0.5) * 230 * decay + Math.sin(s * 1.01) * 35 * decay;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.fillStyle = '#E11D48';
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (preset === 'gravity-orbit-trails') {
        const cx = width * 0.5;
        const cy = height * 0.5;
        for (let ring = 1; ring <= 6; ring += 1) {
          const r = ring * 34;
          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();

          const speed = (7 - ring) * 0.35;
          const angle = t * speed + ring * 1.1;
          const px = cx + Math.cos(angle) * r;
          const py = cy + Math.sin(angle) * r;

          ctx.fillStyle = ring % 2 === 0 ? '#E11D48' : '#FAFAFA';
          ctx.beginPath();
          ctx.arc(px, py, ring === 3 ? 5.5 : 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FAFAFA';
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (preset === 'chladni-morph-loop') {
        const cols = 38;
        const rows = 38;
        const n = 3 + Math.sin(t * 0.35) * 2;
        const m = 5 + Math.cos(t * 0.28) * 2;
        for (let iy = 0; iy < rows; iy += 1) {
          for (let ix = 0; ix < cols; ix += 1) {
            const x = ((ix + 0.5) / cols) * 2 - 1;
            const y = ((iy + 0.5) / rows) * 2 - 1;
            const val =
              Math.cos(n * Math.PI * x) * Math.cos(m * Math.PI * y) -
              Math.cos(m * Math.PI * x) * Math.cos(n * Math.PI * y);
            const nodeProximity = Math.max(0, 1 - Math.abs(val) * 3.2);
            if (nodeProximity > 0.15) {
              ctx.fillStyle =
                nodeProximity > 0.78
                  ? 'rgba(225, 29, 72, 0.92)'
                  : `rgba(244, 244, 245, ${(nodeProximity * 0.85).toFixed(2)})`;
              ctx.beginPath();
              ctx.arc(
                ((ix + 0.5) / cols) * width,
                ((iy + 0.5) / rows) * height,
                1.5 + nodeProximity * 2.5,
                0,
                Math.PI * 2
              );
              ctx.fill();
            }
          }
        }
      } else if (preset === 'spiral-vortex-mesh') {
        const cx = width * 0.5;
        const cy = height * 0.5;
        const arms = 16;
        for (let a = 0; a < arms; a += 1) {
          const baseAngle = (a / arms) * Math.PI * 2 + t * 0.4;
          ctx.strokeStyle = a % 4 === 0 ? 'rgba(225, 29, 72, 0.75)' : 'rgba(244, 244, 245, 0.5)';
          ctx.lineWidth = a % 4 === 0 ? 1.8 : 1.1;
          ctx.beginPath();
          for (let s = 0; s <= 48; s += 1) {
            const frac = s / 48;
            const r = 14 + frac * 270;
            const twist = baseAngle + frac * 2.6 * Math.sin(t * 0.5) + frac * 1.4;
            const x = cx + Math.cos(twist) * r;
            const y = cy + Math.sin(twist) * r;
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
    };

    if (prefersReducedMotion) {
      renderFrame(1.2);
      return;
    }

    const tick = () => {
      time += 0.016;
      renderFrame(time);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => window.cancelAnimationFrame(rafId);
  }, [isCanvasPreset, preset]);

  if (isCanvasPreset) {
    return (
      <canvas
        ref={canvasRef}
        aria-label={`Animated kinetic study: ${preset}`}
        className={`block w-full h-full object-cover ${className}`}
      />
    );
  }

  if (preset === 'acoustic-field-fig') {
    return (
      <svg
        viewBox="0 0 450 600"
        className={`block w-full h-full bg-[#F6F5F1] dark:bg-[#0D0D10] text-neutral-900 dark:text-neutral-100 ${className}`}
        role="img"
        aria-label="Figure 04 Acoustic Standing Wave Field"
      >
        <defs>
          <pattern id="grid-fig-4" width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M 30 0 L 0 0 0 30" fill="none" stroke="currentColor" strokeOpacity="0.08" strokeWidth="0.75" />
          </pattern>
        </defs>
        <rect width="450" height="600" fill="url(#grid-fig-4)" />
        <rect x="28" y="28" width="394" height="544" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />
        <g transform="translate(225, 290)">
          {Array.from({ length: 18 }).map((_, idx) => {
            const rx = 24 + idx * 10;
            const ry = 18 + idx * 13;
            const rot = idx * 6;
            return (
              <ellipse
                key={idx}
                cx="0"
                cy="0"
                rx={rx}
                ry={ry}
                transform={`rotate(${rot})`}
                fill="none"
                stroke={idx === 10 ? '#DC2626' : 'currentColor'}
                strokeOpacity={idx === 10 ? 0.9 : 0.42}
                strokeWidth={idx === 10 ? 1.5 : 0.9}
              />
            );
          })}
          <line x1="-185" y1="0" x2="185" y2="0" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 3" />
          <line x1="0" y1="-235" x2="0" y2="235" stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 3" />
          <circle cx="0" cy="0" r="4" fill="#DC2626" />
        </g>
        <text x="44" y="60" fill="currentColor" fontSize="11" fontFamily="JetBrains Mono, monospace" opacity="0.65">
          FIG. 04 / CHLADNI RESONANCE NODE
        </text>
        <text x="44" y="552" fill="currentColor" fontSize="10" fontFamily="JetBrains Mono, monospace" opacity="0.55">
          f = 432.0 Hz · HARMONIC MODE (3, 5)
        </text>
      </svg>
    );
  }

  if (preset === 'phase-attractor-fig') {
    const points: string[] = [];
    for (let i = 0; i < 260; i += 1) {
      const angle = i * 0.14;
      const radius = 14 + i * 0.62;
      const x = 250 + Math.cos(angle) * radius * (1 + 0.14 * Math.sin(angle * 3));
      const y = 250 + Math.sin(angle) * radius * (1 + 0.14 * Math.cos(angle * 2));
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return (
      <svg
        viewBox="0 0 500 500"
        className={`block w-full h-full bg-[#0A0A0C] text-neutral-100 ${className}`}
        role="img"
        aria-label="Figure 08 Strange Attractor Phase Manifold"
      >
        <rect width="500" height="500" fill="#0A0A0C" />
        <circle cx="250" cy="250" r="208" fill="none" stroke="#FFFFFF" strokeOpacity="0.12" strokeWidth="1" />
        <circle cx="250" cy="250" r="140" fill="none" stroke="#FFFFFF" strokeOpacity="0.08" strokeDasharray="4 4" />
        <polyline
          points={points.join(' ')}
          fill="none"
          stroke="#FAFAFA"
          strokeWidth="1.25"
          strokeOpacity="0.82"
        />
        <circle cx="250" cy="250" r="5" fill="#E11D48" />
        <text x="32" y="42" fill="#A1A1AA" fontSize="11" fontFamily="JetBrains Mono, monospace">
          FIG. 08 / PHASE SPACE ATTRACTOR
        </text>
        <text x="32" y="468" fill="#71717A" fontSize="10" fontFamily="JetBrains Mono, monospace">
          LYAPUNOV SPECTRUM +0.9056
        </text>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 450 600"
      className={`block w-full h-full bg-[#0C0C0E] text-neutral-100 ${className}`}
      role="img"
      aria-label="Figure 12 Heliocentric Inclination Ephemeris"
    >
      <rect width="450" height="600" fill="#0C0C0E" />
      <rect x="24" y="24" width="402" height="552" fill="none" stroke="#FFFFFF" strokeOpacity="0.16" />
      <g transform="translate(225, 295)">
        {[52, 86, 124, 162, 198].map((r, i) => (
          <ellipse
            key={r}
            cx="0"
            cy="0"
            rx={r}
            ry={r * (0.48 + i * 0.08)}
            transform={`rotate(${-18 + i * 9})`}
            fill="none"
            stroke={i === 3 ? '#E11D48' : '#E4E4E7'}
            strokeOpacity={i === 3 ? 0.9 : 0.4}
            strokeWidth={i === 3 ? 1.5 : 0.9}
          />
        ))}
        <circle cx="0" cy="0" r="8" fill="#FAFAFA" />
        <circle cx="132" cy="-54" r="4.5" fill="#E11D48" />
        <line x1="-200" y1="0" x2="200" y2="0" stroke="#FFFFFF" strokeOpacity="0.18" />
      </g>
      <text x="42" y="56" fill="#A1A1AA" fontSize="11" fontFamily="JetBrains Mono, monospace">
        FIG. 12 / KEPLERIAN INCLINATION
      </text>
      <text x="42" y="556" fill="#71717A" fontSize="10" fontFamily="JetBrains Mono, monospace">
        ECCENTRICITY e = 0.2056 · EPOCH J2000
      </text>
    </svg>
  );
}
