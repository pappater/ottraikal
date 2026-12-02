import { useState } from 'react';
import {
  CheckCircle2,
  Link2,
  Loader2,
  Plus,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  ingestExternalUrl,
  ingestLocalFile,
  runAutonomousScrape,
} from '../services/scraper';
import type {
  ArchiveItem,
  PublicScrapeSource,
  ScrapeCandidate,
  ScrapeConfig,
} from '../types/archive';

interface ScraperPanelProps {
  existingItems: ArchiveItem[];
  isSignedIn: boolean;
  onAddItems: (items: ArchiveItem[]) => void;
  onInspectItem: (item: ArchiveItem) => void;
}

const ARCHITECTURE_TOPICS = [
  'brutalist architecture',
  'liminal space',
  'monochrome minimalism',
  'high contrast shadow',
  'kinetic sculpture',
  'optical geometry',
  'megalophobia',
  'wave interference',
];

const ART_AND_FORM_TOPICS = [
  'cubist art',
  'balinese mask',
  'retrofuturism',
  'pulp sci-fi illustration',
  'surrealist mask',
  'geometric cubism',
  'biomechanical surrealism',
  'occult engraving',
  'editorial illustration',
  'surreal collage',
  'avant garde photography',
  '3d surreal render',
  'cybernetic anatomy',
  'monochrome surrealism',
];

