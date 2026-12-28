#!/usr/bin/env node
/**
 * O Engine — Zero-cost autonomous visual curator for Ottraikal (ஒற்றைக்கல்).
 * Uses only Node 20+ built-in fetch, crypto & fs — zero paid APIs, zero npm dependencies.
 *
 * Aesthetic Reference Profile:
 * - Sampled dynamically from Archillect + pappater.tumblr.com
 * - Tuned to tactile editorial poster ephemera, torn-paper photomontage, risograph exhibition prints,
 *   Swiss utilitarian design objects, 35mm documentary portraits, quiet poetic window still-lifes,
 *   underground surreal character zine illustrations, and curated kinetic/generative motion loops.
 *
 * Multi-Source Open Pipeline:
 * - Are.na public visual channels (graphic design, risograph, editorial collage, kinetic loops)
 * - Design & creative-coding Fediverse communities (typo.social, vis.social, mastodon.social, merveilles.town)
 * - Open museum collections (V&A Museum, SMK Denmark, Art Institute of Chicago, The Met, Cleveland Museum)
 * - Openverse open media (non-Wikimedia)
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ARCHIVE_PATH = path.resolve(process.cwd(), 'public', 'curated-archive.json');
const MATCHBOX_ARCHIVE_PATH = path.resolve(process.cwd(), 'public', 'matchbox-archive.json');
const GIST_CONFIG_PATH = path.resolve(process.cwd(), 'src', 'config', 'gist-config.json');
const O_ENGINE_PROFILE_PATH = path.resolve(process.cwd(), 'src', 'config', 'o-engine-profile.json');
const FIREBASE_CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');
const MIN_SCORE = 72;
const MIN_FEELING_MATCH = 76;
const TARGET_ADDITIONS = Math.max(
  1,
  Math.min(25, Number(process.env.TARGET_ADDITIONS) || 8)
);
const MATCHBOX_TARGET_ADDITIONS = Math.max(
  1,
  Math.min(6, Number(process.env.MATCHBOX_TARGET_ADDITIONS) || 2)
);
const MATCHBOX_ARENA_CHANNELS = [
  'matchboxes-anqmrswcqxq',
  'matchboxes-bri6uipkfhs',
  'eastern-european-matchboxes',
  'matchbox-labels',
  'digital-matchbook-collection',
  'vintage-matchboxes',
  'matchbox-inspo',
];

// Tuned from attached reference visuals + pratantada/xkiopechirom Pinterest board
const O_ENGINE_TOPICS = [
  'polish poster design',
  'torn paper collage',
  'photomontage portrait',
  'risograph exhibition poster',
  'risograph print graphic',
  'swiss modernist poster',
  'swiss typography ephemera',
  'mixed media collage',
  'found object sculpture',
  'art brut assemblage',
  'folk art assemblage',
  'industrial rust sculpture',
  'stenciled print art',
  'vintage ephemera collage',
  'contemporary zine art',
  'surrealist oil painting',
  'retro anime aesthetic',
  'japanese woodblock creature print',
  'folk art mask poster',
  'weathered newsprint collage',
  'coarse halftone screenprint',
  'red and black screenprint poster',
  '35mm documentary photography',
  'analog film portrait',
  'poetic window light still life',
  'underground comix illustration',
  'cubist inspired art',
];

const CORE_FEELING_TERMS = [
  'poster',
  'collage',
  'photomontage',
  'risograph',
  'typography',
  'editorial',
  'ephemera',
  'print',
  'screenprint',
  'woodblock',
  'halftone',
  'zine',
  'surreal',
  '35mm',
  'analog',
  'film',
  'documentary',
  'still life',
  'window',
  'shadow',
  'minimal',
  'monochrome',
  'brutal',
  'constructivist',
  'graphic',
  'exhibition',
  'heritage',
  'illustration',
  'comix',
  'character',
  'kinetic',
  'generative',
  'glitch',
  'loop',
  'stopmotion',
  'optical',
  'portrait',
  'chiaroscuro',
  'paper',
  'bilingual',
];

const MOOD_HIGHLIGHT_TERMS = [
  'poster',
  'plakat',
  'risograph',
  'riso',
  'collage',
  'photomontage',
  'torn paper',
  'typography',
  'swiss',
  'ephemera',
  'screenprint',
  'woodcut',
  'woodblock',
  'halftone',
  'zine',
  'comix',
  'surreal',
  '35mm',
  'analog',
  'film',
  'kodak',
  'editorial',
  'still life',
  'window light',
  'shadow',
  'silhouette',
  'monochrome',
  'silver gelatin',
  'brutalis',
  'constructivis',
  'generative',
  'kinetic',
  'glitch',
  'stopmotion',
  'shader',
  'pixel',
  'ukiyo-e',
  'folk mask',
  'newsprint',
  'halftone screenprint',
  'propaganda poster',
  'seal stamp',
  'cubist',
  'bali mask',
];

const TAKEN_DOWN_URL_PATTERN =
  /media_violation|user_guidelines|assets\.tumblr\.com\/images\/|photo_unavailable|image_not_found|content_removed/i;

const DISLIKED_MEDIA_HASH_PATTERN =
  /54330883231_b9c71a0974|54330851301_b05cf80c96|3669599505_7529aea916|4420896912_d25569085a|8a46c9efb938fadc|6dfc62d684cd81f7|a6bcea8084176f6a|4c4af7f990ffd2c2|f6aeb816bd188dbf|1c8d50c2e22ea420|d6f6a06e58584fc0|04cf860724b111f7|ed8bbab9a36f94a3|64726a62f3fb8ba6/i;

// Reject noisy spam, generic tourist museum snapshots, code/CSS screencaps, cute stationery flat-lays, puzzle explainers, and bland Victorian catalog clutter
const REJECTED_PATTERNS =
  /\b(discord|meme|catgun|swank events|flyer|emoji|emoticon|avatar|pfp|wallpaper pack|logo_thick|archillect_tv|favicon|clipart|stock photo|shutterstock|gettyimages|istockphoto|dreamstime|123rf|alamy|depositphotos|giveaway|promo|sale|discount|voucher|coupon|placeholder|birthday|wedding|selfie|menu|invoice|media_violation|user_guidelines|content_removed|photo_unavailable|sunny beach|confetti|puppy|kitten|brunch|tutorial|screenshot|dashboard|gnarled maple|shallow water|shallow stream|shallow river|small stream|yellow mushrooms|mossy log|mossy rocks|mushroom|fungi|moss|creek|waterfall|birdfeeder|squirrel|hiking trail|flowerbed|gutter downpipe|metal pot on a stovetop|wooden spoon|christmas tree|living room|lake beachfront|ferris wheel|strong stream|thin branches|armory show|installation view|gallery view|kienholz|oh my, you are ugly|you call me ugly|georgia guidestones|font-feature-settings|opentype|scrolling article|50 fonts|screen capture|python code|source code|cute notepad|product picture|riso printer|sitting on top of a riso|spread over a wooden table|zine game|daily cryptic|answer explanation|crossword|blender plugin|weird al|etsy|available in my shop|pre-order|kickstarter|desk setup|stationery|silver cup|maqdala|lime kilns|cooling tower|gas holder|water tower|pit head|three graces cameo|goose with outspread|herd of sheffield|kirkham gate|raisin bread|davisville road|quonset|furnishing fabric|bilbo|anthropomorphic fox|brothers eberhard|canal lock|eternal sunshine|bt artbox|raw bronze anatomical|teapot|turned his portfolio|playable gta|branding agency|rebrand|ui\/ux|podcast|leica camera|camera body|detective conan|nazis?|insidious|leatherface|may the devil take you|king richard|border incident|daniel spoerri|quaint dessert dishes|goethe and schiller|art of kite flying|fairytale ball|sweden scroll|glass delusion|krishna and rādhā|herland|gingerbread house|jesley lau|jack emery|nike tech|hotel hana|pearlfisher|a place we like|always in motion|mcsweeney|dsc_?\d+|img_?\d{4})\b|inside\s*\(200[78]\)/i;

const REJECTED_URL_PATTERNS =
  /\b(discord|catgun|logo_thick|archillect_tv|favicon|clipart|shutterstock|gettyimages|istockphoto|dreamstime|123rf|alamy|depositphotos|media_violation|user_guidelines|content_removed|photo_unavailable)\b|screen[-_ ]?shot[-_ ]?\d|\/dsc\d+/i;

const FILENAME_LIKE_TITLE_PATTERN =
  /^(?:\d{4,}_|\d+x\d+|img[-_ ]?\d+|dsc[-_ ]?\d+|screenshot|[a-f0-9-]{14,}|.+\.(?:jpe?g|png|gif|webp|mp4|mov))/i;

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—');
}

function sanitizeEditorialTitle(rawTitle, fallbackTopic) {
  const cleaned = decodeHtmlEntities(String(rawTitle || ''))
    .replace(/\?.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    !cleaned ||
    cleaned.length < 3 ||
    FILENAME_LIKE_TITLE_PATTERN.test(cleaned) ||
    (/^[a-z0-9_-]{8,}$/i.test(cleaned) && /\d/.test(cleaned))
  ) {
    const label = String(fallbackTopic || 'Editorial Visual Study')
      .replace(/[-_]+/g, ' ')
      .trim();
    return label.charAt(0).toUpperCase() + label.slice(1, 72);
  }
  return cleaned.slice(0, 72);
}

function isDisallowedSource(item = {}) {
  if (
    item.source === 'wikimedia' ||
    item.source === 'nasa' ||
    item.source === 'internetarchive' ||
    item.source === 'tumblr' ||
    item.source === 'curated' ||
    item.source === 'flickr'
  ) {
    return true;
  }
  if (
    /wikimedia|nasa|internet archive|pappater\.tumblr\.com|archillect|openverse\s*·\s*flickr|typo\.social|mastodon\.social\s*·\s*(?:risograph|creativecoding|stopmotion)|public domain review|creative boom|designboom/i.test(
      `${item.sourceLabel || ''} ${item.creator || ''}`
    )
  ) {
    return true;
  }
  return [item.imageUrl, item.sourceUrl, item.creditUrl].some((u) =>
    /wikimedia\.org|images\.nasa\.gov|archive\.org|pappater\.tumblr\.com|archillect\.com|typo\.social|pratantada\/xkiopechirom/i.test(
      u || ''
    )
  );
}

function isMatchboxItem(item = {}) {
  if (/^matchbox-/i.test(item.id || '')) return true;
  if (/^matchbox\b/i.test(item.sourceLabel || '')) return true;
  if ((item.tags || []).some((t) => /^matchbox$/i.test(String(t).trim()))) return true;
  return false;
}

function isCleanCandidate(item = {}) {
  if (!item.imageUrl || !/^https?:\/\//i.test(item.imageUrl)) return false;
  if (TAKEN_DOWN_URL_PATTERN.test(item.imageUrl)) return false;
  if (DISLIKED_MEDIA_HASH_PATTERN.test(item.imageUrl)) return false;
  if (REJECTED_URL_PATTERNS.test(item.imageUrl)) return false;
  if (isDisallowedSource(item)) return false;
  if (isMatchboxItem(item)) return false;
  const textHaystack = `${item.title || ''} ${item.creator || ''} ${(item.tags || []).join(' ')}`;
  if (REJECTED_PATTERNS.test(textHaystack)) return false;
  return true;
}

function canonicalUrlKey(url = '') {
  try {
    const u = new URL(url);
    const host = u.hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/^(\d+|farm\d+|live)\./, '');
    const cleanPath = u.pathname
      .replace(/_(250|400|500|540|640|1280)\.(jpe?g|png|gif|webp)$/i, '.$2')
      .replace(/_(m|n|z|c|b|o)\.(jpe?g|png|gif)$/i, '.$2')
      .replace(/\/full\/[^/]+\/\d+\/default\.jpg$/i, '/full/default.jpg')
      .replace(/\/\d+px-/, '/');
    return `${host}${cleanPath}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

function normalizedTitleKey(title = '') {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function parseImageDimensions(buf) {
  if (!buf || buf.length < 24) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    return {
      width: buf.readUInt16LE(6),
      height: buf.readUInt16LE(8),
    };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return {
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7),
        };
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return null;
}

function estimateGifMeanLuma(buf) {
  if (!buf || buf.length < 16) return null;
  if (buf[0] !== 0x47 || buf[1] !== 0x49 || buf[2] !== 0x46) return null;
  const packed = buf[10];
  if ((packed & 0x80) === 0) return null;
  const tableSize = 1 << ((packed & 0x07) + 1);
  if (buf.length < 13 + tableSize * 3) return null;

  let lumaSum = 0;
  for (let i = 0; i < tableSize; i += 1) {
    const offset = 13 + i * 3;
    const r = buf[offset];
    const g = buf[offset + 1];
    const b = buf[offset + 2];
    lumaSum += (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }
  return lumaSum / tableSize;
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'ottraikal-o-engine/2.0',
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function inspectRemoteImage(imageUrl, expectedKind = 'still') {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return { ok: false };
  if (TAKEN_DOWN_URL_PATTERN.test(imageUrl)) return { ok: false };
  if (DISLIKED_MEDIA_HASH_PATTERN.test(imageUrl)) return { ok: false };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(imageUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0', Range: 'bytes=0-65535' },
    });
    if (!res.ok && res.status !== 206) return { ok: false };
    if (res.url && TAKEN_DOWN_URL_PATTERN.test(res.url)) return { ok: false };

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isVideoLoop =
      expectedKind === 'motion' && /\.(mp4|webm|m4v)(\?|$)/i.test(imageUrl);
    if (
      !contentType.startsWith('image/') &&
      !(isVideoLoop && contentType.startsWith('video/'))
    ) {
      return { ok: false };
    }
    if (
      (expectedKind === 'motion' || /\.gif(\?|$)/i.test(imageUrl) || isVideoLoop) &&
      !/gif|webp|mp4|webm/.test(contentType)
    ) {
      return { ok: false };
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 4000) return { ok: false };

    const gifLuma = estimateGifMeanLuma(buf);
    if (gifLuma !== null && gifLuma > 0.72) {
      return { ok: false };
    }

    const contentHash = crypto
      .createHash('sha256')
      .update(buf.subarray(0, 65536))
      .digest('hex')
      .slice(0, 16);

    const dims = parseImageDimensions(buf);
    if (dims) {
      if (dims.width < 280 || dims.height < 280) return { ok: false };
      const ratio = dims.width / dims.height;
      if (ratio > 2.4 || ratio < 0.42) return { ok: false };
      return {
        ok: true,
        width: dims.width,
        height: dims.height,
        contentHash,
        meanLuma: gifLuma ?? undefined,
      };
    }
    return { ok: true, contentHash, meanLuma: gifLuma ?? undefined };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

async function isExistingPlateAlive(item) {
  if (!isCleanCandidate(item)) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(item.imageUrl, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (res.status === 404 || res.status === 410) return false;
    if (res.url && TAKEN_DOWN_URL_PATTERN.test(res.url)) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isVideoLoop =
      item.kind === 'motion' && /\.(mp4|webm|m4v)(\?|$)/i.test(item.imageUrl);
    if (ct && !ct.startsWith('image/') && !(isVideoLoop && ct.startsWith('video/'))) {
      return false;
    }
    if (
      (item.kind === 'motion' || /\.gif(\?|$)/i.test(item.imageUrl) || isVideoLoop) &&
      ct &&
      !/gif|webp|mp4|webm/.test(ct)
    ) {
      return false;
    }
    return true;
  } catch {
    return true;
  } finally {
    clearTimeout(timer);
  }
}

function deterministicScore(seed, kind) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const n = (shift) => (Math.abs(h >> shift) % 22) + 72;
  const contrast = n(0);
  const complexity = n(5);
  const chroma = n(11);
  const symmetry = n(17);
  const bonus = kind === 'motion' ? 5 : kind === 'still' ? 3 : 1;
  const score = Math.min(
    98,
    Math.round(contrast * 0.35 + complexity * 0.3 + chroma * 0.2 + symmetry * 0.15 + bonus)
  );
  return { score, contrast, complexity, chroma, symmetry, method: 'heuristic' };
}

const GENERIC_FILLER_TERMS = new Set([
  'editorial',
  'contemporary',
  'visual',
  'archive',
  'museum',
  'design',
  'collection',
  'artwork',
  'study',
]);

function computeOEngineMatch(raw, refProfile, dims) {
  const cleanTags = (raw.tags || []).filter((t) => !GENERIC_FILLER_TERMS.has(String(t).toLowerCase()));
  const haystack = `${raw.title || ''} ${raw.creator || ''} ${raw.sourceLabel || ''} ${cleanTags.join(' ')}`.toLowerCase();
  const specificTerms = refProfile.refTerms.filter((t) => !GENERIC_FILLER_TERMS.has(t));
  const termHits = specificTerms.filter((t) => haystack.includes(t)).length;
  const moodHits = MOOD_HIGHLIGHT_TERMS.filter((t) => haystack.includes(t)).length;

  let score = 48;
  const lbl = raw.sourceLabel || '';
  if (
    lbl.startsWith('Same Energy') ||
    lbl.startsWith('Are.na') ||
    lbl === 'Poster House' ||
    lbl === 'Monster Brains'
  ) {
    score += 17;
  } else if (
    lbl === 'FilmGrab' ||
    lbl === 'Hi-Fructose' ||
    lbl === 'Booooooom' ||
    lbl === 'Socks Studio' ||
    lbl === 'C41 Magazine'
  ) {
    score += 15;
  } else if (
    lbl === 'Europeana' ||
    lbl === 'Digital Commonwealth' ||
    lbl === 'Colossal' ||
    lbl === 'PRINT Magazine'
  ) {
    score += 12;
  } else if (lbl === 'Sakuga Motion' || raw.kind === 'motion') {
    score += 12;
  } else if (raw.source === 'met' || raw.source === 'artic') {
    score += 6;
  } else {
    score += 4;
  }

  if (raw.kind === 'motion') score += 5;

  if (termHits >= 3) score += 15;
  else if (termHits === 2) score += 10;
  else if (termHits === 1) score += 6;
  else score -= 3;

  if (moodHits >= 2) score += 12;
  else if (moodHits === 1) score += 6;

  if (typeof raw.lightness === 'number' && raw.lightness > 72) {
    score -= 18;
  }
  if (typeof dims?.meanLuma === 'number' && dims.meanLuma > 0.72) {
    score -= 18;
  }

  const w = dims?.width || raw.width;
  const h = dims?.height || raw.height;
  if (w && h) {
    const ratio = w / h;
    const diff = Math.abs(ratio - (refProfile.refAspectMean || 0.92));
    if (diff <= 0.45) score += 4;
  }

  return Math.max(0, Math.min(97, score));
}

async function fetchVisualSampleForAi(url) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  if (/\.(mp4|webm|m4v)(\?|$)/i.test(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase().split(';')[0];
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/.test(ct)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 3500 || buf.length > 4_500_000) return null;
    return { mimeType: ct === 'image/jpg' ? 'image/jpeg' : ct, data: buf.toString('base64') };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let geminiQuotaExhausted = false;
let gemini429Streak = 0;
let geminiQueue = Promise.resolve();
let lastGeminiCallAt = 0;

function runGeminiPaced(task) {
  const next = geminiQueue.then(async () => {
    const elapsed = Date.now() - lastGeminiCallAt;
    if (elapsed < 750) {
      await new Promise((r) => setTimeout(r, 750 - elapsed));
    }
    lastGeminiCallAt = Date.now();
    return task();
  });
  geminiQueue = next.catch(() => {});
  return next;
}

async function evaluateCandidateWithGemini(raw, refProfile, apiKey) {
  if (!apiKey || geminiQuotaExhausted) return null;
  const inspectUrl = raw.previewUrl || raw.imageUrl;
  const imgSample = await fetchVisualSampleForAi(inspectUrl);
  if (!imgSample) {
    if (/\.(mp4|webm|m4v)(\?|$)/i.test(raw.imageUrl || '')) {
      return { accept: false, similarityScore: 20, title: raw.title, tags: raw.tags };
    }
    return null;
  }

  const aestheticBrief =
    refProfile.aestheticSummary ||
    'Tactile mixed-media collage, Polish & Swiss graphic exhibition posters, two-color risograph prints with vermilion/cobalt/black ink, Japanese woodblock prints with red seals, grotesque painted folk masks on weathered paper, bold underground comix, 35mm documentary & arthouse film poetry, and kinetic/glitch loops.';
  const negativeList = (refProfile.negativeCriteria || []).join(', ');

  const prompt =
    'You are the strict Lead Visual Director for Ottraikal (O Engine). Judge ONLY by visual taste and craft whether this candidate has the striking editorial charisma of our target Pinterest board (pratantada/xkiopechirom).\n' +
    `TARGET AESTHETIC DNA: ${aestheticBrief}\n` +
    'BENCHMARK VISUAL ARCHETYPES TO ACCEPT (score 82-98):\n' +
    '- Bold Polish/Swiss/Cuban exhibition posters, torn-paper photomontage portraits, two-color risograph/screenprint graphic posters with distressed halftone grain.\n' +
    '- Japanese woodblock/ukiyo-e/pulp prints with bold calligraphy & vermilion seal stamps; raw painted folkloric or surreal character masks on weathered newsprint.\n' +
    '- Punchy underground comix/pop illustration, tactile found-object assemblage sculpture, brutalist concrete geometry.\n' +
    '- Poetic 35mm arthouse cinema & raw documentary stills (Tarkovsky, Parajanov, Antonioni framing, luminous window-light shadows), hypnotic retro-cel or experimental glitch motion.\n' +
    'REJECT IMMEDIATELY (accept=false, score<45) IF IT IS:\n' +
    `- Plain museum artifacts (silverware, dishes, teapots, cameos, pottery, botanical/medical manuscript pages, dessert plates), horror slasher gore, commercial agency/brand/hotel/fashion promos, cute lifestyle/stationery/café photos, corporate stock, clean SaaS vectors, UI screenshots, generic anime sword-fights, or forgettable tourist snapshots.${negativeList ? ` Also reject: ${negativeList}.` : ''}\n` +
    `Candidate metadata — title: "${raw.title}", source: "${raw.sourceLabel}".\n` +
    'Return strictly valid JSON: { "accept": boolean, "similarityScore": number (0-100), "title": string (crisp 2-6 word archival gallery title, no hashtags/filenames), "tags": string[] (3 short lowercase tags) }.';

  const parts = [
    { text: prompt },
    { inline_data: { mime_type: imgSample.mimeType, data: imgSample.data } },
  ];

  return runGeminiPaced(async () => {
    const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    for (let i = 0; i < models.length; i += 1) {
      if (geminiQuotaExhausted) return null;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${models[i]}:generateContent`,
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

        if (res.status === 429) {
          gemini429Streak += 1;
          const errTxt = await res.text().catch(() => '');
          if (/exceeded your current quota|quota/i.test(errTxt) || gemini429Streak >= 5) {
            geminiQuotaExhausted = true;
            console.warn('Gemini AI Vision quota exceeded; switching remaining candidates to calibrated heuristic matching.');
            return null;
          }
          await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
          continue;
        }
        if (res.status === 503) {
          await new Promise((r) => setTimeout(r, 700 * (i + 1)));
          continue;
        }
        if (!res.ok) continue;
        gemini429Streak = 0;
        const j = await res.json();
        const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!txt) continue;
        const parsed = JSON.parse(txt);
        if (parsed && typeof parsed === 'object') {
          return {
            accept: Boolean(parsed.accept),
            similarityScore: Number(parsed.similarityScore || 0),
            title:
              typeof parsed.title === 'string' && parsed.title.trim().length >= 3
                ? parsed.title.trim().slice(0, 72)
                : raw.title,
            tags: Array.isArray(parsed.tags)
              ? parsed.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 4)
              : raw.tags,
          };
        }
      } catch {
        // Try next fallback model
      }
    }
    return null;
  });
}

async function sampleArchillectSignals() {
  const signals = new Set();
  try {
    const [archiveRes, tvRes] = await Promise.all([
      fetch('https://archillect.com/archive', { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null),
      fetch('https://archillect.com/tv', { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null),
    ]);
    if (archiveRes?.ok) {
      const html = await archiveRes.text();
      const ids = Array.from(
        new Set([...html.matchAll(/href=["']\/(\d{4,})["']/gi)].map((m) => m[1]))
      );
      for (const postId of shuffleArray(ids.slice(0, 12)).slice(0, 3)) {
        try {
          const postRes = await fetch(`https://archillect.com/${postId}`, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
          });
          if (!postRes.ok) continue;
          const postHtml = await postRes.text();
          if (/\.gif(\?|$)/i.test(postHtml)) signals.add('kinetic');
          const sourcesSection =
            postHtml.match(/<div[^>]+id=["']sources["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
          for (const m of sourcesSection.matchAll(/([a-z]{5,18})\.tumblr\.com/gi)) {
            const blog = m[1].toLowerCase();
            if (!/archillect|google/.test(blog)) signals.add(blog);
          }
        } catch {
          // Ignore single probe failure
        }
      }
    }
    if (tvRes?.ok) {
      signals.add('motion');
      signals.add('loop');
    }
  } catch {
    // Fallback gracefully
  }
  return Array.from(signals);
}

async function sampleTumblrProfile() {
  const randomOffset = Math.floor(Math.random() * 2400);
  const endpoints = [
    'https://pappater.tumblr.com/api/read/json?start=0&num=20',
    `https://pappater.tumblr.com/api/read/json?start=${randomOffset}&num=20`,
  ];

  const extractedTerms = new Set(CORE_FEELING_TERMS);
  const extractedTopics = new Set();
  const ratios = [];

  await Promise.all(
    endpoints.map(async (url) => {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!res.ok) return;
        const rawText = await res.text();
        const parsed = JSON.parse(
          rawText.replace(/^\s*var\s+tumblr_api_read\s*=\s*/, '').replace(/;\s*$/, '')
        );
        for (const post of parsed.posts || []) {
          const postTags = (Array.isArray(post.tags) ? post.tags : [])
            .map((t) => String(t).trim())
            .filter((t) => t && !/archillect|xkiopechirom|pappater/i.test(t));

          for (const t of postTags) {
            const lower = t.toLowerCase();
            if (lower.length >= 3) extractedTerms.add(lower);
            if (lower.length >= 4 && lower.length <= 24) extractedTopics.add(lower);
          }

          const caption = String(post['photo-caption'] || '')
            .replace(/<[^>]+>/g, '')
            .replace(/\s+/g, ' ')
            .trim();

          for (const word of caption.toLowerCase().split(/[^a-z]+/)) {
            if (word.length >= 5) extractedTerms.add(word);
          }

          const w = Number(post.width || 0);
          const h = Number(post.height || 0);
          if (w > 0 && h > 0) ratios.push(w / h);
        }
      } catch {
        // Ignore single batch failure
      }
    })
  );

  const refAspectMean =
    ratios.length > 0
      ? ratios.reduce((sum, r) => sum + r, 0) / ratios.length
      : 0.88;

  return {
    refTerms: Array.from(extractedTerms),
    refTopics: Array.from(extractedTopics).slice(0, 6),
    refAspectMean,
  };
}

