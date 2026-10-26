import sharp from 'sharp';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const JINA_PREFIX = 'https://r.jina.ai/';

// ---------------------------------------------------------------------------
// Site registry
// ---------------------------------------------------------------------------
export const CROSS_SITE_DEFS = {
  freepik: { name: 'Freepik', kind: 'jina', home: 'https://www.freepik.com', color: '#3b82f6' },
  magnific: { name: 'Magnific', kind: 'jina', home: 'https://www.magnific.com', color: '#8b5cf6' },
  vecteezy: { name: 'Vecteezy', kind: 'vecteezy', home: 'https://www.vecteezy.com', color: '#f97316' },
  shutterstock: { name: 'Shutterstock', kind: 'shutterstock', home: 'https://www.shutterstock.com', color: '#ef4444', brand: 'shutterstock', domains: ['shutterstock.'] },
  europosters: { name: 'Europosters', kind: 'bing', home: 'https://www.europosters.eu', color: '#e11d48', brand: 'europosters', domains: ['europosters.'] },
  dreamstime: { name: 'Dreamstime', kind: 'bing', home: 'https://www.dreamstime.com', color: '#22c55e', brand: 'dreamstime', domains: ['dreamstime.'] },
  depositphotos: { name: 'Depositphotos', kind: 'bing', home: 'https://depositphotos.com', color: '#0ea5e9', brand: 'depositphotos', domains: ['depositphotos.'] },
  alamy: { name: 'Alamy', kind: 'bing', home: 'https://www.alamy.com', color: '#eab308', brand: 'alamy', domains: ['alamy.'] },
  istock: { name: 'iStock', kind: 'bing', home: 'https://www.istockphoto.com', color: '#f43f5e', brand: 'istockphoto', domains: ['istockphoto.'] },
  rf123: { name: '123RF', kind: 'bing', home: 'https://www.123rf.com', color: '#14b8a6', brand: '123rf', domains: ['123rf.'] }
};

export const DEFAULT_TARGETS = ['freepik', 'magnific', 'vecteezy', 'europosters'];

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------
const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'for', 'with', 'to', 'in', 'on', 'at', 'by', 'is', 'are',
  'be', 'this', 'that', 'as', 'from', 'it', 'its', 'his', 'her', 'their', 'you', 'your', 'my',
  'we', 'our', 'image', 'photo', 'vector', 'illustration', 'background', 'design', 'graphic',
  'stock', 'template', 'free', 'high', 'quality', 'concept', 'abstract', 'modern', 'style',
  'creative', 'banner', 'poster', 'card', 'set', 'collection', 'element', 'icon'
]);

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSet(str) {
  return new Set(normalizeText(str).split(' ').filter((w) => w.length > 1 && !STOPWORDS.has(w)));
}

function jaccard(a, b) {
  const sa = a instanceof Set ? a : tokenSet(a);
  const sb = b instanceof Set ? b : tokenSet(b);
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter += 1;
  const union = sa.size + sb.size - inter;
  return union ? inter / union : 0;
}

function buildQuery(asset) {
  const fromTitle = [...tokenSet(asset.title)].slice(0, 7);
  const fromKeywords = (asset.keywords || [])
    .map((k) => normalizeText(k))
    .filter((k) => k && !STOPWORDS.has(k))
    .slice(0, 5);
  const tokens = [...new Set([...fromTitle, ...fromKeywords])].slice(0, 8);
  if (tokens.length === 0) {
    return normalizeText(asset.title).split(' ').slice(0, 6).join(' ');
  }
  return tokens.join(' ');
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = new Array(Math.max(1, Math.min(limit, items.length))).fill(0).map(async () => {
    while (cursor < items.length) {
      const i = cursor++;
      try {
        out[i] = await fn(items[i], i);
      } catch (err) {
        out[i] = { error: err.message };
      }
    }
  });
  await Promise.all(workers);
  return out;
}

