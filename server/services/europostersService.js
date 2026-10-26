/**
 * Europosters / Art Lab public catalog tracker.
 *
 * IMPORTANT: Europosters does not publish download, sales, purchase or view
 * counters. Their storefront is also protected by Cloudflare, so product pages
 * cannot be fetched server-side. This service therefore uses Bing's image index
 * to return REAL public listings (title, product URL, preview, product type,
 * marketplace domain) and never invents sales or download numbers.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const EUROPOSTERS_HOST_RE = /(^|\.)europosters\.(eu|com|de|fr|it|es|nl|pl|cz|sk|at|ch|dk|se|no|fi|ro|hu|gr|pt|be|co\.uk)$/i;

function parseBingImages(html) {
  const out = [];
  const re = /<a[^>]*class="iusc"[^>]*m="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const raw = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'");
      const o = JSON.parse(raw);
      if (!o.turl || !o.purl) continue;
      out.push({ title: o.t || '', thumb: o.turl, url: o.purl, murl: o.murl || '' });
    } catch {
      /* skip malformed */
    }
  }
  return out;
}

async function bingImages(query, { first = 1 } = {}) {
  const url =
    'https://www.bing.com/images/search?q=' + encodeURIComponent(query) +
    `&form=HDRSC2&first=${first}&count=35&mkt=en-US&setlang=en-US&cc=US`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(`Bing image search failed (HTTP ${res.status})`);
  return parseBingImages(await res.text());
}

function cleanTitle(raw) {
  const parts = String(raw || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  const boilerplate =
    /^(buy (?:online )?at europosters?.*|europosters?|wall art|posters?|posters?,\s*wall art|3\s*(?:\+|\u2026|\.\.\.).*|free|art lab|marketplace|cadeaux et merch|gifts?|merch|affischer.*|affisch.*)$/i;
  const kept = parts.filter((p) => !boilerplate.test(p));
  return (kept.length ? kept : parts).slice(0, 2).join(' | ').replace(/\s+/g, ' ').trim();
}

function slugFromUrl(url) {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
    return last.replace(/-v\d+$/i, '').replace(/-/g, ' ').trim();
  } catch {
    return '';
  }
}

