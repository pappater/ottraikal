import { useEffect, useState } from 'react';
import { Bookmark, Maximize2 } from 'lucide-react';
import { verifyUrlIsNotTakedown } from '../services/scraper';
import type { ArchiveItem } from '../types/archive';
import { ProceduralVisual } from './ProceduralVisual';

interface MasonryStreamProps {
  items: ArchiveItem[];
  isSignedIn: boolean;
  onSelect: (item: ArchiveItem) => void;
  onToggleSave: (id: string) => void;
  onRequireSignIn: () => void;
  onDeadMediaDetected?: (id: string) => void;
  emptyMessage: string;
}

const KIND_LABELS: Record<ArchiveItem['kind'], string> = {
  still: 'Still',
  motion: 'Motion',
  figure: 'Figure',
};

function ArchiveCard({
  item,
  isSignedIn,
  onSelect,
  onToggleSave,
  onRequireSignIn,
  onDeadMediaDetected,
}: {
  item: ArchiveItem;
  isSignedIn: boolean;
  onSelect: (item: ArchiveItem) => void;
  onToggleSave: (id: string) => void;
  onRequireSignIn: () => void;
  onDeadMediaDetected?: (id: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const formattedIndex = `#${String(item.indexNumber).padStart(4, '0')}`;
  const isSaved = isSignedIn && item.saved;

  useEffect(() => {
    if (
      item.proceduralPreset ||
      !item.imageUrl ||
      !/media\.tumblr\.com/i.test(item.imageUrl)
    ) {
      return;
    }
    let cancelled = false;
    void verifyUrlIsNotTakedown(item.imageUrl, item.kind).then((ok) => {
      if (!cancelled && !ok) {
        setImgFailed(true);
        onDeadMediaDetected?.(item.id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.imageUrl, item.kind, item.proceduralPreset, onDeadMediaDetected]);

  if (!item.proceduralPreset && (!item.imageUrl || imgFailed)) {
    return null;
  }

  return (
    <article className="break-inside-avoid mb-7 group">
      <div className="relative overflow-hidden bg-neutral-100 dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800/80">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="block w-full text-left cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
          aria-label={`Inspect ${item.title}`}
        >
          <div
            className="w-full overflow-hidden"
            style={{ aspectRatio: item.aspectRatio }}
          >
            {item.proceduralPreset ? (
              <ProceduralVisual
                preset={item.proceduralPreset}
                className="transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
            ) : /\.(mp4|webm|m4v)(\?|$)/i.test(item.imageUrl || '') ? (
              <video
                src={item.imageUrl}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
            ) : (
              <img
                src={item.imageUrl}
                alt={item.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                onLoad={(e) => {
                  if (
                    e.currentTarget.naturalWidth < 10 ||
                    e.currentTarget.naturalHeight < 10
                  ) {
                    setImgFailed(true);
                  }
                }}
                className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
            )}
          </div>

          {/* Subtle measured contrast scrim on hover */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end justify-between p-4">
            <div className="pr-10">
              <p className="text-sm font-medium text-white line-clamp-1">
                {item.title}
              </p>
              <p className="text-xs text-neutral-300 mt-0.5 line-clamp-1">
                Credit: {item.creator}
              </p>
            </div>
            <Maximize2 className="w-4 h-4 text-white/90 shrink-0" aria-hidden="true" />
          </div>
        </button>

        {/* Save button (prompts sign-in for guests) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!isSignedIn) {
              onRequireSignIn();
              return;
            }
            onToggleSave(item.id);
          }}
          aria-label={
            !isSignedIn
              ? `Sign in to save ${item.title}`
              : isSaved
              ? `Remove ${item.title} from saved`
              : `Save ${item.title}`
          }
          title={
            !isSignedIn
              ? 'Sign in with Google to save'
              : isSaved
              ? 'Saved in vault'
              : 'Save to vault'
          }
          className={`absolute top-3 right-3 w-9 h-9 flex items-center justify-center transition-opacity duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-rose-600 ${
            isSaved
              ? 'opacity-100 bg-neutral-950/85 text-rose-500'
              : 'opacity-0 group-hover:opacity-100 focus:opacity-100 bg-neutral-950/75 text-white hover:text-rose-400'
          }`}
        >
          <Bookmark
            className="w-4 h-4"
            fill={isSaved ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Minimalist single-line archival index & credit */}
      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-neutral-500 dark:text-neutral-500">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-neutral-800 dark:text-neutral-300 shrink-0">
            {formattedIndex}
          </span>
          <span aria-hidden="true">·</span>
          {item.creditUrl || item.sourceUrl ? (
            <a
              href={item.creditUrl || item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate hover:text-neutral-950 dark:hover:text-neutral-200 transition-colors"
            >
              {item.creator}
            </a>
          ) : (
            <span className="truncate">{item.creator}</span>
          )}
        </div>
        <span className="shrink-0 text-neutral-400 dark:text-neutral-600">
          {KIND_LABELS[item.kind]}
        </span>
      </div>
    </article>
  );
}

export function MasonryStream({
  items,
  isSignedIn,
  onSelect,
  onToggleSave,
  onRequireSignIn,
  onDeadMediaDetected,
  emptyMessage,
}: MasonryStreamProps) {
  if (items.length === 0) {
    return (
      <div className="py-24 text-center border border-dashed border-neutral-300 dark:border-neutral-800">
        <p className="font-display text-lg text-neutral-800 dark:text-neutral-200">
          No archival plates match this filter
        </p>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1.5 max-w-md mx-auto">
          {emptyMessage}
        </p>
      </div>
    );
  }

  return (
    <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-6">
      {items.map((item) => (
        <ArchiveCard
          key={item.id}
          item={item}
          isSignedIn={isSignedIn}
          onSelect={onSelect}
          onToggleSave={onToggleSave}
          onRequireSignIn={onRequireSignIn}
          onDeadMediaDetected={onDeadMediaDetected}
        />
      ))}
    </div>
  );
}