/**
 * Pull curated editorial posters, typography, collages, photography & GIF loops from Are.na public channels.
 */
async function fetchArena(query) {
  const searchJson = await fetchJsonWithTimeout(
    `https://api.are.na/v2/search/channels?q=${encodeURIComponent(query)}&per=6`
  );
  const channels = (searchJson?.channels || []).filter(
    (c) => c?.slug && (c.length || 0) >= 6 && !c['nsfw?']
  );
  if (channels.length === 0) return [];

  const pickedChannels = shuffleArray(channels).slice(0, 3);
  const results = [];

  await Promise.all(
    pickedChannels.map(async (ch) => {
      const contentsJson = await fetchJsonWithTimeout(
        `https://api.are.na/v2/channels/${encodeURIComponent(ch.slug)}/contents?per=20`
      );
      const blocks = contentsJson?.contents || [];
      for (const b of blocks) {
        const imgUrl =
          b.image?.original?.url || b.image?.large?.url || b.image?.display?.url || '';
        if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) continue;
        const isGif =
          b.image?.content_type === 'image/gif' ||
          /\.gif(\?|$)/i.test(b.image?.original?.url || imgUrl);
        const kind = isGif ? 'motion' : 'still';
        const channelTitle = String(ch.title || query).trim();
        const cleanChannelLabel = Array.from(
          channelTitle.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').replace(/\s+/g, ' ').trim()
        )
          .slice(0, 24)
          .join('')
          .trim() || 'Archive';
        const title = sanitizeEditorialTitle(
          b.title || b.generated_title,
          channelTitle
        );
        const creator =
          String(b.user?.username || b.user?.full_name || ch.user?.full_name || 'Are.na Archive').trim();

        results.push({
          title,
          creator,
          kind,
          source: 'openverse',
          sourceLabel: `Are.na · ${cleanChannelLabel}`,
          sourceUrl: `https://www.are.na/block/${b.id}`,
          creditUrl: `https://www.are.na/${ch.owner_slug || ''}/${ch.slug}`,
          imageUrl: isGif ? b.image?.original?.url || imgUrl : b.image?.display?.url || imgUrl,
          aspectRatio: '3/4',
          tags: [query, channelTitle.toLowerCase(), isGif ? 'motion' : 'editorial']
            .filter(Boolean)
            .slice(0, 4),
        });
      }
    })
  );

  return results;
}

