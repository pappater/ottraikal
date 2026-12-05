import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  Shuffle,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { verifyUrlIsNotTakedown } from '../services/scraper';
import type { ArchiveItem } from '../types/archive';
import { CinemaFilterOverlay } from './CinemaFilterOverlay';
import { ProceduralVisual } from './ProceduralVisual';

interface TvModeProps {
  items: ArchiveItem[];
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onExit: () => void;
  onToggleSave: (id: string) => void;
  onDeadMediaDetected?: (id: string) => void;
}

interface FipChannel {
  id: string;
  label: string;
  mood: string;
  streamUrl: string;
  metaStationId: number;
}

interface TvFilterPreset {
  id: string;
  label: string;
  mediaClass: string;
  overlayEnabled: boolean;
}

const TV_FILTERS: TvFilterPreset[] = [
  {
    id: 'silver',
    label: 'Silver Gelatin',
    mediaClass: 'grayscale contrast-[1.16] brightness-[1.04]',
    overlayEnabled: false,
  },
  {
    id: 'classic35',
    label: '35mm Classic',
    mediaClass: 'cinema-grade cinema-gate-drift',
    overlayEnabled: true,
  },
  {
    id: 'noir',
    label: 'Noir B&W',
    mediaClass: 'grayscale contrast-[1.34] brightness-[0.94] cinema-gate-drift',
    overlayEnabled: true,
  },
  {
    id: 'kodachrome',
    label: 'Kodachrome 70s',
    mediaClass: 'contrast-[1.16] saturate-[1.35] sepia-[0.14] cinema-gate-drift',
    overlayEnabled: true,
  },
  {
    id: 'bleach',
    label: 'Bleach Bypass',
    mediaClass: 'contrast-[1.34] saturate-[0.40] brightness-[0.92] cinema-gate-drift',
    overlayEnabled: true,
  },
  {
    id: 'nitrate',
    label: 'Sepia Nitrate',
    mediaClass: 'sepia-[0.58] contrast-[1.18] brightness-[0.94] cinema-gate-drift',
    overlayEnabled: true,
  },
  {
    id: 'midnight',
    label: 'Midnight Blue',
    mediaClass: 'contrast-[1.18] saturate-[0.72] hue-rotate-[-14deg] brightness-[0.92]',
    overlayEnabled: true,
  },
  {
    id: 'raw',
    label: 'Raw Original',
    mediaClass: '',
    overlayEnabled: false,
  },
];

const FIP_CHANNELS: FipChannel[] = [
  {
    id: 'fip',
    label: 'FIP',
    mood: 'Eclectic · Paris',
    streamUrl: 'https://icecast.radiofrance.fr/fip-midfi.mp3',
    metaStationId: 7,
  },
  {
    id: 'fip-jazz',
    label: 'FIP Jazz',
    mood: 'Warm brass & modal jazz',
    streamUrl: 'https://icecast.radiofrance.fr/fipjazz-midfi.mp3',
    metaStationId: 65,
  },
  {
    id: 'fip-groove',
    label: 'FIP Groove',
    mood: 'Soul, funk & downtempo',
    streamUrl: 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3',
    metaStationId: 66,
  },
  {
    id: 'fip-world',
    label: 'FIP Monde',
    mood: 'Acoustic world & bossa',
    streamUrl: 'https://icecast.radiofrance.fr/fipworld-midfi.mp3',
    metaStationId: 69,
  },
  {
    id: 'fip-nouveautes',
    label: 'FIP Nouveautés',
    mood: 'Fresh nocturnal cuts',
    streamUrl: 'https://icecast.radiofrance.fr/fipnouveautes-midfi.mp3',
    metaStationId: 70,
  },
  {
    id: 'fip-fr',
    label: 'FIP Sacré Français',
    mood: 'French chanson & synth',
    streamUrl: 'https://icecast.radiofrance.fr/fipsacrefrancais-midfi.mp3',
    metaStationId: 68,
  },
];

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Fallback warm ambient pad only if live FIP Radio France streams cannot connect.
 */
