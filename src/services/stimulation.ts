import type { MediaKind, StimulationMetrics } from '../types/archive';

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function clampScore(value: number): number {
  return Math.max(12, Math.min(99, Math.round(value)));
}

export interface AnalysisResult {
  metrics: StimulationMetrics;
  palette: string[];
  vibeScore: number;
  width?: number;
  height?: number;
}

function computeHeuristicFallback(
  seedText: string,
  kind: MediaKind,
  width?: number,
  height?: number
): AnalysisResult {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const n = (offset: number) => ((Math.abs(hash >> offset) % 32) + 60);

  const contrast = clampScore(n(0) + (kind === 'still' ? 6 : 2));
  const complexity = clampScore(n(5) + (kind === 'figure' ? 10 : 4));
  const chroma = clampScore(n(11));
  const symmetry = clampScore(n(17) + (kind === 'figure' ? 8 : 0));

  const bonus = kind === 'motion' ? 5 : kind === 'figure' ? 3 : 0;
  const score = clampScore(
    contrast * 0.34 + complexity * 0.28 + chroma * 0.22 + symmetry * 0.16 + bonus
  );

  return {
    metrics: {
      score,
      contrast,
      complexity,
      chroma,
      symmetry,
      method: 'heuristic',
    },
    palette: ['#141416', '#4A4E58', '#9CA3AF', '#D97706', '#F4F4F5'],
    vibeScore: clampScore(score - 4),
    width,
    height,
  };
}

/**
 * Analyzes an image or GIF frame in-browser using an offscreen HTML5 Canvas.
 * Costs $0 (no server or AI API calls) and extracts real luminance contrast,
 * edge gradient complexity, chromatic discipline, symmetry, 5-color palette,
 * and tonal/structural compatibility with the Archillect + pappater.tumblr.com profile.
 */
export async function analyzeVisualStimulation(
  imageUrl: string,
  kind: MediaKind,
  seedTitle: string
): Promise<AnalysisResult> {
  if (typeof window === 'undefined' || !imageUrl) {
    return computeHeuristicFallback(seedTitle, kind);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    const timer = window.setTimeout(() => {
      resolve(computeHeuristicFallback(seedTitle, kind));
    }, 5500);

    img.onload = () => {
      window.clearTimeout(timer);
      const naturalW = img.naturalWidth || 800;
      const naturalH = img.naturalHeight || 600;

      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(computeHeuristicFallback(seedTitle, kind, naturalW, naturalH));
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const totalPixels = size * size;
        const luminances = new Float32Array(totalPixels);
        const saturations = new Float32Array(totalPixels);
        const colorBuckets = new Map<string, { count: number; r: number; g: number; b: number }>();

        let lumSum = 0;
        let satSum = 0;
        let deepShadowCount = 0;

        for (let i = 0; i < totalPixels; i += 1) {
          const idx = i * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];

          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          luminances[i] = lum;
          lumSum += lum;
          if (lum < 48) deepShadowCount += 1;

          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
          saturations[i] = sat;
          satSum += sat;

          // Quantize to 24-step buckets for dominant palette extraction
          const qr = Math.round(r / 32) * 32;
          const qg = Math.round(g / 32) * 32;
          const qb = Math.round(b / 32) * 32;
          const key = `${qr},${qg},${qb}`;
          const existing = colorBuckets.get(key);
          if (existing) {
            existing.count += 1;
            existing.r += r;
            existing.g += g;
            existing.b += b;
          } else {
            colorBuckets.set(key, { count: 1, r, g, b });
          }
        }

        const lumMean = lumSum / totalPixels;
        let lumVarSum = 0;
        let edgeSum = 0;
        let mirrorDiffSum = 0;

        for (let y = 0; y < size; y += 1) {
          for (let x = 0; x < size; x += 1) {
            const idx = y * size + x;
            const lum = luminances[idx];
            lumVarSum += (lum - lumMean) ** 2;

            if (x < size - 1 && y < size - 1) {
              const gx = Math.abs(luminances[idx + 1] - lum);
              const gy = Math.abs(luminances[idx + size] - lum);
              edgeSum += Math.min(255, gx + gy);
            }

            if (x < size / 2) {
              const mirrorIdx = y * size + (size - 1 - x);
              mirrorDiffSum += Math.abs(lum - luminances[mirrorIdx]);
            }
          }
        }

        const lumStdDev = Math.sqrt(lumVarSum / totalPixels);
        const avgEdge = edgeSum / ((size - 1) * (size - 1));
        const avgSat = satSum / totalPixels;
        const avgMirrorDiff = mirrorDiffSum / (totalPixels / 2);
        const shadowRatio = deepShadowCount / totalPixels;

        // Normalize metrics to 0 - 100 scale tuned for photographic & graphic range
        const contrast = clampScore((lumStdDev / 76) * 100);
        const complexity = clampScore((avgEdge / 42) * 100);
        const chroma = clampScore(Math.max(28, avgSat * 115 + (contrast > 65 ? 18 : 8)));
        const symmetry = clampScore(100 - (avgMirrorDiff / 95) * 100);

        const kindBonus = kind === 'motion' ? 6 : kind === 'figure' ? 4 : 0;
        const score = clampScore(
          contrast * 0.35 + complexity * 0.30 + chroma * 0.20 + symmetry * 0.15 + kindBonus
        );

        // Reference vibe: rewards dramatic chiaroscuro, editorial monochrome or restrained color tension,
        // strong edge structure, and penalizes washed-out / garish oversaturated stock snapshots
        const monochromeOrEditorialBoost = avgSat <= 0.36 ? 12 : avgSat <= 0.62 ? 6 : -10;
        const chiaroscuroBoost = shadowRatio >= 0.15 && contrast >= 60 ? 10 : 0;
        const vibeScore = clampScore(
          contrast * 0.40 +
            complexity * 0.32 +
            symmetry * 0.14 +
            monochromeOrEditorialBoost +
            chiaroscuroBoost +
            (kind === 'motion' ? 5 : 0)
        );

        const sortedBuckets = Array.from(colorBuckets.values())
          .sort((a, b) => b.count - a.count);

        const palette: string[] = [];
        for (const bucket of sortedBuckets) {
          const hex = rgbToHex(
            bucket.r / bucket.count,
            bucket.g / bucket.count,
            bucket.b / bucket.count
          );
          if (!palette.includes(hex)) {
            palette.push(hex);
          }
          if (palette.length === 5) break;
        }

        while (palette.length < 5) {
          palette.push('#27272A');
        }

        resolve({
          metrics: {
            score,
            contrast,
            complexity,
            chroma,
            symmetry,
            method: 'pixel-canvas',
          },
          palette,
          vibeScore,
          width: naturalW,
          height: naturalH,
        });
      } catch {
        resolve(computeHeuristicFallback(seedTitle, kind, naturalW, naturalH));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(computeHeuristicFallback(seedTitle, kind));
    };

    img.src = imageUrl;
  });
}
