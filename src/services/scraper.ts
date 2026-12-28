import type {
  ArchiveItem,
  MediaKind,
  PublicScrapeSource,
  ScrapeCandidate,
  ScrapeConfig,
} from '../types/archive';
import { analyzeVisualStimulation } from './stimulation';

interface RawScrapedAsset {
  title: string;
  creator: string;
  kind: MediaKind;
  source: PublicScrapeSource;
  sourceLabel: string;
  sourceUrl: string;
  creditUrl?: string;
  imageUrl: string;
  aspectRatio: string;
  tags: string[];
  width?: number;
  height?: number;
}

export function canonicalMediaKey(url?: string): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    const host = u.hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/^(\d+|farm\d+|live)\./, '');
    const path = u.pathname
      .replace(/_(250|400|500|540|640|1280)\.(jpe?g|png|gif|webp)$/i, '.$2')
      .replace(/_(m|n|z|c|b|o)\.(jpe?g|png|gif)$/i, '.$2')
      .replace(/\/full\/[^/]+\/\d+\/default\.jpg$/i, '/full/default.jpg')
      .replace(/\/\d+px-/, '/');
    return `${host}${path}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

export function normalizedTitleKey(title?: string): string {
  return (title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 8500
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

function inferAspectRatio(width?: number, height?: number): string {
  if (!width || !height) return '4/3';
  const ratio = width / height;
  if (ratio >= 1.55) return '16/9';
  if (ratio >= 1.15) return '4/3';
  if (ratio >= 0.85) return '1/1';
  return '3/4';
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

async function scrapeArtInstitute(
  query: string,
  limit: number
): Promise<RawScrapedAsset[]> {
  const endpoint = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(
    query
  )}&fields=id,title,artist_title,date_display,image_id,classification_title,style_title&limit=${Math.min(
    24,
    limit * 3
  )}`;

  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      res = await fetchWithTimeout(
        endpoint,
        {
          headers: {
            Accept: 'application/json',
          },
        },
        7500
      );
      if (res.ok) break;
    } catch {
      res = null;
    }
  }

  // Graceful fallback to Openverse museum collections if Cloudflare/network blocks browser request to api.artic.edu
  if (!res || !res.ok) {
    try {
      const fallbackUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
        query
      )}&source=brooklynmuseum,smithsonian&page_size=${Math.min(20, limit * 2)}`;
      const fallbackRes = await fetchWithTimeout(fallbackUrl);
      if (!fallbackRes.ok) return [];
      const fallbackJson = await fallbackRes.json();
      const rows = (fallbackJson?.results ?? []) as Array<{
        title?: string;
        url?: string;
        thumbnail?: string;
        foreign_landing_url?: string;
        creator?: string;
        creator_url?: string;
        source?: string;
        width?: number;
        height?: number;
      }>;
      return rows
        .filter((r) => Boolean(r.url || r.thumbnail))
        .slice(0, limit)
        .map((r) => ({
          title: (r.title || 'Museum Archive Plate').slice(0, 72),
          creator: r.creator?.trim() || r.source || 'Museum Collection',
          kind: 'still' as const,
          source: 'artic' as const,
          sourceLabel: 'Museum Open Access',
          sourceUrl: r.foreign_landing_url || r.url || '',
          creditUrl: r.creator_url || r.foreign_landing_url || r.url || '',
          imageUrl: r.url || r.thumbnail || '',
          aspectRatio: inferAspectRatio(r.width, r.height),
          width: r.width,
          height: r.height,
          tags: ['museum', query].slice(0, 3),
        }));
    } catch {
      return [];
    }
  }

  const json = await res.json();
  const data = (json?.data ?? []) as Array<{
    id: number;
    title?: string;
    artist_title?: string;
    image_id?: string;
    classification_title?: string;
    style_title?: string;
  }>;

  const results: RawScrapedAsset[] = [];
  for (const item of data) {
    if (!item.image_id || !item.title) continue;
    const isDrawingOrPrint =
      /print|drawing|diagram|etching|engraving|lithograph/i.test(
        item.classification_title || ''
      );

    results.push({
      title: item.title.slice(0, 72),
      creator: item.artist_title || 'Art Institute Collection',
      kind: isDrawingOrPrint ? 'figure' : 'still',
      source: 'artic',
      sourceLabel: 'Art Institute of Chicago',
      sourceUrl: `https://www.artic.edu/artworks/${item.id}`,
      imageUrl: `https://www.artic.edu/iiif/2/${item.image_id}/full/843,/0/default.jpg`,
      aspectRatio: '3/4',
      tags: [
        item.classification_title || 'Fine Art',
        item.style_title || query,
      ]
        .filter(Boolean)
        .slice(0, 3),
    });

    if (results.length >= limit) break;
  }
  return results;
}