function extractAssetId(url) {
  const m = String(url || '').match(/-v(\d+)(?:$|[/?#])/i);
  return m ? m[1] : null;
}

function detectProductType(url, title) {
  const u = String(url || '').toLowerCase();
  if (u.includes('/wall-murals')) return 'Wall Mural';
  if (u.includes('/canvas')) return 'Canvas';
  if (u.includes('/stickers')) return 'Sticker';
  if (u.includes('/art-photo')) return 'Art Print';
  if (u.includes('/posters')) return 'Poster';
  if (u.includes('/marketplace')) return 'Art Lab';
  if (u.includes('/calendars')) return 'Calendar';
  if (u.includes('/mugs')) return 'Mug';
  if (u.includes('/fashion') || u.includes('/t-shirts')) return 'Fashion';

  const t = String(title || '').toLowerCase();
  if (t.includes('wall mural')) return 'Wall Mural';
  if (t.includes('canvas')) return 'Canvas';
  if (t.includes('sticker')) return 'Sticker';
  if (t.includes('art print')) return 'Art Print';
  if (t.includes('poster')) return 'Poster';
  if (t.includes('calendar')) return 'Calendar';
  return 'Product';
}

function extractArtist(title) {
  const t = String(title || '');
  let m = t.match(/,\s*([A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){0,3})\s*(?:\||$)/);
  if (m) return m[1].trim();
  m = t.match(/\bby\s+([A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){0,3})\b/);
  if (m) return m[1].trim();
  return null;
}

function normalizeTokens(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

async function europostersAdobeProfile(contributorId, { raw, maxPages = 1 } = {}) {
  const epSearchUrl = `https://www.europosters.ie/search/?q=${encodeURIComponent(contributorId)}`;

  try {
    const { searchTracker } = await import('./trackerService.js');
    const adobe = await searchTracker({
      platform: 'adobe',
      mode: 'creator',
      query: String(contributorId),
      maxPages: Math.max(1, Math.min(5, Number(maxPages) || 1)),
      sort: 'popular'
    });

    const files = (adobe.files || []).map((f) => ({
      ...f,
      productType: f.mediaType || 'Art Print',
      domain: 'www.europosters.ie',
      europostersUrl: epSearchUrl,
      artist: f.creator || adobe.creatorName || null
    }));

    const byType = {};
    for (const f of files) byType[f.productType] = (byType[f.productType] || 0) + 1;

    return {
      found: files.length > 0,
      platform: 'europosters',
      mode: 'creator',
      via: 'adobe',
      contributorId: String(contributorId),
      query: raw,
      creatorId: String(contributorId),
      creatorName: adobe.creatorName || `Adobe contributor ${contributorId}`,
      totalInPortfolio: adobe.totalInPortfolio ?? files.length,
      scannedCount: files.length,
      files,
      europostersSearchUrl: epSearchUrl,
      stats: {
        totalFound: files.length,
        productTypes: byType,
        realDataOnly: true,
        source: 'Adobe Stock contributor portfolio (the catalog Europosters Art Lab prints)',
        unavailableMetrics: ['europosters price', 'europosters stock'],
        note: `Europosters blocks automated profile reads (Cloudflare), so this profile is loaded from the contributor's real Adobe Stock catalog — the same catalog behind ${epSearchUrl}. Downloads and views are Adobe Stock figures.`
      }
    };
  } catch (e) {
    return {
      found: false,
      platform: 'europosters',
      mode: 'creator',
      via: 'adobe',
      contributorId: String(contributorId),
      query: raw,
      creatorId: String(contributorId),
      creatorName: `Adobe contributor ${contributorId}`,
      totalInPortfolio: 0,
      scannedCount: 0,
      files: [],
      europostersSearchUrl: epSearchUrl,
      stats: null,
      message: `Could not load the contributor catalog (${e.message}). Europosters blocks automated reads (Cloudflare) — open ${epSearchUrl} in your browser.`
    };
  }
}

/**
 * @param {object} opts
 * @param {'creator'|'keyword'|'asset'} opts.mode
 * @param {string} opts.query  artist name, artist URL, product URL, v-ID or keyword
 * @param {number} opts.maxPages  Bing result pages (35 each), 1-4
 */
export async function searchEuroposters({ mode = 'keyword', query = '', maxPages = 3 } = {}) {
  const raw = String(query || '').trim();
  if (!raw) throw new Error('Please enter an artist name, product URL/ID, or keyword.');

  const urlMatch = raw.match(/europosters\.[a-z.]+[^\s]*/i);
  const artistId = (raw.match(/artist-v(\d+)/i) || [])[1];
  const productId = (raw.match(/-v(\d+)/i) || raw.match(/^v?(\d{4,})$/i) || [])[1];
  const bareNum = raw.match(/^v?(\d{4,})$/i);
  const qFromUrl = (raw.match(/europosters\.[a-z.]+\/search\/?\?[^#]*\bq=([^&#]+)/i) || [])[1];
  const searchQ = qFromUrl ? decodeURIComponent(qFromUrl.replace(/\+/g, ' ')).trim() : '';
  const contributorId =
    searchQ && /^\d{4,}$/.test(searchQ)
      ? searchQ
      : !/-v\d+/i.test(raw) && !/artist-v/i.test(raw) && bareNum && bareNum[1].length >= 8
      ? bareNum[1]
      : null;

  if (contributorId) {
    return europostersAdobeProfile(contributorId, { raw, maxPages });
  }

  let cleanedName = raw
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (searchQ) cleanedName = searchQ;

  let queries = [];
  const detectedMode = searchQ ? 'keyword' : mode;

  if (detectedMode === 'asset' || (urlMatch && productId)) {
    const slug = slugFromUrl(raw);
    if (productId) {
      queries = [`europosters v${productId}`, slug ? `europosters ${slug}` : '', `europosters ${productId}`];
    } else {
      queries = [`europosters ${raw}`];
    }
    queries = queries.filter(Boolean);
  } else if (detectedMode === 'creator' || (urlMatch && artistId)) {
    if (artistId) queries = [`europosters artist v${artistId}`, `europosters ${cleanedName}`];
    else if (cleanedName) queries = [`europosters "${cleanedName}"`, `europosters ${cleanedName}`];
    queries = queries.filter(Boolean);
  } else {
    queries = [`europosters ${cleanedName || raw}`];
  }

  const pages = Math.max(1, Math.min(4, Number(maxPages) || 3));
  const seen = new Set();
  const collected = [];

  for (const q of queries) {
    for (let page = 0; page < pages; page += 1) {
      let items = [];
      try {
        items = await bingImages(q, { first: 1 + page * 35 });
      } catch {
        break;
      }
      if (items.length === 0) break;

      for (const item of items) {
        let host = '';
        try {
          host = new URL(item.url).hostname;
        } catch {
          continue;
        }
        if (!EUROPOSTERS_HOST_RE.test(host)) continue;
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        collected.push({ ...item, host });
      }
    }
  }

  // Asset mode: only accept the exact product ID (v123456)
  let filtered = collected;
  if ((detectedMode === 'asset' || (urlMatch && productId)) && productId) {
    const exact = collected.filter((it) => extractAssetId(it.url) === String(productId));
    if (exact.length === 0) {
      return {
        found: false,
        platform: 'europosters',
        mode: 'asset',
        query: raw,
        creatorName: 'Europosters Product',
        total: 0,
        scannedCount: 0,
        files: [],
        stats: null,
        message: `Product v${productId} was not found in the public search index. Europosters blocks automated page reads (Cloudflare), so open the product URL directly to verify it.`
      };
    }
    const seenIds = new Set();
    filtered = exact.filter((it) => {
      const id = extractAssetId(it.url);
      if (seenIds.has(id)) return false;
      seenIds.add(id);
      return true;
    });
  } else if (detectedMode === 'creator' && !artistId && !urlMatch) {
    // Soft relevance filter for creator mode
    const wanted = normalizeTokens(cleanedName);
    if (wanted.length > 0) {
      const relevant = collected.filter((it) => {
        const hay = normalizeTokens(`${it.title} ${it.url.replace(/-/g, ' ')}`);
        return wanted.some((w) => hay.includes(w));
      });
      if (relevant.length >= 3) filtered = relevant;
    }
  }

  const files = filtered.slice(0, 120).map((it, idx) => {
    const type = detectProductType(it.url, it.title);
    const id = extractAssetId(it.url) || `ep-${idx + 1}`;
    return {
      id: String(id),
      title: cleanTitle(it.title) || 'Europosters listing',
      thumbnail: it.thumb,
      thumbnailHd: it.thumb,
      originalImage: it.murl || null,
      productType: type,
      mediaType: type,
      artist: extractArtist(cleanTitle(it.title)),
      domain: it.host,
      europostersUrl: it.url,
      adobeUrl: it.url,
      currency: 'EUR',
      price: null,
      downloads: null,
      views: null,
      sales: null,
      purchaseCount: null,
      keywords: [],
      creationDate: null,
      source: 'Bing image index',
      verified: 'public listing',
      rank: idx + 1
    };
  });

  if (files.length === 0) {
    return {
      found: false,
      platform: 'europosters',
      mode: detectedMode,
      query: raw,
      creatorName: cleanedName || 'Europosters',
      total: 0,
      scannedCount: 0,
      files: [],
      stats: null,
      message:
        'No Europosters listings were found in the public search index for this query. Try the artist name, a product URL (…-v123456), or a broader keyword.'
    };
  }

  const byType = {};
  const byDomain = {};
  for (const f of files) {
    byType[f.productType] = (byType[f.productType] || 0) + 1;
    byDomain[f.domain] = (byDomain[f.domain] || 0) + 1;
  }

  return {
    found: true,
    platform: 'europosters',
    mode: detectedMode,
    query: raw,
    creatorId: artistId || '',
    creatorName:
      detectedMode === 'creator'
        ? cleanedName || `Artist ${artistId || ''}`.trim()
        : detectedMode === 'asset'
        ? 'Europosters Product'
        : 'Europosters Catalog',
    totalInPortfolio: files.length,
    scannedCount: files.length,
    files,
    stats: {
      totalFound: files.length,
      productTypes: byType,
      domains: byDomain,
      currency: 'EUR',
      realDataOnly: true,
      unavailableMetrics: ['downloads', 'views', 'sales', 'purchases', 'price'],
      note:
        'Europosters publishes product listings but not download/sales/purchase counters. Preview data comes from the public Bing image index; open a product page to see its live price and stock.'
    }
  };
}
