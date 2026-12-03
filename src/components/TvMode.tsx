import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Shuffle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { verifyUrlIsNotTakedown } from '../services/scraper';
import type { ArchiveItem } from '../types/archive';
import { ProceduralVisual } from './ProceduralVisual';

interface TvModeProps {
  items: ArchiveItem[];
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onExit: () => void;
  onToggleSave: (id: string) => void;
  onDeadMediaDetected?: (id: string) => void;
}

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a warm, hypnotic ambient synth drone using Web Audio API
 * with zero external audio dependencies.
 */
function createAmbientSynth() {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.001;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  filter.Q.value = 1.4;

  const delay = ctx.createDelay(1.0);
  delay.delayTime.value = 0.38;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.35;
  delay.connect(feedback);
  feedback.connect(delay);

  filter.connect(masterGain);
  filter.connect(delay);
  delay.connect(masterGain);
  masterGain.connect(ctx.destination);

  // Warm C-minor 9th harmonic pad voices
  const freqs = [65.41, 98.0, 155.56, 196.0, 233.08, 293.66];
  const oscs: OscillatorNode[] = [];

  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator();
    const voiceGain = ctx.createGain();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.value = f;
    osc.detune.value = (idx - 2.5) * 4.5;
    voiceGain.gain.value = idx === 0 ? 0.28 : 0.11;
    osc.connect(voiceGain);
    voiceGain.connect(filter);
    osc.start();
    oscs.push(osc);
  });

  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.frequency.value = 0.07;
  lfoGain.gain.value = 190;
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);
  lfo.start();

  return {
    ctx,
    setVolume(level: number) {
      const target = Math.max(0.0001, Math.min(0.45, level));
      masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.35);
    },
    stop() {
      try {
        masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
        window.setTimeout(() => {
          oscs.forEach((o) => o.stop());
          lfo.stop();
          void ctx.close();
        }, 250);
      } catch {
        // Ignore already-closed audio context
      }
    },
  };
}