async function scrapeMetMuseum(
  query: string,
  limit: number
): Promise<RawScrapedAsset[]> {
  const searchRes = await fetchWithTimeout(
    `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&q=${encodeURIComponent(
      query
    )}`
  );
  if (!searchRes.ok) throw new Error(`Met Museum API error (${searchRes.status})`);
  const searchJson = (await searchRes.json()) as { objectIDs?: number[] | null };
  const ids = (searchJson.objectIDs ?? []).slice(0, Math.min(12, limit * 2));
  if (ids.length === 0) return [];

  const detailResponses = await Promise.all(
    ids.map((id) =>
      fetchWithTimeout(
        `https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`,
        undefined,
        6000
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    )
  );

  const results: RawScrapedAsset[] = [];
  for (const obj of detailResponses) {
    if (!obj || !obj.primaryImageSmall || !obj.title) continue;
    const isDrawingOrPrint = /print|drawing|etching|engraving|lithograph/i.test(
      `${obj.classification || ''} ${obj.objectName || ''}`
    );
    results.push({
      title: String(obj.title).slice(0, 72),
      creator:
        String(obj.artistDisplayName || '').trim() ||
        String(obj.culture || '').trim() ||
        'Metropolitan Museum of Art',
      kind: isDrawingOrPrint ? 'figure' : 'still',
      source: 'met',
      sourceLabel: 'The Met',
      sourceUrl: String(obj.objectURL || obj.primaryImageSmall),
      creditUrl: String(obj.objectURL || obj.primaryImageSmall),
      imageUrl: String(obj.primaryImageSmall),
      aspectRatio: '3/4',
      tags: [obj.objectName || 'Museum', query].filter(Boolean).slice(0, 3),
    });
    if (results.length >= limit) break;
  }
  return results;
}

export function isWikimediaPlate(item: {
  source?: string;
  sourceLabel?: string;
  imageUrl?: string;
  sourceUrl?: string;
  creditUrl?: string;
}): boolean {
  if (item.source === 'wikimedia') return true;
  if (/wikimedia/i.test(item.sourceLabel || '')) return true;
  const urls = [item.imageUrl, item.sourceUrl, item.creditUrl].filter(Boolean) as string[];
  return urls.some((u) => /wikimedia\.org/i.test(u));
}

export function isDisallowedSourcePlate(item: {
  id?: string;
  source?: string;
  sourceLabel?: string;
  creator?: string;
  imageUrl?: string;
  sourceUrl?: string;
  creditUrl?: string;
}): boolean {
  if (isWikimediaPlate(item)) return true;
  if (item.source === 'nasa' || item.source === 'internetarchive') return true;
  if (/^auto-(tumblr|archillect)-/i.test(item.id || '')) return true;
  const label = item.sourceLabel || '';
  if (/nasa|internet archive|pappater|archillect/i.test(label)) return true;
  if (/pappater\.tumblr\.com|archillect/i.test(item.creator || '')) return true;
  const urls = [item.imageUrl, item.sourceUrl, item.creditUrl].filter(Boolean) as string[];
  return urls.some((u) =>
    /images\.nasa\.gov|archive\.org|pappater\.tumblr\.com|archillect\.com/i.test(u)
  );
}

export function isMatchboxPlate(item: {
  id?: string;
  sourceLabel?: string;
  tags?: string[];
}): boolean {
  if (/^matchbox-/i.test(item.id || '')) return true;
  if (/^matchbox\b/i.test(item.sourceLabel || '')) return true;
  if ((item.tags || []).some((t) => /^matchbox$/i.test(String(t).trim()))) return true;
  return false;
}

const ARCHILLECT_CORE_FEELING_TERMS = [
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

let cachedRefTerms: string[] | null = null;

async function getReferenceFeelingTerms(): Promise<string[]> {
  if (cachedRefTerms) return cachedRefTerms;
  const terms = new Set<string>(ARCHILLECT_CORE_FEELING_TERMS);
  try {
    const res = await fetchWithTimeout(
      'https://pappater.tumblr.com/api/read/json?start=0&num=30',
      undefined,
      4500
    );
    if (res.ok) {
      const raw = await res.text();
      const parsed = JSON.parse(
        raw.replace(/^\s*var\s+tumblr_api_read\s*=\s*/, '').replace(/;\s*$/, '')
      ) as {
        posts?: Array<{ tags?: string[]; 'photo-caption'?: string }>;
      };
      for (const post of parsed.posts ?? []) {
        for (const t of post.tags ?? []) {
          const clean = t.toLowerCase().trim();
          if (clean.length >= 3 && !/archillect|xkiopechirom/i.test(clean)) {
            terms.add(clean);
          }
        }
        const words = stripHtml(post['photo-caption'] || '')
          .toLowerCase()
          .split(/[^a-z]+/)
          .filter((w) => w.length >= 5);
        for (const w of words.slice(0, 4)) terms.add(w);
      }
    }
  } catch {
    // Fallback gracefully to core Archillect lexicon
  }
  cachedRefTerms = Array.from(terms);
  return cachedRefTerms;
}

function computeFeelingAlignment(
  raw: RawScrapedAsset,
  vibeScore: number,
  refTerms: string[]
): number {
  const haystack = `${raw.title} ${raw.creator} ${raw.tags.join(' ')}`.toLowerCase();
  const matchedTerms = refTerms.filter((t) => haystack.includes(t)).length;
  const museumBonus =
    raw.source === 'met' ||
    raw.source === 'cleveland' ||
    raw.source === 'artic' ||
    raw.source === 'vam'
      ? 8
      : 0;
  const motionBonus = raw.kind === 'motion' ? 6 : 0;
  const semanticDelta = matchedTerms >= 2 ? 12 : matchedTerms === 1 ? 6 : -8;
  return Math.max(
    0,
    Math.min(99, Math.round(vibeScore + museumBonus + motionBonus + semanticDelta))
  );
}

export const TAKEN_DOWN_URL_PATTERN =
  /media_violation|user_guidelines|assets\.tumblr\.com\/images\/|photo_unavailable|image_not_found|content_removed/i;

export async function verifyUrlIsNotTakedown(
  url: string,
  expectedKind?: MediaKind
): Promise<boolean> {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (TAKEN_DOWN_URL_PATTERN.test(url)) return false;
  try {
    const res = await fetchWithTimeout(
      url,
      { method: 'HEAD', redirect: 'follow' },
      3500
    );
    if (res.status === 404 || res.status === 410) return false;
    if (res.url && TAKEN_DOWN_URL_PATTERN.test(res.url)) return false;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isVideoUrl = /\.(mp4|webm|m4v)(\?|$)/i.test(url);
    if (ct && !ct.startsWith('image/') && !(expectedKind === 'motion' && ct.startsWith('video/'))) {
      return false;
    }
    if (
      (expectedKind === 'motion' || /\.gif(\?|$)/i.test(url) || isVideoUrl) &&
      ct &&
      !/gif|webp|mp4|webm/.test(ct)
    ) {
      return false;
    }
    return true;
  } catch {
    // Non-CORS hosts will throw on fetch; rely on <img onError> for those
    return true;
  }
}

const SPAM_TITLE_OR_URL_REGEX =
  /\b(discord|meme|catgun|swank events|flyer|emoji|emoticon|avatar|pfp|wallpaper pack|logo_thick|archillect_tv|favicon|clipart|stock photo|shutterstock|gettyimages|istockphoto|dreamstime|123rf|alamy|depositphotos|tiktok|onlyfans|subscribe|giveaway|promo|sale|discount|voucher|coupon|test gif|placeholder|birthday|wedding|selfie|menu|invoice|media_violation|user_guidelines|content_removed|photo_unavailable|gnarled maple|shallow water|shallow stream|shallow river|yellow mushrooms|mossy log|mossy rocks|gutter downpipe|metal pot on a stovetop|christmas tree|ferris wheel|strong stream|armory show|kienholz|oh my, you are ugly|you call me ugly|georgia guidestones|font-feature-settings|opentype|scrolling article|50 fonts|screen capture|python code|cute notepad|product picture|riso printer|sitting on top of a riso|spread over a wooden table|zine game|daily cryptic|answer explanation|crossword|blender plugin|weird al|silver cup|maqdala|lime kilns|cooling tower|gas holder|water tower|pit head|three graces cameo|goose with outspread|herd of sheffield|kirkham gate|raisin bread|davisville road|quonset|furnishing fabric|bilbo|anthropomorphic fox|brothers eberhard|canal lock|eternal sunshine|bt artbox|raw bronze anatomical|teapot|public domain review|creative boom|typo\.social|insidious|leatherface|may the devil take you|quaint dessert dishes|daniel spoerri|goethe and schiller|art of kite flying|fairytale ball|sweden scroll|glass delusion|krishna and rādhā|herland|gingerbread house|jesley lau|jack emery|turned his portfolio|playable gta|nike tech|hotel hana|pearlfisher|a place we like|always in motion|mcsweeney)\b|\/dsc\d+/i;

const DISLIKED_MEDIA_HASH_REGEX =
  /54330883231_b9c71a0974|54330851301_b05cf80c96|3669599505_7529aea916|4420896912_d25569085a|8a46c9efb938fadc|6dfc62d684cd81f7|a6bcea8084176f6a|4c4af7f990ffd2c2|f6aeb816bd188dbf|1c8d50c2e22ea420|d6f6a06e58584fc0|04cf860724b111f7|ed8bbab9a36f94a3|64726a62f3fb8ba6/i;

export function isIrritatingOrSpamAsset(item: {
  title?: string;
  creator?: string;
  sourceLabel?: string;
  imageUrl?: string;
  tags?: string[];
  width?: number;
  height?: number;
}): boolean {
  const url = (item.imageUrl || '').trim();
  if (!url) return true;
  if (TAKEN_DOWN_URL_PATTERN.test(url)) return true;
  if (DISLIKED_MEDIA_HASH_REGEX.test(url)) return true;
  if (item.width && item.height && (item.width < 180 || item.height < 180)) {
    return true;
  }
  const haystack = `${item.title || ''} ${item.creator || ''} ${item.sourceLabel || ''} ${url} ${(item.tags || []).join(' ')}`;
  if (SPAM_TITLE_OR_URL_REGEX.test(haystack)) return true;
  const cleanTitle = (item.title || '').trim();
  if (cleanTitle.length >= 6 && /^[a-z0-9]{7,}$/i.test(cleanTitle) && /\d/.test(cleanTitle)) {
    return true;
  }
  return false;
}

async function scrapeVamMuseum(
  query: string,
  limit: number
): Promise<RawScrapedAsset[]> {
  const endpoint = `https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(
    query
  )}&images_exist=1&page_size=${Math.min(18, limit * 2)}`;
  const res = await fetchWithTimeout(endpoint);
  if (!res.ok) throw new Error(`V&A Museum API error (${res.status})`);
  const json = await res.json();
  const records = (json?.records ?? []) as Array<{
    systemNumber?: string;
    _primaryTitle?: string;
    _primaryImageId?: string;
    _primaryMaker?: { name?: string };
    objectType?: string;
  }>;

  const results: RawScrapedAsset[] = [];
  for (const rec of records) {
    if (!rec._primaryImageId || !rec._primaryTitle) continue;
    const imgUrl = `https://framemark.vam.ac.uk/collections/${rec._primaryImageId}/full/!900,900/0/default.jpg`;
    const isPrintOrDrawing = /print|poster|drawing|etching|engraving|photograph/i.test(
      rec.objectType || ''
    );
    const pageUrl = rec.systemNumber
      ? `https://collections.vam.ac.uk/item/${rec.systemNumber}`
      : imgUrl;

    results.push({
      title: rec._primaryTitle.slice(0, 72),
      creator: rec._primaryMaker?.name?.trim() || 'Victoria & Albert Museum',
      kind: isPrintOrDrawing ? 'figure' : 'still',
      source: 'vam',
      sourceLabel: 'V&A Museum',
      sourceUrl: pageUrl,
      creditUrl: pageUrl,
      imageUrl: imgUrl,
      aspectRatio: '3/4',
      tags: [rec.objectType || 'Design', query].filter(Boolean).slice(0, 3),
    });

    if (results.length >= limit) break;
  }
  return results;
}

async function scrapeOpenverse(
  query: string,
  mediaPreference: ScrapeConfig['mediaPreference'],
  limit: number,
  sourceOverride?: 'flickr'
): Promise<RawScrapedAsset[]> {
  let extraParams = '';
  if (mediaPreference === 'motion') {
    extraParams = '&extension=gif';
  } else if (mediaPreference === 'figure') {
    extraParams = '&category=illustration';
  } else if (mediaPreference === 'still') {
    extraParams = '&category=photograph';
  }
  if (sourceOverride) {
    extraParams += `&source=${sourceOverride}`;
  }

  const page = Math.floor(Math.random() * 3) + 1;
  const endpoint = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
    query
  )}&page=${page}&page_size=${Math.min(24, limit * 3)}${extraParams}`;

  const res = await fetchWithTimeout(endpoint);
  if (!res.ok) throw new Error(`Openverse API error (${res.status})`);
  const json = await res.json();
  const resultsList = (json?.results ?? []) as Array<{
    title?: string;
    url?: string;
    thumbnail?: string;
    foreign_landing_url?: string;
    creator?: string;
    creator_url?: string;
    source?: string;
    category?: string;
    filetype?: string;
    width?: number;
    height?: number;
    tags?: Array<{ name?: string }>;
  }>;

  const results: RawScrapedAsset[] = [];
  for (const item of resultsList) {
    const imgUrl = item.url || item.thumbnail;
    if (!imgUrl) continue;

    // Exclude all Wikimedia Commons items surfaced via Openverse
    if (
      item.source === 'wikimedia' ||
      /wikimedia\.org/i.test(imgUrl) ||
      /wikimedia\.org/i.test(item.foreign_landing_url || '')
    ) {
      continue;
    }

    const isGif = item.filetype === 'gif' || /\.gif(\?|$)/i.test(imgUrl);
    const isSvg = item.filetype === 'svg' || /\.svg(\?|$)/i.test(imgUrl);
    const kind: MediaKind = isGif
      ? 'motion'
      : isSvg || item.category === 'illustration'
      ? 'figure'
      : 'still';

    const isFlickr = sourceOverride === 'flickr' || item.source === 'flickr';
    const providerLabel = isFlickr
      ? 'Flickr'
      : item.source
      ? `Openverse · ${item.source}`
      : 'Openverse';

    results.push({
      title: (item.title || (isFlickr ? 'Flickr Photograph' : 'Openverse Discovery')).slice(0, 72),
      creator: item.creator?.trim() || (isFlickr ? 'Flickr Photographer' : item.source || 'Openverse Creator'),
      kind,
      source: isFlickr ? 'flickr' : 'openverse',
      sourceLabel: providerLabel,
      sourceUrl: item.foreign_landing_url || imgUrl,
      creditUrl: item.creator_url || item.foreign_landing_url || imgUrl,
      imageUrl: imgUrl,
      aspectRatio: inferAspectRatio(item.width, item.height),
      width: item.width,
      height: item.height,
      tags: (item.tags?.map((t) => t.name).filter(Boolean) as string[])
        .slice(0, 3) || [query],
    });

    if (results.length >= limit) break;
  }
  return results;
}

export async function fetchLiveMotionBatch(
  existingItems: ArchiveItem[],
  nextIndexStart: number,
  targetCount = 6
): Promise<ArchiveItem[]> {
  const existingKeys = new Set(
    existingItems.map((i) => canonicalMediaKey(i.imageUrl)).filter(Boolean)
  );
  const existingTitles = new Set(
    existingItems.map((i) => normalizedTitleKey(i.title)).filter(Boolean)
  );

  const openverseQueries = [
    'kinetic geometry',
    'optical illusion',
    'monochrome abstract',
    'retrofuturism',
    'surreal art',
    'minimal contrast',
  ];

  const ovQueryA = openverseQueries[Math.floor(Math.random() * openverseQueries.length)];
  const ovQueryB =
    openverseQueries[(openverseQueries.indexOf(ovQueryA) + 2) % openverseQueries.length];
  const refTerms = await getReferenceFeelingTerms();

  const [openverseGifsA, openverseGifsB, flickrGifsA, flickrGifsB] = await Promise.all([
    scrapeOpenverse(ovQueryA, 'motion', 8).catch(() => []),
    scrapeOpenverse(ovQueryB, 'motion', 8).catch(() => []),
    scrapeOpenverse(ovQueryA, 'motion', 6, 'flickr').catch(() => []),
    scrapeOpenverse(ovQueryB, 'motion', 6, 'flickr').catch(() => []),
  ]);

  const pool = [...flickrGifsA, ...openverseGifsA, ...flickrGifsB, ...openverseGifsB].filter(
    (item) =>
      item.kind === 'motion' &&
      Boolean(item.imageUrl) &&
      !isDisallowedSourcePlate(item) &&
      !isIrritatingOrSpamAsset(item)
  );

  const results: ArchiveItem[] = [];
  let idx = nextIndexStart;

  for (const raw of pool) {
    const key = canonicalMediaKey(raw.imageUrl);
    const titleKey = normalizedTitleKey(raw.title);
    if (!key || existingKeys.has(key) || (titleKey && existingTitles.has(titleKey))) {
      continue;
    }

    const isLive = await verifyUrlIsNotTakedown(raw.imageUrl, raw.kind);
    if (!isLive) continue;

    const analysis = await analyzeVisualStimulation(raw.imageUrl, raw.kind, raw.title);
    const feelingScore = computeFeelingAlignment(raw, analysis.vibeScore, refTerms);
    if (analysis.metrics.score < 68 || feelingScore < 66) continue;

    existingKeys.add(key);
    if (titleKey) existingTitles.add(titleKey);

    const persistedSource = raw.source === 'vam' ? 'openverse' : raw.source;
    results.push({
      id: `${persistedSource}-motion-${Date.now()}-${results.length}-${Math.random().toString(36).slice(2, 6)}`,
      indexNumber: idx++,
      title: raw.title,
      creator: raw.creator,
      kind: 'motion',
      source: persistedSource,
      sourceLabel: raw.sourceLabel,
      sourceUrl: raw.sourceUrl,
      creditUrl: raw.creditUrl || raw.sourceUrl,
      imageUrl: raw.imageUrl,
      aspectRatio: inferAspectRatio(analysis.width ?? raw.width, analysis.height ?? raw.height),
      width: analysis.width ?? raw.width,
      height: analysis.height ?? raw.height,
      palette: analysis.palette,
      metrics: analysis.metrics,
      tags: raw.tags,
      curatedAt: new Date().toISOString(),
      saved: false,
    });

    if (results.length >= targetCount) break;
  }

  return results;
}

export async function runAutonomousScrape(
  config: ScrapeConfig,
  nextIndexStart: number,
  existingItems: ArchiveItem[],
  onProgress?: (status: string) => void
): Promise<{ candidates: ScrapeCandidate[]; errors: string[] }> {
  const rawAssets: RawScrapedAsset[] = [];
  const errors: string[] = [];

  const existingKeys = new Set(
    existingItems.map((i) => canonicalMediaKey(i.imageUrl)).filter(Boolean)
  );
  const existingTitles = new Set(
    existingItems.map((i) => normalizedTitleKey(i.title)).filter(Boolean)
  );

  const perSourceLimit = Math.max(
    4,
    Math.ceil((config.limit * 2) / Math.max(1, config.sources.length))
  );

  const tasks: Array<Promise<void>> = [];

  if (config.sources.includes('flickr')) {
    tasks.push(
      scrapeOpenverse(config.query, config.mediaPreference, perSourceLimit, 'flickr')
        .then((items) => {
          rawAssets.push(...items);
        })
        .catch((err) => {
          errors.push(`Flickr: ${err instanceof Error ? err.message : 'Network error'}`);
        })
    );
  }

  if (config.sources.includes('vam') && config.mediaPreference !== 'motion') {
    tasks.push(
      scrapeVamMuseum(config.query, perSourceLimit)
        .then((items) => {
          rawAssets.push(...items);
        })
        .catch((err) => {
          errors.push(`V&A Museum: ${err instanceof Error ? err.message : 'Network error'}`);
        })
    );
  }

  if (config.sources.includes('openverse')) {
    tasks.push(
      scrapeOpenverse(config.query, config.mediaPreference, perSourceLimit)
        .then((items) => {
          rawAssets.push(...items);
        })
        .catch((err) => {
          errors.push(`Openverse: ${err instanceof Error ? err.message : 'Network error'}`);
        })
    );
  }

  if (config.sources.includes('met') && config.mediaPreference !== 'motion') {
    tasks.push(
      scrapeMetMuseum(config.query, perSourceLimit)
        .then((items) => {
          rawAssets.push(...items);
        })
        .catch((err) => {
          errors.push(`Met Museum: ${err instanceof Error ? err.message : 'Network error'}`);
        })
    );
  }

  if (config.sources.includes('cleveland') && config.mediaPreference !== 'motion') {
    tasks.push(
      scrapeCleveland(config.query, perSourceLimit)
        .then((items) => {
          rawAssets.push(...items);
        })
        .catch((err) => {
          errors.push(`Cleveland Art: ${err instanceof Error ? err.message : 'Network error'}`);
        })
    );
  }

  if (config.sources.includes('artic') && config.mediaPreference !== 'motion') {
    tasks.push(
      scrapeArtInstitute(config.query, perSourceLimit)
        .then((items) => {
          rawAssets.push(...items);
        })
        .catch(() => {
          // Graceful fallback already handles transient browser network errors
        })
    );
  }

  onProgress?.('Sampling Archillect & Tumblr aesthetic profile & comparing external matches...');
  const [refTerms] = await Promise.all([getReferenceFeelingTerms(), Promise.all(tasks)]);

  const uniqueAssets: RawScrapedAsset[] = [];
  for (const asset of rawAssets) {
    if (isDisallowedSourcePlate(asset) || isIrritatingOrSpamAsset(asset)) continue;
    if (config.mediaPreference !== 'all' && asset.kind !== config.mediaPreference) {
      continue;
    }
    const urlKey = canonicalMediaKey(asset.imageUrl);
    const titleKey = normalizedTitleKey(asset.title);
    if (!urlKey || existingKeys.has(urlKey) || (titleKey && existingTitles.has(titleKey))) {
      continue;
    }
    existingKeys.add(urlKey);
    if (titleKey) existingTitles.add(titleKey);
    uniqueAssets.push(asset);
    if (uniqueAssets.length >= config.limit * 2) break;
  }

  const candidates: ScrapeCandidate[] = [];
  let indexCounter = nextIndexStart;

  for (let i = 0; i < uniqueAssets.length; i += 1) {
    const raw = uniqueAssets[i];
    onProgress?.(`Comparing aesthetic match ${i + 1} of ${uniqueAssets.length}: ${raw.title}`);

    const isLive = await verifyUrlIsNotTakedown(raw.imageUrl, raw.kind);
    if (!isLive) continue;

    const analysis = await analyzeVisualStimulation(raw.imageUrl, raw.kind, raw.title);
    const feelingScore = computeFeelingAlignment(raw, analysis.vibeScore, refTerms);
    const accepted =
      analysis.metrics.score >= config.minScore && feelingScore >= 66;

    const persistedSource = raw.source === 'vam' ? 'openverse' : raw.source;
    const item: ArchiveItem = {
      id: `${persistedSource}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      indexNumber: indexCounter++,
      title: raw.title,
      creator: raw.creator,
      kind: raw.kind,
      source: persistedSource,
      sourceLabel: raw.sourceLabel,
      sourceUrl: raw.sourceUrl,
      creditUrl: raw.creditUrl || raw.sourceUrl,
      imageUrl: raw.imageUrl,
      aspectRatio: inferAspectRatio(analysis.width ?? raw.width, analysis.height ?? raw.height),
      width: analysis.width ?? raw.width,
      height: analysis.height ?? raw.height,
      palette: analysis.palette,
      metrics: analysis.metrics,
      tags: raw.tags,
      curatedAt: new Date().toISOString(),
      saved: false,
    };

    candidates.push({
      item,
      accepted,
      reason: accepted
        ? `Matched reference feeling (${feelingScore}% · ${analysis.metrics.score} pts)`
        : feelingScore < 66
        ? `Off-vibe vs reference (${feelingScore}% match) — not stored`
        : `Scored ${analysis.metrics.score}/100 (below ${config.minScore} threshold)`,
    });
  }

  return { candidates, errors };
}