export function ScraperPanel({
  existingItems,
  isSignedIn,
  onAddItems,
  onInspectItem,
}: ScraperPanelProps) {
  const [query, setQuery] = useState('brutalist architecture');
  const [sources, setSources] = useState<PublicScrapeSource[]>([
    'flickr',
    'tumblr',
    'openverse',
    'met',
    'cleveland',
    'artic',
  ]);
  const [mediaPreference, setMediaPreference] =
    useState<ScrapeConfig['mediaPreference']>('all');
  const [minScore, setMinScore] = useState(68);
  const [isRunning, setIsRunning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [candidates, setCandidates] = useState<ScrapeCandidate[]>([]);
  const [errors, setErrors] = useState<string[]>([]);

  // Local / Social / Direct URL ingestion state
  const [directUrl, setDirectUrl] = useState('');
  const [creditUrl, setCreditUrl] = useState('');
  const [creatorCredit, setCreatorCredit] = useState('');
  const [directTitle, setDirectTitle] = useState('');
  const [ingestingManual, setIngestingManual] = useState(false);
  const [manualMessage, setManualMessage] = useState<string | null>(null);
  const [failedCandidateIds, setFailedCandidateIds] = useState<Set<string>>(
    () => new Set()
  );

  const nextIndex =
    existingItems.reduce((max, it) => Math.max(max, it.indexNumber), 0) + 1;

  const toggleSource = (src: PublicScrapeSource) => {
    setSources((prev) =>
      prev.includes(src)
        ? prev.length > 1
          ? prev.filter((s) => s !== src)
          : prev
        : [...prev, src]
    );
  };

  const handleRunScrape = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim() || isRunning) return;

    setIsRunning(true);
    setErrors([]);
    setProgressText('Connecting to open-access archives...');

    try {
      const { candidates: found, errors: scrapeErrors } =
        await runAutonomousScrape(
          {
            query: query.trim(),
            sources,
            mediaPreference,
            minScore,
            limit: 12,
          },
          nextIndex,
          existingItems,
          setProgressText
        );

      setCandidates(found);
      setErrors(scrapeErrors);

      const accepted = found.filter((c) => c.accepted).map((c) => c.item);
      if (accepted.length > 0) {
        onAddItems(accepted);
      }
      setProgressText(
        found.length === 0
          ? 'No unseen candidates returned for this query.'
          : `Analyzed ${found.length} unique plates · Added ${accepted.length} scoring ${minScore}+ to the stream.`
      );
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : 'Unable to complete scrape.',
      ]);
    } finally {
      setIsRunning(false);
    }
  };

  const handleKeepSkipped = (candidateIndex: number) => {
    const target = candidates[candidateIndex];
    if (!target || target.accepted) return;

    const updatedItem: ArchiveItem = {
      ...target.item,
      saved: isSignedIn,
      indexNumber: nextIndex,
    };

    onAddItems([updatedItem]);
    setCandidates((prev) =>
      prev.map((c, idx) =>
        idx === candidateIndex
          ? { item: updatedItem, accepted: true, reason: 'Added to stream' }
          : c
      )
    );
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIngestingManual(true);
    setManualMessage(null);
    try {
      const imported: ArchiveItem[] = [];
      let idx = nextIndex;
      for (const file of Array.from(files).slice(0, 8)) {
        const item = await ingestLocalFile(file, idx++, creatorCredit, isSignedIn);
        imported.push(item);
      }
      onAddItems(imported);
      setManualMessage(
        `Scored & added ${imported.length} local ${
          imported.length === 1 ? 'plate' : 'plates'
        } to the stream.`
      );
    } catch {
      setManualMessage('Could not read one or more selected files.');
    } finally {
      setIngestingManual(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUrl.trim()) return;
    setIngestingManual(true);
    setManualMessage(null);
    try {
      new URL(directUrl.trim());
      if (creditUrl.trim()) new URL(creditUrl.trim());
      const imported = await ingestExternalUrl(
        {
          imageUrl: directUrl,
          title: directTitle,
          creator: creatorCredit,
          creditUrl,
          saveToVault: isSignedIn,
        },
        nextIndex
      );
      onAddItems(imported);
      setDirectUrl('');
      setCreditUrl('');
      setCreatorCredit('');
      setDirectTitle('');
      setManualMessage(
        imported.length === 1
          ? `Scored ${imported[0].metrics.score}/100 and added "${imported[0].title}" (Credit: ${imported[0].creator}).`
          : `Added ${imported.length} plates from ${imported[0].sourceLabel} (Credit: ${imported[0].creator}).`
      );
    } catch (err) {
      setManualMessage(
        err instanceof Error
          ? err.message
          : 'Please enter a valid http(s) Twitter/X, Tumblr, Pinterest, Flickr, or image URL.'
      );
    } finally {
      setIngestingManual(false);
    }
  };

  return (
    <section className="space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 cols: Autonomous Open-Access Scraper */}
        <form
          onSubmit={handleRunScrape}
          className="lg:col-span-7 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D10] p-6 sm:p-8 space-y-6"
        >
          <div>
            <h2 className="font-display text-2xl font-semibold text-neutral-950 dark:text-neutral-50">
              01. Autonomous Open-Access Scraper
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1.5 leading-relaxed">
              Queries zero-cost public photography, museum, and open-access archives directly from your browser without repeats. Each candidate is scored via HTML5 Canvas for contrast, edge complexity, and chromatic balance.
            </p>
          </div>

          {/* Search Query */}
          <div>
            <label
              htmlFor="scrape-query"
              className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2"
            >
              Visual Topic or Subject
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="scrape-query"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. brutalist architecture, cubist art, kinetic sculpture"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-200"
                />
              </div>
              <button
                type="submit"
                disabled={isRunning}
                className="px-5 py-2.5 text-xs font-semibold bg-neutral-950 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-rose-600 dark:hover:bg-rose-600 dark:hover:text-white disabled:opacity-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isRunning ? 'Scraping & Scoring...' : 'Run Visual Scrape'}
              </button>
            </div>

            <div className="mt-3 space-y-2 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Architecture & Form:
                </span>
                {ARCHITECTURE_TOPICS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuery(preset)}
                    className="hover:text-neutral-950 dark:hover:text-neutral-100 underline decoration-neutral-300 dark:decoration-neutral-700 underline-offset-4 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                <span className="font-medium text-neutral-700 dark:text-neutral-300">
                  Art, Sci-Fi & Surrealism:
                </span>
                {ART_AND_FORM_TOPICS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuery(preset)}
                    className="hover:text-neutral-950 dark:hover:text-neutral-100 underline decoration-neutral-300 dark:decoration-neutral-700 underline-offset-4 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Sources + Format Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <span className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2.5">
                Free Public Sources
              </span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'flickr', label: 'Flickr' },
                    { id: 'tumblr', label: 'Tumblr' },
                    { id: 'openverse', label: 'Openverse' },
                    { id: 'met', label: 'The Met' },
                    { id: 'cleveland', label: 'Cleveland Art' },
                    { id: 'artic', label: 'Art Institute' },
                  ] as const
                ).map((src) => {
                  const active = sources.includes(src.id);
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => toggleSource(src.id)}
                      className={`px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-neutral-950 text-white border-neutral-950 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100'
                          : 'bg-transparent text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700 hover:border-neutral-900 dark:hover:border-neutral-300'
                      }`}
                    >
                      {src.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-2.5">
                Media Class
              </span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'still', label: 'Stills' },
                    { id: 'motion', label: 'Motion / GIFs' },
                    { id: 'figure', label: 'Figures' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setMediaPreference(mode.id)}
                    className={`px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mediaPreference === mode.id
                        ? 'bg-neutral-950 text-white border-neutral-950 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100'
                        : 'bg-transparent text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700 hover:border-neutral-900 dark:hover:border-neutral-300'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Threshold Slider */}
          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between text-xs mb-2">
              <label
                htmlFor="threshold-slider"
                className="font-medium text-neutral-700 dark:text-neutral-300"
              >
                Minimum Visual Stimulation Threshold
              </label>
              <span className="font-mono text-neutral-950 dark:text-neutral-100">
                {minScore} / 100
              </span>
            </div>
            <input
              id="threshold-slider"
              type="range"
              min={45}
              max={90}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="w-full accent-rose-600 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
              <span>45 (Broad discovery)</span>
              <span>70 (Balanced filter)</span>
              <span>90 (Strictest contrast)</span>
            </div>
          </div>

          {(progressText || errors.length > 0) && (
            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 text-xs space-y-1.5">
              {progressText && (
                <p className="text-neutral-800 dark:text-neutral-200 font-medium">
                  {progressText}
                </p>
              )}
              {errors.map((err, i) => (
                <p key={i} className="text-rose-600 dark:text-rose-400">
                  {err}
                </p>
              ))}
            </div>
          )}
        </form>

        {/* Right 5 cols: Twitter/X, Tumblr, Pinterest & Local Ingestion */}
        <div className="lg:col-span-5 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D10] p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="font-display text-2xl font-semibold text-neutral-950 dark:text-neutral-50">
              02. Social & URL Scraper
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1.5 leading-relaxed">
              Paste a Twitter/X post URL, Tumblr post URL, Pinterest image (<code className="font-mono text-xs">i.pinimg.com</code>), Flickr image, or local file to extract media with creator credit.
            </p>
          </div>

          {/* Social / Direct URL with Credit form */}
          <form onSubmit={handleUrlSubmit} className="space-y-3">
            <div className="relative">
              <Link2 className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://x.com/.../status/... or tumblr.com/post/... or i.pinimg.com/..."
                aria-label="Twitter, Tumblr, Pinterest, Flickr, or direct image URL"
                className="w-full pl-9 pr-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-200"
              />
            </div>

            <input
              type="url"
              value={creditUrl}
              onChange={(e) => setCreditUrl(e.target.value)}
              placeholder="Original Pin / Credit URL (e.g. https://pinterest.com/pin/...)"
              aria-label="Original Pin or creator credit URL"
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-200"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={creatorCredit}
                onChange={(e) => setCreatorCredit(e.target.value)}
                placeholder="Creator / Artist credit"
                aria-label="Creator or artist credit"
                className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-200"
              />
              <input
                type="text"
                value={directTitle}
                onChange={(e) => setDirectTitle(e.target.value)}
                placeholder="Plate title"
                aria-label="Plate title"
                className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-200"
              />
            </div>

            <button
              type="submit"
              disabled={ingestingManual || !directUrl.trim()}
              className="w-full px-4 py-2.5 text-xs font-semibold bg-neutral-950 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-rose-600 dark:hover:bg-rose-600 dark:hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSignedIn ? 'Analyze, Add & Save with Credit' : 'Analyze & Add to Stream'}
            </button>
          </form>

          {/* File drop / picker */}
          <label className="block border border-dashed border-neutral-300 dark:border-neutral-700 hover:border-neutral-950 dark:hover:border-neutral-300 p-5 text-center transition-colors cursor-pointer">
            <Upload className="w-5 h-5 mx-auto text-neutral-500 dark:text-neutral-400 mb-2" />
            <span className="block text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Or Upload Images, GIFs, or SVG Figures
            </span>
            <span className="block text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Uses the Creator credit above if filled in
            </span>
            <input
              type="file"
              accept="image/*,.gif,.svg"
              multiple
              disabled={ingestingManual}
              onChange={(e) => handleFileUpload(e.target.files)}
              className="sr-only"
            />
          </label>

          {manualMessage && (
            <p className="text-xs text-neutral-800 dark:text-neutral-200 pt-2 border-t border-neutral-200 dark:border-neutral-800">
              {manualMessage}
            </p>
          )}
        </div>
      </div>

      {/* Scrape Candidate Triage Grid */}
      {candidates.length > 0 && (
        <div className="pt-8 border-t border-neutral-200 dark:border-neutral-800 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <h3 className="font-display text-xl font-semibold text-neutral-950 dark:text-neutral-50">
                Latest Scrape Triage
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Items meeting {minScore}+ stimulation were added to the stream. You can manually add any filtered candidate below.
              </p>
            </div>
            <span className="font-mono text-xs text-neutral-600 dark:text-neutral-400">
              {candidates.filter((c) => c.accepted).length} accepted ·{' '}
              {candidates.filter((c) => !c.accepted).length} filtered
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {candidates.map((cand, idx) => {
              if (!cand.item.imageUrl || failedCandidateIds.has(cand.item.id)) {
                return null;
              }
              return (
              <div
                key={cand.item.id}
                className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0D10] flex flex-col justify-between"
              >
                <button
                  type="button"
                  onClick={() => onInspectItem(cand.item)}
                  className="block w-full aspect-[4/3] overflow-hidden bg-neutral-100 dark:bg-neutral-900 cursor-zoom-in"
                >
                  <img
                    src={cand.item.imageUrl}
                    alt={cand.item.title}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedCandidateIds((prev) => new Set(prev).add(cand.item.id))
                    }
                    className="w-full h-full object-cover"
                  />
                </button>

                <div className="p-4 space-y-3">
                  <div>
                    <p className="text-sm font-medium text-neutral-950 dark:text-neutral-100 line-clamp-1">
                      {cand.item.title}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {cand.item.sourceLabel} ·{' '}
                      <span className="font-mono">
                        {cand.item.metrics.score} pts
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    {cand.accepted ? (
                      <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Added to stream
                      </span>
                    ) : (
                      <>
                        <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                          <XCircle className="w-3.5 h-3.5" />
                          {cand.reason.includes('Off-vibe') ? 'Off-vibe' : `Below ${minScore}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleKeepSkipped(idx)}
                          className="text-xs font-semibold text-neutral-950 dark:text-neutral-100 hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Keep
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