async function fetchOpenverse(query, extension = '') {
  const extParam = extension
    ? `&extension=${encodeURIComponent(extension)}`
    : '&source=brooklynmuseum,smithsonian,museum_victoria';
  const page = Math.floor(Math.random() * 3) + 1;
  const json = await fetchJsonWithTimeout(
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
      query
    )}&page=${page}&page_size=10${extParam}`
  );
  if (!json) return [];
  return (json.results || [])
    .filter((r) => {
      const imgUrl = r.url || r.thumbnail || '';
      if (!imgUrl) return false;
      if (
        r.source === 'wikimedia' ||
        r.source === 'flickr' ||
        /wikimedia\.org|staticflickr\.com/i.test(imgUrl) ||
        /wikimedia\.org/i.test(r.foreign_landing_url || '')
      ) {
        return false;
      }
      return true;
    })
    .map((r) => {
      const imgUrl = r.url || r.thumbnail;
      const isGif = r.filetype === 'gif' || /\.gif(\?|$)/i.test(imgUrl);
      return {
        title: sanitizeEditorialTitle(r.title, query),
        creator: r.creator || r.source || 'Openverse Archive',
        kind: isGif ? 'motion' : 'still',
        source: 'openverse',
        sourceLabel: r.source ? `Openverse · ${r.source}` : 'Openverse',
        sourceUrl: r.foreign_landing_url || imgUrl,
        creditUrl: r.creator_url || r.foreign_landing_url || imgUrl,
        imageUrl: imgUrl,
        width: r.width,
        height: r.height,
        aspectRatio:
          r.width && r.height
            ? r.width / r.height > 1.2
              ? '4/3'
              : r.width / r.height < 0.85
              ? '3/4'
              : '1/1'
            : '4/3',
        tags: [query, isGif ? 'motion' : 'editorial', 'visual'],
      };
    });
}

async function fetchSmk(query) {
  const json = await fetchJsonWithTimeout(
    `https://api.smk.dk/api/v1/art/search/?keys=${encodeURIComponent(
      query
    )}&filters=[has_image:true]&rows=8`
  );
  return (json?.items || [])
    .filter((d) => d.image_thumbnail && d.titles?.[0]?.title)
    .map((d) => {
      const title = String(d.titles[0].title).slice(0, 72);
      const techniques = (d.techniques || []).join(' ').toLowerCase();
      const isEtchingFigure = /etching|engraving|anatomy|diagram/i.test(techniques);
      const portalUrl = d.id
        ? `https://open.smk.dk/en/artwork/image/${encodeURIComponent(d.id)}`
        : d.image_thumbnail;
      return {
        title,
        creator: d.artist?.[0] || 'SMK National Gallery of Denmark',
        kind: isEtchingFigure ? 'figure' : 'still',
        source: 'openverse',
        sourceLabel: 'SMK Denmark',
        sourceUrl: portalUrl,
        creditUrl: portalUrl,
        imageUrl: d.image_thumbnail,
        aspectRatio: '3/4',
        tags: [query, 'museum', 'print'].slice(0, 3),
      };
    });
}

async function fetchVam(query) {
  const json = await fetchJsonWithTimeout(
    `https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(
      query
    )}&images_exist=1&page_size=8`
  );
  return (json?.records || [])
    .filter((rec) => rec._primaryImageId && rec._primaryTitle)
    .map((rec) => {
      const imgUrl = `https://framemark.vam.ac.uk/collections/${rec._primaryImageId}/full/!900,900/0/default.jpg`;
      const pageUrl = rec.systemNumber
        ? `https://collections.vam.ac.uk/item/${rec.systemNumber}`
        : imgUrl;
      const objType = rec.objectType || '';
      const isEtchingFigure = /anatomical|diagram|engraving/i.test(objType) &&
        !/poster|print|photograph/i.test(objType);
      return {
        title: String(rec._primaryTitle).slice(0, 72),
        creator: String(rec._primaryMaker?.name || 'Victoria & Albert Museum').trim(),
        kind: isEtchingFigure ? 'figure' : 'still',
        source: 'openverse',
        sourceLabel: 'V&A Museum',
        sourceUrl: pageUrl,
        creditUrl: pageUrl,
        imageUrl: imgUrl,
        aspectRatio: '3/4',
        tags: [objType || 'Poster', query].filter(Boolean),
      };
    });
}

async function fetchMet(query) {
  const json = await fetchJsonWithTimeout(
    `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&q=${encodeURIComponent(
      query
    )}`
  );
  const ids = (json?.objectIDs || []).slice(0, 5);
  const objs = await Promise.all(
    ids.map((id) =>
      fetchJsonWithTimeout(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`)
    )
  );
  return objs
    .filter((o) => o && o.primaryImageSmall && o.title)
    .map((o) => ({
      title: String(o.title).slice(0, 72),
      creator: String(o.artistDisplayName || o.culture || 'Metropolitan Museum of Art').trim(),
      kind:
        /engraving|etching|diagram/i.test(o.classification || '') &&
        !/poster|photograph/i.test(o.objectName || '')
          ? 'figure'
          : 'still',
      source: 'met',
      sourceLabel: 'The Met',
      sourceUrl: String(o.objectURL || o.primaryImageSmall),
      creditUrl: String(o.objectURL || o.primaryImageSmall),
      imageUrl: String(o.primaryImageSmall),
      aspectRatio: '3/4',
      tags: [o.objectName || 'Museum', query].filter(Boolean),
    }));
}

async function fetchCleveland(query) {
  const j = await fetchJsonWithTimeout(
    `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(
      query
    )}&has_image=1&limit=6`
  );
  return (j?.data || [])
    .filter((d) => d.images?.web?.url && d.title)
    .map((d) => ({
      title: d.title.slice(0, 72),
      creator: d.creators?.[0]?.description?.split('(')[0]?.trim() || 'Cleveland Museum of Art',
      kind:
        /engraving|etching/i.test(d.type || '') && !/poster|photograph|print/i.test(d.type || '')
          ? 'figure'
          : 'still',
      source: 'cleveland',
      sourceLabel: 'Cleveland Museum',
      sourceUrl: d.url || d.images.web.url,
      creditUrl: d.url || d.images.web.url,
      imageUrl: d.images.web.url,
      aspectRatio: '3/4',
      tags: [d.type || 'Collection', query].filter(Boolean),
    }));
}

async function fetchArtic(query) {
  const json = await fetchJsonWithTimeout(
    `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(
      query
    )}&fields=id,title,artist_title,image_id,classification_title,color&limit=8`
  );
  return (json?.data || [])
    .filter((d) => {
      if (!d.image_id || !d.title) return false;
      if (typeof d.color?.l === 'number' && d.color.l > 72) return false;
      return true;
    })
    .map((d) => ({
      title: d.title.slice(0, 72),
      creator: d.artist_title || 'Art Institute Collection',
      kind:
        /diagram|engraving|etching/i.test(d.classification_title || '') &&
        !/poster|print|photograph/i.test(d.classification_title || '')
          ? 'figure'
          : 'still',
      source: 'artic',
      sourceLabel: 'Art Institute of Chicago',
      sourceUrl: `https://www.artic.edu/artworks/${d.id}`,
      creditUrl: `https://www.artic.edu/artworks/${d.id}`,
      imageUrl: `https://www.artic.edu/iiif/2/${d.image_id}/full/843,/0/default.jpg`,
      lightness: typeof d.color?.l === 'number' ? d.color.l : undefined,
      aspectRatio: '3/4',
      tags: [d.classification_title || 'Fine Art', query].filter(Boolean),
    }));
}