async function scrapeCleveland(
  query: string,
  limit: number
): Promise<RawScrapedAsset[]> {
  const endpoint = `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(
    query
  )}&has_image=1&limit=${Math.min(20, limit * 2)}`;
  const res = await fetchWithTimeout(endpoint);
  if (!res.ok) throw new Error(`Cleveland Art API error (${res.status})`);
  const json = await res.json();
  const data = (json?.data ?? []) as Array<{
    title?: string;
    type?: string;
    url?: string;
    creators?: Array<{ description?: string }>;
    images?: {
      web?: { url?: string; width?: string; height?: string };
    };
  }>;

  const results: RawScrapedAsset[] = [];
  for (const item of data) {
    const webImg = item.images?.web;
    if (!webImg?.url || !item.title) continue;

    const isDrawingOrPrint = /print|drawing|etching|engraving|lithograph/i.test(
      item.type || ''
    );
    const w = webImg.width ? Number(webImg.width) : undefined;
    const h = webImg.height ? Number(webImg.height) : undefined;
    const creatorName =
      item.creators?.[0]?.description?.split('(')[0]?.trim() ||
      'Cleveland Museum of Art';

    results.push({
      title: item.title.slice(0, 72),
      creator: creatorName,
      kind: isDrawingOrPrint ? 'figure' : 'still',
      source: 'cleveland',
      sourceLabel: 'Cleveland Museum',
      sourceUrl: item.url || webImg.url,
      creditUrl: item.url || webImg.url,
      imageUrl: webImg.url,
      aspectRatio: inferAspectRatio(w, h),
      width: w,
      height: h,
      tags: [item.type || 'Collection', query].filter(Boolean).slice(0, 3),
    });

    if (results.length >= limit) break;
  }
  return results;
}