async function fetchText(url, { timeout = 25000, headers = {} } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept': 'text/html,application/json', 'Accept-Language': 'en-US,en;q=0.9', ...headers },
    signal: AbortSignal.timeout(timeout)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

async function fetchBuffer(url, { timeout = 15000 } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept': 'image/*' },
    signal: AbortSignal.timeout(timeout)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// ---------------------------------------------------------------------------
// Perceptual hash (dHash, 64-bit -> 16 hex chars)
// ---------------------------------------------------------------------------
const hashCache = new Map();

async function dhashBuffer(buffer) {
  const { data } = await sharp(buffer)
    .resize(9, 8, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let bits = 0n;
  let n = 0n;
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const l = data[y * 9 + x];
      const r = data[y * 9 + x + 1];
      bits = (bits << 1n) | (l > r ? 1n : 0n);
      n += 1n;
    }
  }
  return bits.toString(16).padStart(16, '0');
}

async function hashUrl(url) {
  if (!url) return null;
  if (hashCache.has(url)) return hashCache.get(url);
  try {
    const buf = await fetchBuffer(url);
    const h = await dhashBuffer(buf);
    hashCache.set(url, h);
    return h;
  } catch {
    hashCache.set(url, null);
    return null;
  }
}

function hamming(a, b) {
  if (!a || !b) return 64;
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

// ---------------------------------------------------------------------------
// Allowed thumbnail hosts (guard against SSRF / junk)
// ---------------------------------------------------------------------------
const ALLOWED_HOSTS = [
  'stock.adobe.com', 'img.magnific.com', 'img.freepik.com', 'static.vecteezy.com',
  'image.shutterstock.com', 'thumbs.dreamstime.com', 'st.depositphotos.com',
  'c8.alamy.com', 'media.istockphoto.com', 'previews.123rf.com'
];
function isAllowedThumb(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    return ALLOWED_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h)) ||
      u.hostname.endsWith('magnific.com') || u.hostname.endsWith('freepik.com') ||
      u.hostname.endsWith('vecteezy.com') || u.hostname.endsWith('shutterstock.com') ||
      u.hostname.endsWith('mm.bing.net') || u.hostname.endsWith('bing.net');
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Site adapters -> { title, thumb, url }[]
// ---------------------------------------------------------------------------
function parseJinaCards(markdown) {
  // Format: [![Image N: TITLE](THUMB)](PAGE_URL)
  const out = [];
  const re = /\[!\[Image\s*\d+:?\s*([^\]]*)\]\((https?:\/\/[^\s)]+)\)\]\((https?:\/\/[^\s)]+)\)/g;
  let m;
  while ((m = re.exec(markdown)) !== null) {
    const title = m[1].trim();
    const thumb = m[2].replace(/&amp;/g, '&');
    const url = m[3].replace(/&amp;/g, '&');
    if (thumb && isAllowedThumb(thumb)) out.push({ title, thumb, url });
  }
  return out;
}

async function searchViaJina(query, siteKey) {
  const host = siteKey === 'magnific' ? 'www.magnific.com' : 'www.freepik.com';
  const target = `https://${host}/search?format=search&query=${encodeURIComponent(query)}`;
  const md = await fetchText(JINA_PREFIX + target, { timeout: 40000 });
  return parseJinaCards(md);
}

async function searchVecteezy(query, mediaType) {
  const isVector = /vector|illustration/i.test(mediaType || '');
  const segment = isVector ? 'free-vector' : 'free-photos';
  // Vecteezy slug routes only resolve for short (1-2 word) queries
  const shortQuery = query.split(' ').slice(0, 2).join(' ');
  const slug = encodeURIComponent(shortQuery.replace(/\s+/g, '-'));
  const html = await fetchText(`https://www.vecteezy.com/${segment}/${slug}`, { timeout: 30000 });
  const out = [];
  const re = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const obj = JSON.parse(m[1]);
      if (obj['@type'] === 'ImageObject' && obj.thumbnailUrl) {
        out.push({
          title: obj.name || '',
          thumb: obj.thumbnailUrl,
          url: obj.acquireLicensePage || obj.contentUrl || obj.thumbnailUrl
        });
      }
    } catch {
      /* ignore malformed block */
    }
  }
  return out;
}

async function searchShutterstock(query, { key, secret }) {
  const clientId = (key || process.env.SHUTTERSTOCK_CLIENT_ID || '').trim();
  const clientSecret = (secret || process.env.SHUTTERSTOCK_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null; // signals "manual only"
  const tokenRes = await fetch('https://api.shutterstock.com/v2/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }),
    signal: AbortSignal.timeout(20000)
  });
  if (!tokenRes.ok) throw new Error(`Shutterstock auth HTTP ${tokenRes.status}`);
  const { access_token: token } = await tokenRes.json();
  const url = `https://api.shutterstock.com/v2/images/search?query=${encodeURIComponent(query)}&per_page=30&view=minimal`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Shutterstock search HTTP ${res.status}`);
  const data = await res.json();
  return (data.data || [])
    .map((item) => ({
      title: item.description || '',
      thumb: item.assets?.preview?.url || item.assets?.small_thumb?.url || '',
      url: `https://www.shutterstock.com/image-${item.media_type || 'photo'}/${item.id}`
    }))
    .filter((c) => c.thumb && isAllowedThumb(c.thumb));
}