/**
 * Pull both design stills (risograph, poster, collage) and kinetic/generative motion clips
 * from curated art & design Fediverse communities (typo.social, vis.social, mastodon.social, merveilles.town).
 */
async function fetchFediverseDesignFeed(host, tag, allowStills = false) {
  const posts = await fetchJsonWithTimeout(
    `https://${host}/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=35`
  );
  if (!Array.isArray(posts)) return [];

  const results = [];
  for (const post of posts) {
    if (post.sensitive) continue;
    const plainBody = String(post.content || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/(^|\s)#\S+/g, ' ')
      .replace(/[^\p{L}\p{N}\s.,:;'"()\-–—/·]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();

    for (const m of post.media_attachments || []) {
      const isMotionAttachment =
        m.type === 'gifv' || /\.(gif|mp4|webm)(\?|$)/i.test(m.url || '');
      const isStillAttachment =
        allowStills && m.type === 'image' && /\.(jpe?g|png|webp)(\?|$)/i.test(m.url || '');
      if ((!isMotionAttachment && !isStillAttachment) || !m.url) continue;

      const w = Number(m.meta?.original?.width || 0);
      const h = Number(m.meta?.original?.height || 0);
      if (w && h) {
        if (w < 280 || h < 280) continue;
        const r = w / h;
        if (r > 2.4 || r < 0.42) continue;
      }

      const rawTitle = String(m.description || plainBody || '')
        .replace(/(^|\s)#\S+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const title = sanitizeEditorialTitle(
        rawTitle,
        isMotionAttachment ? `Kinetic Study · ${tag}` : `Print Study · ${tag}`
      );
      const creator =
        String(post.account?.display_name || post.account?.username || host)
          .replace(/:\w+:/g, '')
          .trim() || host;

      const aspectRatio =
        w && h
          ? w / h >= 1.55
            ? '16/9'
            : w / h >= 1.15
            ? '4/3'
            : w / h >= 0.85
            ? '1/1'
            : '3/4'
          : '4/3';

      results.push({
        title,
        creator,
        kind: isMotionAttachment ? 'motion' : 'still',
        source: isMotionAttachment ? 'url' : 'openverse',
        sourceLabel: `${host} · ${tag}`,
        sourceUrl: post.url || m.url,
        creditUrl: post.account?.url || post.url || m.url,
        imageUrl: m.url,
        previewUrl: m.preview_url || '',
        width: w || undefined,
        height: h || undefined,
        aspectRatio,
        tags: [isMotionAttachment ? 'motion' : 'editorial', tag, 'design'],
      });
    }
  }
  return results;
}

/**
 * Editorial contemporary art, poster, illustration, collage & analog magazines (Colossal, Hi-Fructose, PrintMag).
 */
async function fetchWordPressArtFeed(baseUrl, label, page = 1) {
  const posts = await fetchJsonWithTimeout(
    `${baseUrl}/wp-json/wp/v2/posts?per_page=8&page=${page}&_embed`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OttraikalBot/2.1)' } },
    9500
  );
  if (!Array.isArray(posts)) return [];
  const results = [];
  for (const post of posts) {
    const title = sanitizeEditorialTitle(
      String(post.title?.rendered || '').replace(/<[^>]+>/g, ''),
      label
    );
    const author =
      String(post._embedded?.author?.[0]?.name || label).trim() || label;
    const postUrl = post.link || baseUrl;
    const imgSet = new Set();
    const featured = post._embedded?.['wp:featuredmedia']?.[0]?.source_url;
    if (featured && /^https?:\/\//i.test(featured) && !/IMG_\d{4}|Screen[-_ ]?Shot|DSC_/i.test(featured)) {
      imgSet.add(featured);
    }
    const content = String(post.content?.rendered || '');
    for (const m of content.matchAll(
      /https?:\/\/[^"'\s<>]+\.(?:jpe?g|png|webp|gif)(?:\?[^"'\s<>]*)?/gi
    )) {
      const u = decodeHtmlEntities(m[0]);
      if (
        /-\d{2,3}x\d{2,3}\.(?:jpe?g|png|webp)|favicon|logo|avatar|gravatar|author|banner|badge|sponsor|150x150|300x300|IMG_\d{4}|DSC_\d{4}|Screen[-_ ]?Shot/i.test(
          u
        )
      ) {
        continue;
      }
      imgSet.add(u);
      if (imgSet.size >= 3) break;
    }

    for (const imgUrl of imgSet) {
      const isGif = /\.gif(\?|$)/i.test(imgUrl);
      results.push({
        title,
        creator: author,
        kind: isGif ? 'motion' : 'still',
        source: isGif ? 'url' : 'openverse',
        sourceLabel: label,
        sourceUrl: postUrl,
        creditUrl: postUrl,
        imageUrl: imgUrl,
        aspectRatio: '3/4',
        tags: [label.toLowerCase(), isGif ? 'motion' : 'print', 'art'],
      });
    }
  }
  return results;
}

/**
 * FilmGrab Arthouse Cinema — curated iconic 35mm masters (Tarkovsky, Parajanov, Antonioni, Kurosawa, Fellini, Kubrick, etc.).
 */
const ARTHOUSE_FILM_MASTERS = [
  'tarkovsky',
  'parajanov',
  'antonioni',
  'kurosawa',
  'fellini',
  'kubrick',
  'bergman',
  'godard',
  'varda',
  'obayashi',
  'jodorowsky',
  'lynch',
  'wong',
  'bresson',
];

async function fetchFilmGrabArthouse() {
  const queries = shuffleArray(ARTHOUSE_FILM_MASTERS).slice(0, 2);
  const batches = await Promise.all(
    queries.map((q) =>
      fetchJsonWithTimeout(
        `https://film-grab.com/wp-json/wp/v2/posts?search=${encodeURIComponent(q)}&per_page=5&_embed`,
        { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OttraikalBot/2.1)' } },
        9000
      )
    )
  );
  const results = [];
  for (const posts of batches) {
    if (!Array.isArray(posts)) continue;
    for (const post of posts) {
      const filmName = sanitizeEditorialTitle(
        String(post.title?.rendered || '').replace(/<[^>]+>/g, ''),
        'Cinema Frame'
      );
      if (/\b(suitable flesh|boxing helena)\b/i.test(filmName)) continue;
      const postUrl = post.link || 'https://film-grab.com/';
      const imgSet = new Set();
      const featured = post._embedded?.['wp:featuredmedia']?.[0]?.source_url;
      if (featured && /^https?:\/\//i.test(featured)) imgSet.add(featured);
      const content = String(post.content?.rendered || '');
      for (const m of content.matchAll(
        /https:\/\/film-grab\.com\/wp-content\/uploads\/[^"'\s<>]+\.(?:jpe?g|png|webp)/gi
      )) {
        if (!/thumb|-\d{2,3}x\d{2,3}/i.test(m[0])) {
          imgSet.add(decodeHtmlEntities(m[0]));
          if (imgSet.size >= 2) break;
        }
      }
      for (const imgUrl of imgSet) {
        results.push({
          title: `${filmName} · 35mm Frame`,
          creator: 'FilmGrab Cinema Archive',
          kind: 'still',
          source: 'openverse',
          sourceLabel: 'FilmGrab',
          sourceUrl: postUrl,
          creditUrl: postUrl,
          imageUrl: imgUrl,
          aspectRatio: '16/9',
          tags: ['35mm', 'film', 'shadow'],
        });
      }
    }
  }
  return results;
}

/**
 * Same.Energy visual embedding engine — searches verified aesthetic tags then hops via ?i=id for coherent visual siblings.
 */
const SAME_ENERGY_TOPICS = [
  'polish poster',
  'swiss typography',
  'screenprint poster',
  'woodblock print',
  'collage art',
  'brutalist architecture',
  'expressionist painting',
  'experimental film',
  'vintage poster',
  'folk art',
  'underground comic',
  'surreal collage',
  'japanese woodblock',
  'dada',
  'outsider art',
  'ink drawing',
  'minimalist poster',
];

async function querySameEnergyNdjson(paramStr) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(`https://imageapi.same.energy/search?${paramStr}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return [];
    const text = await res.text();
    for (const line of text.trim().split('\n')) {
      try {
        const parsed = JSON.parse(line);
        if (parsed?.kind === 'success' && Array.isArray(parsed.payload?.images)) {
          return parsed.payload.images;
        }
      } catch {
        // Ignore progress lines
      }
    }
    return [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function mapSameEnergyRecord(img, topicLabel) {
  if (!img || !img.id || img.metadata?.nsfw) return null;
  if ((img.width || 0) < 320 || (img.height || 0) < 320) return null;
  const rawTitle = String(img.metadata?.title || '').trim();
  if (/\b(quotes|bedroom|living room|logo interior|wedding|lookbook|product)\b/i.test(rawTitle)) {
    return null;
  }
  const sha = String(img.sha1 || '');
  const imgUrl =
    img.prefix && sha.length >= 4
      ? `https://blobcdn.same.energy/${img.prefix}/${sha.slice(0, 2)}/${sha.slice(2, 4)}/${sha}`
      : `https://imageapi.same.energy/image?id=${encodeURIComponent(img.id)}`;
  const postUrl = String(img.metadata?.post_url || '').trim();
  if (/pratantada\/xkiopechirom/i.test(postUrl)) return null;
  const safeUrl =
    postUrl && /^https?:\/\//i.test(postUrl)
      ? postUrl
      : `https://same.energy/search?i=${encodeURIComponent(img.id)}`;
  const title = sanitizeEditorialTitle(
    rawTitle && rawTitle.toLowerCase() !== 'art' && rawTitle.toLowerCase() !== 'design'
      ? rawTitle
      : '',
    `${topicLabel} Study`
  );
  const w = Number(img.width || 0);
  const h = Number(img.height || 0);
  return {
    title,
    creator: 'Same Energy Visual Graph',
    kind: 'still',
    source: 'openverse',
    sourceLabel: 'Same Energy',
    sourceUrl: safeUrl,
    creditUrl: safeUrl,
    imageUrl: imgUrl,
    width: w || undefined,
    height: h || undefined,
    aspectRatio: w && h ? (w / h >= 1.25 ? '4/3' : w / h <= 0.85 ? '3/4' : '1/1') : '3/4',
    tags: [topicLabel.split(' ')[0], 'collage', 'poster'].slice(0, 3),
  };
}

async function fetchSameEnergy() {
  const pickedQueries = shuffleArray(SAME_ENERGY_TOPICS).slice(0, 2);
  const seedLists = await Promise.all(
    pickedQueries.map((q) => querySameEnergyNdjson(`text=${encodeURIComponent(q)}&n=20`))
  );
  const rawCollected = [];
  for (let i = 0; i < pickedQueries.length; i += 1) {
    const imgs = seedLists[i] || [];
    for (const img of imgs) {
      const mapped = mapSameEnergyRecord(img, pickedQueries[i]);
      if (mapped) rawCollected.push(mapped);
    }
  }
  const flatImgs = seedLists.flat().filter((x) => x?.id && !x.metadata?.nsfw);
  if (flatImgs.length > 0) {
    const anchor = shuffleArray(flatImgs)[0];
    const simImgs = await querySameEnergyNdjson(`i=${encodeURIComponent(anchor.id)}&n=24`);
    for (const img of simImgs) {
      const mapped = mapSameEnergyRecord(img, pickedQueries[0]);
      if (mapped) rawCollected.push(mapped);
    }
  }
  return shuffleArray(rawCollected);
}

/**
 * Poster House — museum dedicated solely to graphic posters (Cuban cinema, Polish plakaty, Swiss/protest lithography).
 */
async function fetchPosterHouse(page = 1) {
  const posts = await fetchJsonWithTimeout(
    `https://posterhouse.org/wp-json/wp/v2/posts?per_page=8&page=${page}&_embed`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OttraikalBot/2.1)' } },
    9000
  );
  if (!Array.isArray(posts)) return [];
  const results = [];
  for (const post of posts) {
    const title = sanitizeEditorialTitle(
      String(post.title?.rendered || '').replace(/<[^>]+>/g, ''),
      'Poster House Exhibition'
    );
    const feat = post._embedded?.['wp:featuredmedia']?.[0]?.source_url;
    if (!feat || !/^https?:\/\//i.test(feat)) continue;
    const postUrl = post.link || 'https://posterhouse.org/';
    results.push({
      title,
      creator: 'Poster House',
      kind: 'still',
      source: 'openverse',
      sourceLabel: 'Poster House',
      sourceUrl: postUrl,
      creditUrl: postUrl,
      imageUrl: decodeHtmlEntities(feat),
      aspectRatio: '3/4',
      tags: ['poster', 'exhibition', 'screenprint'],
    });
  }
  return results;
}

/**
 * Monster Brains — legendary archive of surreal illustration, Japanese yokai/manga ink, Eastern European posters.
 */
async function fetchMonsterBrains() {
  const startIdx = Math.floor(Math.random() * 80) + 1;
  const json = await fetchJsonWithTimeout(
    `https://monsterbrains.blogspot.com/feeds/posts/default?alt=json&start-index=${startIdx}&max-results=8`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OttraikalBot/2.1)' } },
    9000
  );
  const entries = json?.feed?.entry || [];
  const results = [];
  for (const entry of entries) {
    const title = sanitizeEditorialTitle(entry.title?.$t || '', 'Monster Brains Archive');
    const link =
      entry.link?.find((l) => l.rel === 'alternate')?.href || 'https://monsterbrains.blogspot.com/';
    const html = String(entry.content?.$t || '');
    const imgs = [
      ...html.matchAll(/https?:\/\/[^"'\s<>]+\.(?:jpe?g|png|webp|gif)/gi),
    ].map((m) => decodeHtmlEntities(m[0]));
    for (const imgUrl of Array.from(new Set(imgs)).slice(0, 2)) {
      results.push({
        title,
        creator: 'Monster Brains',
        kind: /\.gif(\?|$)/i.test(imgUrl) ? 'motion' : 'still',
        source: /\.gif(\?|$)/i.test(imgUrl) ? 'url' : 'openverse',
        sourceLabel: 'Monster Brains',
        sourceUrl: link,
        creditUrl: link,
        imageUrl: imgUrl,
        aspectRatio: '3/4',
        tags: ['illustration', 'surreal', 'comix'],
      });
    }
  }
  return results;
}

/**
 * Socks Studio & C41 Magazine RSS — brutalist spatial collage, raw 35mm documentary photography.
 */
async function fetchEditorialImageRss(feedUrl, label, imgHostRegex, defaultTags) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(feedUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OttraikalBot/2.1)' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const results = [];
    for (const itemMatch of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
      const block = itemMatch[1];
      const rawTitle = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '';
      const link = block.match(/<link>([^<]+)<\/link>/i)?.[1]?.trim() || feedUrl;
      const title = sanitizeEditorialTitle(rawTitle, label);
      const imgs = [...block.matchAll(imgHostRegex)]
        .map((m) => decodeHtmlEntities(m[0]))
        .filter((u) => !/-150x150|-300x300|avatar|logo/i.test(u));
      for (const imgUrl of Array.from(new Set(imgs)).slice(0, 2)) {
        const isGif = /\.gif(\?|$)/i.test(imgUrl);
        results.push({
          title,
          creator: label,
          kind: isGif ? 'motion' : 'still',
          source: isGif ? 'url' : 'openverse',
          sourceLabel: label,
          sourceUrl: link,
          creditUrl: link,
          imageUrl: imgUrl,
          aspectRatio: '3/4',
          tags: defaultTags,
        });
      }
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Digital Commonwealth (Boston Public Library IIIF) — vintage posters, lithographs, woodcuts.
 */
async function fetchDigitalCommonwealth(query) {
  const json = await fetchJsonWithTimeout(
    `https://www.digitalcommonwealth.org/search.json?q=${encodeURIComponent(query)}&per_page=10`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OttraikalBot/2.1)' } },
    8000
  );
  return (json?.data || [])
    .filter((d) => /^commonwealth:[a-z0-9]+$/i.test(d.attributes?.exemplary_image_ssi || ''))
    .map((d) => {
      const pid = d.attributes.exemplary_image_ssi;
      const portal = `https://www.digitalcommonwealth.org/search/${d.id}`;
      return {
        title: sanitizeEditorialTitle(d.attributes?.title_info_primary_tsi, query),
        creator: 'Digital Commonwealth',
        kind: 'still',
        source: 'openverse',
        sourceLabel: 'Digital Commonwealth',
        sourceUrl: portal,
        creditUrl: portal,
        imageUrl: `https://iiif.digitalcommonwealth.org/iiif/2/${pid}/full/800,/0/default.jpg`,
        aspectRatio: '3/4',
        tags: ['poster', 'lithograph', 'ephemera'],
      };
    });
}

/**
 * Booooooom RSS — contemporary illustration, collage, painting, analog 35mm photography spotlights.
 */
async function fetchBooooooomRss() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('https://www.booooooom.com/feed/', {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OttraikalBot/2.1)' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const results = [];
    for (const itemMatch of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
      const block = itemMatch[1];
      const rawTitle = block.match(/<title>([^<]+)<\/title>/i)?.[1] || '';
      const link = block.match(/<link>([^<]+)<\/link>/i)?.[1]?.trim() || 'https://www.booooooom.com/';
      const title = sanitizeEditorialTitle(rawTitle, 'Booooooom Spotlight');
      const imgs = [
        ...block.matchAll(/https:\/\/cdn\.booooooom\.com\/wp-content\/uploads\/[^"'\s<>]+\.(?:jpe?g|png|webp|gif)/gi),
      ].map((m) => decodeHtmlEntities(m[0]));
      for (const imgUrl of Array.from(new Set(imgs)).slice(0, 2)) {
        const isGif = /\.gif(\?|$)/i.test(imgUrl);
        results.push({
          title,
          creator: 'Booooooom',
          kind: isGif ? 'motion' : 'still',
          source: isGif ? 'url' : 'openverse',
          sourceLabel: 'Booooooom',
          sourceUrl: link,
          creditUrl: link,
          imageUrl: imgUrl,
          aspectRatio: '3/4',
          tags: ['booooooom', isGif ? 'motion' : 'illustration', 'analog'],
        });
      }
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Europeana API — European modernist posters, Polish plakaty, Dada, constructivism, woodcuts.
 */
async function fetchEuropeana(query) {
  const json = await fetchJsonWithTimeout(
    `https://api.europeana.eu/record/v2/search.json?wskey=api2demo&query=${encodeURIComponent(
      query
    )}&rows=10&media=true&qf=TYPE:IMAGE`
  );
  return (json?.items || [])
    .filter((it) => it.edmPreview?.[0] && it.title?.[0])
    .map((it) => {
      const imgUrl = it.edmPreview[0];
      const portal = it.guid || imgUrl;
      return {
        title: sanitizeEditorialTitle(it.title[0], query),
        creator: String(it.dcCreator?.[0] || it.dataProvider?.[0] || 'Europeana').trim(),
        kind: 'still',
        source: 'openverse',
        sourceLabel: 'Europeana',
        sourceUrl: portal,
        creditUrl: portal,
        imageUrl: imgUrl,
        aspectRatio: '3/4',
        tags: ['poster', 'print', 'plakat'],
      };
    });
}

/**
 * Sakugabooru curated atmospheric/effects hand-drawn animation loops (strictly rating:s, inspected by AI Vision).
 */
async function fetchSakugabooru() {
  const [fxPosts, bgPosts] = await Promise.all([
    fetchJsonWithTimeout('https://www.sakugabooru.com/post.json?limit=8&tags=rating:s+effects+1980s+order:random'),
    fetchJsonWithTimeout('https://www.sakugabooru.com/post.json?limit=8&tags=rating:s+background_animation+order:random'),
  ]);
  const combined = [...(Array.isArray(fxPosts) ? fxPosts : []), ...(Array.isArray(bgPosts) ? bgPosts : [])];
  const seenIds = new Set();
  return combined
    .filter((p) => {
      if (!p || seenIds.has(p.id)) return false;
      seenIds.add(p.id);
      if (/\b(?:detective_conan|cgi|pokemon|precure)\b/i.test(p.tags || '')) return false;
      return (
        p.rating === 's' &&
        p.file_url &&
        p.preview_url &&
        /\.(mp4|gif|webm)(\?|$)/i.test(p.file_url)
      );
    })
    .map((p) => {
      const tagList = String(p.tags || '').split(/\s+/).filter(Boolean);
      const cleanTag = tagList.find((t) => !/^(?:animated|artist_unknown|presumed)$/.test(t)) || 'animation';
      const w = Number(p.width || 0);
      const h = Number(p.height || 0);
      return {
        title: sanitizeEditorialTitle(`Key Animation · ${cleanTag.replace(/_/g, ' ')}`, 'Key Animation Loop'),
        creator: 'Sakuga Archive',
        kind: 'motion',
        source: 'url',
        sourceLabel: 'Sakuga Motion',
        sourceUrl: `https://www.sakugabooru.com/post/show/${p.id}`,
        creditUrl: `https://www.sakugabooru.com/post/show/${p.id}`,
        imageUrl: p.file_url,
        previewUrl: p.preview_url,
        width: w || undefined,
        height: h || undefined,
        aspectRatio: w && h ? (w / h >= 1.5 ? '16/9' : w / h >= 1.15 ? '4/3' : '1/1') : '16/9',
        tags: ['motion', 'kinetic', cleanTag.replace(/_/g, ' ')].slice(0, 3),
      };
    });
}

function toFirestoreValue(val) {
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  return { stringValue: String(val ?? '') };
}

async function getGoogleAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const claim = encode({
    iss: serviceAccount.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  });
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(serviceAccount.private_key, 'base64url');
  const jwt = `${header}.${claim}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`OAuth token exchange failed (${tokenRes.status})`);
  }
  const tokenJson = await tokenRes.json();
  return tokenJson.access_token;
}

async function syncPlatesToFirestore(itemsToSync) {
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawSa || itemsToSync.length === 0) {
    if (!rawSa) {
      console.log(
        'Zero-billing mode: URL pointers synced to Gist/archive (Firestore sync runs in-app via firebase-applet-config.json).'
      );
    }
    return;
  }

  let sa;
  let config;
  try {
    sa = JSON.parse(rawSa);
    config = JSON.parse(await fs.readFile(FIREBASE_CONFIG_PATH, 'utf8'));
  } catch (err) {
    console.warn(
      'Unable to parse FIREBASE_SERVICE_ACCOUNT or firebase-applet-config.json:',
      err.message
    );
    return;
  }

  const projectId = config.projectId || sa.project_id;
  const databaseId = config.firestoreDatabaseId || '(default)';
  const accessToken = await getGoogleAccessToken(sa);
  const nowIso = new Date().toISOString();

  let synced = 0;
  for (const item of itemsToSync) {
    if (!item.imageUrl || !/^https?:\/\//i.test(item.imageUrl)) continue;
    const safeId = String(item.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/streamPlates?documentId=${encodeURIComponent(
      safeId
    )}`;

    const title = String(item.title || 'Visual Plate').trim().slice(0, 120) || 'Visual Plate';
    const creator = String(item.creator || 'Visual Archive').trim().slice(0, 100) || 'Visual Archive';
    const sourceLabel = String(item.sourceLabel || 'Visual Archive').trim().slice(0, 60) || 'Visual Archive';

    const fields = {
      id: toFirestoreValue(safeId),
      ownerUid: toFirestoreValue('github-actions-bot'),
      isPublic: toFirestoreValue(true),
      indexNumber: toFirestoreValue(Math.max(0, Math.round(item.indexNumber || 1))),
      title: toFirestoreValue(title),
      creator: toFirestoreValue(creator),
      kind: toFirestoreValue(item.kind || 'still'),
      source: toFirestoreValue(item.source || 'curated'),
      sourceLabel: toFirestoreValue(sourceLabel),
      imageUrl: toFirestoreValue(String(item.imageUrl).slice(0, 2000)),
      aspectRatio: toFirestoreValue(String(item.aspectRatio || '4/3').slice(0, 16) || '4/3'),
      palette: toFirestoreValue((item.palette || []).slice(0, 5).map(String)),
      score: toFirestoreValue(Math.round(item.metrics?.score ?? 80)),
      contrast: toFirestoreValue(Math.round(item.metrics?.contrast ?? 80)),
      complexity: toFirestoreValue(Math.round(item.metrics?.complexity ?? 80)),
      chroma: toFirestoreValue(Math.round(item.metrics?.chroma ?? 60)),
      symmetry: toFirestoreValue(Math.round(item.metrics?.symmetry ?? 75)),
      tags: toFirestoreValue(
        (item.tags || [])
          .slice(0, 8)
          .map((t) => String(t).trim().slice(0, 40))
          .filter(Boolean)
      ),
      curatedAt: toFirestoreValue(String(item.curatedAt || nowIso).slice(0, 40)),
      createdAt: { timestampValue: nowIso },
      updatedAt: { timestampValue: nowIso },
    };

    if (item.sourceUrl) {
      fields.sourceUrl = toFirestoreValue(String(item.sourceUrl).slice(0, 1000));
    }
    if (item.creditUrl) {
      fields.creditUrl = toFirestoreValue(String(item.creditUrl).slice(0, 1000));
    }

    const writeRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });

    if (writeRes.ok || writeRes.status === 409) {
      synced += 1;
    } else {
      console.warn(`Firestore write failed for ${safeId}: HTTP ${writeRes.status}`);
    }
  }

  console.log(`Synced ${synced} URL-pointer plate(s) directly to Firestore streamPlates.`);
}

function extractGistId(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return '';
  if (/^[a-f0-9]{16,}$/i.test(trimmed)) return trimmed;
  const cleaned = trimmed.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const parts = cleaned.split('/').filter(Boolean);
  const last = parts[parts.length - 1] || '';
  return /^[a-f0-9]{16,}$/i.test(last) ? last : '';
}

async function resolveGistSettings() {
  let cfg = {};
  try {
    cfg = JSON.parse(await fs.readFile(GIST_CONFIG_PATH, 'utf8'));
  } catch {
    cfg = {};
  }
  const gistId = extractGistId(process.env.GIST_ID || cfg.gistId || '');
  const gistFilename = String(
    process.env.GIST_FILENAME || cfg.filename || 'curated-archive.json'
  ).trim();
  const matchboxFilename = String(
    process.env.MATCHBOX_FILENAME || cfg.matchboxFilename || 'matchbox-archive.json'
  ).trim();
  const gistToken = String(process.env.GIST_TOKEN || '').trim();
  return { gistId, gistFilename, matchboxFilename, gistToken };
}

async function readExistingFromGist(gistId, gistFilename, gistToken, strictFilename = false) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ottraikal-o-engine',
  };
  if (gistToken) headers.Authorization = `Bearer ${gistToken}`;

  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
    headers,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Gist ${gistId}: HTTP ${res.status}`);
  }
  const gist = await res.json();
  const files = gist?.files || {};
  const fileObj = strictFilename
    ? files[gistFilename]
    : files[gistFilename] || Object.values(files).find((f) => f?.filename?.endsWith('.json'));
  if (!fileObj) return strictFilename ? null : [];

  let rawText = fileObj.content || '';
  if (fileObj.truncated || !rawText) {
    if (!fileObj.raw_url) return strictFilename ? null : [];
    const rawRes = await fetch(fileObj.raw_url, {
      headers: { 'User-Agent': 'ottraikal-o-engine' },
    });
    if (!rawRes.ok) {
      throw new Error(`Failed to fetch Gist raw_url: HTTP ${rawRes.status}`);
    }
    rawText = await rawRes.text();
  }

  try {
    const parsed = JSON.parse(rawText);
    return Array.isArray(parsed) ? parsed : strictFilename ? null : [];
  } catch {
    return strictFilename ? null : [];
  }
}

async function writeArchiveToGist(gistId, gistFilename, gistToken, merged) {
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${gistToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'ottraikal-o-engine',
    },
    body: JSON.stringify({
      files: {
        [gistFilename]: {
          content: `${JSON.stringify(merged, null, 2)}\n`,
        },
      },
    }),
  });
  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw new Error(`Failed to update Gist ${gistId}: HTTP ${res.status} ${bodyText.slice(0, 200)}`);
  }
}

async function fetchMatchboxEuropeana() {
  const queries = shuffleArray([
    'tändsticksetikett',
    'matchbox label',
    'tändsticksask',
  ]).slice(0, 2);
  const batches = await Promise.all(
    queries.map((q) => {
      const start = Math.floor(Math.random() * 40) + 1;
      return fetchJsonWithTimeout(
        `https://api.europeana.eu/record/v2/search.json?wskey=api2demo&query=${encodeURIComponent(
          q
        )}&rows=24&start=${start}&media=true&qf=TYPE:IMAGE`,
        {},
        9000
      );
    })
  );

  const results = [];
  for (const json of batches) {
    for (const it of json?.items || []) {
      const provider = String(it.dataProvider?.[0] || '').trim();
      const titleRaw = String(it.title?.[0] || '').trim();
      const haystack = `${provider} ${titleRaw} ${(it.dcDescription || []).join(' ')}`;
      if (
        !/lithograph|litografiska|snus|match|tändstick|vänern|etikett|fosfor|fósforo|phosphor/i.test(
          haystack
        )
      ) {
        continue;
      }
      const imgUrl = it.edmIsShownBy?.[0] || it.edmPreview?.[0] || '';
      const portal = it.guid || it.edmIsShownAt?.[0] || imgUrl;
      if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) continue;
      if (/archive\.org|wikimedia\.org/i.test(`${imgUrl} ${portal}`)) continue;
      if (/\b(car|toy|truck|diecast|playset)\b/i.test(titleRaw)) continue;

      const countryRaw = String(it.country?.[0] || '').trim();
      const country = countryRaw
        ? countryRaw.charAt(0).toUpperCase() + countryRaw.slice(1).toLowerCase()
        : 'Europe';

      results.push({
        title: sanitizeEditorialTitle(titleRaw, 'Vintage Matchbox Label'),
        creator: provider || 'Matchbox Archive',
        kind: 'still',
        source: 'openverse',
        sourceLabel: `Matchbox · ${country}`,
        sourceUrl: portal,
        creditUrl: portal,
        imageUrl: imgUrl,
        aspectRatio: '4/3',
        tags: ['matchbox', country.toLowerCase(), 'label'],
      });
    }
  }
  return results;
}

async function fetchMatchboxArena() {
  const picked = shuffleArray(MATCHBOX_ARENA_CHANNELS).slice(0, 4);
  const results = [];

  await Promise.all(
    picked.map(async (slug) => {
      const page = Math.floor(Math.random() * 2) + 1;
      const json = await fetchJsonWithTimeout(
        `https://api.are.na/v2/channels/${encodeURIComponent(slug)}/contents?per=30&page=${page}`,
        {},
        9000
      );
      const blocks = json?.contents || [];
      for (const b of blocks) {
        const imgUrl = b?.image?.display?.url || b?.image?.original?.url || '';
        if (!imgUrl || !/^https?:\/\//i.test(imgUrl)) continue;
        if (/archive\.org|wikimedia\.org/i.test(imgUrl)) continue;

        const blockUrl = `https://www.are.na/block/${b.id}`;
        const ownerSlug = json?.owner_slug || b?.user?.slug || '';
        const channelUrl = ownerSlug ? `https://www.are.na/${ownerSlug}/${slug}` : blockUrl;
        const isMatchbook = /matchbook/i.test(slug);
        const regionTag = /eastern-european/i.test(slug)
          ? 'Eastern Europe'
          : isMatchbook
          ? 'Matchbook'
          : 'World';
        const rawTitle = b.title || b.generated_title || '';
        const title = sanitizeEditorialTitle(
          rawTitle,
          isMatchbook ? 'Vintage Matchbook Cover' : 'Vintage Matchbox Cover'
        );

        results.push({
          title,
          creator: String(b.user?.username || b.user?.full_name || 'Matchbox Collector').trim(),
          kind: 'still',
          source: 'openverse',
          sourceLabel: `Matchbox · ${regionTag}`,
          sourceUrl: blockUrl,
          creditUrl: channelUrl,
          imageUrl: imgUrl,
          aspectRatio: '4/3',
          tags: ['matchbox', isMatchbook ? 'matchbook' : 'cover', regionTag.toLowerCase()],
        });
      }
    })
  );

  return results;
}

