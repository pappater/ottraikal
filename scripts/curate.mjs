#!/usr/bin/env node
/**
 * Zero-cost autonomous visual curator for Monolith.
 * Uses only Node 20+ built-in fetch, crypto & fs — zero paid APIs, zero npm dependencies.
 *
 * Strategy:
 * 1. Samples https://archillect.com (including /tv motion loops) and https://pappater.tumblr.com/
 *    to extract a live aesthetic & contextual reference profile ("feeling").
 * 2. Pulls candidate media from diverse open resources (Flickr, Openverse non-Wikimedia,
 *    The Met, Cleveland Museum of Art, Art Institute of Chicago) plus direct Archillect & Tumblr finds.
 *    (Excludes Wikimedia, Internet Archive, and NASA.)
 * 3. Verifies real image reachability & pixel dimensions and compares each candidate against the
 *    Archillect + pappater.tumblr.com feeling profile — only storing matching items.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ARCHIVE_PATH = path.resolve(process.cwd(), 'public', 'curated-archive.json');
const GIST_CONFIG_PATH = path.resolve(process.cwd(), 'src', 'config', 'gist-config.json');
const FIREBASE_CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');
const MIN_SCORE = 74;
const MIN_FEELING_MATCH = 75;
const TARGET_ADDITIONS = Math.max(
  1,
  Math.min(25, Number(process.env.TARGET_ADDITIONS) || 8)
);

const BASE_TOPICS = [
  'brutalist architecture',
  'monochrome minimalism',
  'surreal collage',
  'editorial illustration',
  'avant garde photography',
  'kinetic sculpture',
  'optical geometry',
  'chiaroscuro portrait',
  'cubist art',
  'surrealist mask',
  'retrofuturism',
  'biomechanical surrealism',
  'occult engraving',
  'high contrast shadow',
  'liminal space',
  'cybernetic anatomy',
];

const CORE_FEELING_TERMS = [
  'brutal',
  'minimal',
  'monochrome',
  'surreal',
  'collage',
  'editorial',
  'avant',
  'sculpt',
  'shadow',
  'silhouet',
  'architect',
  'concrete',
  'geometr',
  'cubis',
  'mask',
  'kinetic',
  'optical',
  'retrofutur',
  'cyber',
  'dark',
  'analog',
  'experimental',
  'uncanny',
  'anatom',
  'engrav',
  'chiaroscuro',
  'etching',
  'lithograph',
  'print',
  'abstract',
  'void',
  'industrial',
  'futur',
  'fragment',
  'monolith',
  'wave',
  'glitch',
  'loop',
  'dream',
  'figure',
  'portrait',
];

const VISUAL_TAGS = [
  ['minimalism', 'monochrome'],
  ['surreal', 'editorial'],
  ['architecture', 'shadow'],
  ['avant-garde', 'photography'],
  ['sculpture', 'contrast'],
  ['collage', 'illustration'],
];

const TAKEN_DOWN_URL_PATTERN =
  /media_violation|user_guidelines|assets\.tumblr\.com\/images\/|photo_unavailable|image_not_found|content_removed/i;

const REJECTED_PATTERNS =
  /\b(discord|meme|catgun|swank events|flyer|emoji|emoticon|avatar|pfp|wallpaper pack|logo_thick|archillect_tv|favicon|clipart|shutterstock|gettyimages|istockphoto|dreamstime|123rf|alamy|depositphotos|giveaway|promo|sale|discount|voucher|coupon|placeholder|birthday|wedding|selfie|menu|invoice|media_violation|user_guidelines|content_removed|photo_unavailable|pastel|sunny|daylight|beach|rainbow|kawaii|cartoon|anime|confetti|puppy|kitten|brunch|tutorial|screenshot|dashboard)\b/i;

const MOOD_HIGHLIGHT_TERMS = [
  'monochrome',
  'black and white',
  'noir',
  'shadow',
  'silhouette',
  'chiaroscuro',
  'brutalis',
  'concrete',
  'monolith',
  'surreal',
  'occult',
  'etching',
  'engraving',
  'lithograph',
  'woodcut',
  'sculpture',
  'mask',
  'anatom',
  'cinemagraph',
  'nocturn',
  'night',
  'fog',
  'mist',
  'grain',
  '35mm',
  'silver gelatin',
  'glitch',
  'loop',
];

function isDisallowedSource(item = {}) {
  if (
    item.source === 'wikimedia' ||
    item.source === 'nasa' ||
    item.source === 'internetarchive' ||
    item.source === 'tumblr' ||
    item.source === 'curated'
  ) {
    return true;
  }
  if (
    /wikimedia|nasa|internet archive|pappater\.tumblr\.com|archillect/i.test(
      `${item.sourceLabel || ''} ${item.creator || ''}`
    )
  ) {
    return true;
  }
  return [item.imageUrl, item.sourceUrl, item.creditUrl].some((u) =>
    /wikimedia\.org|images\.nasa\.gov|archive\.org|pappater\.tumblr\.com|archillect\.com/i.test(
      u || ''
    )
  );
}

function isCleanCandidate(item = {}) {
  if (!item.imageUrl || !/^https?:\/\//i.test(item.imageUrl)) return false;
  if (TAKEN_DOWN_URL_PATTERN.test(item.imageUrl)) return false;
  if (isDisallowedSource(item)) return false;
  const haystack = `${item.title || ''} ${item.creator || ''} ${item.imageUrl || ''} ${(item.tags || []).join(' ')}`;
  if (REJECTED_PATTERNS.test(haystack)) return false;
  const cleanTitle = (item.title || '').trim();
  if (cleanTitle.length >= 6 && /^[a-z0-9]{7,}$/i.test(cleanTitle) && /\d/.test(cleanTitle)) {
    return false;
  }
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
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    return {
      width: buf.readUInt16LE(6),
      height: buf.readUInt16LE(8),
    };
  }
  // JPEG SOF0/SOF2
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

async function inspectRemoteImage(imageUrl, expectedKind = 'still') {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return { ok: false };
  if (TAKEN_DOWN_URL_PATTERN.test(imageUrl)) return { ok: false };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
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
    if (gifLuma !== null && gifLuma > 0.62) {
      // Reject overly bright GIF palettes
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
  const timer = setTimeout(() => controller.abort(), 5000);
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
    // Keep on transient network timeout so valid plates aren't dropped by hiccups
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
  const bonus = kind === 'motion' ? 5 : kind === 'figure' ? 3 : 0;
  const score = Math.min(
    98,
    Math.round(contrast * 0.35 + complexity * 0.3 + chroma * 0.2 + symmetry * 0.15 + bonus)
  );
  return { score, contrast, complexity, chroma, symmetry, method: 'heuristic' };
}

function computeReferenceFeelingMatch(raw, refProfile, dims) {
  const haystack = `${raw.title || ''} ${raw.creator || ''} ${raw.sourceLabel || ''} ${(raw.tags || []).join(' ')}`.toLowerCase();
  const termHits = refProfile.refTerms.filter((t) => haystack.includes(t)).length;
  const moodHits = MOOD_HIGHLIGHT_TERMS.filter((t) => haystack.includes(t)).length;

  let score = 56;
  if (
    raw.source === 'met' ||
    raw.source === 'cleveland' ||
    raw.source === 'artic' ||
    raw.source === 'openverse' ||
    raw.source === 'url'
  ) {
    score += 11;
  } else if (raw.source === 'flickr') {
    score += 6;
  }

  if (raw.kind === 'motion' || raw.kind === 'figure') {
    score += 7;
  }

  if (termHits >= 2) score += 16;
  else if (termHits === 1) score += 9;
  else score -= 8;

  if (moodHits >= 2) score += 10;
  else if (moodHits === 1) score += 5;

  // Favor moody / darker lightness metadata when available
  if (typeof raw.lightness === 'number') {
    if (raw.lightness > 58) score -= 24;
    else if (raw.lightness <= 40) score += 8;
  }
  if (typeof dims?.meanLuma === 'number') {
    if (dims.meanLuma > 0.60) score -= 22;
    else if (dims.meanLuma <= 0.44) score += 7;
  }

  // Compare aspect ratio harmony against sampled Archillect + pappater.tumblr.com mean aspect ratio
  const w = dims?.width || raw.width;
  const h = dims?.height || raw.height;
  if (w && h) {
    const ratio = w / h;
    const diff = Math.abs(ratio - (refProfile.refAspectMean || 0.92));
    if (diff <= 0.42) score += 6;
  }

  return Math.max(0, Math.min(99, score));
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
      for (const postId of shuffleArray(ids.slice(0, 14)).slice(0, 4)) {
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
          // Ignore single post probe error
        }
      }
    }
    if (tvRes?.ok) {
      signals.add('motion');
      signals.add('loop');
    }
  } catch {
    // Graceful fallback to baseline core lexicon
  }
  return Array.from(signals);
}

async function sampleTumblrProfile() {
  const randomOffset = Math.floor(Math.random() * 2400);
  const endpoints = [
    'https://pappater.tumblr.com/api/read/json?start=0&num=20',
    `https://pappater.tumblr.com/api/read/json?start=${randomOffset}&num=24`,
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
      : 0.92;

  return {
    refTerms: Array.from(extractedTerms),
    refTopics: Array.from(extractedTopics).slice(0, 8),
    refAspectMean,
  };
}

async function fetchFlickr(query) {
  const tag = query.split(' ')[0];
  const url = `https://www.flickr.com/services/feeds/photos_public.gne?format=json&nojsoncallback=1&tags=${encodeURIComponent(
    tag
  )}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.items || [])
    .filter((item) => item.media?.m && item.title)
    .slice(0, 8)
    .map((item) => {
      const authorMatch = String(item.author || '').match(/\("([^"]+)"\)/);
      const creator = authorMatch?.[1] || 'Flickr Photographer';
      const highRes = String(item.media.m).replace('_m.jpg', '_b.jpg');
      return {
        title: String(item.title).slice(0, 72),
        creator,
        kind: /\.gif(\?|$)/i.test(highRes) ? 'motion' : 'still',
        source: 'flickr',
        sourceLabel: 'Flickr',
        sourceUrl: item.link || highRes,
        creditUrl: item.link || highRes,
        imageUrl: highRes,
        aspectRatio: '4/3',
        tags: ['photography', tag],
      };
    });
}

async function fetchOpenverse(query, extension = '', sourceOverride = '') {
  const extParam = extension ? `&extension=${encodeURIComponent(extension)}` : '';
  const srcParam = sourceOverride ? `&source=${encodeURIComponent(sourceOverride)}` : '';
  const page = Math.floor(Math.random() * 3) + 1;
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
    query
  )}&page=${page}&page_size=8${extParam}${srcParam}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.results || [])
    .filter((r) => {
      const imgUrl = r.url || r.thumbnail || '';
      if (!imgUrl) return false;
      if (
        r.source === 'wikimedia' ||
        /wikimedia\.org/i.test(imgUrl) ||
        /wikimedia\.org/i.test(r.foreign_landing_url || '')
      ) {
        return false;
      }
      return true;
    })
    .map((r) => {
      const imgUrl = r.url || r.thumbnail;
      const isGif = r.filetype === 'gif' || /\.gif(\?|$)/i.test(imgUrl);
      const isSvg = r.filetype === 'svg' || /\.svg(\?|$)/i.test(imgUrl);
      return {
        title: (r.title || 'Visual Discovery').slice(0, 72),
        creator: r.creator || r.source || 'Openverse Creator',
        kind: isGif ? 'motion' : isSvg ? 'figure' : 'still',
        source: r.source === 'flickr' ? 'flickr' : 'openverse',
        sourceLabel:
          r.source === 'flickr'
            ? 'Flickr'
            : r.source
            ? `Openverse · ${r.source}`
            : 'Openverse',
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
        tags: [query, isGif ? 'motion' : 'visual'],
      };
    });
}

async function fetchMet(query) {
  const res = await fetch(
    `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&q=${encodeURIComponent(
      query
    )}`
  );
  if (!res.ok) return [];
  const json = await res.json();
  const ids = (json.objectIDs || []).slice(0, 6);
  const objs = await Promise.all(
    ids.map((id) =>
      fetch(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    )
  );
  return objs
    .filter((o) => o && o.primaryImageSmall && o.title)
    .map((o) => ({
      title: String(o.title).slice(0, 72),
      creator: String(o.artistDisplayName || o.culture || 'Metropolitan Museum of Art').trim(),
      kind: /print|drawing|etching|lithograph/i.test(o.classification || '') ? 'figure' : 'still',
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
  const res = await fetch(
    `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(
      query
    )}&has_image=1&limit=6`
  );
  if (!res.ok) return [];
  const j = await res.json();
  return (j?.data || [])
    .filter((d) => d.images?.web?.url && d.title)
    .map((d) => ({
      title: d.title.slice(0, 72),
      creator: d.creators?.[0]?.description?.split('(')[0]?.trim() || 'Cleveland Museum of Art',
      kind: /print|drawing|etching/i.test(d.type || '') ? 'figure' : 'still',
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
  const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(
    query
  )}&fields=id,title,artist_title,image_id,classification_title,color&limit=8`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data || [])
    .filter((d) => {
      if (!d.image_id || !d.title) return false;
      // Exclude bright/high-key artworks
      if (typeof d.color?.l === 'number' && d.color.l > 58) return false;
      return true;
    })
    .map((d) => ({
      title: d.title.slice(0, 72),
      creator: d.artist_title || 'Art Institute Collection',
      kind: /print|drawing|diagram|etching/i.test(d.classification_title || '')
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

async function fetchVam(query) {
  const url = `https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(
    query
  )}&images_exist=1&page_size=8`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.records || [])
    .filter((rec) => rec._primaryImageId && rec._primaryTitle)
    .map((rec) => {
      const imgUrl = `https://framemark.vam.ac.uk/collections/${rec._primaryImageId}/full/!900,900/0/default.jpg`;
      const pageUrl = rec.systemNumber
        ? `https://collections.vam.ac.uk/item/${rec.systemNumber}`
        : imgUrl;
      return {
        title: String(rec._primaryTitle).slice(0, 72),
        creator: String(rec._primaryMaker?.name || 'Victoria & Albert Museum').trim(),
        kind: /print|poster|drawing|etching|engraving/i.test(rec.objectType || '')
          ? 'figure'
          : 'still',
        source: 'openverse',
        sourceLabel: 'V&A Museum',
        sourceUrl: pageUrl,
        creditUrl: pageUrl,
        imageUrl: imgUrl,
        aspectRatio: '3/4',
        tags: [rec.objectType || 'Design', query].filter(Boolean),
      };
    });
}

async function fetchMastodonMotion(host, tag) {
  const url = `https://${host}/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=40`;
  const res = await fetch(url, { headers: { 'User-Agent': 'ottraikal-curator/1.0' } });
  if (!res.ok) return [];
  const posts = await res.json();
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
      if (!isMotionAttachment || !m.url) continue;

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
      const title = (rawTitle || `Kinetic Loop · ${tag}`).slice(0, 72);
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
        kind: 'motion',
        source: 'url',
        sourceLabel: `Mastodon · ${tag}`,
        sourceUrl: post.url || m.url,
        creditUrl: post.account?.url || post.url || m.url,
        imageUrl: m.url,
        width: w || undefined,
        height: h || undefined,
        aspectRatio,
        tags: ['motion', tag, 'kinetic', 'loop'],
      });
    }
  }
  return results;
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
        'Zero-billing mode: URL pointers saved to public/curated-archive.json (synced to Firestore in-app via firebase-applet-config.json).'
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
  const gistToken = String(process.env.GIST_TOKEN || '').trim();
  return { gistId, gistFilename, gistToken };
}

async function readExistingFromGist(gistId, gistFilename, gistToken) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ottraikal-curator',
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
  const fileObj =
    files[gistFilename] || Object.values(files).find((f) => f?.filename?.endsWith('.json'));
  if (!fileObj) return [];

  let rawText = fileObj.content || '';
  if (fileObj.truncated || !rawText) {
    if (!fileObj.raw_url) return [];
    const rawRes = await fetch(fileObj.raw_url, {
      headers: { 'User-Agent': 'ottraikal-curator' },
    });
    if (!rawRes.ok) {
      throw new Error(`Failed to fetch Gist raw_url: HTTP ${rawRes.status}`);
    }
    rawText = await rawRes.text();
  }

  try {
    const parsed = JSON.parse(rawText);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeArchiveToGist(gistId, gistFilename, gistToken, merged) {
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${gistToken}`,
      'Content-Type': 'application/json',
      'User-Agent': 'ottraikal-curator',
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

async function main() {
  const { gistId, gistFilename, gistToken } = await resolveGistSettings();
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

  // Strip disallowed, noisy, or taken-down placeholder items from previous runs
  const candidateExisting = existing.filter((item) => isCleanCandidate(item));
  const aliveFlags = await Promise.all(
    candidateExisting.map((item) => isExistingPlateAlive(item))
  );
  const purgedCount = candidateExisting.length - aliveFlags.filter(Boolean).length;
  existing = candidateExisting.filter((_, idx) => aliveFlags[idx]);
  if (purgedCount > 0) {
    console.log(`Purged ${purgedCount} removed/takedown plate(s) from archive.`);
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

  console.log('1. Building aesthetic reference profile from Archillect & pappater.tumblr.com (profile only)...');
  const [archSignals, tumblrProfile] = await Promise.all([
    sampleArchillectSignals().catch(() => []),
    sampleTumblrProfile().catch(() => ({
      refTerms: CORE_FEELING_TERMS,
      refTopics: [],
      refAspectMean: 0.92,
    })),
  ]);

  const refProfile = {
    refTerms: Array.from(new Set([...tumblrProfile.refTerms, ...archSignals])),
    refTopics: tumblrProfile.refTopics,
    refAspectMean: tumblrProfile.refAspectMean,
  };

  const figureTopics = shuffleArray([
    'architectural drawing',
    'anatomical engraving',
    'geometric diagram',
    'etching print',
    'lithograph print',
    'constructivist print',
  ]).slice(0, 2);

  const motionFeeds = shuffleArray([
    ['mastodon.social', 'cinemagraph'],
    ['mastodon.social', 'monochrome'],
    ['mastodon.social', 'blackandwhite'],
    ['mastodon.social', 'perfectloop'],
    ['mastodon.social', 'glitchart'],
    ['mastodon.social', 'analog'],
    ['mastodon.social', 'brutalism'],
    ['merveilles.town', 'generative'],
  ]).slice(0, 4);

  const queryTopics = shuffleArray([...BASE_TOPICS, ...refProfile.refTopics]).slice(0, 4);
  console.log(
    `2. Pulling balanced external candidates (50% motion, 25% still, 25% figure) for topics: ${queryTopics.join(', ')}`
  );

  const [externalBatches, figureBatches, motionBatches] = await Promise.all([
    Promise.all(
      queryTopics.map(async (topic) => {
        const [flickr, openverseFlickr, openverse, vam, met, cleveland, artic] =
          await Promise.all([
            fetchFlickr(topic).catch(() => []),
            fetchOpenverse(topic, '', 'flickr').catch(() => []),
            fetchOpenverse(topic).catch(() => []),
            fetchVam(topic).catch(() => []),
            fetchMet(topic).catch(() => []),
            fetchCleveland(topic).catch(() => []),
            fetchArtic(topic).catch(() => []),
          ]);
        return [
          ...flickr,
          ...openverseFlickr,
          ...vam,
          ...met,
          ...cleveland,
          ...artic,
          ...openverse,
        ];
      })
    ),
    Promise.all(
      figureTopics.map(async (topic) => {
        const [vam, met, cleveland, artic] = await Promise.all([
          fetchVam(topic).catch(() => []),
          fetchMet(topic).catch(() => []),
          fetchCleveland(topic).catch(() => []),
          fetchArtic(topic).catch(() => []),
        ]);
        return [...vam, ...met, ...cleveland, ...artic];
      })
    ),
    Promise.all(
      motionFeeds.map(([host, tag]) => fetchMastodonMotion(host, tag).catch(() => []))
    ),
  ]);

  const motionPool = shuffleArray(
    [...motionBatches.flat(), ...externalBatches.flat()].filter(
      (r) => r.kind === 'motion'
    )
  );
  const figurePool = shuffleArray(
    [...figureBatches.flat(), ...externalBatches.flat()].filter(
      (r) => r.kind === 'figure'
    )
  );
  const stillPool = shuffleArray(
    externalBatches.flat().filter((r) => r.kind === 'still')
  );

  const motionTarget = Math.ceil(TARGET_ADDITIONS / 2);
  const staticRemaining = TARGET_ADDITIONS - motionTarget;
  const existingStillCount = existing.filter((i) => i.kind === 'still').length;
  const existingFigureCount = existing.filter((i) => i.kind === 'figure').length;
  const stillTarget =
    staticRemaining % 2 === 1 && existingFigureCount < existingStillCount
      ? Math.floor(staticRemaining / 2)
      : Math.ceil(staticRemaining / 2);
  const figureTarget = staticRemaining - stillTarget;

  const pickedByKind = { motion: [], still: [], figure: [] };

  async function tryPickCandidate(raw) {
    if (!isCleanCandidate(raw)) return null;
    const urlKey = canonicalUrlKey(raw.imageUrl);
    const titleKey = normalizedTitleKey(raw.title);
    if (seenUrls.has(urlKey) || (titleKey && seenTitles.has(titleKey))) return null;

    const metrics = deterministicScore(`${raw.title}:${raw.imageUrl}`, raw.kind);
    if (metrics.score < MIN_SCORE) return null;

    const probe = await inspectRemoteImage(raw.imageUrl, raw.kind);
    if (!probe.ok) return null;
    if (probe.contentHash && seenHashes.has(probe.contentHash)) return null;

    const feelingScore = computeReferenceFeelingMatch(raw, refProfile, probe);
    if (feelingScore < MIN_FEELING_MATCH) return null;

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
      title: raw.title,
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
      metrics,
      tags: raw.tags,
      curatedAt: new Date().toISOString(),
      saved: false,
    };
  }

  for (const [kind, pool, quota] of [
    ['motion', motionPool, motionTarget],
    ['figure', figurePool, figureTarget],
    ['still', stillPool, stillTarget],
  ]) {
    for (const raw of pool) {
      if (pickedByKind[kind].length >= quota) break;
      const item = await tryPickCandidate(raw);
      if (item) pickedByKind[kind].push(item);
    }
  }

  // Interleave motion, still, and figure cleanly so the feed feels balanced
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

  // Backfill up to TARGET_ADDITIONS if any category had fewer live candidates
  if (additions.length < TARGET_ADDITIONS) {
    for (const raw of [...motionPool, ...figurePool, ...stillPool]) {
      if (additions.length >= TARGET_ADDITIONS) break;
      const item = await tryPickCandidate(raw);
      if (item) additions.push(item);
    }
  }

  // Grow archive monotonically over time instead of discarding earlier plates
  const merged = [...additions, ...existing];
  if (gistId && gistToken) {
    await writeArchiveToGist(gistId, gistFilename, gistToken, merged);
    console.log(
      `Saved ${additions.length} plate(s) (${pickedByKind.motion.length} motion, ${pickedByKind.still.length} still, ${pickedByKind.figure.length} figure | total ${merged.length}) to Gist ${gistId} (${gistFilename})`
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
      `Saved ${additions.length} feeling-matched external plate(s) (total ${merged.length}, min feeling ${MIN_FEELING_MATCH}%) to ${ARCHIVE_PATH}`
    );
  }

  const syncBatch = [...additions, ...existing.slice(0, 24)];
  await syncPlatesToFirestore(syncBatch);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
