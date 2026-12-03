interface CinemaFilterOverlayProps {
  variant?: 'player' | 'card';
  enabled?: boolean;
}

/**
 * Reusable pure-CSS/SVG 35mm archival film atmosphere overlay:
 * dramatic radial vignette, projector flicker, fine animated film grain,
 * and subtle passing celluloid scratch hairlines.
 */
export function CinemaFilterOverlay({
  variant = 'player',
  enabled = true,
}: CinemaFilterOverlayProps) {
  if (!enabled) return null;

  const isPlayer = variant === 'player';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {/* Dramatic vintage vignette & corner falloff */}
      <div
        className="absolute inset-0"
        style={{
          background: isPlayer
            ? 'radial-gradient(ellipse at center, transparent 36%, rgba(4,4,6,0.46) 74%, rgba(2,2,4,0.88) 100%)'
            : 'radial-gradient(ellipse at center, transparent 42%, rgba(4,4,6,0.36) 78%, rgba(2,2,4,0.72) 100%)',
        }}
      />

      {/* Subtle warm nitrate / silver-halide tint & soft top/bottom cinema falloff */}
      <div
        className="absolute inset-0 mix-blend-multiply"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,12,8,0.28) 0%, rgba(28,22,14,0.06) 24%, rgba(28,22,14,0.04) 76%, rgba(12,10,8,0.34) 100%)',
        }}
      />

      {/* Subtle projector bulb brightness flicker */}
      <div
        className={`absolute inset-0 bg-amber-950/15 cinema-flicker ${
          isPlayer ? 'opacity-90' : 'opacity-65'
        }`}
      />

      {/* Tactile 35mm animated grain layer */}
      <div
        className={`absolute -inset-[20%] cinema-grain ${
          isPlayer ? 'opacity-[0.22]' : 'opacity-[0.16]'
        }`}
      />

      {/* Faint vertical celluloid print scratch hairline */}
      <div
        className={`absolute inset-y-0 w-px bg-gradient-to-b from-transparent via-amber-50/45 to-transparent cinema-scratch ${
          isPlayer ? 'opacity-25' : 'opacity-15'
        }`}
      />
    </div>
  );
}