async function fetchMatchboxVam() {
  const page = Math.floor(Math.random() * 3) + 1;
  const json = await fetchJsonWithTimeout(
    `https://api.vam.ac.uk/v2/objects/search?q=matchbox&images_exist=1&page_size=14&page=${page}`,
    {},
    9000
  );
  return (json?.records || [])
    .filter((rec) => {
      if (!rec._primaryImageId) return false;
      const objType = String(rec.objectType || '');
      const title = String(rec._primaryTitle || '');
      if (!/match\s*box|matchbox|matchbook|match\s*label/i.test(`${objType} ${title}`)) return false;
      if (/\b(toy|playset|car|truck|diecast|vehicle)\b/i.test(`${objType} ${title}`)) return false;
      return true;
    })
    .map((rec) => {
      const imgUrl = `https://framemark.vam.ac.uk/collections/${rec._primaryImageId}/full/!900,900/0/default.jpg`;
      const pageUrl = rec.systemNumber
        ? `https://collections.vam.ac.uk/item/${rec.systemNumber}`
        : imgUrl;
      return {
        title: sanitizeEditorialTitle(rec._primaryTitle || rec.objectType, 'Matchbox Cover'),
        creator: String(rec._primaryMaker?.name || 'Victoria & Albert Museum').trim(),
        kind: 'still',
        source: 'openverse',
        sourceLabel: 'Matchbox · United Kingdom',
        sourceUrl: pageUrl,
        creditUrl: pageUrl,
        imageUrl: imgUrl,
        aspectRatio: '4/3',
        tags: ['matchbox', 'uk', 'box'],
      };
    });
}

