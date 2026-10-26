import React, { useMemo, useState } from 'react';
import {
  Globe,
  ExternalLink,
  Copy,
  Check,
  Layers,
  Info,
  ShieldCheck,
  Search,
  Tag,
  ArrowUpDown,
  Bookmark,
  BookmarkCheck,
  X,
  Wand2
} from 'lucide-react';

const TYPE_COLORS = {
  Poster: '#38bdf8',
  'Art Print': '#a855f7',
  'Wall Mural': '#f97316',
  Canvas: '#22c55e',
  Sticker: '#eab308',
  'Art Lab': '#e11d48',
  Calendar: '#14b8a6',
  Mug: '#f43f5e',
  Fashion: '#8b5cf6',
  Product: '#94a3b8'
};

function formatCount(obj) {
  return Object.entries(obj || {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}: ${v}`)
    .join(' · ');
}

export default function EuropostersTracker({
  data,
  showNotice,
  bookmarks = [],
  isBookmarked = false,
  onToggleBookmark,
  onSelectBookmark,
  onRemoveBookmark,
  onCreatePrompt
}) {
  const [filterText, setFilterText] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [copiedId, setCopiedId] = useState(null);

  const files = data?.files || [];
  const stats = data?.stats || {};
  const isAdobe = data?.via === 'adobe';

  const types = useMemo(() => {
    const set = new Set(files.map((f) => f.productType).filter(Boolean));
    return ['all', ...Array.from(set)];
  }, [files]);

  const filtered = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    return files.filter((f) => {
      if (typeFilter !== 'all' && f.productType !== typeFilter) return false;
      if (!needle) return true;
      return (
        String(f.title || '').toLowerCase().includes(needle) ||
        String(f.artist || '').toLowerCase().includes(needle) ||
        String(f.id || '').includes(needle) ||
        String(f.domain || '').toLowerCase().includes(needle)
      );
    });
  }, [files, filterText, typeFilter]);

  const copyLink = (file) => {
    const link = isAdobe && file.adobeUrl ? file.adobeUrl : file.europostersUrl || file.adobeUrl;
    if (!link) return;
    navigator.clipboard.writeText(link);
    setCopiedId(file.id);
    setTimeout(() => setCopiedId(null), 1800);
    showNotice?.(isAdobe ? 'Adobe asset link copied!' : 'Europosters product link copied!', 'info');
  };

  const createPrompt = (file) => {
    onCreatePrompt?.({
      id: file.id,
      title: file.title || '',
      keywords: file.keywords || [],
      mediaType: 'photo',
      category: file.productType || '',
      thumbnail: file.thumbnail || '',
      creator: file.artist || '',
      dimensions: file.dimensions || '',
      aspectRatio: file.aspectRatio || ''
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Header */}
      <section
        className="glass-panel"
        style={{
          padding: '18px 22px',
          borderRadius: '14px',
          border: '1px solid rgba(225, 29, 72, 0.35)',
          background: 'linear-gradient(135deg, rgba(225,29,72,0.10), rgba(56,189,248,0.06))'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg, #e11d48, #f43f5e)',
              boxShadow: '0 4px 16px rgba(225, 29, 72, 0.45)'
            }}
          >
            <Globe size={20} style={{ color: '#fff' }} />
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#f8fafc' }}>
              {data?.creatorName || 'Europosters Catalog'}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
              {isAdobe
                ? `Adobe Stock contributor catalog · Europosters Art Lab mirror · ${files.length} asset${files.length === 1 ? '' : 's'}`
                : `${data?.mode === 'creator' ? 'Public artist listings' : data?.mode === 'asset' ? 'Product lookup' : 'Catalog search'} · “${data?.query}” · ${files.length} listing${files.length === 1 ? '' : 's'} found`}
            </div>
          </div>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 10px',
              borderRadius: '999px',
              fontSize: '0.72rem',
              fontWeight: 800,
              color: '#34d399',
              border: '1px solid rgba(16,185,129,0.45)',
              background: 'rgba(16,185,129,0.10)'
            }}
          >
            <ShieldCheck size={12} /> Real listings only
          </span>
          {data?.mode === 'creator' && onToggleBookmark && (
            <button
              onClick={onToggleBookmark}
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 11px',
                borderRadius: '999px',
                fontSize: '0.72rem',
                fontWeight: 800,
                cursor: 'pointer',
                background: isBookmarked ? 'rgba(245, 158, 11, 0.18)' : 'rgba(255, 255, 255, 0.06)',
                border: `1px solid ${isBookmarked ? 'rgba(245, 158, 11, 0.5)' : 'var(--border-subtle)'}`,
                color: isBookmarked ? '#fbbf24' : 'var(--text-main)'
              }}
              title={isBookmarked ? 'Remove this contributor from bookmarks' : 'Bookmark this contributor'}
            >
              {isBookmarked ? <BookmarkCheck size={13} style={{ color: '#fbbf24' }} /> : <Bookmark size={13} />}
              {isBookmarked ? 'Bookmarked' : 'Bookmark'}
            </button>
          )}
        </div>

        {isAdobe ? (
          <div
            style={{
              marginTop: '14px',
              padding: '10px 12px',
              borderRadius: '10px',
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.30)',
              fontSize: '0.78rem',
              color: '#93c5fd',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              lineHeight: 1.5
            }}
          >
            <Info size={14} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>
              Europosters blocks automated profile reads (Cloudflare), so this profile is loaded from the
              contributor's <strong>real Adobe Stock catalog</strong> — the same catalog behind the Europosters Art
              Lab search. Downloads and views are Adobe Stock figures.{' '}
              {data?.europostersSearchUrl && (
                <a
                  href={data.europostersSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#bfdbfe', fontWeight: 800, textDecoration: 'underline' }}
                >
                  Open this profile on Europosters ↗
                </a>
              )}
            </span>
          </div>
        ) : (
          <div
            style={{
              marginTop: '14px',
              padding: '10px 12px',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.28)',
              fontSize: '0.78rem',
              color: '#fbbf24',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              lineHeight: 1.45
            }}
          >
            <Info size={14} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>
              Europosters does <strong>not publish download, sales, purchase or view counters</strong> — so we show
              none. Listings, titles, previews and product links are real (from the public Bing image index). Open a
              product page for its live price and stock.
            </span>
          </div>
        )}

        {stats?.productTypes && Object.keys(stats.productTypes).length > 0 && (
          <div style={{ marginTop: '10px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {Object.entries(stats.productTypes).map(([type, count]) => (
              <span
                key={type}
                style={{
                  padding: '3px 9px',
                  borderRadius: '999px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: TYPE_COLORS[type] || '#94a3b8',
                  border: `1px solid ${(TYPE_COLORS[type] || '#94a3b8')}55`,
                  background: `${(TYPE_COLORS[type] || '#94a3b8')}14`
                }}
              >
                {type} · {count}
              </span>
            ))}
            {stats.domains && (
              <span style={{ padding: '3px 9px', fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                {formatCount(stats.domains)}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Saved contributors */}
      {bookmarks.length > 0 && (
        <section
          className="glass-panel"
          style={{
            padding: '10px 14px',
            borderRadius: '12px',
            border: '1px solid rgba(245, 158, 11, 0.28)',
            background: 'rgba(245, 158, 11, 0.05)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap'
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '0.76rem',
              fontWeight: 800,
              color: '#fbbf24'
            }}
          >
            <Bookmark size={13} /> Saved contributors ({bookmarks.length})
          </span>
          {bookmarks.map((bm) => (
            <span
              key={`${bm.platform}_${bm.id}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 4px 3px 9px',
                borderRadius: '999px',
                background: 'rgba(245, 158, 11, 0.10)',
                border: '1px solid rgba(245, 158, 11, 0.35)'
              }}
            >
              <button
                onClick={() => onSelectBookmark?.(bm)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: '#fde68a',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
                title={`Load ${bm.name || bm.id}`}
              >
                {bm.name || bm.id}
              </button>
              <button
                onClick={(e) => onRemoveBookmark?.(bm.id, bm.platform || 'europosters', e)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 16,
                  height: 16,
                  padding: 0,
                  borderRadius: '50%',
                  background: 'rgba(0,0,0,0.25)',
                  border: 'none',
                  color: '#fca5a5',
                  cursor: 'pointer'
                }}
                title="Remove bookmark"
              >
                <X size={10} />
              </button>
            </span>
          ))}
        </section>
      )}

      {/* Filter bar */}
      <section
        className="glass-panel"
        style={{
          padding: '10px 14px',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap'
        }}
      >
        <Search size={14} style={{ color: '#f43f5e' }} />
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter by title, artist, ID or domain…"
          style={{
            padding: '6px 12px',
            borderRadius: '8px',
            background: 'rgba(10, 14, 25, 0.7)',
            border: '1px solid var(--border-subtle)',
            color: '#fff',
            fontSize: '0.82rem',
            minWidth: 240,
            flex: 1
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ArrowUpDown size={14} style={{ color: 'var(--text-dim)' }} />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              background: 'rgba(10, 14, 25, 0.85)',
              border: '1px solid var(--border-subtle)',
              color: '#fff',
              fontSize: '0.82rem'
            }}
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t === 'all' ? 'All product types' : t}
              </option>
            ))}
          </select>
        </div>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          Showing {filtered.length} of {files.length}
        </span>
      </section>

      {/* Product grid */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
          gap: '16px'
        }}
      >
        {filtered.map((file) => {
          const color = TYPE_COLORS[file.productType] || '#94a3b8';
          return (
            <div
              key={`${file.domain}_${file.id}`}
              className="glass-panel"
              style={{
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                borderRadius: '12px',
                border: '1px solid var(--border-subtle)'
              }}
            >
              <div style={{ position: 'relative', width: '100%', height: '190px', background: '#090d16' }}>
                <img
                  src={file.thumbnail}
                  alt={file.title}
                  loading="lazy"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  onError={(e) => {
                    e.currentTarget.style.opacity = 0.15;
                  }}
                />
                <span
                  style={{
                    position: 'absolute',
                    top: 8,
                    left: 8,
                    padding: '3px 8px',
                    borderRadius: '6px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    color: '#fff',
                    background: `${color}dd`,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.4)'
                  }}
                >
                  {file.productType}
                </span>
                {file.id && !String(file.id).startsWith('ep-') && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: '#fff',
                      background: 'rgba(0,0,0,0.72)',
                      border: '1px solid rgba(255,255,255,0.12)'
                    }}
                  >
                    #{file.id}
                  </span>
                )}
              </div>

              <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                <div
                  style={{
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    color: '#f8fafc',
                    lineHeight: 1.35,
                    height: '2.7em',
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical'
                  }}
                  title={file.title}
                >
                  {file.title}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', fontSize: '0.72rem' }}>
                  {file.artist && (
                    <span style={{ color: '#c084fc', display: 'flex', alignItems: 'center', gap: '3px' }}>
                      <Tag size={10} /> {file.artist}
                    </span>
                  )}
                  <span style={{ color: 'var(--text-dim)' }}>{file.domain}</span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.7rem',
                    color: 'var(--text-dim)',
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderRadius: '6px',
                    padding: '4px 8px'
                  }}
                  title={isAdobe ? 'Adobe Stock figures' : 'Europosters does not publish these counters'}
                >
                  <Layers size={11} />
                  {isAdobe && file.downloads != null ? (
                    <>
                      Downloads:{' '}
                      <strong style={{ color: '#34d399' }}>{Number(file.downloads).toLocaleString()}</strong>
                      {file.views != null && (
                        <>
                          {' '}
                          · Views:{' '}
                          <strong style={{ color: '#38bdf8' }}>{Number(file.views).toLocaleString()}</strong>
                        </>
                      )}{' '}
                      <span style={{ opacity: 0.75 }}>(Adobe)</span>
                    </>
                  ) : (
                    <>
                      Sales / downloads / views:{' '}
                      <strong style={{ color: '#94a3b8' }}>not published</strong>
                    </>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '6px', marginTop: 'auto' }}>
                  <a
                    href={isAdobe && file.adobeUrl ? file.adobeUrl : file.europostersUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary"
                    style={{
                      padding: '6px 8px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: '#fb7185',
                      borderColor: 'rgba(225, 29, 72, 0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      textDecoration: 'none'
                    }}
                  >
                    <ExternalLink size={12} /> {isAdobe ? 'View on Adobe' : 'View product'}
                  </a>
                  <button
                    onClick={() => createPrompt(file)}
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: '0.75rem', fontWeight: 700, color: '#e879f9', borderColor: 'rgba(217, 70, 239, 0.3)' }}
                    title="Generate an AI text-to-image prompt from this image"
                  >
                    <Wand2 size={12} />
                  </button>
                  <button
                    onClick={() => copyLink(file)}
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: '0.75rem', fontWeight: 700 }}
                    title="Copy product link"
                  >
                    {copiedId === file.id ? <Check size={12} style={{ color: '#34d399' }} /> : <Copy size={12} />}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {filtered.length === 0 && (
        <div
          className="glass-panel"
          style={{ padding: '36px', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.9rem' }}
        >
          No listings match this filter.
        </div>
      )}

      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textAlign: 'center', lineHeight: 1.5 }}>
        {isAdobe
          ? 'Source: Adobe Stock contributor portfolio (real) · Europosters blocks automated profile reads.'
          : 'Source: public Bing image index · previews cached by Bing.'}{' '}
        Prices, stock and reviews are shown on each product page.
      </div>
    </div>
  );
}