function createAmbientFallbackSynth() {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.001;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 390;
  filter.Q.value = 1.2;

  filter.connect(masterGain);
  masterGain.connect(ctx.destination);

  const freqs = [65.41, 98.0, 155.56, 196.0, 233.08];
  const oscs: OscillatorNode[] = [];

  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator();
    const voiceGain = ctx.createGain();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.value = f;
    voiceGain.gain.value = idx === 0 ? 0.22 : 0.09;
    osc.connect(voiceGain);
    voiceGain.connect(filter);
    osc.start();
    oscs.push(osc);
  });

  return {
    ctx,
    setVolume(level: number) {
      masterGain.gain.setTargetAtTime(level, ctx.currentTime, 0.35);
    },
    stop() {
      try {
        masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
        window.setTimeout(() => {
          oscs.forEach((o) => o.stop());
          void ctx.close();
        }, 240);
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
  const containerRef = useRef<HTMLDivElement | null>(null);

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
  const [intervalSec, setIntervalSec] = useState(5);
  const [filterId, setFilterId] = useState<string>('silver');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);

  // FIP Radio France state — defaults to main FIP station & autoplays on switch to TV
  const [soundOn, setSoundOn] = useState(true);
  const [channelId, setChannelId] = useState<string>('fip');
  const [nowPlaying, setNowPlaying] = useState<string>('');
  const [audioFallbackActive, setAudioFallbackActive] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const synthRef = useRef<ReturnType<typeof createAmbientFallbackSynth> | null>(null);
  const hideHudTimerRef = useRef<number | null>(null);

  const activeChannel = useMemo(
    () => FIP_CHANNELS.find((c) => c.id === channelId) ?? FIP_CHANNELS[0],
    [channelId]
  );
  const activeFilter = useMemo(
    () => TV_FILTERS.find((f) => f.id === filterId) ?? TV_FILTERS[0],
    [filterId]
  );

  const deckLength = shuffledOrder.length;
  const currentId = shuffledOrder[cursor % Math.max(1, deckLength)];
  const currentItem = currentId ? motionMap.get(currentId) : undefined;
  const nextId =
    deckLength > 1 ? shuffledOrder[(cursor + 1) % deckLength] : undefined;
  const nextItem = nextId ? motionMap.get(nextId) : undefined;

  const advanceNext = useCallback(() => {
    if (deckLength <= 1) return;
    setCursor((c) => {
      const next = c + 1;
      if (next >= deckLength) {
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
  }, [deckLength]);

  const stepPrev = useCallback(() => {
    if (deckLength <= 1) return;
    setCursor((c) => (c - 1 + deckLength) % deckLength);
  }, [deckLength]);

  const revealHud = useCallback(() => {
    setHudVisible(true);
    if (hideHudTimerRef.current) {
      window.clearTimeout(hideHudTimerRef.current);
    }
    hideHudTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 3600);
  }, []);

  useEffect(() => {
    revealHud();
    return () => {
      if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
    };
  }, [revealHud]);

  // Fixed auto-advance timer
  useEffect(() => {
    if (!isPlaying || deckLength <= 1) return;
    const timer = window.setTimeout(() => {
      advanceNext();
    }, intervalSec * 1000);

    return () => window.clearTimeout(timer);
  }, [isPlaying, intervalSec, deckLength, cursor, advanceNext]);

  // Safety watchdog if a remote motion clip stalls loading > 14s
  useEffect(() => {
    if (!isPlaying || !currentItem || deckLength <= 1) return;
    const stallTimer = window.setTimeout(() => {
      advanceNext();
    }, Math.max(14000, intervalSec * 1000 + 8000));
    return () => window.clearTimeout(stallTimer);
  }, [isPlaying, currentItem, deckLength, intervalSec, advanceNext]);

  // Preload next image/gif in background
  useEffect(() => {
    if (
      !nextItem?.imageUrl ||
      nextItem.proceduralPreset ||
      /\.(mp4|webm|m4v)(\?|$)/i.test(nextItem.imageUrl)
    ) {
      return;
    }
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = nextItem.imageUrl;
  }, [nextItem]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      revealHud();
      if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else onExit();
      } else if (e.key === 'ArrowRight') advanceNext();
      else if (e.key === 'ArrowLeft') stepPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [advanceNext, stepPrev, onExit, revealHud, settingsOpen]);

  // Sync browser Fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Safe fallback inside restricted iframes
    }
  };

  // Poll live FIP Radio France track metadata when sound is active
  useEffect(() => {
    if (!soundOn) {
      setNowPlaying('');
      return;
    }
    let cancelled = false;

    const loadMeta = async () => {
      try {
        const res = await fetch(
          `https://api.radiofrance.fr/livemeta/pull/${activeChannel.metaStationId}`,
          { cache: 'no-store' }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          levels?: Array<{ items?: string[] }>;
          steps?: Record<string, { title?: string; authors?: string }>;
        };
        const ids = data?.levels?.[0]?.items || [];
        for (let i = ids.length - 1; i >= 0; i -= 1) {
          const step = data?.steps?.[ids[i]];
          if (step?.title && step?.authors) {
            if (!cancelled) setNowPlaying(`${step.authors} — ${step.title}`);
            return;
          }
          if (step?.title) {
            if (!cancelled) setNowPlaying(step.title);
            return;
          }
        }
      } catch {
        // Ignore metadata fetch errors
      }
    };

    void loadMeta();
    const id = window.setInterval(() => void loadMeta(), 35000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [soundOn, activeChannel]);

  const stopAllAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    synthRef.current?.stop();
    synthRef.current = null;
    setAudioFallbackActive(false);
  }, []);

  const startFipChannel = useCallback(async (channel: FipChannel) => {
    synthRef.current?.stop();
    synthRef.current = null;
    setAudioFallbackActive(false);

    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.crossOrigin = 'anonymous';
      audioRef.current.volume = 0.72;
    }

    const audio = audioRef.current;
    audio.src = channel.streamUrl;
    try {
      await audio.play();
      setSoundOn(true);
    } catch {
      try {
        const synth = createAmbientFallbackSynth();
        if (synth.ctx.state === 'suspended') await synth.ctx.resume();
        synth.setVolume(0.2);
        synthRef.current = synth;
        setAudioFallbackActive(true);
        setSoundOn(true);
      } catch {
        setSoundOn(false);
      }
    }
  }, []);

  // Auto-play FIP Radio France immediately when switching to TV Mode
  useEffect(() => {
    void startFipChannel(FIP_CHANNELS[0]);
    return () => {
      stopAllAudio();
    };
  }, [startFipChannel, stopAllAudio]);

  const toggleSound = async () => {
    if (soundOn) {
      stopAllAudio();
      setSoundOn(false);
      return;
    }
    await startFipChannel(activeChannel);
  };

  const handleSelectChannel = async (channel: FipChannel) => {
    setChannelId(channel.id);
    await startFipChannel(channel);
  };

  if (!currentItem) {
    return (
      <div className="fixed inset-0 z-50 bg-[#050507] text-neutral-100 flex flex-col items-center justify-center p-6">
        <p className="text-sm text-neutral-400">
          No motion loops available for TV stream.
        </p>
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
  const overlayOpacityClass =
    hudVisible || settingsOpen || !isPlaying
      ? 'opacity-100'
      : 'opacity-25 hover:opacity-100';

  return (
    <div
      ref={containerRef}
      onMouseMove={revealHud}
      onTouchStart={revealHud}
      className="fixed inset-0 z-50 bg-[#050507] text-neutral-100 select-none overflow-hidden"
    >
      {/* Archillect-Style Ambient Blurred Clone Backdrop + Undistorted Foreground Stage (z-0) */}
      <div className="absolute inset-0 z-0 overflow-hidden bg-[#050507]">
        {/* Blurred Full-Width Cloned Background Layer */}
        {currentItem.proceduralPreset ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full scale-125 blur-3xl brightness-[0.42] saturate-125 overflow-hidden"
          >
            <ProceduralVisual preset={currentItem.proceduralPreset} />
          </div>
        ) : currentItem.imageUrl &&
          /\.(mp4|webm|m4v)(\?|$)/i.test(currentItem.imageUrl) ? (
          <video
            key={`bg-${currentItem.id}`}
            src={currentItem.imageUrl}
            autoPlay
            loop
            muted
            playsInline
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-3xl brightness-[0.42] ${
              filterId === 'noir' || filterId === 'silver' ? 'grayscale' : 'saturate-125'
            }`}
          />
        ) : currentItem.imageUrl ? (
          <img
            key={`bg-${currentItem.id}`}
            src={currentItem.imageUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className={`pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-3xl brightness-[0.42] ${
              filterId === 'noir' || filterId === 'silver' ? 'grayscale' : 'saturate-125'
            }`}
          />
        ) : null}

        {/* Crisp True-Aspect Foreground Layer */}
        <div className="relative z-[1] w-full h-full flex items-center justify-center">
          {currentItem.proceduralPreset ? (
            <div
              className={`w-full h-full max-w-full max-h-full overflow-hidden drop-shadow-[0_24px_60px_rgba(0,0,0,0.85)] ${activeFilter.mediaClass}`}
              style={{ aspectRatio: currentItem.aspectRatio }}
            >
              <ProceduralVisual preset={currentItem.proceduralPreset} />
            </div>
          ) : currentItem.imageUrl &&
            /\.(mp4|webm|m4v)(\?|$)/i.test(currentItem.imageUrl) ? (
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
              className={`w-full h-full object-contain drop-shadow-[0_24px_60px_rgba(0,0,0,0.85)] ${activeFilter.mediaClass}`}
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
              className={`w-full h-full object-contain drop-shadow-[0_24px_60px_rgba(0,0,0,0.85)] ${activeFilter.mediaClass}`}
            />
          )}
        </div>

        <CinemaFilterOverlay
          variant="player"
          enabled={activeFilter.overlayEnabled}
        />
      </div>

      {/* Top Z-Indexed Minimal Floating Header (z-20) */}
      <div
        className={`pointer-events-none fixed inset-x-0 top-0 z-20 px-4 sm:px-6 pt-4 pb-10 bg-gradient-to-b from-black/70 via-black/25 to-transparent flex items-center justify-between gap-4 transition-opacity duration-300 ${overlayOpacityClass}`}
      >
        <div className="pointer-events-auto flex items-center gap-2.5 text-xs font-mono text-neutral-300 min-w-0">
          <span className="text-white font-semibold tracking-wide shrink-0">
            ஒற்றைக்கல் TV
          </span>
          <span aria-hidden="true" className="text-neutral-500">
            ·
          </span>
          <span className="shrink-0">{formattedIndex}</span>
          <span aria-hidden="true" className="text-neutral-500 hidden sm:inline">
            ·
          </span>
          <span className="truncate max-w-[160px] sm:max-w-xs hidden sm:inline text-neutral-400">
            {currentItem.creator}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSound}
            className={`px-2.5 py-1.5 text-xs font-medium backdrop-blur-md border flex items-center gap-1.5 transition-colors cursor-pointer ${
              soundOn
                ? 'border-rose-500/80 text-rose-300 bg-black/70'
                : 'border-white/15 text-neutral-200 bg-black/50 hover:border-white/40'
            }`}
            title={`Stream ${activeChannel.label} · Radio France`}
          >
            {soundOn ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span className="whitespace-nowrap">
              {soundOn ? activeChannel.label : 'FIP Radio'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-label="TV Filters & FIP Radio settings"
            aria-expanded={settingsOpen}
            className={`p-2 backdrop-blur-md border transition-colors cursor-pointer ${
              settingsOpen
                ? 'border-white/60 text-white bg-black/80'
                : 'border-white/15 text-neutral-200 bg-black/50 hover:border-white/40'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleBrowserFullscreen}
            aria-label={
              isBrowserFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'
            }
            className="p-2 backdrop-blur-md border border-white/15 text-neutral-200 bg-black/50 hover:border-white/40 transition-colors cursor-pointer"
          >
            {isBrowserFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onExit}
            aria-label="Exit TV mode"
            className="p-2 backdrop-blur-md border border-white/15 text-neutral-200 bg-black/50 hover:border-white/40 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Z-Indexed Minimal Settings Popover (z-30) */}
      {settingsOpen && (
        <div className="fixed top-16 right-4 sm:right-6 z-30 w-80 max-h-[80vh] overflow-y-auto bg-[#0B0B0F]/95 backdrop-blur-xl border border-white/15 p-4 text-xs shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <span className="font-mono uppercase tracking-wider text-[11px] text-neutral-300">
              TV Filters & FIP Radio
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Visual Film Filters */}
          <div>
            <span className="block text-neutral-400 mb-2">
              Cinema Filter
            </span>
            <div className="grid grid-cols-2 gap-1">
              {TV_FILTERS.map((preset) => {
                const selected = preset.id === activeFilter.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setFilterId(preset.id)}
                    className={`px-2 py-1.5 text-left border transition-colors cursor-pointer truncate ${
                      selected
                        ? 'border-white text-white bg-white/10'
                        : 'border-white/10 text-neutral-300 hover:border-white/30'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Curated FIP Radio France Station Selector */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-neutral-400 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-rose-500" />
                FIP Radio France
              </span>
              {soundOn && (
                <button
                  type="button"
                  onClick={toggleSound}
                  className="text-[11px] text-neutral-400 hover:text-white underline cursor-pointer"
                >
                  Mute
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-1">
              {FIP_CHANNELS.map((ch) => {
                const selected = ch.id === activeChannel.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => void handleSelectChannel(ch)}
                    className={`w-full text-left px-2.5 py-1.5 border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      selected
                        ? 'border-rose-500/80 bg-rose-950/30 text-white'
                        : 'border-white/10 text-neutral-300 hover:border-white/30'
                    }`}
                  >
                    <span className="font-medium truncate">{ch.label}</span>
                    <span className="text-[10px] text-neutral-400 truncate">
                      {ch.mood}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Slide Pace */}
          <div>
            <span className="block text-neutral-400 mb-2">
              Motion interval
            </span>
            <div className="grid grid-cols-4 gap-1">
              {[3, 5, 8, 12].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setIntervalSec(sec)}
                  className={`py-1.5 font-mono border transition-colors cursor-pointer ${
                    intervalSec === sec
                      ? 'border-white text-white bg-white/10'
                      : 'border-white/10 text-neutral-400 hover:border-white/30'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                setShuffledOrder(shuffleIds(Array.from(motionMap.keys())));
                setCursor(0);
              }}
              className="flex-1 py-1.5 border border-white/15 text-neutral-200 hover:border-white/40 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" /> Reshuffle
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isSignedIn) {
                  onRequireSignIn();
                  return;
                }
                onToggleSave(currentItem.id);
              }}
              className={`flex-1 py-1.5 border flex items-center justify-center gap-1.5 cursor-pointer ${
                isSignedIn && currentItem.saved
                  ? 'border-rose-500 text-rose-400'
                  : 'border-white/15 text-neutral-200 hover:border-white/40'
              }`}
            >
              <Bookmark
                className="w-3.5 h-3.5"
                fill={isSignedIn && currentItem.saved ? 'currentColor' : 'none'}
              />
              {isSignedIn ? (currentItem.saved ? 'Saved' : 'Save') : 'Save'}
            </button>
          </div>
        </div>
      )}

      {/* Bottom Z-Indexed Minimal Floating Controls (z-20) */}
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 sm:px-6 pb-4 pt-12 bg-gradient-to-t from-black/75 via-black/30 to-transparent flex flex-wrap items-end justify-between gap-4 text-xs transition-opacity duration-300 ${overlayOpacityClass}`}
      >
        <div className="pointer-events-auto min-w-0 space-y-0.5 max-w-xl">
          <div className="flex items-center gap-2.5">
            <p className="text-neutral-100 font-medium truncate">
              {currentItem.title}
            </p>
            <span className="font-mono text-[11px] text-neutral-400 shrink-0">
              {(cursor % Math.max(1, deckLength)) + 1} / {deckLength}
            </span>
          </div>
          {soundOn && (
            <p className="text-[11px] font-mono text-rose-300/90 truncate">
              ♪ {activeChannel.label}
              {audioFallbackActive
                ? ' · Ambient fallback'
                : nowPlaying
                ? ` · ${nowPlaying}`
                : ' · Radio France Live'}
            </p>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={stepPrev}
            aria-label="Previous motion plate"
            className="p-2 backdrop-blur-md border border-white/15 text-neutral-200 bg-black/50 hover:border-white/40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause stream' : 'Play stream'}
            className="px-3 py-2 backdrop-blur-md border border-white/15 text-neutral-100 bg-black/50 hover:border-white/40 flex items-center gap-1.5 cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={advanceNext}
            aria-label="Next motion plate"
            className="p-2 backdrop-blur-md border border-white/15 text-neutral-200 bg-black/50 hover:border-white/40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