export function TvMode({
  items,
  isSignedIn,
  onRequireSignIn,
  onExit,
  onToggleSave,
  onDeadMediaDetected,
}: TvModeProps) {
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());

  // Strictly load ONLY valid motion items (never render broken/missing images)
  const motionMap = useMemo(() => {
    const map = new Map<string, ArchiveItem>();
    for (const item of items) {
      if (
        item.kind === 'motion' &&
        !failedIds.has(item.id) &&
        (item.proceduralPreset || Boolean(item.imageUrl?.trim()))
      ) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [items, failedIds]);

  // Maintain a non-repeating randomized order across all available motion items
  const [shuffledOrder, setShuffledOrder] = useState<string[]>(() =>
    shuffleIds(Array.from(motionMap.keys()))
  );

  useEffect(() => {
    setShuffledOrder((prev) => {
      const validPrev = prev.filter((id) => motionMap.has(id));
      const existingSet = new Set(validPrev);
      const newlyAdded = shuffleIds(
        Array.from(motionMap.keys()).filter((id) => !existingSet.has(id))
      );
      return [...validPrev, ...newlyAdded];
    });
  }, [motionMap]);

  const [cursor, setCursor] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [intervalSec, setIntervalSec] = useState(6);
  const [soundOn, setSoundOn] = useState(false);
  const [progress, setProgress] = useState(0);

  const synthRef = useRef<ReturnType<typeof createAmbientSynth> | null>(null);

  const advanceNext = () => {
    if (shuffledOrder.length <= 1) return;
    setProgress(0);
    setCursor((c) => {
      const next = c + 1;
      if (next >= shuffledOrder.length) {
        // Completed full non-repeating deck -> reshuffle cleanly avoiding immediate repeat
        setShuffledOrder((prev) => {
          const lastId = prev[prev.length - 1];
          const nextDeck = shuffleIds(prev);
          if (nextDeck.length > 1 && nextDeck[0] === lastId) {
            [nextDeck[0], nextDeck[1]] = [nextDeck[1], nextDeck[0]];
          }
          return nextDeck;
        });
        return 0;
      }
      return next;
    });
  };

  const stepPrev = () => {
    if (shuffledOrder.length <= 1) return;
    setProgress(0);
    setCursor((c) => (c - 1 + shuffledOrder.length) % shuffledOrder.length);
  };

  const currentId = shuffledOrder[cursor % Math.max(1, shuffledOrder.length)];
  const currentItem = currentId ? motionMap.get(currentId) : undefined;

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit();
      else if (e.key === 'ArrowRight') advanceNext();
      else if (e.key === 'ArrowLeft') stepPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  // Auto-advance timer
  useEffect(() => {
    if (!isPlaying || shuffledOrder.length <= 1) return;
    const stepMs = 100;
    const totalMs = intervalSec * 1000;
    let elapsed = 0;

    const timer = window.setInterval(() => {
      elapsed += stepMs;
      setProgress(Math.min(100, (elapsed / totalMs) * 100));
      if (elapsed >= totalMs) {
        elapsed = 0;
        advanceNext();
      }
    }, stepMs);

    return () => window.clearInterval(timer);
  });

  // Cleanup Web Audio on unmount
  useEffect(() => {
    return () => {
      synthRef.current?.stop();
      synthRef.current = null;
    };
  }, []);

  const toggleSound = async () => {
    if (soundOn) {
      synthRef.current?.stop();
      synthRef.current = null;
      setSoundOn(false);
      return;
    }

    try {
      const synth = createAmbientSynth();
      if (synth.ctx.state === 'suspended') {
        await synth.ctx.resume();
      }
      synth.setVolume(0.24);
      synthRef.current = synth;
      setSoundOn(true);
    } catch {
      setSoundOn(false);
    }
  };

  if (!currentItem) {
    return (
      <div className="fixed inset-0 z-50 bg-[#050507] text-neutral-100 flex flex-col items-center justify-center p-6">
        <p className="text-sm text-neutral-400">No motion items available for TV stream.</p>
        <button
          type="button"
          onClick={onExit}
          className="mt-4 px-4 py-2 text-xs border border-neutral-700 hover:border-white cursor-pointer"
        >
          Exit TV
        </button>
      </div>
    );
  }

  const formattedIndex = `#${String(currentItem.indexNumber).padStart(4, '0')}`;

  return (
    <div className="fixed inset-0 z-50 bg-[#050507] text-neutral-100 flex flex-col justify-between select-none">
      {/* Top subtle progress bar */}
      <div className="h-0.5 w-full bg-neutral-900">
        <div
          className="h-full bg-rose-600 transition-[width] duration-100 ease-linear"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Top Overlay Bar */}
      <div className="px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs font-mono text-neutral-400">
          <span className="text-white font-semibold tracking-wide">ஒற்றைக்கல் · Ottraikal TV</span>
          <span aria-hidden="true">·</span>
          <span>Motion Only</span>
          <span aria-hidden="true">·</span>
          <span>{formattedIndex}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate max-w-[180px] sm:max-w-xs">
            {currentItem.creator}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShuffledOrder(shuffleIds(Array.from(motionMap.keys())));
              setCursor(0);
              setProgress(0);
            }}
            aria-label="Reshuffle motion order"
            title="Shuffle motion order"
            className="p-2 border border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-500 transition-colors cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleSound}
            className={`px-3 py-1.5 text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
              soundOn
                ? 'border-rose-600 text-rose-400 bg-rose-950/30'
                : 'border-neutral-800 text-neutral-300 hover:border-neutral-500'
            }`}
          >
            {soundOn ? (
              <>
                <Volume2 className="w-3.5 h-3.5" /> Sound On
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" /> Sound Off
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExit}
            aria-label="Exit TV mode"
            className="p-2 border border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-500 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Stage */}
      <div className="flex-1 flex items-center justify-center px-6 py-4 min-h-0">
        {currentItem.proceduralPreset ? (
          <div
            className="w-full max-w-2xl max-h-[72vh] overflow-hidden border border-neutral-900"
            style={{ aspectRatio: currentItem.aspectRatio }}
          >
            <ProceduralVisual preset={currentItem.proceduralPreset} />
          </div>
        ) : currentItem.imageUrl && /\.(mp4|webm|m4v)(\?|$)/i.test(currentItem.imageUrl) ? (
          <video
            key={currentItem.id}
            src={currentItem.imageUrl}
            autoPlay
            loop
            muted
            playsInline
            onError={() => {
              setFailedIds((prev) => new Set(prev).add(currentItem.id));
              onDeadMediaDetected?.(currentItem.id);
              advanceNext();
            }}
            className="max-w-full max-h-[74vh] object-contain"
          />
        ) : (
          <img
            key={currentItem.id}
            src={currentItem.imageUrl}
            alt={currentItem.title}
            referrerPolicy="no-referrer"
            onError={() => {
              setFailedIds((prev) => new Set(prev).add(currentItem.id));
              onDeadMediaDetected?.(currentItem.id);
              advanceNext();
            }}
            onLoad={(e) => {
              if (
                e.currentTarget.naturalWidth < 10 ||
                e.currentTarget.naturalHeight < 10
              ) {
                setFailedIds((prev) => new Set(prev).add(currentItem.id));
                onDeadMediaDetected?.(currentItem.id);
                advanceNext();
                return;
              }
              if (
                currentItem.imageUrl &&
                /media\.tumblr\.com/i.test(currentItem.imageUrl)
              ) {
                const checkId = currentItem.id;
                void verifyUrlIsNotTakedown(currentItem.imageUrl, 'motion').then(
                  (ok) => {
                    if (!ok) {
                      setFailedIds((prev) => new Set(prev).add(checkId));
                      onDeadMediaDetected?.(checkId);
                      advanceNext();
                    }
                  }
                );
              }
            }}
            className="max-w-full max-h-[74vh] object-contain"
          />
        )}
      </div>

      {/* Bottom Minimalist Controls */}
      <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-t border-neutral-900/80 text-xs">
        <div className="min-w-0 flex items-center gap-3">
          <p className="text-neutral-200 font-medium truncate max-w-md">
            {currentItem.title}
          </p>
          <span className="font-mono text-neutral-500">
            {(cursor % Math.max(1, shuffledOrder.length)) + 1} / {shuffledOrder.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={stepPrev}
            aria-label="Previous motion plate"
            className="p-2 border border-neutral-800 text-neutral-300 hover:border-neutral-500 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause stream' : 'Play stream'}
            className="px-3 py-2 border border-neutral-800 text-neutral-200 hover:border-neutral-500 flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" /> Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" /> Play
              </>
            )}
          </button>

          <button
            type="button"
            onClick={advanceNext}
            aria-label="Next motion plate"
            className="p-2 border border-neutral-800 text-neutral-300 hover:border-neutral-500 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <select
            value={intervalSec}
            onChange={(e) => {
              setIntervalSec(Number(e.target.value));
              setProgress(0);
            }}
            aria-label="Slide interval"
            className="px-2.5 py-2 bg-[#050507] border border-neutral-800 text-neutral-300 cursor-pointer"
          >
            <option value={4}>4s pace</option>
            <option value={6}>6s pace</option>
            <option value={10}>10s pace</option>
          </select>

          <button
            type="button"
            onClick={() => {
              if (!isSignedIn) {
                onRequireSignIn();
                return;
              }
              onToggleSave(currentItem.id);
            }}
            aria-label={isSignedIn ? 'Save plate' : 'Sign in to save plate'}
            className={`px-3 py-2 border flex items-center gap-1.5 cursor-pointer ${
              isSignedIn && currentItem.saved
                ? 'border-rose-600 text-rose-500'
                : 'border-neutral-800 text-neutral-300 hover:border-neutral-500'
            }`}
          >
            <Bookmark
              className="w-3.5 h-3.5"
              fill={isSignedIn && currentItem.saved ? 'currentColor' : 'none'}
            />
            {isSignedIn ? (currentItem.saved ? 'Saved' : 'Save') : 'Sign in to Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