function manualSearchUrl(siteKey, query) {
  const slug = encodeURIComponent(query.replace(/\s+/g, '-'));
  const q = encodeURIComponent(query);
  switch (siteKey) {
    case 'freepik': return `https://www.freepik.com/search?format=search&query=${q}`;
    case 'magnific': return `https://www.magnific.com/search?format=search&query=${q}`;
    case 'vecteezy': return `https://www.vecteezy.com/free-vector/${encodeURIComponent(query.split(' ').slice(0, 2).join(' ').replace(/\s+/g, '-'))}`;
    case 'dreamstime': return `https://www.dreamstime.com/photos-images/${slug}.html`;
    case 'depositphotos': return `https://depositphotos.com/photos/${slug}.html`;
    case 'alamy': return `https://www.alamy.com/search.html?qt=${q}`;
    case 'istock': return `https://www.istockphoto.com/search/2/image?phrase=${q}`;
    case 'rf123': return `https://www.123rf.com/stock-photo/${slug}.html`;
    case 'shutterstock': return `https://www.shutterstock.com/search/${slug}`;
    case 'europosters': return `https://www.europosters.eu/search?q=${q}`;
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// Bing Image Search fallback — reaches Cloudflare-protected marketplaces
// ---------------------------------------------------------------------------
const bingCache = new Map();
const BING_TTL = 10 * 60 * 1000;

function parseBingImages(html) {
  const out = [];
  const re = /<a[^>]*class="iusc"[^>]*m="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const raw = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'");
      const o = JSON.parse(raw);
      const thumb = o.turl || '';
      const url = o.purl || o.murl || '';
      if (!thumb || !url) continue;
      out.push({ title: o.t || '', thumb, url, murl: o.murl || '' });
    } catch {
      /* skip malformed result */
    }
  }
  return out;
}

