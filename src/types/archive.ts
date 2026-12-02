export type MediaKind = 'still' | 'motion' | 'figure';

export type ScrapeSource =
  | 'curated'
  | 'openverse'
  | 'flickr'
  | 'met'
  | 'cleveland'
  | 'nasa'
  | 'artic'
  | 'internetarchive'
  | 'pinterest'
  | 'twitter'
  | 'tumblr'
  | 'reddit'
  | 'local'
  | 'url';

export type ProceduralPreset =
  | 'moire-interference'
  | 'lissajous-oscillator'
  | 'topographic-wave'
  | 'pendulum-harmonograph'
  | 'gravity-orbit-trails'
  | 'chladni-morph-loop'
  | 'spiral-vortex-mesh'
  | 'acoustic-field-fig'
  | 'phase-attractor-fig'
  | 'orbital-inclination-fig';

export interface StimulationMetrics {
  score: number; // 0 - 100 composite visual stimulation score
  contrast: number; // 0 - 100 luminance dynamic range
  complexity: number; // 0 - 100 edge & detail energy
  chroma: number; // 0 - 100 chromatic tension / harmony
  symmetry: number; // 0 - 100 compositional balance
  method: 'pixel-canvas' | 'heuristic';
}

export interface ArchiveItem {
  id: string;
  indexNumber: number;
  title: string;
  creator: string;
  kind: MediaKind;
  source: ScrapeSource;
  sourceLabel: string;
  sourceUrl?: string;
  creditUrl?: string;
  imageUrl?: string;
  proceduralPreset?: ProceduralPreset;
  aspectRatio: string; // e.g. '3/4', '4/3', '1/1', '16/9'
  width?: number;
  height?: number;
  palette: string[]; // Hex colors
  metrics: StimulationMetrics;
  tags: string[];
  curatedAt: string;
  saved: boolean;
}

export interface ScrapeCandidate {
  item: ArchiveItem;
  accepted: boolean;
  reason: string;
}

export type PublicScrapeSource =
  | 'openverse'
  | 'flickr'
  | 'tumblr'
  | 'met'
  | 'cleveland'
  | 'artic';

export interface ScrapeConfig {
  query: string;
  sources: PublicScrapeSource[];
  mediaPreference: 'all' | 'still' | 'motion' | 'figure';
  minScore: number;
  limit: number;
}
