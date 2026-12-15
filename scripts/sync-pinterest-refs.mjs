#!/usr/bin/env node
/**
 * Daily Pinterest Reference Learner for the O Engine.
 * Tracks https://in.pinterest.com/pratantada/xkiopechirom/ without posting any pins to the live feed.
 *
 * Behavior:
 * - On initial run: ingests all visible pins + board topic signals into src/config/o-engine-profile.json
 *   and records their unique pin keys in seenPinKeys.
 * - On subsequent daily runs: detects newly added pins not in seenPinKeys, extracts their visual DNA
 *   (dominant palette family, lightness, aspect ratio, plus optional Gemini Flash tag extraction if
 *   GEMINI_API_KEY is configured), updates the O Engine reference profile, and appends seenPinKeys.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const PROFILE_PATH = path.resolve(process.cwd(), 'src', 'config', 'o-engine-profile.json');
const BOARD_URL = (
  process.env.PINTEREST_BOARD_URL || 'https://in.pinterest.com/pratantada/xkiopechirom/'
).trim();
const BOARD_RSS_URL = (
  process.env.PINTEREST_BOARD_RSS || 'https://www.pinterest.com/pratantada/xkiopechirom.rss'
).trim();

const BASE_VISUAL_KEYWORDS = [
  'polish poster design',
  'torn paper collage',
  'risograph exhibition poster',
  'swiss typography ephemera',
  'japanese woodblock creature print',
  'folk art mask poster',
  'weathered newsprint collage',
  'coarse halftone screenprint',
  'red and black poster art',
  '35mm documentary photography',
  'poetic window light still life',
  'underground comix illustration',
  'cubist inspired art',
  'frank r. paul retrofuturism',
];

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  const n = parseInt(clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h / 6) * 360, s, l };
}

function classifyToneAndQueries(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return { tone: 'ink', luma: 0.5, queries: [] };
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const luma = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;

  if (s < 0.14) {
    if (l < 0.35) {
      return {
        tone: 'monochrome-ink',
        luma,
        queries: ['monochrome halftone print', 'charcoal archival photography'],
      };
    }
    return {
      tone: 'aged-paper',
      luma,
      queries: ['weathered newsprint collage', 'editorial print ephemera'],
    };
  }
  if (h < 22 || h >= 335) {
    return {
      tone: 'vermilion-oxblood',
      luma,
      queries: ['red and black screenprint poster', 'risograph print design'],
    };
  }
  if (h < 68) {
    return {
      tone: 'ochre-vellum',
      luma,
      queries: ['vintage woodblock poster', 'folk art mask collage'],
    };
  }
  if (h < 170) {
    return {
      tone: 'olive-emerald',
      luma,
      queries: ['risograph exhibition poster', 'surreal zine illustration'],
    };
  }
  return {
    tone: 'cobalt-cyan',
    luma,
    queries: ['japanese woodblock print', 'two color risograph print'],
  };
}

function extractBoardKeywordsFromHtml(html) {
  const title = html.match(/<title>([^<]+)<\/title>/i)?.[1] || '';
  const pipePart = title.includes('|') ? title.split('|').slice(1).join(' ') : '';
  return pipePart
    .split(',')
    .map((s) => s.replace(/&amp;/g, '&').trim().toLowerCase())
    .filter((s) => s.length >= 3 && s.length <= 48);
}

function extractPinsFromHtml(html) {
  const pins = new Map();
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const s of scripts) {
    if (!s.includes('dominant_color')) continue;
    try {
      const parsed = JSON.parse(s);
      const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (node.id && node.images && (node.image_signature || node.dominant_color)) {
          const orig = node.images?.orig || node.images?.['736x'] || node.images?.['474x'];
          const url = orig?.url || '';
          const hashKey = url.match(/\/([a-f0-9]{16,32})\.(?:jpe?g|png|gif|webp)/i)?.[1];
          const key = String(hashKey || node.image_signature || node.id || '').trim();
          if (key && url) {
            pins.set(key, {
              key,
              pinId: String(node.id),
              imageUrl: url,
              dominantColor: node.dominant_color || '',
              width: Number(orig?.width || 0) || undefined,
              height: Number(orig?.height || 0) || undefined,
              source: 'html',
            });
          }
          return;
        }
        if (Array.isArray(node)) node.forEach(walk);
        else Object.values(node).forEach(walk);
      };
      walk(parsed);
    } catch {
      // Skip non-JSON script blocks
    }
  }
  return Array.from(pins.values());
}

function extractPinsFromRss(xml) {
  const pins = [];
  for (const itemMatch of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const block = itemMatch[1];
    const guid = block.match(/<guid[^>]*>([^<]+)<\/guid>/i)?.[1]?.trim() || '';
    const pinId = guid.match(/\/pin\/([^/]+)\//i)?.[1] || guid;
    const desc = block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '';
    const imgMatch = desc.match(/https:\/\/i\.pinimg\.com\/[^&"'\s<>]+/i)?.[0] || '';
    const hashKey = imgMatch.match(/\/([a-f0-9]{16,32})\.(?:jpe?g|png|gif|webp)/i)?.[1] || pinId;
    if (hashKey && imgMatch) {
      pins.push({
        key: hashKey,
        pinId,
        imageUrl: imgMatch.replace('/236x/', '/736x/'),
        dominantColor: '',
        source: 'rss',
      });
    }
  }
  return pins;
}

async function callGeminiWithFallback(parts, apiKey) {
  if (!apiKey) return null;
  const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
            'User-Agent': 'aistudio-build',
          },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      ).finally(() => clearTimeout(timer));

      if (res.status === 503 || res.status === 429) {
        await new Promise((r) => setTimeout(r, 900 * (i + 1)));
        continue;
      }
      if (!res.ok) continue;
      const j = await res.json();
      const raw = j?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) continue;
      return JSON.parse(raw);
    } catch {
      // Try next model fallback
    }
  }
  return null;
}

async function analyzeBoardWithGemini(pins, apiKey) {
  if (!apiKey || !pins || pins.length === 0) return null;
  const parts = [
    {
      text:
        'These reference artworks are curated on the Pinterest board "pratantada/xkiopechirom". ' +
        'Analyze their exact shared visual aesthetic, textures, color palette, medium, era, and composition. ' +
        'Return strictly valid JSON with keys: ' +
        'aestheticSummary (string, 2-3 rich sentences describing the exact visual DNA), ' +
        'searchQueries (array of 18 short 2-4 word English search queries suited for open museum/Are.na art archives), ' +
        'coreTerms (array of 14 single/two-word motif/medium keywords), ' +
        'negativeCriteria (array of 10 concise visual anti-patterns to reject, including generic web UI screenshots, code captures, cute stationery flat-lays, hardware/printer photos, crossword puzzles, and glossy corporate renders).',
    },
  ];

  let attached = 0;
  for (const pin of pins.slice(0, 12)) {
    if (!pin?.imageUrl) continue;
    try {
      const imgRes = await fetch(pin.imageUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!imgRes.ok) continue;
      const ct = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0];
      if (!ct.startsWith('image/')) continue;
      const b64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
      parts.push({ inline_data: { mime_type: ct, data: b64 } });
      attached += 1;
    } catch {
      // Skip single image download error
    }
  }
  if (attached === 0) return null;

  const parsed = await callGeminiWithFallback(parts, apiKey);
  if (!parsed || typeof parsed !== 'object') return null;

  return {
    aestheticSummary:
      typeof parsed.aestheticSummary === 'string'
        ? parsed.aestheticSummary.trim().slice(0, 900)
        : '',
    searchQueries: Array.isArray(parsed.searchQueries)
      ? parsed.searchQueries.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 20)
      : [],
    coreTerms: Array.isArray(parsed.coreTerms)
      ? parsed.coreTerms.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 20)
      : [],
    negativeCriteria: Array.isArray(parsed.negativeCriteria)
      ? parsed.negativeCriteria.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 14)
      : [],
  };
}

async function main() {
  let profile = {
    boardUrl: BOARD_URL,
    lastSyncedAt: null,
    totalTrackedPins: 0,
    seenPinKeys: [],
    boardKeywords: [],
    aestheticSummary: '',
    coreTerms: [],
    negativeCriteria: [],
    learnedTopics: [...BASE_VISUAL_KEYWORDS],
    paletteToneCounts: {},
    aspectMean: 0.88,
    lumaMean: 0.56,
  };

  try {
    const existingRaw = await fs.readFile(PROFILE_PATH, 'utf8');
    const parsed = JSON.parse(existingRaw);
    if (parsed && typeof parsed === 'object') {
      profile = { ...profile, ...parsed };
    }
  } catch {
    // First-time bootstrap
  }

  const seenSet = new Set(Array.isArray(profile.seenPinKeys) ? profile.seenPinKeys : []);
  const isInitialBootstrap = seenSet.size === 0;

  const [htmlRes, rssRes] = await Promise.all([
    fetch(BOARD_URL, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    }).catch(() => null),
    fetch(BOARD_RSS_URL, { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null),
  ]);

  const html = htmlRes?.ok ? await htmlRes.text() : '';
  const rss = rssRes?.ok ? await rssRes.text() : '';

  const htmlPins = html ? extractPinsFromHtml(html) : [];
  const rssPins = rss ? extractPinsFromRss(rss) : [];
  const boardKeywords = html ? extractBoardKeywordsFromHtml(html) : [];

  // Merge RSS + HTML pins by unique visual key / signature
  const mergedPinsMap = new Map();
  for (const p of [...htmlPins, ...rssPins]) {
    if (!mergedPinsMap.has(p.key)) mergedPinsMap.set(p.key, p);
  }
  const allVisiblePins = Array.from(mergedPinsMap.values());
  const newPins = allVisiblePins.filter((p) => !seenSet.has(p.key));

  console.log(
    `Pinterest board scan: ${allVisiblePins.length} visible pin(s), ${newPins.length} new unseen pin(s).`
  );

  const keywordSet = new Set([...(profile.boardKeywords || []), ...boardKeywords]);
  const aiDiscoveredQueries = [];
  const topicSet = new Set([...BASE_VISUAL_KEYWORDS, ...(profile.learnedTopics || []), ...boardKeywords]);
  const toneCounts = { ...(profile.paletteToneCounts || {}) };

  const ratios = [];
  const lumas = [];

  for (const pin of newPins) {
    seenSet.add(pin.key);
    if (pin.width && pin.height) {
      ratios.push(pin.width / pin.height);
    }
    if (pin.dominantColor) {
      const info = classifyToneAndQueries(pin.dominantColor);
      toneCounts[info.tone] = (toneCounts[info.tone] || 0) + 1;
      lumas.push(info.luma);
      for (const q of info.queries) aiDiscoveredQueries.push(q);
    }
  }

  const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const needsAiRefresh =
    Boolean(geminiKey) &&
    (newPins.length > 0 || isInitialBootstrap || !profile.aestheticSummary);

  let aiSummary = profile.aestheticSummary || '';
  const coreTermSet = new Set(Array.isArray(profile.coreTerms) ? profile.coreTerms : []);
  const negSet = new Set(Array.isArray(profile.negativeCriteria) ? profile.negativeCriteria : []);

  if (needsAiRefresh && allVisiblePins.length > 0) {
    // Prioritize newest pins first, followed by representative board pins
    const prioritizedForAi = [
      ...newPins,
      ...allVisiblePins.filter((p) => !newPins.some((np) => np.key === p.key)),
    ].slice(0, 12);

    const aiAnalysis = await analyzeBoardWithGemini(prioritizedForAi, geminiKey);
    if (aiAnalysis) {
      if (aiAnalysis.aestheticSummary) aiSummary = aiAnalysis.aestheticSummary;
      for (const q of aiAnalysis.searchQueries) aiDiscoveredQueries.unshift(q);
      for (const ct of aiAnalysis.coreTerms) coreTermSet.add(ct);
      for (const nc of aiAnalysis.negativeCriteria) negSet.add(nc);
      console.log(
        `Gemini AI refreshed board aesthetic profile (${aiAnalysis.searchQueries.length} queries, ${aiAnalysis.coreTerms.length} motifs).`
      );
    }
  }

  // Keep newest AI-learned queries near the front while retaining diverse baseline topics
  const mergedTopics = Array.from(
    new Set([...aiDiscoveredQueries, ...topicSet])
  ).slice(0, 48);

  const prevCount = profile.seenPinKeys?.length || 0;
  const addedRatioAvg =
    ratios.length > 0 ? ratios.reduce((a, b) => a + b, 0) / ratios.length : profile.aspectMean;
  const addedLumaAvg =
    lumas.length > 0 ? lumas.reduce((a, b) => a + b, 0) / lumas.length : profile.lumaMean;

  const updatedAspectMean =
    newPins.length > 0 && ratios.length > 0
      ? Number(
          (
            (profile.aspectMean * prevCount + addedRatioAvg * ratios.length) /
            Math.max(1, prevCount + ratios.length)
          ).toFixed(3)
        )
      : profile.aspectMean;

  const updatedLumaMean =
    newPins.length > 0 && lumas.length > 0
      ? Number(
          (
            (profile.lumaMean * prevCount + addedLumaAvg * lumas.length) /
            Math.max(1, prevCount + lumas.length)
          ).toFixed(3)
        )
      : profile.lumaMean;

  const nextProfile = {
    boardUrl: BOARD_URL,
    lastSyncedAt: new Date().toISOString(),
    totalTrackedPins: seenSet.size,
    seenPinKeys: Array.from(seenSet).slice(-1500),
    boardKeywords: Array.from(keywordSet).slice(0, 30),
    aestheticSummary: aiSummary,
    coreTerms: Array.from(coreTermSet).slice(0, 32),
    negativeCriteria: Array.from(negSet).slice(0, 20),
    learnedTopics: mergedTopics,
    paletteToneCounts: toneCounts,
    aspectMean: updatedAspectMean,
    lumaMean: updatedLumaMean,
  };

  if (
    isInitialBootstrap ||
    newPins.length > 0 ||
    (!profile.aestheticSummary && Boolean(aiSummary)) ||
    boardKeywords.some((k) => !(profile.boardKeywords || []).includes(k))
  ) {
    await fs.mkdir(path.dirname(PROFILE_PATH), { recursive: true });
    await fs.writeFile(PROFILE_PATH, `${JSON.stringify(nextProfile, null, 2)}\n`, 'utf8');
    console.log(
      `Updated O Engine reference profile (${nextProfile.totalTrackedPins} tracked pins, ${nextProfile.learnedTopics.length} learned topics).`
    );
  } else {
    console.log('No new pins detected on Pinterest board; O Engine profile unchanged.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