async function searchViaBing(query, def) {
  const brand = def.brand || def.name.toLowerCase();
  const tokens = String(query || '').split(/\s+/).filter(Boolean);
  const attempts = [
    tokens.slice(0, 5).join(' '),
    tokens.slice(0, 3).join(' '),
    tokens.slice(0, 2).join(' ')
  ].filter((v, i, arr) => v && arr.indexOf(v) === i);

  let lastItems = [];
  for (const attempt of attempts) {
    const q = `${brand} ${attempt}`.trim();
    const cacheKey = `${brand}::${q}`;
    const cached = bingCache.get(cacheKey);
    if (cached && Date.now() - cached.at < BING_TTL) {
      lastItems = cached.items;
      if (lastItems.length > 0) return lastItems;
      continue;
    }

    const url =
      'https://www.bing.com/images/search?q=' + encodeURIComponent(q) +
      '&form=HDRSC2&first=1&count=35&mkt=en-US&setlang=en-US&cc=US';
    const html = await fetchText(url, { timeout: 30000 });
    const items = parseBingImages(html).filter((c) => {
      if (!isAllowedThumb(c.thumb)) return false;
      const domains = def.domains || [];
      if (domains.length === 0) return true;
      try {
        const host = new URL(c.url).hostname.toLowerCase();
        return domains.some((d) => host.includes(d));
      } catch {
        return false;
      }
    });

    bingCache.set(cacheKey, { at: Date.now(), items });
    lastItems = items;
    if (items.length > 0) return items;
  }

  return lastItems;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
function scoreCandidate(sourceHash, sourceTokens, cand, candHash) {
  const dist = hamming(sourceHash, candHash);
  const hashScore = Math.max(0, 1 - dist / 64);
  const titleScore = jaccard(sourceTokens, cand.title);
  const score = 0.72 * hashScore + 0.28 * titleScore;
  const isMatch = dist <= 12 || (dist <= 15 && titleScore >= 0.7);
  let confidence = 'low';
  if (dist <= 6) confidence = 'exact';
  else if (dist <= 11) confidence = 'high';
  else if (isMatch) confidence = 'medium';
  return { dist, score, titleScore, isMatch, confidence, hash: candHash };
}

// ---------------------------------------------------------------------------
// Main per-asset scan
// ---------------------------------------------------------------------------
export async function findCrossSiteForAsset(asset, opts = {}) {
  const {
    targets = DEFAULT_TARGETS,
    sstkKey = '',
    sstkSecret = '',
    maxCandidates = 14,
    sourcePlatform = ''
  } = opts;

  const result = {
    id: String(asset.id),
    title: asset.title,
    query: buildQuery(asset),
    sourcePlatform: sourcePlatform || '',
    sites: [],
    matchCount: 0,
    anyMatch: false,
    error: null
  };

  if (!asset.thumbnail) {
    result.error = 'Missing source thumbnail';
    return result;
  }

  const sourceHash = await hashUrl(asset.thumbnailHd || asset.thumbnail);
  if (!sourceHash) {
    result.error = 'Could not download source image for hashing';
    return result;
  }
  const sourceTokens = tokenSet(asset.title);

  // Never compare an asset against the marketplace it already lives on
  const searchTargets = (targets || []).filter((t) => t !== sourcePlatform);

  const siteResults = await mapLimit(searchTargets, 4, async (siteKey) => {
    const def = CROSS_SITE_DEFS[siteKey];
    if (!def) return null;
    const searchUrl = manualSearchUrl(siteKey, result.query);
    const base = { site: siteKey, name: def.name, color: def.color, searchUrl, found: false, considered: 0, error: null, match: null, alternates: [] };

    try {
      let candidates = [];
      if (def.kind === 'jina') {
        candidates = await searchViaJina(result.query, siteKey);
      } else if (def.kind === 'vecteezy') {
        candidates = await searchVecteezy(result.query, asset.mediaType);
      } else if (def.kind === 'shutterstock') {
        candidates = await searchShutterstock(result.query, { key: sstkKey, secret: sstkSecret });
        if (candidates === null) {
          // No API credentials — fall back to Bing's cached index
          candidates = await searchViaBing(result.query, def);
          if (candidates.length === 0) {
            base.manual = true;
            base.error = 'Add a Shutterstock API key for direct search';
            return base;
          }
        }
      } else if (def.kind === 'bing') {
        candidates = await searchViaBing(result.query, def);
        if (candidates.length === 0) {
          base.error = 'No indexed results on this site';
          return base;
        }
      } else {
        base.manual = true;
        return base;
      }

      // de-dup by thumb and cap
      const seen = new Set();
      const trimmed = [];
      for (const c of candidates) {
        if (!c.thumb || seen.has(c.thumb)) continue;
        seen.add(c.thumb);
        trimmed.push(c);
        if (trimmed.length >= maxCandidates) break;
      }
      base.considered = trimmed.length;
      if (trimmed.length === 0) return base;

      const hashes = await mapLimit(trimmed, 5, (c) => hashUrl(c.thumb));
      const scored = trimmed
        .map((c, i) => ({ ...c, ...scoreCandidate(sourceHash, sourceTokens, c, hashes[i]) }))
        .sort((a, b) => b.score - a.score);

      const best = scored[0];
      if (best && best.isMatch) {
        base.found = true;
        base.match = {
          title: best.title,
          thumb: best.thumb,
          url: best.url,
          distance: best.dist,
          score: Number(best.score.toFixed(3)),
          confidence: best.confidence
        };
        base.alternates = scored
          .slice(1, 4)
          .filter((s) => s.isMatch)
          .map((s) => ({ title: s.title, thumb: s.thumb, url: s.url, score: Number(s.score.toFixed(3)), confidence: s.confidence }));
      } else if (best) {
        base.closest = { title: best.title, thumb: best.thumb, url: best.url, distance: best.dist, score: Number(best.score.toFixed(3)) };
      }
      return base;
    } catch (err) {
      base.error = err.message || 'search failed';
      return base;
    }
  });

  result.sites = siteResults.filter(Boolean);
  result.matchCount = result.sites.filter((s) => s.found).length;
  result.anyMatch = result.matchCount > 0;
  return result;
}

export async function scanAssets(assets, opts = {}) {
  const { concurrency = 3 } = opts;
  const started = Date.now();
  const list = Array.isArray(assets) ? assets : [];
  const results = await mapLimit(list, Math.max(1, Math.min(concurrency, 6)), (asset) =>
    findCrossSiteForAsset(asset, opts)
  );

  const bySite = {};
  for (const key of opts.targets || DEFAULT_TARGETS) {
    bySite[key] = { name: CROSS_SITE_DEFS[key]?.name || key, matches: 0, scanned: 0 };
  }
  let assetsMatched = 0;
  for (const r of results) {
    if (r?.anyMatch) assetsMatched += 1;
    for (const s of r?.sites || []) {
      if (!bySite[s.site]) bySite[s.site] = { name: s.name, matches: 0, scanned: 0 };
      bySite[s.site].scanned += s.considered || 0;
      if (s.found) bySite[s.site].matches += 1;
    }
  }

  return {
    results,
    summary: {
      assetsScanned: list.length,
      assetsMatched,
      bySite,
      elapsedMs: Date.now() - started
    }
  };
}