async function evaluateMatchboxWithGemini(raw, apiKey) {
  if (!apiKey || geminiQuotaExhausted) return null;
  const imgSample = await fetchVisualSampleForAi(raw.imageUrl);
  if (!imgSample) return null;

  const prompt =
    'You are the curator of "The Matchbox", an international gallery of matchbox covers, matchbox labels, matchbooks, and slide boxes across the world.\n' +
    'Reference benchmark aesthetic: bold rectangular/square framed matchbox designs with crisp borders, flat graphic inks, expressive emblems, botanicals, animals, architecture, and regional or bilingual typography (English, Devanagari, Japanese, Cyrillic, Polish, Swedish, etc.).\n' +
    'ACCEPT (accept=true, score 75-98) if this image clearly shows a real matchbox cover, matchbox label, matchbook cover, or physical matchbox with appealing graphic design.\n' +
    'REJECT (accept=false, score <45) if it is a toy car, unrelated photo, blank box back, blurry/unreadable snapshot, UI screenshot, watermarked stock image, or non-matchbox ephemera.\n' +
    `Candidate metadata — title: "${raw.title}", source: "${raw.sourceLabel}".\n` +
    'Return strictly valid JSON: { "accept": boolean, "similarityScore": number (0-100), "title": string (concise 2-6 word archival title), "country": string (country or region if recognizable, else "World"), "tags": string[] (2-3 short lowercase tags like "label", "matchbook", "typography", "japan", "india") }.';

  const parts = [
    { text: prompt },
    { inline_data: { mime_type: imgSample.mimeType, data: imgSample.data } },
  ];

  return runGeminiPaced(async () => {
    const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
    for (let i = 0; i < models.length; i += 1) {
      if (geminiQuotaExhausted) return null;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${models[i]}:generateContent`,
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

        if (res.status === 429) {
          gemini429Streak += 1;
          const errTxt = await res.text().catch(() => '');
          if (/exceeded your current quota|quota/i.test(errTxt) || gemini429Streak >= 5) {
            geminiQuotaExhausted = true;
            return null;
          }
          await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
          continue;
        }
        if (res.status === 503) {
          await new Promise((r) => setTimeout(r, 700 * (i + 1)));
          continue;
        }
        if (!res.ok) continue;
        gemini429Streak = 0;
        const j = await res.json();
        const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!txt) continue;
        const parsed = JSON.parse(txt);
        if (parsed && typeof parsed === 'object') {
          return {
            accept: Boolean(parsed.accept),
            similarityScore: Number(parsed.similarityScore || 0),
            title:
              typeof parsed.title === 'string' && parsed.title.trim().length >= 2
                ? parsed.title.trim().slice(0, 72)
                : raw.title,
            country:
              typeof parsed.country === 'string' && parsed.country.trim().length >= 2
                ? parsed.country.trim().slice(0, 32)
                : '',
            tags: Array.isArray(parsed.tags)
              ? parsed.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 3)
              : [],
          };
        }
      } catch {
        // Try fallback model
      }
    }
    return null;
  });
}

async function curateMatchboxes({ gistId, gistToken, matchboxFilename, geminiKey }) {
  console.log('--- The Matchbox: autonomous separate curation pipeline ---');
  let existing = null;
  if (gistId) {
    try {
      existing = await readExistingFromGist(gistId, matchboxFilename, gistToken, true);
      if (existing) {
        console.log(`Loaded ${existing.length} existing matchbox plate(s) from Gist (${matchboxFilename}).`);
      }
    } catch (err) {
      console.warn(String(err instanceof Error ? err.message : err));
    }
  }
  if (!existing) {
    try {
      const localRaw = await fs.readFile(MATCHBOX_ARCHIVE_PATH, 'utf8');
      const parsed = JSON.parse(localRaw);
      existing = Array.isArray(parsed) ? parsed : [];
      console.log(`Seeded ${existing.length} matchbox plate(s) from ${MATCHBOX_ARCHIVE_PATH}.`);
    } catch {
      existing = [];
    }
  }

  // Filter out disallowed URLs / archive.org leaks and deduplicate
  const seenUrls = new Set();
  const seenTitles = new Set();
  const seenHashes = new Set();
  const cleanExisting = [];
  for (const item of existing) {
    if (!item?.imageUrl || !/^https?:\/\//i.test(item.imageUrl)) continue;
    if (/archive\.org|wikimedia\.org/i.test(`${item.imageUrl} ${item.sourceUrl || ''} ${item.creditUrl || ''}`)) {
      continue;
    }
    const urlKey = canonicalUrlKey(item.imageUrl);
    const titleKey = normalizedTitleKey(item.title);
    if (!urlKey || seenUrls.has(urlKey)) continue;
    if (titleKey && seenTitles.has(titleKey)) continue;
    seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    if (item.contentHash) seenHashes.add(item.contentHash);
    cleanExisting.push(item);
  }

  let nextIdx = cleanExisting.reduce((max, item) => Math.max(max, item.indexNumber || 0), 0) + 1;

  const [europeanaMb, arenaMb, vamMb] = await Promise.all([
    fetchMatchboxEuropeana().catch(() => []),
    fetchMatchboxArena().catch(() => []),
    fetchMatchboxVam().catch(() => []),
  ]);

  const pool = shuffleArray([...europeanaMb, ...arenaMb, ...vamMb]).slice(0, 36);
  console.log(
    `Matchbox candidate pool: ${pool.length} (Europeana ${europeanaMb.length}, Are.na ${arenaMb.length}, V&A ${vamMb.length})`
  );

  const additions = [];
  for (const raw of pool) {
    if (additions.length >= MATCHBOX_TARGET_ADDITIONS) break;
    if (/archive\.org|wikimedia\.org/i.test(`${raw.imageUrl} ${raw.sourceUrl || ''}`)) continue;
    const urlKey = canonicalUrlKey(raw.imageUrl);
    const titleKey = normalizedTitleKey(raw.title);
    if (!urlKey || seenUrls.has(urlKey) || (titleKey && seenTitles.has(titleKey))) continue;

    const probe = await inspectRemoteImage(raw.imageUrl, 'still');
    if (!probe.ok) continue;
    if (probe.contentHash && seenHashes.has(probe.contentHash)) continue;

    let finalTitle = raw.title;
    let finalSourceLabel = raw.sourceLabel;
    let finalTags = Array.from(new Set(['matchbox', ...(raw.tags || [])])).slice(0, 4);
    const metrics = deterministicScore(`matchbox:${raw.title}:${raw.imageUrl}`, 'still');
    let score = Math.max(82, metrics.score);

    const aiAvailable = Boolean(geminiKey) && !geminiQuotaExhausted;
    if (aiAvailable) {
      const verdict = await evaluateMatchboxWithGemini(raw, geminiKey);
      if (verdict) {
        if (!verdict.accept || verdict.similarityScore < 72) continue;
        score = Math.max(score, verdict.similarityScore);
        if (verdict.title) finalTitle = verdict.title;
        if (verdict.country && verdict.country !== 'World') {
          finalSourceLabel = `Matchbox · ${verdict.country}`;
        }
        if (verdict.tags?.length) {
          finalTags = Array.from(new Set(['matchbox', ...verdict.tags])).slice(0, 4);
        }
      } else if (!geminiQuotaExhausted) {
        continue;
      }
    }

    seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    if (probe.contentHash) seenHashes.add(probe.contentHash);

    const w = probe.width || raw.width;
    const h = probe.height || raw.height;
    const aspectRatio =
      w && h
        ? w / h >= 1.55
          ? '16/9'
          : w / h >= 1.15
          ? '4/3'
          : w / h >= 0.85
          ? '1/1'
          : '3/4'
        : raw.aspectRatio || '4/3';

    const slugPart = normalizedTitleKey(finalTitle).replace(/\s+/g, '-').slice(0, 28) || 'cover';
    additions.push({
      id: `matchbox-${slugPart}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      indexNumber: nextIdx++,
      title: finalTitle,
      creator: raw.creator,
      kind: 'still',
      source: 'openverse',
      sourceLabel: finalSourceLabel,
      sourceUrl: raw.sourceUrl,
      creditUrl: raw.creditUrl || raw.sourceUrl,
      imageUrl: raw.imageUrl,
      contentHash: probe.contentHash,
      aspectRatio,
      width: w,
      height: h,
      palette: ['#18181B', '#EAB308', '#DC2626', '#F5F0E6', '#16A34A'],
      metrics: { ...metrics, score },
      tags: finalTags,
      curatedAt: new Date().toISOString(),
      saved: false,
    });
  }

  const merged = [...additions, ...cleanExisting];
  if (gistId && gistToken) {
    await writeArchiveToGist(gistId, matchboxFilename, gistToken, merged);
    console.log(
      `The Matchbox saved ${additions.length} new plate(s) (total ${merged.length}) to Gist ${gistId} (${matchboxFilename})`
    );
  } else {
    await fs.mkdir(path.dirname(MATCHBOX_ARCHIVE_PATH), { recursive: true });
    await fs.writeFile(MATCHBOX_ARCHIVE_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
    console.log(
      `The Matchbox saved ${additions.length} new plate(s) (total ${merged.length}) to ${MATCHBOX_ARCHIVE_PATH}`
    );
  }
}

async function main() {
  const { gistId, gistFilename, matchboxFilename, gistToken } = await resolveGistSettings();
  let existing = [];
  if (gistId) {
    try {
      existing = await readExistingFromGist(gistId, gistFilename, gistToken);
      console.log(`Loaded ${existing.length} existing plate(s) from Gist ${gistId} (${gistFilename}).`);
    } catch (err) {
      console.warn(String(err instanceof Error ? err.message : err));
      existing = [];
    }
  } else {
    try {
      const raw = await fs.readFile(ARCHIVE_PATH, 'utf8');
      existing = JSON.parse(raw);
      if (!Array.isArray(existing)) existing = [];
    } catch {
      existing = [];
    }
  }

  // Strip disallowed, disliked, noisy, or taken-down placeholders from previous runs
  // Also cap older V&A Museum clutter at 16 plates so dry archival objects do not crowd the feed
  let vamSeen = 0;
  const candidateExisting = existing.filter((item) => {
    if (!isCleanCandidate(item)) return false;
    if (/V&A Museum/i.test(item.sourceLabel || '')) {
      vamSeen += 1;
      if (vamSeen > 16) return false;
    }
    return true;
  });
  const patternPurgedCount = existing.length - candidateExisting.length;

  // Sample up to 24 plates per run for fast link-health checks so actions finish in ~20s
  const sampleCheckIds = new Set(
    shuffleArray(candidateExisting).slice(0, 24).map((x) => x.id)
  );
  const deadIds = new Set();
  await Promise.all(
    candidateExisting
      .filter((item) => sampleCheckIds.has(item.id))
      .map(async (item) => {
        const alive = await isExistingPlateAlive(item);
        if (!alive) deadIds.add(item.id);
      })
  );
  existing = candidateExisting.filter((item) => !deadIds.has(item.id));
  const purgedCount = patternPurgedCount + deadIds.size;
  if (purgedCount > 0) {
    console.log(`Purged ${purgedCount} disliked/dead plate(s) from archive.`);
  }

  const seenUrls = new Set();
  const seenTitles = new Set();
  const seenHashes = new Set();
  const dedupedExisting = [];
  for (const item of existing) {
    const urlKey = canonicalUrlKey(item.imageUrl);
    const titleKey = normalizedTitleKey(item.title);
    const hashKey = item.contentHash || '';
    if (!urlKey || seenUrls.has(urlKey)) continue;
    if (titleKey && seenTitles.has(titleKey)) continue;
    if (hashKey && seenHashes.has(hashKey)) continue;
    seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    if (hashKey) seenHashes.add(hashKey);
    dedupedExisting.push(item);
  }
  existing = dedupedExisting;

  let nextIdx =
    existing.reduce((max, item) => Math.max(max, item.indexNumber || 0), 16) + 1;

  console.log('1. O Engine calibrating reference feeling from Archillect, pappater.tumblr.com & Pinterest reference DNA...');
  let pinterestProfile = {
    boardKeywords: [],
    learnedTopics: [],
    coreTerms: [],
    negativeCriteria: [],
    aestheticSummary: '',
    aspectMean: 0.88,
  };
  try {
    const rawProf = await fs.readFile(O_ENGINE_PROFILE_PATH, 'utf8');
    const parsedProf = JSON.parse(rawProf);
    if (parsedProf && typeof parsedProf === 'object') {
      pinterestProfile = { ...pinterestProfile, ...parsedProf };
    }
  } catch {
    // Optional profile file not present yet
  }

  const [archSignals, tumblrProfile] = await Promise.all([
    sampleArchillectSignals().catch(() => []),
    sampleTumblrProfile().catch(() => ({
      refTerms: CORE_FEELING_TERMS,
      refTopics: [],
      refAspectMean: 0.88,
    })),
  ]);

  const pinTerms = [
    ...(pinterestProfile.boardKeywords || []),
    ...(pinterestProfile.coreTerms || []),
    ...(pinterestProfile.learnedTopics || []),
  ]
    .join(' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);

  const refProfile = {
    refTerms: Array.from(new Set([...tumblrProfile.refTerms, ...archSignals, ...pinTerms])),
    refTopics: Array.from(
      new Set([
        ...(pinterestProfile.learnedTopics || []),
        ...(pinterestProfile.boardKeywords || []),
        ...(tumblrProfile.refTopics || []),
      ])
    ),
    aestheticSummary: pinterestProfile.aestheticSummary || '',
    negativeCriteria: pinterestProfile.negativeCriteria || [],
    refAspectMean:
      pinterestProfile.aspectMean && tumblrProfile.refAspectMean
        ? (pinterestProfile.aspectMean + tumblrProfile.refAspectMean) / 2
        : pinterestProfile.aspectMean || tumblrProfile.refAspectMean,
  };

  // Curated generative/glitch/animation streams (removed typo.social & mastodon riso/creativecoding/stopmotion noise)
  const fediverseDesignFeeds = shuffleArray([
    ['vis.social', 'generative', false],
    ['vis.social', 'glitch', false],
    ['vis.social', 'animation', false],
    ['mastodon.social', 'glitchart', false],
    ['merveilles.town', 'generative', false],
  ]).slice(0, 4);

  const arenaMotionQueries = shuffleArray([
    'kinetic typography gif',
    'experimental animation loop',
    'risograph motion poster',
    'glitch collage gif',
    'retro anime loop gif',
  ]).slice(0, 3);

  const figureTopics = shuffleArray([
    'anatomical engraving',
    'architectural diagram',
    'geometric etching',
  ]).slice(0, 1);

  const pinterestLead = shuffleArray((pinterestProfile.learnedTopics || []).slice(0, 14)).slice(0, 2);
  const baselineBlend = shuffleArray([...O_ENGINE_TOPICS, ...refProfile.refTopics]).filter(
    (t) => !pinterestLead.includes(t)
  );
  const queryTopics = [...pinterestLead, ...baselineBlend].slice(0, 4);
  console.log(
    `2. O Engine pulling multi-source candidates for topics: ${queryTopics.join(', ')}`
  );

  const randomWpPage = Math.floor(Math.random() * 4) + 1;
  const europeanaQuery = shuffleArray([
    'polish poster OR plakat',
    'constructivism OR dada collage',
    'woodblock OR screenprint poster',
    'swiss graphic exhibition poster',
  ])[0];
  const digitalCommonwealthQuery = shuffleArray([
    'poster lithograph',
    'modern poster graphic',
    'exhibition poster typography',
  ])[0];

  const [
    sameEnergyBatch,
    posterHouseBatch,
    monsterBrainsBatch,
    socksStudioBatch,
    c41Batch,
    booooooomBatch,
    colossalBatch,
    hiFructoseBatch,
    printMagBatch,
    filmGrabBatch,
    europeanaBatch,
    digitalCommonwealthBatch,
    sakugaBatch,
    arenaStillBatches,
    arenaMotionBatches,
    openverseGifBatches,
    figureBatches,
    fediverseBatches,
  ] = await Promise.all([
    fetchSameEnergy().catch(() => []),
    fetchPosterHouse(Math.floor(Math.random() * 3) + 1).catch(() => []),
    fetchMonsterBrains().catch(() => []),
    fetchEditorialImageRss(
      'https://socks-studio.com/feed/',
      'Socks Studio',
      /https:\/\/socks-studio\.com\/img\/[^"'\s<>]+\.(?:jpe?g|png|webp|gif)/gi,
      ['collage', 'brutalist', 'architecture']
    ).catch(() => []),
    fetchEditorialImageRss(
      'https://www.c41magazine.com/feed/',
      'C41 Magazine',
      /https:\/\/www\.c41magazine\.com\/wp-content\/uploads\/[^"'\s<>]+\.(?:jpe?g|png|webp)/gi,
      ['35mm', 'portrait', 'documentary']
    ).catch(() => []),
    fetchBooooooomRss().catch(() => []),
    fetchWordPressArtFeed('https://www.thisiscolossal.com', 'Colossal', randomWpPage).catch(() => []),
    fetchWordPressArtFeed('https://hifructose.com', 'Hi-Fructose', randomWpPage).catch(() => []),
    fetchWordPressArtFeed('https://www.printmag.com', 'PRINT Magazine', randomWpPage).catch(() => []),
    fetchFilmGrabArthouse().catch(() => []),
    fetchEuropeana(europeanaQuery).catch(() => []),
    fetchDigitalCommonwealth(digitalCommonwealthQuery).catch(() => []),
    fetchSakugabooru().catch(() => []),
    Promise.all(queryTopics.map((topic) => fetchArena(topic).catch(() => []))),
    Promise.all(arenaMotionQueries.map((q) => fetchArena(q).catch(() => []))),
    Promise.all(
      ['kinetic optical', 'experimental collage', 'glitch animation'].map((q) =>
        fetchOpenverse(q, 'gif').catch(() => [])
      )
    ),
    Promise.all(
      figureTopics.map(async (topic) => {
        const [met, artic] = await Promise.all([
          fetchMet(topic).catch(() => []),
          fetchArtic(topic).catch(() => []),
        ]);
        return [...met, ...artic];
      })
    ),
    Promise.all(
      fediverseDesignFeeds.map(([host, tag, allowStills]) =>
        fetchFediverseDesignFeed(host, tag, allowStills).catch(() => [])
      )
    ),
  ]);

  // Prioritize visual embedding matches, Poster House, Monster Brains, Are.na, Arthouse FilmGrab, Hi-Fructose, Booooooom & Socks Studio
  const prioritizedStillPool = shuffleArray([
    ...sameEnergyBatch,
    ...posterHouseBatch,
    ...monsterBrainsBatch,
    ...socksStudioBatch,
    ...c41Batch,
    ...booooooomBatch,
    ...hiFructoseBatch,
    ...colossalBatch,
    ...printMagBatch,
    ...filmGrabBatch,
    ...digitalCommonwealthBatch,
    ...arenaStillBatches.flat(),
    ...europeanaBatch,
  ]);

  const prioritizedMotionPool = shuffleArray([
    ...arenaMotionBatches.flat(),
    ...fediverseBatches.flat(),
    ...sakugaBatch,
    ...openverseGifBatches.flat(),
    ...prioritizedStillPool.filter((r) => r.kind === 'motion'),
  ]);

  const motionPool = prioritizedMotionPool.filter((r) => r.kind === 'motion');
  const stillPool = prioritizedStillPool.filter((r) => r.kind === 'still');
  const figurePool = shuffleArray(figureBatches.flat().filter((r) => r.kind === 'figure'));

  // Keep figures light: ~40% motion, ~55% still, 0-1 figure
  const existingStillCount = existing.filter((i) => i.kind === 'still').length;
  const existingFigureCount = existing.filter((i) => i.kind === 'figure').length;
  const figuresHeavyAlready = existingFigureCount > Math.max(10, existingStillCount * 0.4);

  const motionTarget = Math.max(2, Math.floor(TARGET_ADDITIONS * 0.4));
  const remaining = TARGET_ADDITIONS - motionTarget;
  const figureTarget = figuresHeavyAlready ? 0 : Math.max(0, Math.min(1, Math.floor(TARGET_ADDITIONS * 0.125)));
  const stillTarget = remaining - figureTarget;

  const pickedByKind = { motion: [], still: [], figure: [] };
  const pickedCountBySource = new Map();
  const MAX_PER_SOURCE = 2;
  const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const aiUsedByKind = { motion: 0, still: 0, figure: 0 };
  const MAX_AI_BY_KIND = { motion: 14, still: 26, figure: 2 };
  console.log(
    `3. Candidate pools ready (${motionPool.length} motion, ${stillPool.length} still, ${figurePool.length} figure); running AI Vision matching...`
  );

  async function tryPickCandidate(raw) {
    if (!isCleanCandidate(raw)) return null;
    const sourceKey = String(raw.sourceLabel || raw.source || 'archive').split(' · ')[0];
    if ((pickedCountBySource.get(sourceKey) || 0) >= MAX_PER_SOURCE) return null;

    const urlKey = canonicalUrlKey(raw.imageUrl);
    const titleKey = normalizedTitleKey(raw.title);
    if (seenUrls.has(urlKey) || (titleKey && seenTitles.has(titleKey))) return null;

    const metrics = deterministicScore(`${raw.title}:${raw.imageUrl}`, raw.kind);
    if (metrics.score < MIN_SCORE) return null;

    const probe = await inspectRemoteImage(raw.imageUrl, raw.kind);
    if (!probe.ok) return null;
    if (probe.contentHash && seenHashes.has(probe.contentHash)) return null;

    let feelingScore = computeOEngineMatch(raw, refProfile, probe);
    const kindKey = raw.kind === 'motion' || raw.kind === 'figure' ? raw.kind : 'still';
    const aiAvailable = Boolean(geminiKey) && !geminiQuotaExhausted;

    // Never allow unvetted candidates to bypass Gemini AI Vision when API key is healthy
    if (aiAvailable && aiUsedByKind[kindKey] >= MAX_AI_BY_KIND[kindKey]) {
      return null;
    }

    const minBaseline = aiAvailable ? 44 : MIN_FEELING_MATCH;
    if (feelingScore < minBaseline) return null;

    let finalTitle = raw.title;
    let finalTags = raw.tags;

    if (aiAvailable) {
      aiUsedByKind[kindKey] += 1;
      const verdict = await evaluateCandidateWithGemini(raw, refProfile, geminiKey);
      if (verdict) {
        if (!verdict.accept || verdict.similarityScore < 80) {
          return null;
        }
        feelingScore = verdict.similarityScore;
        if (verdict.title) finalTitle = verdict.title;
        if (verdict.tags?.length) finalTags = verdict.tags;
      } else if (!geminiQuotaExhausted) {
        // Transient single-frame fetch failure when AI is healthy: reject rather than bypass
        return null;
      } else if (feelingScore < MIN_FEELING_MATCH) {
        return null;
      }
    } else if (feelingScore < MIN_FEELING_MATCH) {
      return null;
    }

    if ((pickedCountBySource.get(sourceKey) || 0) >= MAX_PER_SOURCE) return null;
    if (seenUrls.has(urlKey) || (titleKey && seenTitles.has(titleKey))) return null;
    pickedCountBySource.set(sourceKey, (pickedCountBySource.get(sourceKey) || 0) + 1);
    seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    if (probe.contentHash) seenHashes.add(probe.contentHash);

    const w = probe.width || raw.width;
    const h = probe.height || raw.height;
    const aspectRatio =
      w && h
        ? w / h >= 1.55
          ? '16/9'
          : w / h >= 1.15
          ? '4/3'
          : w / h >= 0.85
          ? '1/1'
          : '3/4'
        : raw.aspectRatio || '4/3';

    return {
      id: `auto-${raw.source}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      indexNumber: nextIdx++,
      title: finalTitle,
      creator: raw.creator,
      kind: raw.kind,
      source: raw.source,
      sourceLabel: raw.sourceLabel,
      sourceUrl: raw.sourceUrl,
      creditUrl: raw.creditUrl || raw.sourceUrl,
      imageUrl: raw.imageUrl,
      contentHash: probe.contentHash,
      aspectRatio,
      width: w,
      height: h,
      palette: ['#09090B', '#27272A', '#71717A', '#D4D4D8', '#FAFAFA'],
      metrics: { ...metrics, score: Math.max(metrics.score, feelingScore) },
      tags: finalTags,
      curatedAt: new Date().toISOString(),
      saved: false,
    };
  }

  async function fillCategory(pool, targetArr, quota, maxTry = 42) {
    if (quota <= 0) return;
    const cappedPool = pool.slice(0, maxTry);
    const chunkSize = 6;
    for (let i = 0; i < cappedPool.length && targetArr.length < quota; i += chunkSize) {
      const batch = cappedPool.slice(i, i + chunkSize);
      const res = await Promise.all(batch.map((raw) => tryPickCandidate(raw)));
      for (const item of res) {
        if (item && targetArr.length < quota) targetArr.push(item);
      }
    }
  }

  await Promise.all([
    fillCategory(motionPool, pickedByKind.motion, motionTarget, 36),
    fillCategory(stillPool, pickedByKind.still, stillTarget, 54),
    fillCategory(figurePool, pickedByKind.figure, figureTarget, 10),
  ]);

  const additions = [];
  const maxRound = Math.max(
    pickedByKind.motion.length,
    pickedByKind.still.length,
    pickedByKind.figure.length
  );
  for (let i = 0; i < maxRound; i += 1) {
    if (pickedByKind.motion[i]) additions.push(pickedByKind.motion[i]);
    if (pickedByKind.still[i]) additions.push(pickedByKind.still[i]);
    if (pickedByKind.figure[i]) additions.push(pickedByKind.figure[i]);
  }

  // Backfill from curated stills + motion while strictly honoring AI gatekeeper when active
  if (additions.length < TARGET_ADDITIONS) {
    const backfillPool = [...stillPool.slice(0, 20), ...motionPool.slice(0, 12)];
    for (let i = 0; i < backfillPool.length && additions.length < TARGET_ADDITIONS; i += 6) {
      const batch = backfillPool.slice(i, i + 6);
      const res = await Promise.all(batch.map((raw) => tryPickCandidate(raw)));
      for (const item of res) {
        if (item && additions.length < TARGET_ADDITIONS) additions.push(item);
      }
    }
  }

  const merged = [...additions, ...existing];
  if (gistId && gistToken) {
    await writeArchiveToGist(gistId, gistFilename, gistToken, merged);
    console.log(
      `O Engine saved ${additions.length} plate(s) (${pickedByKind.motion.length} motion, ${pickedByKind.still.length} still, ${pickedByKind.figure.length} figure | total ${merged.length}) to Gist ${gistId} (${gistFilename})`
    );
  } else {
    if (gistId && !gistToken) {
      console.warn(
        `GIST_ID (${gistId}) is configured, but GIST_TOKEN secret is missing. Falling back to ${ARCHIVE_PATH}.`
      );
    }
    await fs.mkdir(path.dirname(ARCHIVE_PATH), { recursive: true });
    await fs.writeFile(ARCHIVE_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
    console.log(
      `O Engine saved ${additions.length} plate(s) (total ${merged.length}, min feeling ${MIN_FEELING_MATCH}%) to ${ARCHIVE_PATH}`
    );
  }

  const syncBatch = [...additions, ...existing.slice(0, 24)];
  await syncPlatesToFirestore(syncBatch);

  try {
    await curateMatchboxes({ gistId, gistToken, matchboxFilename, geminiKey });
  } catch (err) {
    console.warn('Matchbox curation skipped due to error:', err instanceof Error ? err.message : err);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
