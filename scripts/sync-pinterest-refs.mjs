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

async function maybeDescribeNewPinWithGemini(imageUrl, apiKey) {
  if (!apiKey || !imageUrl) return [];
  try {
    const imgRes = await fetch(imageUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!imgRes.ok) return [];
    const ct = imgRes.headers.get('content-type') || 'image/jpeg';
    const b64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: 'Give 4 short 2-4 word English visual curation search tags describing the medium, era, and graphic aesthetic of this artwork (e.g. "polish poster collage", "risograph woodblock print", "35mm candid portrait"). Return ONLY a JSON array of 4 strings.',
                },
                { inline_data: { mime_type: ct.split(';')[0], data: b64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) return [];
    const j = await res.json();
    const raw = j?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 4)
      : [];
  } catch {
    return [];
  }
}

async function main() {
  let profile = {
    boardUrl: BOARD_URL,
    lastSyncedAt: null,
    totalTrackedPins: 0,
    seenPinKeys: [],
    boardKeywords: [],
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
  const topicSet = new Set([...BASE_VISUAL_KEYWORDS, ...(profile.learnedTopics || []), ...boardKeywords]);
  const toneCounts = { ...(profile.paletteToneCounts || {}) };

  const ratios = [];
  const lumas = [];
  const geminiKey = process.env.GEMINI_API_KEY || '';
  let geminiUsed = 0;

  for (const pin of newPins) {
    seenSet.add(pin.key);
    if (pin.width && pin.height) {
      ratios.push(pin.width / pin.height);
    }
    if (pin.dominantColor) {
      const info = classifyToneAndQueries(pin.dominantColor);
      toneCounts[info.tone] = (toneCounts[info.tone] || 0) + 1;
      lumas.push(info.luma);
      for (const q of info.queries) topicSet.add(q);
    }
    // Optional Gemini Vision enrichment for newly added pins when secret is configured
    if (geminiKey && geminiUsed < 4) {
      const aiTags = await maybeDescribeNewPinWithGemini(pin.imageUrl, geminiKey);
      for (const t of aiTags) topicSet.add(t);
      if (aiTags.length > 0) geminiUsed += 1;
    }
  }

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
    learnedTopics: Array.from(topicSet).slice(0, 48),
    paletteToneCounts: toneCounts,
    aspectMean: updatedAspectMean,
    lumaMean: updatedLumaMean,
  };

  if (isInitialBootstrap || newPins.length > 0 || boardKeywords.some((k) => !(profile.boardKeywords || []).includes(k))) {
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
