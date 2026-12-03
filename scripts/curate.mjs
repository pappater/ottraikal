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
const FIREBASE_CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');
const MIN_SCORE = 72;
const MIN_FEELING_MATCH = 70;
const TARGET_ADDITIONS = 8;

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

const REJECTED_PATTERNS =
  /\b(discord|meme|catgun|swank events|flyer|emoji|emoticon|avatar|pfp|wallpaper pack|logo_thick|archillect_tv|favicon|clipart|shutterstock|gettyimages|istockphoto|dreamstime|123rf|alamy|depositphotos|giveaway|promo|sale|discount|voucher|coupon|placeholder|birthday|wedding|selfie|menu|invoice)\b/i;

function isDisallowedSource(item = {}) {
  if (
    item.source === 'wikimedia' ||
    item.source === 'nasa' ||
    item.source === 'internetarchive'
  ) {
    return true;
  }
  if (/wikimedia|nasa|internet archive/i.test(item.sourceLabel || '')) return true;
  return [item.imageUrl, item.sourceUrl, item.creditUrl].some((u) =>
    /wikimedia\.org|images\.nasa\.gov|archive\.org/i.test(u || '')
  );
}

function isCleanCandidate(item = {}) {
  if (!item.imageUrl || !/^https?:\/\//i.test(item.imageUrl)) return false;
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
    const cleanPath = u.pathname
      .replace(/_(250|400|500|540|640|1280)\.(jpe?g|png|gif|webp)$/i, '.$2')
      .replace(/_(m|n|z|c|b|o)\.(jpe?g|png|gif)$/i, '.$2')
      .replace(/\/\d+px-/, '/');
    return `${u.hostname.toLowerCase()}${cleanPath}`.toLowerCase();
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

async function inspectRemoteImage(imageUrl) {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return { ok: false };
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
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return { ok: false };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 4000) return { ok: false };

    const dims = parseImageDimensions(buf);
    if (dims) {
      if (dims.width < 260 || dims.height < 260) return { ok: false };
      const ratio = dims.width / dims.height;
      if (ratio > 2.6 || ratio < 0.38) return { ok: false };
      return { ok: true, width: dims.width, height: dims.height };
    }
    return { ok: true };
  } catch {
    return { ok: false };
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

function computeReferenceFeelingMatch(raw, refTerms, dims) {
  // Items sourced directly from the two aesthetic anchors inherently define the reference vibe
  if (raw.isReferenceAnchor) {
    return 88;
  }

  const haystack = `${raw.title || ''} ${raw.creator || ''} ${(raw.tags || []).join(' ')}`.toLowerCase();
  const termHits = refTerms.filter((t) => haystack.includes(t)).length;

  let score = 58;
  if (raw.source === 'met' || raw.source === 'cleveland' || raw.source === 'artic') {
    score += 12;
  } else if (raw.source === 'flickr') {
    score += 6;
  }

  if (raw.kind === 'motion' || raw.kind === 'figure') {
    score += 8;
  }

  if (termHits >= 2) score += 16;
  else if (termHits === 1) score += 9;
  else score -= 6;

  // Aspect ratio harmony (Archillect & Tumblr editorial plates lean portrait, square, or classic 4:3)
  const w = dims?.width || raw.width;
  const h = dims?.height || raw.height;
  if (w && h) {
    const ratio = w / h;
    if (ratio >= 0.62 && ratio <= 1.45) score += 6;
  }

  return Math.max(0, Math.min(99, score));
}

async function fetchArchillectPost(postId) {
  const pageUrl = `https://archillect.com/${postId}`;
  const res = await fetch(pageUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) return null;
  const html = await res.text();

  const imgMatch =
    html.match(/<img[^>]+id=["']ii["'][^>]+src=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const imageUrl = imgMatch?.[1]?.trim();
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return null;

  const sourcesSection = html.match(/<div[^>]+id=["']sources["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  const sourceHrefMatches = [...sourcesSection.matchAll(/<a[^>]+href=["']([^"']+)["']/gi)]
    .map((m) => m[1])
    .filter((href) => href && !/google\.com\/searchbyimage/i.test(href));

  const primaryCreditUrl = sourceHrefMatches[0] || pageUrl;
  let creator = 'Visual Archive';
  try {
    const host = new URL(primaryCreditUrl).hostname.replace(/^www\./, '');
    if (host && !host.includes('archillect.com')) {
      creator = host.replace(/\.tumblr\.com$/i, '');
    }
  } catch {
    // Keep default creator
  }

  const isGif = /\.gif(\?|$)/i.test(imageUrl);
  const tagSet = VISUAL_TAGS[Number(postId) % VISUAL_TAGS.length];

  return {
    title: `Archival Plate #${postId}`,
    creator: creator.slice(0, 80),
    kind: isGif ? 'motion' : 'still',
    source: 'curated',
    sourceLabel: 'Visual Archive',
    sourceUrl: pageUrl,
    creditUrl: primaryCreditUrl,
    imageUrl,
    aspectRatio: isGif ? '4/3' : '3/4',
    tags: isGif ? ['motion', ...tagSet] : tagSet,
    isReferenceAnchor: true,
  };
}

async function fetchArchillectAnchors() {
  const [archiveRes, tvRes] = await Promise.all([
    fetch('https://archillect.com/archive', { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null),
    fetch('https://archillect.com/tv', { headers: { 'User-Agent': 'Mozilla/5.0' } }).catch(() => null),
  ]);

  const anchorItems = [];

  if (archiveRes?.ok) {
    const html = await archiveRes.text();
    const ids = Array.from(
      new Set([...html.matchAll(/href=["']\/(\d{4,})["']/gi)].map((m) => m[1]))
    );
    const latestNum = Number(ids[0]) || 410000;
    const randomHistorical = Array.from({ length: 4 }, () =>
      String(Math.max(10000, Math.floor(Math.random() * latestNum)))
    );
    const chosenIds = shuffleArray([...ids.slice(0, 14), ...randomHistorical]).slice(0, 8);
    const posts = await Promise.all(chosenIds.map((id) => fetchArchillectPost(id).catch(() => null)));
    anchorItems.push(...posts.filter(Boolean));
  }

  if (tvRes?.ok) {
    const tvHtml = await tvRes.text();
    const gifUrls = Array.from(
      new Set(
        [...tvHtml.matchAll(/https?:\/\/[^"'\s<>]+\.gif(?:\?[^"'\s<>]*)?/gi)].map((m) => m[0])
      )
    ).filter((u) => !REJECTED_PATTERNS.test(u));

    for (const gifUrl of gifUrls.slice(0, 5)) {
      anchorItems.push({
        title: `Kinetic Visual Loop ${gifUrl.slice(-8, -4).toUpperCase() || 'TV'}`,
        creator: 'Curated Motion Archive',
        kind: 'motion',
        source: 'curated',
        sourceLabel: 'Visual Archive',
        sourceUrl: 'https://archillect.com/tv',
        creditUrl: 'https://archillect.com/tv',
        imageUrl: gifUrl,
        aspectRatio: '4/3',
        tags: ['motion', 'kinetic', 'minimalism'],
        isReferenceAnchor: true,
      });
    }
  }

  return anchorItems;
}

async function fetchTumblrAnchorsAndProfile() {
  const randomOffset = Math.floor(Math.random() * 2400);
  const endpoints = [
    'https://pappater.tumblr.com/api/read/json?start=0&num=20',
    `https://pappater.tumblr.com/api/read/json?start=${randomOffset}&num=24`,
  ];

  const extractedTerms = new Set(CORE_FEELING_TERMS);
  const extractedTopics = new Set();
  const anchorItems = [];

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
            .filter((t) => t && !/archillect|xkiopechirom/i.test(t));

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

          const imgUrl = post['photo-url-1280'] || post['photo-url-500'];
          if (!imgUrl) continue;
          const isGif = /\.gif(\?|$)/i.test(imgUrl);
          const w = Number(post.width || 0);
          const h = Number(post.height || 0);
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

          anchorItems.push({
            title: (caption || `Editorial Plate #${String(post.id || '').slice(-4)}`).slice(0, 72),
            creator: String(post['reblogged-from-name'] || 'pappater.tumblr.com').slice(0, 80),
            kind: isGif ? 'motion' : 'still',
            source: 'tumblr',
            sourceLabel: 'Tumblr Visual Feed',
            sourceUrl: post['url-with-slug'] || post.url || 'https://pappater.tumblr.com/',
            creditUrl: post['url-with-slug'] || post.url || 'https://pappater.tumblr.com/',
            imageUrl: imgUrl,
            aspectRatio,
            width: w || undefined,
            height: h || undefined,
            tags: postTags.slice(0, 3).length > 0 ? postTags.slice(0, 3) : [isGif ? 'motion' : 'editorial', 'surreal'],
            isReferenceAnchor: true,
          });
        }
      } catch {
        // Ignore single batch failure
      }
    })
  );

  return {
    refTerms: Array.from(extractedTerms),
    refTopics: Array.from(extractedTopics).slice(0, 8),
    anchorItems,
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
  )}&fields=id,title,artist_title,image_id,classification_title&limit=6`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data || [])
    .filter((d) => d.image_id && d.title)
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
      aspectRatio: '3/4',
      tags: [d.classification_title || 'Fine Art', query].filter(Boolean),
    }));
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

async function main() {
  let existing = [];
  try {
    const raw = await fs.readFile(ARCHIVE_PATH, 'utf8');
    existing = JSON.parse(raw);
    if (!Array.isArray(existing)) existing = [];
  } catch {
    existing = [];
  }

  // Strip any disallowed or noisy items from previous runs
  existing = existing.filter((item) => isCleanCandidate(item));

  const seenUrls = new Set(existing.map((i) => canonicalUrlKey(i.imageUrl)).filter(Boolean));
  const seenTitles = new Set(existing.map((i) => normalizedTitleKey(i.title)).filter(Boolean));
  let nextIdx =
    existing.reduce((max, item) => Math.max(max, item.indexNumber || 0), 16) + 1;

  console.log('1. Sampling Archillect & pappater.tumblr.com aesthetic references...');
  const [archillectAnchors, tumblrData] = await Promise.all([
    fetchArchillectAnchors().catch(() => []),
    fetchTumblrAnchorsAndProfile().catch(() => ({
      refTerms: CORE_FEELING_TERMS,
      refTopics: [],
      anchorItems: [],
    })),
  ]);

  const queryTopics = shuffleArray([...BASE_TOPICS, ...tumblrData.refTopics]).slice(0, 3);
  console.log(`2. Pulling open-access candidates for reference topics: ${queryTopics.join(', ')}`);

  const externalBatches = await Promise.all(
    queryTopics.map(async (topic) => {
      const [flickr, openverseFlickr, openverseGif, openverse, met, cleveland, artic] =
        await Promise.all([
          fetchFlickr(topic).catch(() => []),
          fetchOpenverse(topic, '', 'flickr').catch(() => []),
          fetchOpenverse(topic, 'gif').catch(() => []),
          fetchOpenverse(topic).catch(() => []),
          fetchMet(topic).catch(() => []),
          fetchCleveland(topic).catch(() => []),
          fetchArtic(topic).catch(() => []),
        ]);
      return [...openverseGif, ...flickr, ...openverseFlickr, ...met, ...cleveland, ...artic, ...openverse];
    })
  );

  // Interleave reference anchors + verified external candidates so stream blends both seamlessly
  const buckets = [
    shuffleArray(archillectAnchors),
    shuffleArray(tumblrData.anchorItems),
    shuffleArray(externalBatches.flat()),
  ];

  const candidates = [];
  const maxLen = Math.max(...buckets.map((b) => b.length), 0);
  for (let i = 0; i < maxLen; i += 1) {
    for (const bucket of buckets) {
      if (bucket[i]) candidates.push(bucket[i]);
    }
  }

  const additions = [];
  for (const raw of candidates) {
    if (additions.length >= TARGET_ADDITIONS) break;
    if (!isCleanCandidate(raw)) continue;

    const urlKey = canonicalUrlKey(raw.imageUrl);
    const titleKey = normalizedTitleKey(raw.title);
    if (seenUrls.has(urlKey) || (titleKey && seenTitles.has(titleKey))) continue;

    const metrics = deterministicScore(`${raw.title}:${raw.imageUrl}`, raw.kind);
    if (metrics.score < MIN_SCORE) continue;

    // Verify media URL actually resolves cleanly to a valid image with sufficient resolution
    const probe = await inspectRemoteImage(raw.imageUrl);
    if (!probe.ok) continue;

    // Compare external candidates against the Archillect + pappater.tumblr.com reference feeling
    const feelingScore = computeReferenceFeelingMatch(raw, tumblrData.refTerms, probe);
    if (feelingScore < MIN_FEELING_MATCH) continue;

    seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);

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

    additions.push({
      id: `auto-${raw.source}-${Date.now()}-${additions.length}`,
      indexNumber: nextIdx++,
      title: raw.title,
      creator: raw.creator,
      kind: raw.kind,
      source: raw.source,
      sourceLabel: raw.sourceLabel,
      sourceUrl: raw.sourceUrl,
      creditUrl: raw.creditUrl || raw.sourceUrl,
      imageUrl: raw.imageUrl,
      aspectRatio,
      width: w,
      height: h,
      palette: ['#09090B', '#27272A', '#71717A', '#D4D4D8', '#FAFAFA'],
      metrics,
      tags: raw.tags,
      curatedAt: new Date().toISOString(),
      saved: false,
    });
  }

  // Grow curated-archive.json monotonically over time instead of discarding earlier plates
  const merged = [...additions, ...existing];
  await fs.mkdir(path.dirname(ARCHIVE_PATH), { recursive: true });
  await fs.writeFile(ARCHIVE_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  console.log(
    `Saved ${additions.length} feeling-matched new plates (total ${merged.length}, min feeling ${MIN_FEELING_MATCH}%) to ${ARCHIVE_PATH}`
  );

  const syncBatch = [...additions, ...existing.slice(0, 24)];
  await syncPlatesToFirestore(syncBatch);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