export async function ingestLocalFile(
  file: File,
  indexNumber: number,
  creatorCredit?: string,
  saveToVault = false
): Promise<ArchiveItem> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });

  const isGif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  const kind: MediaKind = isGif ? 'motion' : isSvg ? 'figure' : 'still';
  const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

  const analysis = await analyzeVisualStimulation(dataUrl, kind, cleanTitle);

  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    indexNumber,
    title: cleanTitle || 'Local Visual Plate',
    creator: creatorCredit?.trim() || 'Personal Upload',
    kind,
    source: 'local',
    sourceLabel: 'Local Import',
    imageUrl: dataUrl,
    aspectRatio: inferAspectRatio(analysis.width, analysis.height),
    width: analysis.width,
    height: analysis.height,
    palette: analysis.palette,
    metrics: analysis.metrics,
    tags: [kind, 'imported'],
    curatedAt: new Date().toISOString(),
    saved: saveToVault,
  };
}

export async function ingestExternalUrl(
  options: {
    imageUrl: string;
    title?: string;
    creator?: string;
    creditUrl?: string;
    saveToVault?: boolean;
  },
  indexNumberStart: number
): Promise<ArchiveItem[]> {
  const trimmed = options.imageUrl.trim();
  const parsedUrl = new URL(trimmed);
  const host = parsedUrl.hostname.replace(/^www\./, '').toLowerCase();
  const saveFlag = Boolean(options.saveToVault);

  // 1. Twitter / X post URL -> resolve media & author via CORS-open vxtwitter API
  const twitterStatusMatch = trimmed.match(
    /^https?:\/\/(?:www\.|mobile\.)?(?:twitter\.com|x\.com)\/([A-Za-z0-9_]+)\/status\/(\d+)/i
  );
  if (twitterStatusMatch) {
    const [, userHandle, statusId] = twitterStatusMatch;
    const apiRes = await fetchWithTimeout(
      `https://api.vxtwitter.com/${userHandle}/status/${statusId}`
    );
    if (!apiRes.ok) {
      throw new Error('Could not fetch media from this Twitter/X post.');
    }
    const tweet = (await apiRes.json()) as {
      text?: string;
      user_name?: string;
      user_screen_name?: string;
      tweetURL?: string;
      media_extended?: Array<{
        type?: string;
        url?: string;
        thumbnail_url?: string;
        size?: { width?: number; height?: number };
      }>;
    };

    const mediaList = (tweet.media_extended || []).filter(
      (m) => m.url || m.thumbnail_url
    );
    if (mediaList.length === 0) {
      throw new Error('This Twitter/X post does not contain an image or GIF.');
    }

    const authorCredit =
      options.creator?.trim() ||
      (tweet.user_screen_name ? `@${tweet.user_screen_name}` : `@${userHandle}`);
    const postLink = options.creditUrl?.trim() || tweet.tweetURL || trimmed;
    const cleanText = (tweet.text || '')
      .replace(/https?:\/\/\S+/g, '')
      .trim()
      .slice(0, 72);

    const items: ArchiveItem[] = [];
    let idx = indexNumberStart;
    for (let i = 0; i < mediaList.length; i += 1) {
      const m = mediaList[i];
      const isGifOrVideo = m.type === 'gif' || m.type === 'video';
      const mediaUrl =
        m.type === 'image'
          ? m.url!
          : m.thumbnail_url || m.url!;
      const resolvedTitle =
        options.title?.trim() || cleanText || `X Post by ${authorCredit}`;

      const analysis = await analyzeVisualStimulation(
        mediaUrl,
        isGifOrVideo ? 'motion' : 'still',
        resolvedTitle
      );

      items.push({
        id: `twitter-${statusId}-${i}-${Date.now()}`,
        indexNumber: idx++,
        title: resolvedTitle,
        creator: authorCredit,
        kind: isGifOrVideo ? 'motion' : 'still',
        source: 'twitter',
        sourceLabel: 'Twitter / X',
        sourceUrl: postLink,
        creditUrl: postLink,
        imageUrl: mediaUrl,
        aspectRatio: inferAspectRatio(
          analysis.width ?? m.size?.width,
          analysis.height ?? m.size?.height
        ),
        width: analysis.width ?? m.size?.width,
        height: analysis.height ?? m.size?.height,
        palette: analysis.palette,
        metrics: analysis.metrics,
        tags: [isGifOrVideo ? 'gif' : 'photo', 'twitter', userHandle],
        curatedAt: new Date().toISOString(),
        saved: saveFlag,
      });
    }
    return items;
  }

  // 2. Tumblr post URL -> resolve image/GIF & author via CORS-open Tumblr oEmbed
  const isTumblrPost =
    (host.endsWith('.tumblr.com') || host === 'tumblr.com') &&
    !host.includes('media.tumblr.com') &&
    !/\.(jpe?g|png|webp|gif|svg)(\?|$)/i.test(parsedUrl.pathname);

  if (isTumblrPost) {
    const oembedRes = await fetchWithTimeout(
      `https://www.tumblr.com/oembed/1.0?url=${encodeURIComponent(trimmed)}`
    );
    if (!oembedRes.ok) {
      throw new Error(
        'Could not resolve this Tumblr post. You can also paste its direct media.tumblr.com image/GIF link.'
      );
    }
    const oembed = (await oembedRes.json()) as {
      title?: string;
      author_name?: string;
      author_url?: string;
      html?: string;
    };
    const imgMatch = oembed.html?.match(
      /src=["'](https:\/\/[^"']*media\.tumblr\.com[^"']+)["']/i
    );
    if (!imgMatch?.[1]) {
      throw new Error(
        'No direct image/GIF found in this Tumblr embed. Right-click the Tumblr image and paste its media URL.'
      );
    }
    const mediaUrl = imgMatch[1];
    const isGif = /\.gif(\?|$)/i.test(mediaUrl);
    const kind: MediaKind = isGif ? 'motion' : 'still';
    const resolvedTitle =
      options.title?.trim() || oembed.title?.slice(0, 72) || 'Tumblr Curated Plate';
    const resolvedCreator =
      options.creator?.trim() || oembed.author_name || 'Tumblr Creator';
    const resolvedCreditUrl =
      options.creditUrl?.trim() || oembed.author_url || trimmed;

    const analysis = await analyzeVisualStimulation(mediaUrl, kind, resolvedTitle);

    return [
      {
        id: `tumblr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        indexNumber: indexNumberStart,
        title: resolvedTitle,
        creator: resolvedCreator,
        kind,
        source: 'tumblr',
        sourceLabel: 'Tumblr',
        sourceUrl: trimmed,
        creditUrl: resolvedCreditUrl,
        imageUrl: mediaUrl,
        aspectRatio: inferAspectRatio(analysis.width, analysis.height),
        width: analysis.width,
        height: analysis.height,
        palette: analysis.palette,
        metrics: analysis.metrics,
        tags: [kind, 'tumblr'],
        curatedAt: new Date().toISOString(),
        saved: saveFlag,
      },
    ];
  }

  // 3. Catch Pinterest HTML pin page URLs (not direct i.pinimg.com CDN links)
  if (
    host.includes('pinterest.') &&
    !host.includes('pinimg.com') &&
    !/\.(jpe?g|png|webp|gif|svg)(\?|$)/i.test(parsedUrl.pathname)
  ) {
    throw new Error(
      'That is a Pinterest Pin page link. Right-click the image on Pinterest, choose "Copy image address" (i.pinimg.com/...), and put the Pin link in the Credit URL field.'
    );
  }

  // 4. Direct CDN URL (Pinterest, Twitter CDN, Tumblr CDN, Reddit CDN, Flickr CDN, or Web)
  const isPinterest =
    host.includes('pinimg.com') ||
    Boolean(options.creditUrl && /pinterest\./i.test(options.creditUrl));
  const isTwitterCdn =
    host.includes('twimg.com') ||
    Boolean(options.creditUrl && /(twitter|x)\.com/i.test(options.creditUrl));
  const isTumblrCdn =
    host.includes('media.tumblr.com') ||
    Boolean(options.creditUrl && /tumblr\.com/i.test(options.creditUrl));
  const isRedditCdn =
    host.includes('redd.it') ||
    host.includes('redditmedia.com') ||
    Boolean(options.creditUrl && /reddit\.com/i.test(options.creditUrl));
  const isFlickrCdn =
    host.includes('staticflickr.com') ||
    Boolean(options.creditUrl && /flickr\.com/i.test(options.creditUrl));

  const source = isPinterest
    ? 'pinterest'
    : isTwitterCdn
    ? 'twitter'
    : isTumblrCdn
    ? 'tumblr'
    : isRedditCdn
    ? 'reddit'
    : isFlickrCdn
    ? 'flickr'
    : 'url';

  const sourceLabel = isPinterest
    ? 'Pinterest'
    : isTwitterCdn
    ? 'Twitter / X'
    : isTumblrCdn
    ? 'Tumblr'
    : isRedditCdn
    ? 'Reddit'
    : isFlickrCdn
    ? 'Flickr'
    : 'Direct URL';

  const isGif = /\.gif(\?|$)/i.test(trimmed);
  const isSvg = /\.svg(\?|$)/i.test(trimmed);
  const kind: MediaKind = isGif ? 'motion' : isSvg ? 'figure' : 'still';
  const resolvedTitle =
    options.title?.trim() || `${sourceLabel} Curated Plate`;
  const resolvedCreator =
    options.creator?.trim() || `${sourceLabel} Creator`;
  const resolvedCreditUrl = options.creditUrl?.trim() || trimmed;

  const analysis = await analyzeVisualStimulation(trimmed, kind, resolvedTitle);

  return [
    {
      id: `${source}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      indexNumber: indexNumberStart,
      title: resolvedTitle,
      creator: resolvedCreator,
      kind,
      source,
      sourceLabel,
      sourceUrl: resolvedCreditUrl,
      creditUrl: resolvedCreditUrl,
      imageUrl: trimmed,
      aspectRatio: inferAspectRatio(analysis.width, analysis.height),
      width: analysis.width,
      height: analysis.height,
      palette: analysis.palette,
      metrics: analysis.metrics,
      tags: [kind, source],
      curatedAt: new Date().toISOString(),
      saved: saveFlag,
    },
  ];
}
