import { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Trash2,
  X,
} from 'lucide-react';
import type { ArchiveItem } from '../types/archive';
import { CinemaFilterOverlay } from './CinemaFilterOverlay';
import { ProceduralVisual } from './ProceduralVisual';

interface LightboxModalProps {
  item: ArchiveItem | null;
  isSignedIn: boolean;
  canDelete: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleSave: (id: string) => void;
  onRequireSignIn: () => void;
  onRemove: (id: string) => void;
}

export function LightboxModal({
  item,
  isSignedIn,
  canDelete,
  onClose,
  onPrev,
  onNext,
  onToggleSave,
  onRequireSignIn,
  onRemove,
}: LightboxModalProps) {
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onPrev();
      else if (e.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose, onPrev, onNext]);

  if (!item) return null;

  const formattedIndex = `#${String(item.indexNumber).padStart(4, '0')}`;

  const handleCopyHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      window.setTimeout(() => setCopiedHex(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const metricRows = [
    { label: 'Contrast', value: item.metrics.contrast },
    { label: 'Edge Complexity', value: item.metrics.complexity },
    { label: 'Chromatic Tension', value: item.metrics.chroma },
    { label: 'Symmetry', value: item.metrics.symmetry },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/92 backdrop-blur-sm flex items-center justify-center p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-6xl max-h-[92vh] bg-neutral-50 dark:bg-[#0D0D10] border border-neutral-200 dark:border-neutral-800 flex flex-col lg:grid lg:grid-cols-12 overflow-y-auto lg:overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top-right close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspection viewer"
          className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 w-10 h-10 flex items-center justify-center bg-neutral-950 text-white hover:bg-rose-600 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Left: High-res artwork stage */}
        <div
          className={`lg:col-span-8 bg-neutral-100 dark:bg-[#050507] relative flex items-center justify-center min-h-[260px] sm:min-h-[360px] lg:min-h-0 h-[44vh] sm:h-[52vh] lg:h-auto lg:max-h-[92vh] shrink-0 overflow-hidden ${
            item.kind === 'motion' ? 'p-0' : 'p-4 sm:p-8'
          }`}
        >
          {/* Blurred ambient clone fill for motion items */}
          {item.kind === 'motion' &&
            (item.proceduralPreset ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full scale-125 blur-3xl brightness-[0.42] saturate-125"
              >
                <ProceduralVisual preset={item.proceduralPreset} />
              </div>
            ) : item.imageUrl &&
              /\.(mp4|webm|m4v)(\?|$)/i.test(item.imageUrl) ? (
              <video
                src={item.imageUrl}
                autoPlay
                loop
                muted
                playsInline
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-3xl brightness-[0.42] saturate-125"
              />
            ) : item.imageUrl ? (
              <img
                src={item.imageUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-3xl brightness-[0.42] saturate-125"
              />
            ) : null)}

          <div className="relative z-[1] w-full h-full flex items-center justify-center overflow-hidden">
            {item.proceduralPreset ? (
              <div
                className={`overflow-hidden ${
                  item.kind === 'motion'
                    ? 'max-w-full max-h-[56vh] lg:max-h-[86vh] cinema-grade cinema-gate-drift'
                    : 'w-full max-h-[52vh] lg:max-h-[78vh] border border-neutral-800'
                }`}
                style={{ aspectRatio: item.aspectRatio }}
              >
                <ProceduralVisual preset={item.proceduralPreset} />
              </div>
            ) : item.imageUrl && /\.(mp4|webm|m4v)(\?|$)/i.test(item.imageUrl) ? (
              <video
                src={item.imageUrl}
                autoPlay
                loop
                muted
                playsInline
                onError={onClose}
                className={
                  item.kind === 'motion'
                    ? 'w-full h-full max-h-[58vh] lg:max-h-[90vh] object-contain cinema-grade cinema-gate-drift'
                    : 'max-w-full max-h-[52vh] lg:max-h-[78vh] object-contain'
                }
              />
            ) : item.imageUrl ? (
              <img
                src={item.imageUrl}
                alt={item.title}
                referrerPolicy="no-referrer"
                onError={onClose}
                className={
                  item.kind === 'motion'
                    ? 'w-full h-full max-h-[58vh] lg:max-h-[90vh] object-contain cinema-grade cinema-gate-drift'
                    : 'max-w-full max-h-[52vh] lg:max-h-[78vh] object-contain'
                }
              />
            ) : null}

            {item.kind === 'motion' && (
              <CinemaFilterOverlay variant="player" />
            )}
          </div>

          {/* Prev / Next arrows */}
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous item"
            className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center bg-white/90 dark:bg-neutral-900/90 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-950 dark:hover:border-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next item"
            className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center bg-white/90 dark:bg-neutral-900/90 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-950 dark:hover:border-white transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Right: Curatorial Dossier */}
        <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 lg:min-h-0 lg:max-h-[92vh] lg:overflow-y-auto flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-neutral-500 dark:text-neutral-400 pr-10">
              <span>{formattedIndex}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{item.kind}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{item.sourceLabel}</span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-semibold text-neutral-950 dark:text-neutral-50 mt-2 leading-tight pr-8">
              {item.title}
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
              Credit: <span className="text-neutral-900 dark:text-neutral-200 font-medium">{item.creator}</span>
            </p>

            {/* Stimulation Score Breakdown */}
            <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  Visual Stimulation Index
                </span>
                <span className="font-mono text-lg sm:text-xl font-medium text-neutral-950 dark:text-neutral-50">
                  {item.metrics.score} / 100
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {metricRows.map((row) => (
                  <div key={row.label}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-neutral-600 dark:text-neutral-400">
                        {row.label}
                      </span>
                      <span className="font-mono text-neutral-900 dark:text-neutral-200">
                        {row.value}
                      </span>
                    </div>
                    <div className="h-1 bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full bg-neutral-900 dark:bg-neutral-100"
                        style={{ width: `${row.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Extracted Palette */}
            <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  Extracted Palette
                </span>
                {copiedHex && (
                  <span className="text-xs font-mono text-rose-600 flex items-center gap-1">
                    <Check className="w-3 h-3" /> Copied {copiedHex}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-2">
                {item.palette.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => handleCopyHex(hex)}
                    title={`Copy ${hex}`}
                    className="group/swatch text-left cursor-pointer"
                  >
                    <div
                      className="h-8 w-full border border-neutral-300 dark:border-neutral-700"
                      style={{ backgroundColor: hex }}
                    />
                    <span className="block font-mono text-[10px] text-neutral-500 dark:text-neutral-400 mt-1 group-hover/swatch:text-neutral-950 dark:group-hover/swatch:text-white truncate">
                      {hex}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Clean unboxed tags */}
            {item.tags.length > 0 && (
              <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400">
                <span className="block mb-1 font-medium">Subjects</span>
                <p className="text-neutral-800 dark:text-neutral-300">
                  {item.tags.join(' · ')}
                </p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-col gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!isSignedIn) {
                  onRequireSignIn();
                  return;
                }
                onToggleSave(item.id);
              }}
              className={`w-full px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                isSignedIn && item.saved
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-neutral-950 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-rose-600 dark:hover:bg-rose-600 dark:hover:text-white'
              }`}
            >
              <Bookmark
                className="w-3.5 h-3.5 shrink-0"
                fill={isSignedIn && item.saved ? 'currentColor' : 'none'}
              />
              {isSignedIn
                ? item.saved
                  ? 'Saved in Vault'
                  : 'Save to Vault'
                : 'Sign in to Save'}
            </button>

            <div className="flex flex-wrap items-center gap-2">
            {/* Reuse URL + Credit Link + Delete row */}
            {(item.imageUrl || item.sourceUrl) && (
              <button
                type="button"
                onClick={async () => {
                  const targetUrl = item.imageUrl || item.sourceUrl;
                  if (!targetUrl) return;
                  try {
                    await navigator.clipboard.writeText(targetUrl);
                    setCopiedUrl(true);
                    window.setTimeout(() => setCopiedUrl(false), 1600);
                  } catch {
                    // Clipboard unavailable
                  }
                }}
                title="Copy media URL to reuse"
                className="flex-1 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:border-neutral-950 dark:hover:border-white flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied URL
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Reuse URL
                  </>
                )}
              </button>
            )}

            {(item.creditUrl || item.sourceUrl) && (
              <a
                href={item.creditUrl || item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 px-3 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:border-neutral-950 dark:hover:border-white flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                Credit Link <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  onRemove(item.id);
                  onClose();
                }}
                aria-label="Delete from stream"
                title="Delete from stream (admin only)"
                className="px-3 py-2 border border-neutral-300 dark:border-neutral-700 text-neutral-500 hover:text-rose-600 hover:border-rose-600 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
