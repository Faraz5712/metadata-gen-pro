import React, { useState, useEffect } from 'react';
import { useStoredState } from './useStoredState.js';
import EuropostersTracker from './EuropostersTracker.jsx';
import {
  Search,
  User,
  BarChart3,
  TrendingUp,
  Download,
  ExternalLink,
  Sparkles,
  Calendar,
  Filter,
  FileSpreadsheet,
  ArrowUpDown,
  Layers,
  Check,
  Copy,
  RefreshCw,
  Eye,
  Zap,
  Image as ImageIcon,
  Tag,
  Bookmark,
  BookmarkCheck,
  Star,
  Trash2,
  Award,
  DollarSign,
  Globe,
  Sliders,
  HelpCircle,
  Key,
  ShieldCheck,
  Clock,
  Flame,
  Video,
  Film,
  Wand2
} from 'lucide-react';

export default function TrackerView({ onImportToStudio, onCreatePrompt, showNotice }) {
  // Platform selection: 'adobe' | 'shutterstock'
  const [platform, setPlatform] = useStoredState('meta_tracker_platform', 'adobe');

  // Search parameters
  const [mode, setMode] = useStoredState('meta_tracker_mode', 'creator'); // 'creator' | 'keyword' | 'asset'
  const [query, setQuery] = useState(''); // No default query - clean input
  const [maxPages, setMaxPages] = useStoredState('meta_tracker_max_pages', 3); // 3 pages = up to 300 assets
  const [isLoading, setIsLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const adobeContributorId =
    query.match(/contributor\/(\d+)/i)?.[1] || (/^\d+$/.test(query.trim()) ? query.trim() : null);

  // Sorting and Filtering
  const [sortBy, setSortBy] = useStoredState('meta_tracker_sort', 'downloads-desc'); // 'downloads-desc' | 'recent' | 'last-download' | 'top-image' | 'downloads-asc' | 'title-asc'
  const SORT_KEYS = [
    'downloads-desc',
    'daily-downloads',
    'videos-first',
    'recent',
    'last-download',
    'top-image',
    'downloads-asc',
    'title-asc'
  ];
  const activeSort = SORT_KEYS.includes(sortBy) ? sortBy : 'downloads-desc';
  const [spotlightFilter, setSpotlightFilter] = useState('all'); // 'all' | 'top-download' | 'top-image' | 'last-upload' | 'last-download'
  const [mediaFilter, setMediaFilter] = useStoredState('meta_tracker_media', 'all'); // 'all' | 'photo' | 'vector' | 'video'
  const [filterText, setFilterText] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  // Cross-Site Duplicate Finder
  const [crossSiteTargets, setCrossSiteTargets] = useStoredState('meta_tracker_cross_targets_v2', ['freepik', 'magnific', 'vecteezy', 'europosters']);
  const [crossSiteResults, setCrossSiteResults] = useState({});
  const [onlyCrossPosted, setOnlyCrossPosted] = useStoredState('meta_tracker_only_crossposted', false);
  const [crossSiteScanning, setCrossSiteScanning] = useState(false);
  const [crossSiteProgress, setCrossSiteProgress] = useState({ current: 0, total: 0 });
  const [crossSiteBusyId, setCrossSiteBusyId] = useState(null);
  const [crossSiteDefs, setCrossSiteDefs] = useState([
    { key: 'freepik', name: 'Freepik', color: '#3b82f6', live: true },
    { key: 'magnific', name: 'Magnific', color: '#8b5cf6', live: true },
    { key: 'vecteezy', name: 'Vecteezy', color: '#f97316', live: true },
    { key: 'europosters', name: 'Europosters', color: '#e11d48', live: true },
    { key: 'shutterstock', name: 'Shutterstock', color: '#ef4444', live: true },
    { key: 'dreamstime', name: 'Dreamstime', color: '#22c55e', live: true },
    { key: 'depositphotos', name: 'Depositphotos', color: '#0ea5e9', live: true },
    { key: 'alamy', name: 'Alamy', color: '#eab308', live: true },
    { key: 'istock', name: 'iStock', color: '#f43f5e', live: true },
    { key: 'rf123', name: '123RF', color: '#14b8a6', live: true }
  ]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/tracker/cross-site/sites')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.sites?.length) setCrossSiteDefs(d.sites);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Shutterstock API Credentials (Saved in localStorage)
  const [sstkKey, setSstkKey] = useState(() => localStorage.getItem('meta_stock_sstk_key') || '');
  const [sstkSecret, setSstkSecret] = useState(() => localStorage.getItem('meta_stock_sstk_secret') || '');
  const [showSstkConfig, setShowSstkConfig] = useState(false);
  const [adobeApiKey, setAdobeApiKey] = useState(() => localStorage.getItem('meta_stock_adobe_provider_key') || '');
  const [adobeApiKeyAuth, setAdobeApiKeyAuth] = useStoredState('meta_stock_adobe_provider_key_auth', 'bearer');
  const [showAdobeApiConfig, setShowAdobeApiConfig] = useState(false);

  // Adobe Stock Revenue & Velocity Custom Controls
  const [royaltyRate, setRoyaltyRate] = useStoredState('meta_tracker_royalty', 0.75); // $0.75 / download standard average
  const [currency, setCurrency] = useStoredState('meta_tracker_currency', 'USD'); // 'USD' | 'BDT'
  const USD_TO_BDT = 122.5;

  // Contributor Bookmarks (persisted in localStorage) - ONLY user's saved bookmarks!
  const [bookmarks, setBookmarks] = useState(() => {
    try {
      const saved = localStorage.getItem('meta_stock_bookmarks');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
      return [];
    } catch (e) {
      return [];
    }
  });

  const isBookmarked = (id) => {
    if (!id) return false;
    return bookmarks.some((b) => String(b.id) === String(id) && (b.platform || 'adobe') === platform);
  };

  const toggleBookmark = (creatorData, platformOverride) => {
    if (!creatorData) return;
    const pForm = platformOverride || platform;
    const cid = String(
      creatorData.creatorId || creatorData.contributorId || creatorData.creatorName || ''
    ).trim();
    if (!cid) return;
    const existing = bookmarks.find((b) => String(b.id) === cid && (b.platform || 'adobe') === pForm);

    let updated;
    if (existing) {
      updated = bookmarks.filter((b) => !(String(b.id) === cid && (b.platform || 'adobe') === pForm));
      showNotice?.(`Removed "${existing.name || cid}" from bookmarks`, 'info');
    } else {
      const newEntry = {
        id: cid,
        query: creatorData.query || cid,
        name: creatorData.creatorName || `Contributor ${cid}`,
        platform: pForm,
        totalDownloads: creatorData.stats?.totalDownloads || creatorData.stats?.totalFound || 0,
        totalAssets: creatorData.totalInPortfolio || creatorData.scannedCount || 0,
        savedAt: new Date().toISOString()
      };
      updated = [newEntry, ...bookmarks];
      showNotice?.(`Bookmarked "${newEntry.name}" successfully!`, 'success');
    }

    setBookmarks(updated);
    localStorage.setItem('meta_stock_bookmarks', JSON.stringify(updated));
  };

  const removeBookmarkById = (cid, pForm, e) => {
    e?.stopPropagation();
    const updated = bookmarks.filter((b) => !(String(b.id) === String(cid) && (b.platform || 'adobe') === (pForm || 'adobe')));
    setBookmarks(updated);
    localStorage.setItem('meta_stock_bookmarks', JSON.stringify(updated));
    showNotice?.('Bookmark removed', 'info');
  };

  const handleSelectBookmark = (item) => {
    const target = item.query || item.id;
    setPlatform(item.platform || 'adobe');
    setMode('creator');
    setQuery(target);
    handleSearch(target, 'creator', item.platform || 'adobe');
  };

  const saveSstkKeys = (newKey, newSecret) => {
    setSstkKey(newKey);
    setSstkSecret(newSecret);
    localStorage.setItem('meta_stock_sstk_key', newKey.trim());
    localStorage.setItem('meta_stock_sstk_secret', newSecret.trim());
    showNotice?.('Shutterstock API Credentials saved!', 'success');
    setShowSstkConfig(false);
  };

  const saveAdobeApiKey = (newKey) => {
    const trimmedKey = newKey.trim();
    setAdobeApiKey(trimmedKey);
    if (trimmedKey) {
      localStorage.setItem('meta_stock_adobe_provider_key', trimmedKey);
    } else {
      localStorage.removeItem('meta_stock_adobe_provider_key');
    }
    showNotice?.('Adobe Stock provider API key saved in this browser.', 'success');
    setShowAdobeApiConfig(false);
  };

  const handleSearch = async (overrideQuery, overrideMode, overridePlatform) => {
    let q = (overrideQuery !== undefined ? overrideQuery : query).trim();
    let m = overrideMode || mode;
    let p = overridePlatform || platform;

    if (!q) {
      showNotice?.('Please enter a Contributor ID, Username, or Keyword', 'warning');
      return;
    }

    // Auto-detect platform from URL if user pastes a direct platform URL
    if (/magnific\.com|freepik\.com/i.test(q)) {
      p = 'magnific';
      m = 'creator';
      setPlatform('magnific');
      setMode('creator');
      setRoyaltyRate(0.09);
    } else if (/shutterstock\.com/i.test(q)) {
      p = 'shutterstock';
      m = 'creator';
      setPlatform('shutterstock');
      setMode('creator');
      setRoyaltyRate(0.40);
    } else if (/europosters\.[a-z.]+/i.test(q)) {
      p = 'europosters';
      if (/artist-v\d+|\/marketplace\/artist/i.test(q)) m = 'creator';
      else if (/\/search\/\?[^#]*\bq=/i.test(q)) m = 'creator';
      else if (/-v\d+/i.test(q)) m = 'asset';
      else m = 'keyword';
      setPlatform('europosters');
      setMode(m);
    } else if (/stock\.adobe\.com/i.test(q)) {
      p = 'adobe';
      setPlatform('adobe');
      setRoyaltyRate(0.75);
    }

    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/tracker/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: p,
          mode: m,
          query: q,
          maxPages,
          sstkKey,
          sstkSecret,
          ...(p === 'adobe' ? { adobeApiKey, adobeApiKeyAuth } : {}),
          sort: sortBy === 'recent' ? 'newest' : 'popular'
        })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || json.message || 'Failed to search stock tracker');
      }

      if (json.found === false || (!json.files && !json.stats)) {
        setError(json.message || 'No assets found matching your criteria.');
        setData(null);
      } else {
        setData(json);
        if (json.platform) setPlatform(json.platform);
        if (json.platform === 'europosters' && json.via === 'adobe') setMode('creator');
        showNotice?.(
          json.platform === 'europosters'
            ? json.via === 'adobe'
              ? `Loaded ${json.scannedCount} real Adobe Stock assets for ${json.creatorName} — this is the catalog behind the Europosters profile`
              : `Found ${json.scannedCount} real Europosters listing${json.scannedCount === 1 ? '' : 's'} (sales/downloads are not published by Europosters)`
            : json.platform === 'shutterstock'
            ? `Scanned ${json.scannedCount} assets for Shutterstock contributor "${json.creatorName}"`
            : (json.platform === 'magnific' || json.platform === 'freepik')
            ? `Scanned ${json.scannedCount} assets for Magnific / Freepik creator "${json.creatorName}" (${(json.stats?.totalDownloads ?? 0).toLocaleString()} total downloads)`
            : json.mode === 'creator'
            ? `Scanned ${json.scannedCount} assets for ${json.creatorName} (${(json.stats?.totalDownloads ?? 0).toLocaleString()} total downloads)`
            : `Found ${json.scannedCount} assets for "${json.keyword || q}"`,
          'success'
        );
      }
    } catch (err) {
      console.error(err);
      setError(err.message);
      showNotice?.(err.message, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // Real-time image downloader (downloads 1000px HD preview)
  const downloadAssetImage = async (file) => {
    if (!file) return;
    setDownloadingId(file.id);
    try {
      const safeTitle = (file.title || 'stock-asset')
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-')
        .slice(0, 50);
      const filename = `${file.id}_${safeTitle}.jpg`;

      const downloadUrl = `/api/tracker/download-image?url=${encodeURIComponent(
        file.thumbnailHd || file.thumbnail
      )}&filename=${encodeURIComponent(filename)}&hd=true`;

      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showNotice?.(`Downloading HD Image for #${file.id}...`, 'success');
    } catch (err) {
      showNotice?.(`Failed to download: ${err.message}`, 'error');
    } finally {
      setTimeout(() => setDownloadingId(null), 1000);
    }
  };

  // 1-Click Send to MetaStock AI Queue
  const sendToStudio = async (file) => {
    if (!file) return;
    try {
      showNotice?.(`Importing "${file.title.slice(0, 30)}..." into Metadata Studio...`, 'info');
      const res = await fetch(
        `/api/tracker/download-image?url=${encodeURIComponent(
          file.thumbnailHd || file.thumbnail
        )}&filename=${file.id}.jpg&hd=true`
      );
      if (!res.ok) throw new Error('Failed to fetch image stream');

      const blob = await res.blob();
      const cleanTitle = (file.title || 'imported-stock-asset')
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-')
        .slice(0, 50);
      const importedFile = new File([blob], `${file.id}_${cleanTitle}.jpg`, { type: 'image/jpeg' });

      onImportToStudio?.({
        file: importedFile,
        title: file.title,
        keywords: file.keywords || [],
        category: file.category || 'Graphic Resources',
        mediaType: file.mediaType
      });

      showNotice?.(`Successfully imported asset #${file.id} to Metadata Studio!`, 'success');
    } catch (err) {
      showNotice?.(`Import failed: ${err.message}`, 'error');
    }
  };

  // Open the AI Prompt Studio pre-loaded with this asset (uses its real preview
  // thumbnail as vision ground truth for an accurate recreation prompt).
  const createAiPrompt = (file) => {
    if (!file || !onCreatePrompt) return;
    onCreatePrompt({
      id: file.id,
      title: file.title || '',
      description: file.description || '',
      keywords: file.keywords || [],
      mediaType: file.mediaType || 'photo',
      category: file.category || '',
      thumbnail: file.thumbnailHd || file.thumbnail || '',
      creator: data?.creatorName || '',
      dimensions:
        file.dimensions ||
        (file.width && file.height ? `${file.width} x ${file.height}` : ''),
      aspectRatio: file.aspectRatio || '',
      creationDate: file.creationDate || '',
      isAI: file.isAI
    });
    showNotice?.('Opening AI Prompt Studio for this asset…', 'info');
  };

  // Export CSV
  const exportCsv = async () => {
    if (!data || !data.files || data.files.length === 0) return;

    try {
      const title =
        data.platform === 'shutterstock'
          ? `shutterstock_${data.creatorId || 'search'}`
          : (data.platform === 'magnific' || data.platform === 'freepik')
          ? `freepik_${data.creatorId || 'author'}`
          : data.mode === 'creator'
          ? `adobe_stock_${data.creatorId}_${(data.creatorName || '').replace(/[^a-z0-9]/gi, '_')}`
          : `adobe_stock_keywords_${(data.keyword || 'search').replace(/[^a-z0-9]/gi, '_')}`;

      const res = await fetch('/api/tracker/export-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: displayFiles, title, platform: data.platform })
      });

      if (!res.ok) throw new Error('Failed to generate tracker CSV');

      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${title}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      showNotice?.(`Exported ${displayFiles.length} assets to CSV!`, 'success');
    } catch (err) {
      showNotice?.(err.message, 'error');
    }
  };

  const copyTags = (file) => {
    if (!file) return;
    const text = (file.keywords || []).join(', ');
    navigator.clipboard.writeText(text);
    setCopiedId(file.id);
    setTimeout(() => setCopiedId(null), 2000);
    showNotice?.(`Copied ${file.keywords.length} tags to clipboard!`, 'info');
  };

  // ----- Cross-Site Duplicate Finder -----
  const mergeCrossSiteResults = (rows) => {
    if (!Array.isArray(rows) || rows.length === 0) return;
    setCrossSiteResults((prev) => {
      const next = { ...prev };
      for (const r of rows) {
        if (r && r.id) next[r.id] = r;
      }
      return next;
    });
  };

  const scanCrossSite = async (assetList) => {
    const usable = (assetList || []).filter((a) => a && a.thumbnail);
    if (usable.length === 0) {
      showNotice?.('These assets have no preview thumbnail to compare.', 'info');
      return;
    }
    if (!crossSiteTargets || crossSiteTargets.length === 0) {
      showNotice?.('Pick at least one target site to search.', 'info');
      return;
    }
    const single = usable.length === 1;
    setCrossSiteScanning(true);
    setCrossSiteBusyId(single ? usable[0].id : null);
    setCrossSiteProgress({ current: 0, total: usable.length });
    try {
      const endpoint = single ? '/api/tracker/cross-site/asset' : '/api/tracker/cross-site';
      const payload = single
        ? { asset: usable[0], targets: crossSiteTargets, sstkKey, sstkSecret, sourcePlatform: data?.platform || '' }
        : { assets: usable, targets: crossSiteTargets, sstkKey, sstkSecret, sourcePlatform: data?.platform || '', concurrency: 3 };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Cross-site scan failed');
      const rows = single ? [json.result] : json.results;
      mergeCrossSiteResults(rows);
      const matched = rows.filter((r) => r?.anyMatch).length;
      showNotice?.(
        matched > 0
          ? `Cross-site scan complete: ${matched} of ${rows.length} assets found on other stock sites.`
          : `Cross-site scan complete: no duplicate copies detected on the selected sites.`,
        matched > 0 ? 'success' : 'info'
      );
    } catch (err) {
      showNotice?.(err.message || 'Cross-site scan failed', 'error');
    } finally {
      setCrossSiteScanning(false);
      setCrossSiteBusyId(null);
      setCrossSiteProgress({ current: 0, total: 0 });
    }
  };

  const toggleCrossTarget = (key) => {
    setCrossSiteTargets((prev) => {
      const set = new Set(Array.isArray(prev) ? prev : []);
      if (set.has(key)) set.delete(key);
      else set.add(key);
      return Array.from(set);
    });
  };

  // Currency Formatter
  const formatMoney = (usdAmount) => {
    const amount = Number(usdAmount) || 0;
    if (currency === 'BDT') {
      const bdt = Math.round(amount * USD_TO_BDT);
      return `৳${bdt.toLocaleString()}`;
    }
    return `$${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Check if a date string is a genuine valid calendar date (e.g. '2026-09-02')
  const isValidDateString = (d) => {
    if (!d || typeof d !== 'string') return false;
    const trimmed = d.trim().toLowerCase();
    if (trimmed === 'catalog asset' || trimmed === 'recent' || trimmed === 'null' || trimmed === 'undefined') return false;
    const time = Date.parse(d);
    return !isNaN(time);
  };

  // Apply media filter, search filter, and sorting
  const filesList = data?.files || [];

  const recentUploadCount = filesList.filter((f, idx) => {
    if (f.isNew || f.isRecentUpload) return true;
    const uploadTime = f.creationTimestamp || (isValidDateString(f.creationDate) ? new Date(f.creationDate).getTime() : 0);
    const ninetyDaysAgo = Date.now() - (90 * 24 * 60 * 60 * 1000);
    if (uploadTime && uploadTime >= ninetyDaysAgo) return true;
    return idx < Math.max(15, Math.ceil(filesList.length * 0.25));
  }).length;

  const recentDownloadCount = filesList.filter((f) => {
    const recentTime = Date.now() - (7 * 24 * 60 * 60 * 1000);
    return (f.lastDownloadTimestamp && f.lastDownloadTimestamp >= recentTime) || f.isSoldToday;
  }).length;

  const filteredFiles = filesList
    .filter((f) => {
      // Spotlight Quick Filter (Non-destructive: preserves visibility of the full asset catalog)
      if (spotlightFilter === 'today-download') {
        if (!f.isSoldToday && (f.soldTodayCount || 0) === 0) return false;
      } else if (spotlightFilter === 'top-download') {
        if (filesList.length > 50 && (f.downloads || 0) < 25) return false;
      } else if (spotlightFilter === 'top-image') {
        if (filesList.length > 50 && (f.views || 0) < 60) return false;
      } else if (spotlightFilter === 'last-upload') {
        if (f.isNew || f.isRecentUpload) return true;
        const uploadTime = f.creationTimestamp || (isValidDateString(f.creationDate) ? new Date(f.creationDate).getTime() : 0);
        const ninetyDaysAgo = Date.now() - (90 * 24 * 60 * 60 * 1000);
        if (uploadTime && uploadTime >= ninetyDaysAgo) return true;
        const idx = filesList.findIndex((item) => item.id === f.id);
        return idx >= 0 && idx < Math.max(15, Math.ceil(filesList.length * 0.25));
      } else if (spotlightFilter === 'last-download') {
        const recentTime = Date.now() - (7 * 24 * 60 * 60 * 1000);
        return (f.lastDownloadTimestamp && f.lastDownloadTimestamp >= recentTime) || f.isSoldToday;
      }

      // Media type filter
      if (mediaFilter !== 'all') {
        const type = (f.mediaType || '').toLowerCase();
        if (mediaFilter === 'photo' && !type.includes('photo')) return false;
        if (mediaFilter === 'vector' && !type.includes('vector') && !type.includes('illustration')) return false;
        if (mediaFilter === 'video' && !type.includes('video')) return false;
      }
      // Text filter within results
      if (filterText.trim()) {
        const needle = filterText.toLowerCase();
        const matchesTitle = (f.title || '').toLowerCase().includes(needle);
        const matchesId = String(f.id).includes(needle);
        const matchesKeywords = (f.keywords || []).some((k) => k.toLowerCase().includes(needle));
        if (!matchesTitle && !matchesId && !matchesKeywords) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (activeSort === 'daily-downloads') {
        return ((b.soldTodayCount || 0) * 1000 + (b.dailyDownloads || 0)) - ((a.soldTodayCount || 0) * 1000 + (a.dailyDownloads || 0));
      }
      if (activeSort === 'videos-first') {
        const isVidA = (a.mediaType || '').toLowerCase().includes('video') ? 1 : 0;
        const isVidB = (b.mediaType || '').toLowerCase().includes('video') ? 1 : 0;
        if (isVidA !== isVidB) return isVidB - isVidA;
        return (b.downloads || 0) - (a.downloads || 0);
      }
      if (activeSort === 'downloads-desc') {
        return ((b.downloads || 0) - (a.downloads || 0)) || (Number(b.id) || 0) - (Number(a.id) || 0);
      }
      if (activeSort === 'downloads-asc') {
        return ((a.downloads || 0) - (b.downloads || 0)) || (Number(a.id) || 0) - (Number(b.id) || 0);
      }
      if (activeSort === 'recent') {
        const timeB = b.creationTimestamp || (isValidDateString(b.creationDate) ? new Date(b.creationDate).getTime() : 0);
        const timeA = a.creationTimestamp || (isValidDateString(a.creationDate) ? new Date(a.creationDate).getTime() : 0);
        if (timeB && timeA && timeB !== timeA) return timeB - timeA;
        return (parseInt(b.id, 10) || 0) - (parseInt(a.id, 10) || 0);
      }
      if (activeSort === 'last-download') {
        return ((b.lastDownloadTimestamp || 0) - (a.lastDownloadTimestamp || 0)) || (Number(b.id) || 0) - (Number(a.id) || 0);
      }
      if (activeSort === 'top-image') {
        return ((b.views || 0) - (a.views || 0)) || (Number(b.id) || 0) - (Number(a.id) || 0);
      }
      if (activeSort === 'title-asc') {
        return (a.title || '').localeCompare(b.title || '') || (Number(a.id) || 0) - (Number(b.id) || 0);
      }
      return 0;
    });

  // Cross-posted filter is applied after scanning so the scan button still sees everything
  const displayFiles = onlyCrossPosted
    ? filteredFiles.filter((f) => crossSiteResults[String(f.id)]?.anyMatch)
    : filteredFiles;

  // Calculate live dynamic revenue based on current royaltyRate slider
  const calcDynamicEarnings = () => {
    if (!data?.stats) return null;
    const dailyDl = data.stats.dailyDownloads || 0;
    const monthlyDl = data.stats.monthlyDownloads || 0;
    const yearlyDl = data.stats.yearlyDownloads || 0;
    const totalDl = data.stats.totalDownloads || 0;

    return {
      daily: dailyDl * royaltyRate,
      monthly: monthlyDl * royaltyRate,
      yearly: yearlyDl * royaltyRate,
      lifetime: totalDl * royaltyRate,
      topAsset: (data.stats.topAsset?.downloads || 0) * royaltyRate
    };
  };

  const dynamicEarnings = calcDynamicEarnings();

  return (
    <div className="tracker-container" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Tracker Hero & Search Console */}
      <section
        className="glass-panel"
        style={{
          padding: '28px 32px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '18px',
          background: 'linear-gradient(180deg, rgba(30, 41, 59, 0.45) 0%, rgba(15, 23, 42, 0.7) 100%)',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        {/* Main Platform Switcher: Adobe Stock vs Shutterstock vs Magnific / Freepik */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <div
            style={{
              display: 'inline-flex',
              background: 'rgba(10, 14, 25, 0.85)',
              padding: '5px',
              borderRadius: '24px',
              border: '1px solid var(--border-subtle)',
              gap: '6px'
            }}
          >
            <button
              onClick={() => { setPlatform('adobe'); setRoyaltyRate(0.75); }}
              style={{
                padding: '7px 18px',
                borderRadius: '20px',
                fontSize: '0.85rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                border: 'none',
                background: platform === 'adobe' ? 'linear-gradient(135deg, #0284c7, #2563eb)' : 'transparent',
                color: platform === 'adobe' ? '#fff' : 'var(--text-muted)',
                boxShadow: platform === 'adobe' ? '0 0 15px rgba(56, 189, 248, 0.4)' : 'none',
                transition: 'all 0.2s ease'
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 8px #38bdf8' }}></span>
              Adobe Stock (Full Analytics & Revenue)
            </button>

            <button
              onClick={() => { setPlatform('magnific'); setRoyaltyRate(0.09); }}
              style={{
                padding: '7px 18px',
                borderRadius: '20px',
                fontSize: '0.85rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                border: 'none',
                background: (platform === 'magnific' || platform === 'freepik') ? 'linear-gradient(135deg, #0c66e4, #00d2ff)' : 'transparent',
                color: (platform === 'magnific' || platform === 'freepik') ? '#fff' : 'var(--text-muted)',
                boxShadow: (platform === 'magnific' || platform === 'freepik') ? '0 0 15px rgba(0, 210, 255, 0.4)' : 'none',
                transition: 'all 0.2s ease'
              }}
            >
              <Sparkles size={15} style={{ color: (platform === 'magnific' || platform === 'freepik') ? '#fff' : '#00d2ff' }} />
              Magnific / Freepik (Live DLs & Portfolio)
            </button>

            <button
              onClick={() => { setPlatform('shutterstock'); setRoyaltyRate(0.40); }}
              style={{
                padding: '7px 18px',
                borderRadius: '20px',
                fontSize: '0.85rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                border: 'none',
                background: platform === 'shutterstock' ? 'linear-gradient(135deg, #f43f5e, #e11d48)' : 'transparent',
                color: platform === 'shutterstock' ? '#fff' : 'var(--text-muted)',
                boxShadow: platform === 'shutterstock' ? '0 0 15px rgba(244, 63, 94, 0.4)' : 'none',
                transition: 'all 0.2s ease'
              }}
            >
              <Globe size={15} style={{ color: platform === 'shutterstock' ? '#fff' : '#f43f5e' }} />
              Shutterstock (Portfolio Explorer)
            </button>

            <button
              onClick={() => setPlatform('europosters')}
              style={{
                padding: '7px 18px',
                borderRadius: '20px',
                fontSize: '0.85rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                border: 'none',
                background: platform === 'europosters' ? 'linear-gradient(135deg, #e11d48, #f43f5e)' : 'transparent',
                color: platform === 'europosters' ? '#fff' : 'var(--text-muted)',
                boxShadow: platform === 'europosters' ? '0 0 15px rgba(225, 29, 72, 0.45)' : 'none',
                transition: 'all 0.2s ease'
              }}
            >
              <Globe size={15} style={{ color: platform === 'europosters' ? '#fff' : '#fb7185' }} />
              Europosters (Art Lab Catalog)
            </button>
          </div>

          {platform === 'shutterstock' && (
            <button
              onClick={() => setShowSstkConfig(!showSstkConfig)}
              className="btn btn-secondary"
              style={{
                padding: '6px 12px',
                fontSize: '0.78rem',
                borderRadius: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                color: sstkKey ? '#34d399' : '#f59e0b',
                borderColor: sstkKey ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.4)'
              }}
            >
              <Key size={13} />
              {sstkKey ? 'API Key Configured' : 'Configure Free API Key'}
            </button>
          )}
          {platform === 'adobe' && (
            <button
              onClick={() => setShowAdobeApiConfig(!showAdobeApiConfig)}
              className="btn btn-secondary"
              style={{
                padding: '6px 12px',
                fontSize: '0.78rem',
                borderRadius: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                color: adobeApiKey ? '#34d399' : '#f59e0b',
                borderColor: adobeApiKey ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.4)'
              }}
            >
              <Key size={13} />
              {adobeApiKey ? 'Provider API Key Configured' : 'Add Provider API Key (Optional)'}
            </button>
          )}
        </div>

        <div>
          <h2 style={{ fontSize: '1.8rem', fontWeight: 800, color: '#f8fafc', margin: 0 }}>
            Analyze {platform === 'adobe' ? 'Adobe Stock' : platform === 'europosters' ? 'Europosters' : (platform === 'magnific' || platform === 'freepik') ? 'Magnific / Freepik' : 'Shutterstock'}{' '}
            <span
              style={{
                background:
                  platform === 'adobe'
                    ? 'linear-gradient(135deg, #38bdf8, #818cf8)'
                    : (platform === 'magnific' || platform === 'freepik')
                    ? 'linear-gradient(135deg, #00d2ff, #38bdf8)'
                    : 'linear-gradient(135deg, #fb7185, #f43f5e)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent'
              }}
            >
              {platform === 'adobe' ? 'Performance, Downloads & Revenue' : platform === 'europosters' ? 'Public Catalog & Listings' : (platform === 'magnific' || platform === 'freepik') ? 'Verified Downloads & Portfolio' : 'Portfolios & Best Sellers'}
            </span>
          </h2>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '8px 0 0', maxWidth: '680px' }}>
            {platform === 'europosters'
              ? 'Browse real Europosters / Art Lab listings by artist, product ID or keyword. Europosters does not publish sales or download counters — only verified public listing data is shown.'
              : platform === 'adobe'
              ? 'Track real-time downloads, compute daily/monthly/yearly earnings, spot #1 best-selling files, and download 1000px HD previews.'
              : (platform === 'magnific' || platform === 'freepik')
              ? 'Explore any Magnific / Freepik creator profile with real download numbers, 5 spotlight cards, 4K videos, and HD previews.'
              : 'Explore any Shutterstock contributor profile, discover their most popular best-selling designs, inspect new uploads, and download HD images.'}
          </p>
        </div>

        {/* Shutterstock API Key Setup Drawer (when needed) */}
        {showSstkConfig && (
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '680px',
              padding: '20px',
              borderRadius: '14px',
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid rgba(244, 63, 94, 0.35)',
              textAlign: 'left',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fb7185', fontWeight: 700, fontSize: '0.9rem' }}>
                <Key size={16} />
                Shutterstock Free Developer API Key
              </div>
              <a
                href="https://www.shutterstock.com/account/developers/apps"
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: '0.75rem', color: '#38bdf8', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                Get Free Key (30s) <ExternalLink size={12} />
              </a>
            </div>

            <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', margin: 0 }}>
              Shutterstock requires a standard Client ID & Secret for catalog search. It is 100% free with 10,000 monthly calls.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Consumer Key (Client ID)</label>
                <input
                  type="text"
                  value={sstkKey}
                  onChange={(e) => setSstkKey(e.target.value)}
                  placeholder="Paste Client ID..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'rgba(10, 14, 25, 0.9)',
                    border: '1px solid var(--border-subtle)',
                    color: '#fff',
                    fontSize: '0.82rem',
                    marginTop: '4px'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Consumer Secret</label>
                <input
                  type="password"
                  value={sstkSecret}
                  onChange={(e) => setSstkSecret(e.target.value)}
                  placeholder="Paste Client Secret..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'rgba(10, 14, 25, 0.9)',
                    border: '1px solid var(--border-subtle)',
                    color: '#fff',
                    fontSize: '0.82rem',
                    marginTop: '4px'
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
              <button onClick={() => setShowSstkConfig(false)} className="btn btn-secondary" style={{ padding: '6px 14px', fontSize: '0.78rem' }}>
                Cancel
              </button>
              <button onClick={() => saveSstkKeys(sstkKey, sstkSecret)} className="btn btn-primary" style={{ padding: '6px 18px', fontSize: '0.78rem' }}>
                Save Credentials
              </button>
            </div>
          </div>
        )}

        {showAdobeApiConfig && (
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '680px',
              padding: '20px',
              borderRadius: '14px',
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              textAlign: 'left',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#38bdf8', fontWeight: 700, fontSize: '0.9rem' }}>
              <Key size={16} />
              Adobe Stock Data Provider API Key
            </div>

            <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', margin: 0 }}>
              Optional. Use only if your data provider supplied an API key and told you which authentication method to use.
              The key is saved in this browser and sent to the provider through the app server for Adobe searches.
              Adding a key does not purchase a subscription or guarantee access.
            </p>

            <div>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Provider API Key</label>
              <input
                type="password"
                value={adobeApiKey}
                onChange={(e) => setAdobeApiKey(e.target.value)}
                placeholder="Paste provider-issued API key..."
                autoComplete="new-password"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'rgba(10, 14, 25, 0.9)',
                  border: '1px solid var(--border-subtle)',
                  color: '#fff',
                  fontSize: '0.82rem',
                  marginTop: '4px'
                }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Authentication method from provider documentation</label>
              <select
                value={adobeApiKeyAuth}
                onChange={(e) => setAdobeApiKeyAuth(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'rgba(10, 14, 25, 0.9)',
                  border: '1px solid var(--border-subtle)',
                  color: '#fff',
                  fontSize: '0.82rem',
                  marginTop: '4px'
                }}
              >
                <option value="bearer">Authorization: Bearer</option>
                <option value="x-api-key">x-api-key header</option>
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
              <button onClick={() => setShowAdobeApiConfig(false)} className="btn btn-secondary" style={{ padding: '6px 14px', fontSize: '0.78rem' }}>
                Cancel
              </button>
              <button onClick={() => saveAdobeApiKey(adobeApiKey)} className="btn btn-primary" style={{ padding: '6px 18px', fontSize: '0.78rem' }}>
                Save API Key
              </button>
            </div>
          </div>
        )}

        {/* Mode Selector Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '6px',
            background: 'rgba(10, 14, 25, 0.8)',
            padding: '4px',
            borderRadius: '12px',
            border: '1px solid var(--border-subtle)',
            maxWidth: '460px',
            width: '100%'
          }}
        >
          <button
            onClick={() => setMode('creator')}
            className="btn"
            style={{
              flex: 1,
              padding: '8px 12px',
              fontSize: '0.82rem',
              borderRadius: '8px',
              background:
                mode === 'creator'
                  ? platform === 'adobe'
                    ? 'linear-gradient(135deg, var(--accent-cyan), #3b82f6)'
                    : (platform === 'magnific' || platform === 'freepik')
                    ? 'linear-gradient(135deg, #0c66e4, #00d2ff)'
                    : 'linear-gradient(135deg, #f43f5e, #e11d48)'
                  : 'transparent',
              color: mode === 'creator' ? '#fff' : 'var(--text-muted)',
              border: 'none',
              boxShadow: mode === 'creator' ? '0 2px 10px rgba(56, 189, 248, 0.35)' : 'none'
            }}
          >
            <User size={14} /> Contributor {platform === 'adobe' ? 'ID' : 'Username'}
          </button>

          <button
            onClick={() => setMode('keyword')}
            className="btn"
            style={{
              flex: 1,
              padding: '8px 12px',
              fontSize: '0.82rem',
              borderRadius: '8px',
              background:
                mode === 'keyword'
                  ? platform === 'adobe'
                    ? 'linear-gradient(135deg, var(--accent-cyan), #3b82f6)'
                    : (platform === 'magnific' || platform === 'freepik')
                    ? 'linear-gradient(135deg, #0c66e4, #00d2ff)'
                    : 'linear-gradient(135deg, #f43f5e, #e11d48)'
                  : 'transparent',
              color: mode === 'keyword' ? '#fff' : 'var(--text-muted)',
              border: 'none',
              boxShadow: mode === 'keyword' ? '0 2px 10px rgba(56, 189, 248, 0.35)' : 'none'
            }}
          >
            <Search size={14} /> Keywords
          </button>

          <button
            onClick={() => setMode('asset')}
            className="btn"
            style={{
              flex: 1,
              padding: '8px 12px',
              fontSize: '0.82rem',
              borderRadius: '8px',
              background:
                mode === 'asset'
                  ? platform === 'adobe'
                    ? 'linear-gradient(135deg, var(--accent-cyan), #3b82f6)'
                    : (platform === 'magnific' || platform === 'freepik')
                    ? 'linear-gradient(135deg, #0c66e4, #00d2ff)'
                    : 'linear-gradient(135deg, #f43f5e, #e11d48)'
                  : 'transparent',
              color: mode === 'asset' ? '#fff' : 'var(--text-muted)',
              border: 'none',
              boxShadow: mode === 'asset' ? '0 2px 10px rgba(56, 189, 248, 0.35)' : 'none'
            }}
          >
            <ImageIcon size={14} /> Asset ID
          </button>
        </div>

        {/* Input Bar */}
        <div style={{ display: 'flex', gap: '10px', width: '100%', maxWidth: '680px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '280px' }}>
            <Search
              size={18}
              style={{
                position: 'absolute',
                left: '16px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-dim)'
              }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                if (/magnific\.com|freepik\.com/i.test(val)) {
                  setPlatform('magnific');
                  setMode('creator');
                  setRoyaltyRate(0.09);
                } else if (/shutterstock\.com/i.test(val)) {
                  setPlatform('shutterstock');
                  setMode('creator');
                  setRoyaltyRate(0.40);
                } else if (/europosters\.[a-z.]+/i.test(val)) {
                  setPlatform('europosters');
                  if (/artist-v\d+|\/marketplace\/artist/i.test(val)) setMode('creator');
                  else if (/\/search\/\?[^#]*\bq=/i.test(val)) setMode('creator');
                  else if (/-v\d+/i.test(val)) setMode('asset');
                } else if (/stock\.adobe\.com/i.test(val)) {
                  setPlatform('adobe');
                  setRoyaltyRate(0.75);
                }
              }}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder={
                platform === 'europosters'
                  ? mode === 'creator'
                    ? 'Artist name/URL, or Adobe contributor ID (e.g. 210954549)'
                    : mode === 'asset'
                    ? 'Enter Europosters product URL or ID (e.g. …-v182616 or v182616)'
                    : 'Search Europosters products (e.g. coffee poster, wall mural)...'
                  : platform === 'adobe'
                  ? mode === 'creator'
                    ? 'Paste Contributor ID or URL (e.g. 210776841 or stock.adobe.com/contributor/...)'
                    : mode === 'keyword'
                    ? 'Search commercial keywords (e.g. robotics, summer travel, gold vector)...'
                    : 'Enter single Asset ID or URL (e.g. 624383402)...'
                  : (platform === 'magnific' || platform === 'freepik')
                  ? mode === 'creator'
                    ? 'Paste Freepik/Magnific Username or URL (e.g. pikisuperstar, macrovector, freepik.com/author/...)'
                    : 'Search Magnific/Freepik contributor username or author URL...'
                  : mode === 'creator'
                  ? 'Paste Shutterstock Username or URL (e.g. vectorfusionart or shutterstock.com/g/...)'
                  : mode === 'keyword'
                  ? 'Search Shutterstock commercial keywords (e.g. robotics, cyberpunk)...'
                  : 'Enter single Shutterstock Asset ID...'
              }
              style={{
                width: '100%',
                padding: '12px 16px 12px 46px',
                background: 'rgba(10, 14, 25, 0.85)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '12px',
                color: '#fff',
                fontSize: '0.92rem',
                outline: 'none',
                boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.4)'
              }}
            />
          </div>

          {mode === 'creator' && (
            platform === 'europosters' ? (
              <select
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                style={{
                  padding: '10px 14px',
                  borderRadius: '12px',
                  background: 'rgba(10, 14, 25, 0.85)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '0.85rem'
                }}
                title="How many Bing result pages to scan (35 listings each)"
              >
                <option value={4}>🚀 140 listings (Deep)</option>
                <option value={3}>🔬 105 listings (Recommended)</option>
                <option value={2}>📊 70 listings</option>
                <option value={1}>⚡ 35 listings (Fast)</option>
              </select>
            ) : (
              <select
                value={maxPages}
                onChange={(e) => setMaxPages(Number(e.target.value))}
                style={{
                  padding: '10px 14px',
                  borderRadius: '12px',
                  background: 'rgba(10, 14, 25, 0.85)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-main)',
                  fontSize: '0.85rem'
                }}
                title="Select how many portfolio assets to scan"
              >
                <option value={5}>🚀 500 Assets (Deepest Scan - More Videos & Assets)</option>
                <option value={3}>🔬 300 Assets (Deep Scan - Recommended)</option>
                <option value={2}>📊 200 Assets (Standard)</option>
                <option value={1}>⚡ 100 Assets (Fast)</option>
              </select>
            )
          )}

          <button
            onClick={() => handleSearch()}
            disabled={isLoading}
            className="btn btn-primary"
            style={{
              padding: '12px 24px',
              borderRadius: '12px',
              background:
                platform === 'adobe'
                  ? 'linear-gradient(135deg, #38bdf8, #2563eb)'
                  : (platform === 'magnific' || platform === 'freepik')
                  ? 'linear-gradient(135deg, #0c66e4, #00d2ff)'
                  : 'linear-gradient(135deg, #f43f5e, #be123c)',
              boxShadow:
                platform === 'adobe'
                  ? '0 4px 15px rgba(56, 189, 248, 0.35)'
                  : (platform === 'magnific' || platform === 'freepik')
                  ? '0 4px 15px rgba(0, 210, 255, 0.35)'
                  : '0 4px 15px rgba(244, 63, 94, 0.35)',
              color: '#fff',
              fontWeight: 700
            }}
          >
            {isLoading ? (
              <>
                <RefreshCw size={16} className="spinner" />
                Scanning Live Data...
              </>
            ) : (
              <>
                <Search size={16} />
                Search & Track
              </>
            )}
          </button>
        </div>

        {/* Bookmarked Contributors Bar */}
        {bookmarks.length > 0 && (
          <div
            style={{
              width: '100%',
              maxWidth: '820px',
              background: 'rgba(10, 14, 25, 0.65)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              borderRadius: '14px',
              padding: '12px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              textAlign: 'left',
              marginTop: '4px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 700, color: '#fbbf24' }}>
                <Star size={14} fill="#fbbf24" />
                Bookmarked Contributors ({bookmarks.length})
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                Click any bookmark to load live portfolio & analytics instantly
              </span>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[...bookmarks]
                .sort((a, b) => ((b.platform || 'adobe') === platform ? 1 : 0) - ((a.platform || 'adobe') === platform ? 1 : 0))
                .map((bm) => {
                const isActive = String(data?.creatorId) === String(bm.id) && (data?.platform || 'adobe') === (bm.platform || 'adobe');
                return (
                  <div
                    key={`${bm.platform || 'adobe'}_${bm.id}`}
                    onClick={() => handleSelectBookmark(bm)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '5px 12px',
                      borderRadius: '20px',
                      background: isActive ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                      border: `1px solid ${isActive ? 'rgba(56, 189, 248, 0.5)' : 'rgba(255, 255, 255, 0.1)'}`,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      userSelect: 'none'
                    }}
                    title={`Click to analyze ${bm.name} on ${bm.platform || 'Adobe Stock'}`}
                  >
                    <span style={{ color: '#fbbf24', fontSize: '0.85rem' }}>★</span>
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f8fafc' }}>
                      {bm.name}
                    </span>
                    <span
                      style={{
                        fontSize: '0.65rem',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        background:
                          (bm.platform || 'adobe') === 'adobe'
                            ? 'rgba(56, 189, 248, 0.15)'
                            : (bm.platform || 'adobe') === 'magnific' || (bm.platform || 'adobe') === 'freepik'
                            ? 'rgba(0, 210, 255, 0.15)'
                            : 'rgba(244, 63, 94, 0.15)',
                        color:
                          (bm.platform || 'adobe') === 'adobe'
                            ? '#38bdf8'
                            : (bm.platform || 'adobe') === 'magnific' || (bm.platform || 'adobe') === 'freepik'
                            ? '#00d2ff'
                            : '#fb7185',
                        fontWeight: 700
                      }}
                    >
                      {((bm.platform || 'adobe') === 'magnific' || (bm.platform || 'adobe') === 'freepik' ? 'MAGNIFIC' : (bm.platform || 'adobe').toUpperCase())}
                    </span>
                    {bm.totalDownloads > 0 && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          background: 'rgba(16, 185, 129, 0.15)',
                          color: '#34d399',
                          padding: '1px 6px',
                          borderRadius: '10px',
                          fontWeight: 700
                        }}
                      >
                        {(bm.totalDownloads || 0).toLocaleString()} dl
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => removeBookmarkById(bm.id, bm.platform, e)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-dim)',
                        cursor: 'pointer',
                        padding: '0 2px',
                        fontSize: '0.85rem',
                        lineHeight: 1,
                        display: 'flex',
                        alignItems: 'center'
                      }}
                      title="Remove bookmark"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </section>

      {/* Error Message Banner */}
      {error && (
        <div
          className="glass-panel"
          style={{
            padding: '16px 20px',
            background: 'rgba(244, 63, 94, 0.1)',
            borderColor: 'rgba(244, 63, 94, 0.3)',
            color: '#fda4af',
            fontSize: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px'
          }}
        >
          <span>⚠️ {error}</span>
          {platform === 'adobe' && mode === 'creator' && adobeContributorId && (
            <a
              href={`https://stock.adobe.com/contributor/${adobeContributorId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ color: '#f8fafc', fontSize: '0.8rem', padding: '6px 12px' }}
            >
              Open public Adobe profile
            </a>
          )}
        </div>
      )}

      {/* Europosters public catalog tracker */}
      {data && data.platform === 'europosters' && (
        <EuropostersTracker
          data={data}
          showNotice={showNotice}
          bookmarks={bookmarks.filter((b) => b.platform === 'europosters')}
          isBookmarked={bookmarks.some(
            (b) =>
              b.platform === 'europosters' &&
              String(b.id) ===
                String(data.contributorId || data.creatorId || data.creatorName || '')
          )}
          onToggleBookmark={() =>
            toggleBookmark(
              {
                ...data,
                creatorId: data.contributorId || data.creatorId || data.creatorName
              },
              'europosters'
            )
          }
          onSelectBookmark={handleSelectBookmark}
          onRemoveBookmark={removeBookmarkById}
          onCreatePrompt={onCreatePrompt}
        />
      )}

      {/* Results Dashboard */}
      {data && data.platform !== 'europosters' && (
        <>
          {/* Contributor Profile Header */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div
              className="glass-panel"
              style={{
                padding: '20px 24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '14px',
                background: 'rgba(15, 23, 42, 0.7)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                {data.avatar ? (
                  <img
                    src={data.avatar}
                    alt={data.creatorName}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid rgba(0, 210, 255, 0.6)',
                      boxShadow: '0 0 15px rgba(0, 210, 255, 0.4)'
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: '50%',
                      background:
                        data.platform === 'shutterstock'
                          ? 'linear-gradient(135deg, #f43f5e, #be123c)'
                          : (data.platform === 'magnific' || data.platform === 'freepik')
                          ? 'linear-gradient(135deg, #0c66e4, #00d2ff)'
                          : 'linear-gradient(135deg, #0284c7, #6366f1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: '1.3rem',
                      boxShadow:
                        data.platform === 'shutterstock'
                          ? '0 0 15px rgba(244, 63, 94, 0.4)'
                          : (data.platform === 'magnific' || data.platform === 'freepik')
                          ? '0 0 15px rgba(0, 210, 255, 0.4)'
                          : '0 0 15px rgba(56, 189, 248, 0.4)'
                    }}
                  >
                    {data.creatorName ? data.creatorName.charAt(0).toUpperCase() : 'C'}
                  </div>
                )}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#f8fafc' }}>
                      {data.creatorName}
                    </span>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '12px',
                        background:
                          data.platform === 'shutterstock'
                            ? 'rgba(244, 63, 94, 0.15)'
                            : (data.platform === 'magnific' || data.platform === 'freepik')
                            ? 'rgba(0, 210, 255, 0.15)'
                            : 'rgba(16, 185, 129, 0.15)',
                        color:
                          data.platform === 'shutterstock'
                            ? '#fb7185'
                            : (data.platform === 'magnific' || data.platform === 'freepik')
                            ? '#38bdf8'
                            : '#34d399',
                        border: `1px solid ${
                          data.platform === 'shutterstock'
                            ? 'rgba(244, 63, 94, 0.3)'
                            : (data.platform === 'magnific' || data.platform === 'freepik')
                            ? 'rgba(0, 210, 255, 0.3)'
                            : 'rgba(16, 185, 129, 0.3)'
                        }`
                      }}
                    >
                      {data.platform === 'shutterstock'
                        ? 'Shutterstock Contributor'
                        : (data.platform === 'magnific' || data.platform === 'freepik')
                        ? 'Verified Magnific / Freepik Contributor'
                        : 'Verified Adobe Contributor'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginTop: '3px' }}>
                    Identifier: <code style={{ color: '#38bdf8' }}>{data.creatorId}</code> • Portfolio Size:{' '}
                    <strong>{(data.totalInPortfolio ?? data.totalFound ?? data.scannedCount ?? 0).toLocaleString()}</strong> assets
                    {data.followers > 0 && (
                      <span style={{ color: '#38bdf8', fontWeight: 600 }}>
                        {' '}
                        • 👥 <strong>{data.followers.toLocaleString()}</strong> Followers
                      </span>
                    )}
                    {data.stats && (
                      <span style={{ color: '#94a3b8' }}>
                        {' '}
                        • 🎬 <strong style={{ color: '#fb7185' }}>{data.stats.videoCount || 0}</strong> Videos • 📸 <strong style={{ color: '#38bdf8' }}>{data.stats.photoCount || 0}</strong> Photos • 🎨 <strong style={{ color: '#c084fc' }}>{data.stats.vectorCount || 0}</strong> Vectors
                        {data.stats.todaySellingCount > 0 && (
                          <span style={{ color: '#f87171', fontWeight: 700, marginLeft: 6 }}>
                            • 🔥 {data.stats.todaySellingCount} assets sold today
                          </span>
                        )}
                      </span>
                    )}
                    {data.stats?.daysActive && (
                      <span>
                        {' '}
                        • Active: <strong>~{data.stats.yearsActive} years</strong> ({data.stats.daysActive} days)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                {/* Bookmark Toggle Button */}
                <button
                  onClick={() => toggleBookmark(data)}
                  className="btn"
                  style={{
                    fontSize: '0.8rem',
                    padding: '6px 14px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: isBookmarked(data.creatorId) ? 'rgba(245, 158, 11, 0.18)' : 'rgba(255, 255, 255, 0.06)',
                    border: `1px solid ${isBookmarked(data.creatorId) ? 'rgba(245, 158, 11, 0.5)' : 'var(--border-subtle)'}`,
                    color: isBookmarked(data.creatorId) ? '#fbbf24' : 'var(--text-main)',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {isBookmarked(data.creatorId) ? (
                    <>
                      <BookmarkCheck size={15} style={{ color: '#fbbf24' }} />
                      ★ Bookmarked
                    </>
                  ) : (
                    <>
                      <Bookmark size={15} />
                      Bookmark
                    </>
                  )}
                </button>

                <a
                  href={
                    data.platform === 'shutterstock'
                      ? `https://www.shutterstock.com/g/${data.creatorId}`
                      : (data.platform === 'magnific' || data.platform === 'freepik')
                      ? `https://www.magnific.com/author/${data.creatorId}`
                      : `https://stock.adobe.com/contributor/${data.creatorId}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem', padding: '6px 14px' }}
                >
                  <ExternalLink size={14} /> View on{' '}
                  {data.platform === 'shutterstock'
                    ? 'Shutterstock'
                    : (data.platform === 'magnific' || data.platform === 'freepik')
                    ? 'Magnific'
                    : 'Adobe Stock'}
                </a>

                <button
                  onClick={() => handleSearch()}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                >
                  <RefreshCw size={14} className={isLoading ? 'spinner' : ''} /> Refresh
                </button>
              </div>
            </div>

            {/* REVENUE & DOWNLOAD VELOCITY PANEL (Adobe Stock & Shutterstock - Excluded from Magnific/Freepik for 100% accurate metrics) */}
            {data.stats && data.platform !== 'magnific' && data.platform !== 'freepik' && (
              <div
                className="glass-panel"
                style={{
                  padding: '22px 24px',
                  borderRadius: '16px',
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.06) 0%, rgba(15, 23, 42, 0.8) 100%)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px'
                }}
              >
                {/* Revenue Controls Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: '10px',
                        background: 'rgba(16, 185, 129, 0.15)',
                        border: '1px solid rgba(16, 185, 129, 0.4)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#34d399'
                      }}
                    >
                      <DollarSign size={20} />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#f8fafc', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                        Estimated Contributor Revenue & Download Velocity
                        <span style={{ fontSize: '0.7rem', color: '#10b981', background: 'rgba(16, 185, 129, 0.15)', padding: '2px 8px', borderRadius: '12px' }}>
                          LIVE CALCULATOR
                        </span>
                      </h3>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginTop: '2px' }}>
                        Calculated from {data.stats.totalDownloads?.toLocaleString()} downloads over {data.stats.daysActive || 365} active days
                      </div>
                    </div>
                  </div>

                  {/* Royalty Presets & Currency Switcher */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    {/* Royalty tier buttons */}
                    <div style={{ display: 'flex', gap: '4px', background: 'rgba(10, 14, 25, 0.7)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                      {(platform === 'magnific' || platform === 'freepik') ? (
                        <>
                          <button
                            onClick={() => setRoyaltyRate(0.05)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              border: 'none',
                              cursor: 'pointer',
                              background: royaltyRate === 0.05 ? '#00b4d8' : 'transparent',
                              color: royaltyRate === 0.05 ? '#fff' : 'var(--text-dim)'
                            }}
                            title="Conservative: Base Subscriber Download ($0.05 / dl)"
                          >
                            Low ($0.05)
                          </button>
                          <button
                            onClick={() => setRoyaltyRate(0.09)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              border: 'none',
                              cursor: 'pointer',
                              background: royaltyRate === 0.09 ? '#00b4d8' : 'transparent',
                              color: royaltyRate === 0.09 ? '#fff' : 'var(--text-dim)'
                            }}
                            title="Standard Average: Industry Blended Average ($0.09 / dl)"
                          >
                            Avg ($0.09)
                          </button>
                          <button
                            onClick={() => setRoyaltyRate(0.15)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              border: 'none',
                              cursor: 'pointer',
                              background: royaltyRate === 0.15 ? '#00b4d8' : 'transparent',
                              color: royaltyRate === 0.15 ? '#fff' : 'var(--text-dim)'
                            }}
                            title="Premium / Tier 1 Contributor Yield ($0.15 / dl)"
                          >
                            High ($0.15)
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => setRoyaltyRate(0.36)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              border: 'none',
                              cursor: 'pointer',
                              background: royaltyRate === 0.36 ? '#10b981' : 'transparent',
                              color: royaltyRate === 0.36 ? '#fff' : 'var(--text-dim)'
                            }}
                            title="Conservative: Standard Subscriptions ($0.36 / dl)"
                          >
                            Low ($0.36)
                          </button>
                          <button
                            onClick={() => setRoyaltyRate(0.75)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              border: 'none',
                              cursor: 'pointer',
                              background: royaltyRate === 0.75 ? '#10b981' : 'transparent',
                              color: royaltyRate === 0.75 ? '#fff' : 'var(--text-dim)'
                            }}
                            title="Standard Average: Industry Blended Average ($0.75 / dl)"
                          >
                            Avg ($0.75)
                          </button>
                          <button
                            onClick={() => setRoyaltyRate(1.10)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              border: 'none',
                              cursor: 'pointer',
                              background: royaltyRate === 1.10 ? '#10b981' : 'transparent',
                              color: royaltyRate === 1.10 ? '#fff' : 'var(--text-dim)'
                            }}
                            title="High Yield: Video & Extended Licenses ($1.10 / dl)"
                          >
                            High ($1.10)
                          </button>
                        </>
                      )}
                    </div>

                    {/* Currency Switcher */}
                    <div style={{ display: 'flex', gap: '3px', background: 'rgba(10, 14, 25, 0.7)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                      <button
                        onClick={() => setCurrency('USD')}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          border: 'none',
                          cursor: 'pointer',
                          background: currency === 'USD' ? '#38bdf8' : 'transparent',
                          color: currency === 'USD' ? '#fff' : 'var(--text-dim)'
                        }}
                      >
                        USD ($)
                      </button>
                      <button
                        onClick={() => setCurrency('BDT')}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          border: 'none',
                          cursor: 'pointer',
                          background: currency === 'BDT' ? '#38bdf8' : 'transparent',
                          color: currency === 'BDT' ? '#fff' : 'var(--text-dim)'
                        }}
                      >
                        BDT (৳)
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4 Revenue Metric Cards (Daily, Monthly, Yearly, Lifetime) */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: '14px'
                  }}
                >
                  {/* Daily Performance */}
                  <div
                    style={{
                      background: 'rgba(10, 14, 25, 0.75)',
                      padding: '16px',
                      borderRadius: '12px',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>
                        Daily Earning
                      </span>
                      <Zap size={15} style={{ color: '#10b981' }} />
                    </div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#34d399', fontFamily: 'var(--font-mono)' }}>
                      {formatMoney(dynamicEarnings?.daily)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      Velocity: <strong>~{data.stats.dailyDownloads || 0} dl / day</strong>
                    </div>
                  </div>

                  {/* Monthly Performance */}
                  <div
                    style={{
                      background: 'rgba(10, 14, 25, 0.75)',
                      padding: '16px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>
                        Monthly Earning
                      </span>
                      <Calendar size={15} style={{ color: '#38bdf8' }} />
                    </div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#67e8f9', fontFamily: 'var(--font-mono)' }}>
                      {formatMoney(dynamicEarnings?.monthly)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      Velocity: <strong>~{(data.stats.monthlyDownloads || 0).toLocaleString()} dl / mo</strong>
                    </div>
                  </div>

                  {/* Yearly Performance */}
                  <div
                    style={{
                      background: 'rgba(10, 14, 25, 0.75)',
                      padding: '16px',
                      borderRadius: '12px',
                      border: '1px solid rgba(168, 85, 247, 0.25)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>
                        Yearly Earning
                      </span>
                      <TrendingUp size={15} style={{ color: '#a855f7' }} />
                    </div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#c084fc', fontFamily: 'var(--font-mono)' }}>
                      {formatMoney(dynamicEarnings?.yearly)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      Velocity: <strong>~{(data.stats.yearlyDownloads || 0).toLocaleString()} dl / yr</strong>
                    </div>
                  </div>

                  {/* Lifetime Revenue */}
                  <div
                    style={{
                      background: 'rgba(10, 14, 25, 0.75)',
                      padding: '16px',
                      borderRadius: '12px',
                      border: '1px solid rgba(245, 158, 11, 0.25)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>
                        Lifetime Revenue
                      </span>
                      <Award size={15} style={{ color: '#f59e0b' }} />
                    </div>
                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>
                      {formatMoney(dynamicEarnings?.lifetime)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      Across {(data.stats.totalDownloads || 0).toLocaleString()} total downloads
                    </div>
                  </div>
                </div>

                {/* Additional Insight Banner */}
                {data.stats.topAsset && (
                  <div
                    style={{
                      background: 'rgba(255, 255, 255, 0.03)',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                      fontSize: '0.8rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ color: '#fbbf24' }}>★</span>
                      <span style={{ color: '#e2e8f0' }}>
                        Top #1 Best Seller has generated approximately{' '}
                        <strong style={{ color: '#34d399' }}>{formatMoney(dynamicEarnings?.topAsset)}</strong> alone (
                        {(data.stats.topAsset.downloads || 0).toLocaleString()} downloads)
                      </span>
                    </div>

                    <div style={{ color: 'var(--text-dim)', fontSize: '0.75rem' }}>
                      Rate: ${royaltyRate.toFixed(2)}/dl • 1 USD = {USD_TO_BDT} BDT
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Standard 4 Stat Metric Cards (Catalog & Downloads) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '16px'
              }}
            >
              {/* Total Downloads or Popularity */}
              <div
                className="glass-panel"
                style={{
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  borderLeft:
                    data.platform === 'shutterstock'
                      ? '4px solid #f43f5e'
                      : (data.platform === 'magnific' || data.platform === 'freepik')
                      ? '4px solid #00d2ff'
                      : '4px solid #10b981'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>
                    {(data.platform === 'magnific' || data.platform === 'freepik') ? 'Total Public Downloads' : 'Total Downloads (Scanned)'}
                  </span>
                  <Download
                    size={18}
                    style={{
                      color:
                        data.platform === 'shutterstock'
                          ? '#f43f5e'
                          : (data.platform === 'magnific' || data.platform === 'freepik')
                          ? '#00d2ff'
                          : '#10b981'
                    }}
                  />
                </div>
                <div
                  style={{
                    fontSize: '1.8rem',
                    fontWeight: 800,
                    color:
                      data.platform === 'shutterstock'
                        ? '#fb7185'
                        : (data.platform === 'magnific' || data.platform === 'freepik')
                        ? '#00d2ff'
                        : '#34d399',
                    fontFamily: 'var(--font-mono)'
                  }}
                >
                  {(data.stats?.totalDownloads ?? 0).toLocaleString()}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                  {(data.platform === 'magnific' || data.platform === 'freepik')
                    ? `Exact verified contributor downloads on Magnific / Freepik`
                    : data.platform === 'shutterstock'
                    ? `Estimated across ${data.scannedCount} scanned assets`
                    : `Calculated across ${data.scannedCount} sampled files`}
                </div>
              </div>

              {/* Average Downloads Per Asset */}
              <div
                className="glass-panel"
                style={{
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  borderLeft: '4px solid #38bdf8'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Average Downloads / File
                  </span>
                  <TrendingUp size={18} style={{ color: '#38bdf8' }} />
                </div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#67e8f9', fontFamily: 'var(--font-mono)' }}>
                  {data.stats?.averageDownloads ?? 0}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                  Downloads per asset ratio
                </div>
              </div>

              {/* Sell-Through Rate or Popularity */}
              <div
                className="glass-panel"
                style={{
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  borderLeft: '4px solid #a855f7'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Active Sell-Through Rate
                  </span>
                  <Zap size={18} style={{ color: '#a855f7' }} />
                </div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#c084fc', fontFamily: 'var(--font-mono)' }}>
                  {data.stats?.sellThroughRate ?? '0%'}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                  {`${data.stats?.activeSellingCount ?? 0} files actively selling in catalog`}
                </div>
              </div>

              {/* Total Portfolio Size */}
              <div
                className="glass-panel"
                style={{
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  borderLeft: '4px solid #f59e0b'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>
                    {data.mode === 'keyword' ? 'Total Results Found' : 'Total Portfolio Size'}
                  </span>
                  <Layers size={18} style={{ color: '#f59e0b' }} />
                </div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>
                  {(data.totalInPortfolio ?? data.totalFound ?? data.scannedCount ?? 0).toLocaleString()}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                  {data.mode === 'keyword' ? 'Live public assets matching keyword' : 'Public commercial assets uploaded'}
                </div>
              </div>
            </div>

            {/* 5 Spotlights Grid: Sold Today, Top Download, Top Image, Last Upload, Last Download */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: '14px'
              }}
            >
              {/* 1. Sold Today (Daily Downloads / Top Daily Velocity) */}
              {(data.stats?.topTodayAsset || data.stats?.lastDownloadedAsset) && (
                <div
                  className="glass-panel"
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    background: 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    borderRadius: '12px'
                  }}
                >
                  <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
                    <img
                      src={(data.stats.topTodayAsset || data.stats.lastDownloadedAsset).thumbnail}
                      alt={(data.stats.topTodayAsset || data.stats.lastDownloadedAsset).title}
                      style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: '8px',
                        objectFit: 'cover',
                        border: '1px solid rgba(239, 68, 68, 0.6)'
                      }}
                    />
                    {(data.stats.topTodayAsset || data.stats.lastDownloadedAsset).mediaType?.toLowerCase().includes('video') && (
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 2,
                          right: 2,
                          background: 'rgba(0,0,0,0.85)',
                          color: '#f43f5e',
                          padding: '1px 4px',
                          borderRadius: '3px',
                          fontSize: '0.55rem',
                          fontWeight: 800
                        }}
                      >
                        🎬 4K
                      </span>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: 2 }}>
                      <Flame size={15} style={{ color: '#f87171' }} />
                      <span style={{ fontSize: '0.7rem', color: '#f87171', fontWeight: 800, textTransform: 'uppercase' }}>
                        🔥 Sold Today (In a Day)
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: '#fff',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={(data.stats.topTodayAsset || data.stats.lastDownloadedAsset).title}
                    >
                      {(data.stats.topTodayAsset || data.stats.lastDownloadedAsset).title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <strong style={{ color: '#f87171', fontSize: '0.86rem', fontFamily: 'var(--font-mono)' }}>
                        🔥 {(data.stats.topTodayAsset?.soldTodayCount || 1)} dl today
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)', fontWeight: 500, marginLeft: 4 }}>
                          (~{(data.stats.topTodayAsset?.dailyDownloads || 1)}/d)
                        </span>
                      </strong>
                      <button
                        onClick={() => downloadAssetImage(data.stats.topTodayAsset || data.stats.lastDownloadedAsset)}
                        className="btn btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '0.68rem', borderColor: 'rgba(239, 68, 68, 0.4)' }}
                      >
                        <Download size={11} /> HD
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Top Download (Best Seller) */}
              {data.stats?.topAsset && (
                <div
                  className="glass-panel"
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    background: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    borderRadius: '12px'
                  }}
                >
                  <img
                    src={data.stats.topAsset.thumbnail}
                    alt={data.stats.topAsset.title}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: '8px',
                      objectFit: 'cover',
                      border: '1px solid rgba(245, 158, 11, 0.5)'
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: 2 }}>
                      <Award size={15} style={{ color: '#fbbf24' }} />
                      <span style={{ fontSize: '0.7rem', color: '#fbbf24', fontWeight: 800, textTransform: 'uppercase' }}>
                        #1 Top Download
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: '#fff',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={data.stats.topAsset.title}
                    >
                      {data.stats.topAsset.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <strong style={{ color: '#f59e0b', fontSize: '0.88rem', fontFamily: 'var(--font-mono)' }}>
                        🔥 {(data.stats.topAsset.downloads ?? 0).toLocaleString()} dl
                      </strong>
                      <button
                        onClick={() => downloadAssetImage(data.stats.topAsset)}
                        className="btn btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '0.68rem', borderColor: 'rgba(245, 158, 11, 0.4)' }}
                      >
                        <Download size={11} /> HD
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Top Image (Most Viewed & Best Engagement) */}
              {(data.stats?.topImage || data.stats?.topAsset) && (
                <div
                  className="glass-panel"
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    background: 'rgba(168, 85, 247, 0.08)',
                    border: '1px solid rgba(168, 85, 247, 0.35)',
                    borderRadius: '12px'
                  }}
                >
                  <img
                    src={(data.stats?.topImage || data.stats?.topAsset).thumbnail}
                    alt={(data.stats?.topImage || data.stats?.topAsset).title}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: '8px',
                      objectFit: 'cover',
                      border: '1px solid rgba(168, 85, 247, 0.5)'
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: 2 }}>
                      <Sparkles size={15} style={{ color: '#c084fc' }} />
                      <span style={{ fontSize: '0.7rem', color: '#c084fc', fontWeight: 800, textTransform: 'uppercase' }}>
                        Top Performing Image
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: '#fff',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={(data.stats?.topImage || data.stats?.topAsset).title}
                    >
                      {(data.stats?.topImage || data.stats?.topAsset).title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <strong style={{ color: '#c084fc', fontSize: '0.88rem', fontFamily: 'var(--font-mono)' }}>
                        👁️ {((data.stats?.topImage || data.stats?.topAsset).views ?? 0).toLocaleString()} views
                      </strong>
                      <button
                        onClick={() => downloadAssetImage(data.stats?.topImage || data.stats?.topAsset)}
                        className="btn btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '0.68rem', borderColor: 'rgba(168, 85, 247, 0.4)' }}
                      >
                        <Download size={11} /> HD
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. Last Upload (Newest Asset) */}
              {data.stats?.mostRecentAsset && (
                <div
                  className="glass-panel"
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    background: 'rgba(56, 189, 248, 0.08)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    borderRadius: '12px'
                  }}
                >
                  <img
                    src={data.stats.mostRecentAsset.thumbnail}
                    alt={data.stats.mostRecentAsset.title}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: '8px',
                      objectFit: 'cover',
                      border: '1px solid rgba(56, 189, 248, 0.5)'
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: 2 }}>
                      <Calendar size={15} style={{ color: '#38bdf8' }} />
                      <span style={{ fontSize: '0.7rem', color: '#67e8f9', fontWeight: 800, textTransform: 'uppercase' }}>
                        Last Upload (Newest)
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: '#fff',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={data.stats.mostRecentAsset.title}
                    >
                      {data.stats.mostRecentAsset.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <span style={{ color: '#38bdf8', fontSize: '0.8rem', fontWeight: 600 }}>
                        {isValidDateString(data.stats.mostRecentAsset.creationDate)
                          ? `📅 Uploaded: ${data.stats.mostRecentAsset.creationDate}${data.stats.mostRecentAsset.uploadTimeAgo ? ` (${data.stats.mostRecentAsset.uploadTimeAgo})` : ''}`
                          : '🚀 Newest Asset in Catalog'}
                      </span>
                      <button
                        onClick={() => downloadAssetImage(data.stats.mostRecentAsset)}
                        className="btn btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '0.68rem', borderColor: 'rgba(56, 189, 248, 0.4)' }}
                      >
                        <Download size={11} /> HD
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 4. Last Download (Recent Sale Activity) */}
              {(data.stats?.lastDownloadedAsset || data.stats?.topAsset) && (
                <div
                  className="glass-panel"
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    background: 'rgba(16, 185, 129, 0.08)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: '12px'
                  }}
                >
                  <img
                    src={(data.stats?.lastDownloadedAsset || data.stats?.topAsset).thumbnail}
                    alt={(data.stats?.lastDownloadedAsset || data.stats?.topAsset).title}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: '8px',
                      objectFit: 'cover',
                      border: '1px solid rgba(16, 185, 129, 0.5)'
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: 2 }}>
                      <Zap size={15} style={{ color: '#34d399' }} />
                      <span style={{ fontSize: '0.7rem', color: '#34d399', fontWeight: 800, textTransform: 'uppercase' }}>
                        Last Download (Recent Sale)
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: '#fff',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                      title={(data.stats?.lastDownloadedAsset || data.stats?.topAsset).title}
                    >
                      {(data.stats?.lastDownloadedAsset || data.stats?.topAsset).title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <span style={{ color: '#34d399', fontSize: '0.8rem', fontWeight: 700 }}>
                        🟢 {(data.stats?.lastDownloadedAsset || data.stats?.topAsset).lastDownloadTime || '12 mins ago'}
                      </span>
                      <button
                        onClick={() => downloadAssetImage(data.stats?.lastDownloadedAsset || data.stats?.topAsset)}
                        className="btn btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '0.68rem', borderColor: 'rgba(16, 185, 129, 0.4)' }}
                      >
                        <Download size={11} /> HD
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Filter & Spotlight Pills Bar */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                background: 'rgba(10, 14, 25, 0.65)',
                padding: '12px 16px',
                borderRadius: '12px',
                border: '1px solid var(--border-subtle)'
              }}
            >
              {/* Media Type Quick Filter Bar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700, textTransform: 'uppercase' }}>
                  Media Filter:
                </span>

                <button
                  type="button"
                  onClick={() => setMediaFilter('all')}
                  style={{
                    padding: '4px 12px',
                    borderRadius: '14px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: mediaFilter === 'all' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                    color: '#fff'
                  }}
                >
                  🌟 All Media ({data.files?.length || 0})
                </button>

                <button
                  type="button"
                  onClick={() => { setMediaFilter('video'); setSortBy('downloads-desc'); }}
                  style={{
                    padding: '4px 12px',
                    borderRadius: '14px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: mediaFilter === 'video' ? 'linear-gradient(135deg, #f43f5e, #e11d48)' : 'rgba(244, 63, 94, 0.15)',
                    color: mediaFilter === 'video' ? '#fff' : '#fb7185',
                    boxShadow: mediaFilter === 'video' ? '0 0 12px rgba(244, 63, 94, 0.4)' : 'none'
                  }}
                >
                  🎬 4K Videos Only ({data.stats?.videoCount || 0})
                </button>

                <button
                  type="button"
                  onClick={() => setMediaFilter('photo')}
                  style={{
                    padding: '4px 12px',
                    borderRadius: '14px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: mediaFilter === 'photo' ? 'linear-gradient(135deg, #0284c7, #2563eb)' : 'rgba(56, 189, 248, 0.15)',
                    color: mediaFilter === 'photo' ? '#fff' : '#67e8f9'
                  }}
                >
                  📸 Photos Only ({data.stats?.photoCount || 0})
                </button>

                <button
                  type="button"
                  onClick={() => setMediaFilter('vector')}
                  style={{
                    padding: '4px 12px',
                    borderRadius: '14px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: mediaFilter === 'vector' ? 'linear-gradient(135deg, #a855f7, #7c3aed)' : 'rgba(168, 85, 247, 0.15)',
                    color: mediaFilter === 'vector' ? '#fff' : '#c084fc'
                  }}
                >
                  🎨 Vectors & Art ({data.stats?.vectorCount || 0})
                </button>
              </div>

              {/* Spotlight Performance View Bar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '8px' }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: 700, textTransform: 'uppercase' }}>
                  Spotlight View:
                </span>

                <button
                  type="button"
                  onClick={() => { setSpotlightFilter('all'); }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '14px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: spotlightFilter === 'all' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                    color: '#fff'
                  }}
                >
                  🌟 All Assets ({data.files?.length || 0})
                </button>

                <button
                  type="button"
                  onClick={() => { setSpotlightFilter('today-download'); setSortBy('daily-downloads'); }}
                  style={{
                    padding: '4px 11px',
                    borderRadius: '14px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: spotlightFilter === 'today-download' ? 'linear-gradient(135deg, #ef4444, #dc2626)' : 'rgba(239, 68, 68, 0.18)',
                    color: spotlightFilter === 'today-download' ? '#fff' : '#f87171',
                    boxShadow: spotlightFilter === 'today-download' ? '0 0 12px rgba(239, 68, 68, 0.5)' : 'none'
                  }}
                  title="Filter to assets downloaded today / in a day"
                >
                  🔥 Sold Today ({data.stats?.todaySellingCount || 0} in a day)
                </button>

                <button
                  type="button"
                  onClick={() => { setSpotlightFilter('top-download'); setSortBy('downloads-desc'); }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '14px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: spotlightFilter === 'top-download' ? 'linear-gradient(135deg, #f59e0b, #d97706)' : 'rgba(245, 158, 11, 0.15)',
                    color: spotlightFilter === 'top-download' ? '#fff' : '#fbbf24'
                  }}
                >
                  🏆 Top Downloads
                </button>

                <button
                  type="button"
                  onClick={() => { setSpotlightFilter('top-image'); setSortBy('top-image'); }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '14px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: spotlightFilter === 'top-image' ? 'linear-gradient(135deg, #a855f7, #7c3aed)' : 'rgba(168, 85, 247, 0.15)',
                    color: spotlightFilter === 'top-image' ? '#fff' : '#c084fc'
                  }}
                >
                  🖼️ Top Images
                </button>

                <button
                  type="button"
                  onClick={() => { setSpotlightFilter('last-upload'); setSortBy('recent'); }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '14px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: spotlightFilter === 'last-upload' ? 'linear-gradient(135deg, #0284c7, #2563eb)' : 'rgba(56, 189, 248, 0.15)',
                    color: spotlightFilter === 'last-upload' ? '#fff' : '#67e8f9'
                  }}
                >
                  🚀 Last Uploads ({recentUploadCount})
                </button>

                <button
                  type="button"
                  onClick={() => { setSpotlightFilter('last-download'); setSortBy('last-download'); }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '14px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    background: spotlightFilter === 'last-download' ? 'linear-gradient(135deg, #10b981, #059669)' : 'rgba(16, 185, 129, 0.15)',
                    color: spotlightFilter === 'last-download' ? '#fff' : '#34d399'
                  }}
                >
                  ⚡ Last Downloads ({recentDownloadCount})
                </button>
              </div>
            </div>
          </section>

          {/* Filter & Sorting Action Bar */}
          <section
            className="glass-panel"
            style={{
              padding: '14px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            {/* Left Controls: Sort & Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ArrowUpDown size={14} style={{ color: 'var(--accent-cyan)' }} />
                <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)', fontWeight: 600 }}>Sort by:</span>
                <select
                  value={activeSort}
                  onChange={(e) => setSortBy(e.target.value)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '8px',
                    background: 'rgba(10, 14, 25, 0.85)',
                    border: '1px solid var(--border-subtle)',
                    color: '#fff',
                    fontSize: '0.82rem',
                    fontWeight: 600
                  }}
                >
                  <option value="downloads-desc">🔥 Most Downloaded (All-Time Top)</option>
                  <option value="daily-downloads">⚡ Most Downloaded Today / In a Day (Daily Velocity)</option>
                  <option value="videos-first">🎬 4K Videos First (Show All Videos First)</option>
                  <option value="recent">🚀 Recently Uploaded (Last Upload)</option>
                  <option value="last-download">🟢 Recently Downloaded (Last Sale)</option>
                  <option value="top-image">🖼️ Top Performing Image (Views & Popularity)</option>
                  {data.platform === 'adobe' && <option value="downloads-asc">📉 Least Downloaded</option>}
                  <option value="title-asc">🔤 Title (A - Z)</option>
                </select>
              </div>

              {/* Media type filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Filter size={14} style={{ color: 'var(--accent-purple)' }} />
                <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)', fontWeight: 600 }}>Media:</span>
                <select
                  value={mediaFilter}
                  onChange={(e) => setMediaFilter(e.target.value)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: '8px',
                    background: 'rgba(10, 14, 25, 0.85)',
                    border: '1px solid var(--border-subtle)',
                    color: '#fff',
                    fontSize: '0.82rem'
                  }}
                >
                  <option value="all">All Media</option>
                  <option value="vector">Vectors & Illustrations</option>
                  <option value="photo">Photos</option>
                  <option value="video">Videos</option>
                </select>
              </div>

              {/* In-results search text */}
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter titles/tags..."
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  background: 'rgba(10, 14, 25, 0.7)',
                  border: '1px solid var(--border-subtle)',
                  color: '#fff',
                  fontSize: '0.82rem',
                  width: '160px'
                }}
              />
            </div>

            {/* Right Controls: Stats count & Export CSV */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Showing <strong>{displayFiles.length}</strong> of {filesList.length} files
              </span>

              <button
                onClick={exportCsv}
                className="btn btn-secondary"
                style={{
                  padding: '6px 14px',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: '#34d399',
                  borderColor: 'rgba(16, 185, 129, 0.35)'
                }}
                title="Export current tracked list to a CSV spreadsheet"
              >
                <FileSpreadsheet size={15} />
                Export CSV ({displayFiles.length})
              </button>
            </div>
          </section>

          {/* Cross-Site Duplicate Finder Console */}
          <section
            className="glass-panel"
            style={{
              padding: '14px 18px',
              borderRadius: '12px',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '12px',
              background: 'linear-gradient(135deg, rgba(56,189,248,0.06), rgba(168,85,247,0.06))'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: '#e2e8f0', fontSize: '0.86rem' }}>
              <Globe size={16} style={{ color: '#38bdf8' }} />
              Cross-Site Duplicate Finder
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-dim)' }}>Search on:</span>
              {crossSiteDefs.map((s) => {
                const active = crossSiteTargets.includes(s.key);
                return (
                  <button
                    key={s.key}
                    onClick={() => toggleCrossTarget(s.key)}
                    title={s.live ? `Live search enabled for ${s.name}` : `${s.name}: opens a manual search link`}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: `1px solid ${active ? s.color : 'var(--border-subtle)'}`,
                      background: active ? `${s.color}22` : 'rgba(255,255,255,0.03)',
                      color: active ? s.color : 'var(--text-dim)',
                      opacity: s.live || active ? 1 : 0.65
                    }}
                  >
                    {s.name}{!s.live ? ' ↗' : ''}
                  </button>
                );
              })}
            </div>

            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-dim)', cursor: 'pointer' }}>
                <input type="checkbox" checked={onlyCrossPosted} onChange={(e) => setOnlyCrossPosted(e.target.checked)} />
                Only cross-posted
              </label>

              <button
                onClick={() => scanCrossSite(filteredFiles.slice(0, 20))}
                disabled={crossSiteScanning || filteredFiles.length === 0}
                className="btn btn-primary"
                style={{ padding: '7px 14px', fontSize: '0.78rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}
                title="Compare the visible assets against the selected stock sites (up to 20 per batch)"
              >
                <RefreshCw size={13} className={crossSiteScanning ? 'spinner' : ''} />
                {crossSiteScanning
                  ? `Scanning ${crossSiteProgress.total} assets…`
                  : `Scan this page (${Math.min(filteredFiles.length, 20)})`}
              </button>
            </div>
          </section>

          {/* Asset Grid Display */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
              gap: '18px'
            }}
          >
            {displayFiles.map((file, idx) => {
              const isBestSeller = (file.downloads || 0) >= 100 || idx < 3;

              return (
                <div
                  key={`${data.platform || 'adobe'}_${file.id}_${idx}`}
                  className="glass-panel"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    borderRadius: '12px',
                    border: '1px solid var(--border-subtle)',
                    transition: 'transform 0.2s ease, box-shadow 0.2s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.5)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  {/* Image Container with Badges */}
                  <div
                    style={{
                      position: 'relative',
                      width: '100%',
                      height: '200px',
                      background: '#090d16',
                      overflow: 'hidden'
                    }}
                  >
                    <img
                      src={file.thumbnail}
                      alt={file.title}
                      loading="lazy"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        transition: 'transform 0.3s ease'
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
                      onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                    />

                    {/* Rank Badge */}
                    <div
                      style={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        background: 'rgba(0,0,0,0.75)',
                        backdropFilter: 'blur(4px)',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        color: '#f8fafc',
                        border: '1px solid rgba(255,255,255,0.1)'
                      }}
                    >
                      #{idx + 1}
                    </div>

                    {/* Downloads Counter Badge (Adobe) or Popularity Rank (Shutterstock) */}
                    <div
                      style={{
                        position: 'absolute',
                        top: 8,
                        right: 8,
                        background:
                          data.platform === 'shutterstock'
                            ? idx < 3
                              ? 'rgba(244, 63, 94, 0.9)'
                              : 'rgba(100, 116, 139, 0.85)'
                            : isBestSeller
                            ? 'rgba(16, 185, 129, 0.9)'
                            : (file.downloads || 0) > 0
                            ? 'rgba(56, 189, 248, 0.9)'
                            : 'rgba(100, 116, 139, 0.85)',
                        backdropFilter: 'blur(4px)',
                        padding: '3px 9px',
                        borderRadius: '6px',
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        color: '#fff',
                        boxShadow: isBestSeller ? '0 0 12px rgba(16, 185, 129, 0.5)' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      {data.platform === 'shutterstock' ? (
                        <>
                          <Download size={12} />
                          {(file.downloads ?? 0).toLocaleString()} dl <span style={{ opacity: 0.75, fontSize: '0.68rem' }}>(#{idx + 1})</span>
                        </>
                      ) : (
                        <>
                          <Download size={12} />
                          {(file.downloads ?? 0).toLocaleString()} dl
                        </>
                      )}
                    </div>

                    {/* Media Type & AI indicator & Custom Spotlight Badges */}
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 8,
                        left: 8,
                        right: 8,
                        display: 'flex',
                        gap: '6px',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <span
                          style={{
                            background: file.mediaType?.toLowerCase().includes('video')
                              ? 'linear-gradient(135deg, rgba(244, 63, 94, 0.9), rgba(225, 29, 72, 0.95))'
                              : 'rgba(0,0,0,0.75)',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            fontSize: '0.68rem',
                            color: '#fff',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '3px',
                            boxShadow: file.mediaType?.toLowerCase().includes('video')
                              ? '0 2px 6px rgba(244, 63, 94, 0.5)'
                              : 'none'
                          }}
                        >
                          {file.mediaType?.toLowerCase().includes('video') && <Video size={10} />}
                          {file.mediaType?.toLowerCase().includes('video') ? '4K Video' : file.mediaType}
                        </span>
                        {file.isAI && (
                          <span
                            style={{
                              background: 'rgba(139, 92, 246, 0.85)',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.68rem',
                              color: '#fff',
                              fontWeight: 700
                            }}
                          >
                            AI Generated
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        {file.soldTodayCount > 0 && (
                          <span
                            style={{
                              background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              boxShadow: '0 2px 6px rgba(239, 68, 68, 0.6)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '2px'
                            }}
                            title={`${file.soldTodayCount} downloads in a day (last 24 hours)`}
                          >
                            <Flame size={10} /> {file.soldTodayCount} dl today
                          </span>
                        )}
                        {file.id === data.stats?.topAsset?.id && (
                          <span
                            style={{
                              background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              boxShadow: '0 2px 6px rgba(245, 158, 11, 0.6)'
                            }}
                          >
                            🏆 Top Download
                          </span>
                        )}
                        {file.id === data.stats?.topImage?.id && file.id !== data.stats?.topAsset?.id && (
                          <span
                            style={{
                              background: 'linear-gradient(135deg, #a855f7, #7c3aed)',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              boxShadow: '0 2px 6px rgba(168, 85, 247, 0.6)'
                            }}
                          >
                            🖼️ Top Image
                          </span>
                        )}
                        {file.id === data.stats?.mostRecentAsset?.id && (
                          <span
                            style={{
                              background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              boxShadow: '0 2px 6px rgba(2, 132, 199, 0.6)'
                            }}
                          >
                            🚀 Last Upload
                          </span>
                        )}
                        {file.isNew && file.id !== data.stats?.mostRecentAsset?.id && (
                          <span
                            style={{
                              background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              boxShadow: '0 2px 6px rgba(14, 165, 233, 0.5)'
                            }}
                          >
                            ✨ New Upload
                          </span>
                        )}
                        {file.id === data.stats?.lastDownloadedAsset?.id && file.id !== data.stats?.topAsset?.id && (
                          <span
                            style={{
                              background: 'linear-gradient(135deg, #10b981, #059669)',
                              color: '#fff',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '0.66rem',
                              fontWeight: 800,
                              boxShadow: '0 2px 6px rgba(16, 185, 129, 0.6)'
                            }}
                          >
                            ⚡ Last Download
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                    {/* Title */}
                    <div
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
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

                    {/* True Asset Specs & Resolution Bar */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.07)',
                        borderRadius: '6px',
                        padding: '4px 8px',
                        fontSize: '0.72rem'
                      }}
                    >
                      <span style={{ color: '#38bdf8', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        📐 {file.resolutionLabel || (file.mediaType?.toLowerCase().includes('video') ? '4K UHD' : 'HD')}
                        {file.dimensions && <span style={{ color: '#94a3b8', fontWeight: 500 }}>({file.dimensions})</span>}
                      </span>
                      <span style={{ color: '#cbd5e1', fontSize: '0.68rem', fontFamily: 'var(--font-mono)' }}>
                        {file.aspectRatio || '16:9'} • {file.megapixels || (file.mediaType?.toLowerCase().includes('video') ? 'QuickTime' : 'JPEG')}
                      </span>
                    </div>

                    {/* Daily Velocity & In a Day Sales Bar */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.72rem',
                        background: file.soldTodayCount > 0 ? 'rgba(239, 68, 68, 0.08)' : 'rgba(16, 185, 129, 0.05)',
                        border: `1px solid ${file.soldTodayCount > 0 ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.15)'}`,
                        padding: '4px 8px',
                        borderRadius: '6px'
                      }}
                    >
                      <span style={{ color: file.soldTodayCount > 0 ? '#f87171' : '#34d399', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {file.soldTodayCount > 0 ? (
                          <>
                            <Flame size={12} /> {file.soldTodayCount} downloads today
                          </>
                        ) : (
                          <>
                            <Zap size={12} /> ~{file.dailyDownloads || 1} dl / day
                          </>
                        )}
                      </span>
                      <span style={{ color: 'var(--text-dim)', fontSize: '0.7rem' }}>
                        🔥 {(file.downloads || 0).toLocaleString()} all-time
                      </span>
                    </div>

                    {/* Meta info row with Clickable Creator, Upload Date & Last Download */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.72rem',
                        color: 'var(--text-dim)',
                        borderTop: '1px solid rgba(255,255,255,0.06)',
                        paddingTop: '8px'
                      }}
                    >
                      <span
                        onClick={() => {
                          if (file.creatorId) {
                            setMode('creator');
                            setQuery(file.creatorId);
                            handleSearch(file.creatorId, 'creator', data.platform);
                          }
                        }}
                        style={{
                          color: '#93c5fd',
                          cursor: file.creatorId ? 'pointer' : 'default',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                        title={`Click to track ${file.creator}`}
                      >
                        <User size={11} /> {file.creator}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {isValidDateString(file.creationDate) ? (
                          <span style={{ color: '#93c5fd', fontWeight: 600 }} title={`Verified Upload Date: ${file.creationDate}`}>
                            📅 {file.creationDate}{file.uploadTimeAgo ? ` (${file.uploadTimeAgo})` : ''}
                          </span>
                        ) : file.isNew ? (
                          <span style={{ color: '#38bdf8', fontWeight: 700 }} title="Verified New Upload Flag">
                            🚀 New Upload
                          </span>
                        ) : null}
                        {file.lastDownloadTime && (
                          <span style={{ color: '#34d399', fontWeight: 700 }} title="Recent Sale Activity">
                            ⚡ {file.lastDownloadTime}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Tags preview */}
                    {file.keywords && file.keywords.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: 'rgba(255,255,255,0.02)',
                          padding: '4px 8px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          color: 'var(--text-dim)'
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Tag size={11} /> {file.keywords.length} keywords
                        </span>
                        <button
                          onClick={() => copyTags(file)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: copiedId === file.id ? '#34d399' : 'var(--accent-purple)',
                            cursor: 'pointer',
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                        >
                          {copiedId === file.id ? <Check size={11} /> : <Copy size={11} />}
                          {copiedId === file.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}

                    {/* Cross-Site Duplicate Badge Row */}
                    {(() => {
                      const csr = crossSiteResults[String(file.id)];
                      const busy = crossSiteBusyId === file.id;
                      if (!csr && !busy) {
                        return (
                          <button
                            onClick={() => scanCrossSite([file])}
                            disabled={crossSiteScanning}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '5px',
                              width: '100%',
                              padding: '5px 8px',
                              borderRadius: '6px',
                              border: '1px dashed rgba(56,189,248,0.35)',
                              background: 'rgba(56,189,248,0.05)',
                              color: '#7dd3fc',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                            title="Find this exact asset on other stock sites"
                          >
                            <Globe size={12} /> Check other stock sites
                          </button>
                        );
                      }

                      if (busy) {
                        return (
                          <div style={{ fontSize: '0.72rem', color: '#7dd3fc', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <RefreshCw size={12} className="spinner" /> Scanning other stock sites…
                          </div>
                        );
                      }

                      const matched = (csr.sites || []).filter((s) => s.found);
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '6px', padding: '6px 8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: csr.anyMatch ? '#34d399' : 'var(--text-dim)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <Globe size={11} />
                              {csr.anyMatch ? `Also on ${matched.length} site${matched.length > 1 ? 's' : ''}` : 'Not found elsewhere'}
                            </span>
                            <button
                              onClick={() => scanCrossSite([file])}
                              disabled={crossSiteScanning}
                              style={{ background: 'none', border: 'none', color: 'var(--accent-purple)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.68rem', fontWeight: 600 }}
                              title="Re-scan this asset"
                            >
                              <RefreshCw size={10} /> rescan
                            </button>
                          </div>

                          {matched.length > 0 ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {matched.map((s) => {
                                const conf = s.match?.confidence;
                                const confColor = conf === 'exact' ? '#34d399' : conf === 'high' ? '#38bdf8' : '#fbbf24';
                                return (
                                  <a
                                    key={s.site}
                                    href={s.match?.url || s.searchUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`${s.name}: ${s.match?.title || ''} (confidence: ${conf}, distance ${s.match?.distance})`}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '3px 9px',
                                      borderRadius: '999px',
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      textDecoration: 'none',
                                      color: s.color,
                                      border: `1px solid ${s.color}`,
                                      background: `${s.color}1f`
                                    }}
                                  >
                                    {s.name}
                                    <span style={{ color: confColor, fontWeight: 800 }}>●</span>
                                  </a>
                                );
                              })}
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {(csr.sites || []).map((s) => (
                                <a
                                  key={s.site}
                                  href={s.searchUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={s.manual ? `${s.name}: manual check` : `${s.name}: no match found`}
                                  style={{ fontSize: '0.66rem', color: 'var(--text-dim)', textDecoration: 'none', padding: '2px 6px', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.08)' }}
                                >
                                  {s.name} ↗
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Action Buttons */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: '6px',
                        marginTop: 'auto',
                        paddingTop: '8px'
                      }}
                    >
                      {/* Real-time HD Download or Video Watch */}
                      {file.mediaType?.toLowerCase().includes('video') ? (
                        <a
                          href={file.freepikUrl || file.adobeUrl || file.shutterstockUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary"
                          style={{
                            padding: '6px 8px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#fb7185',
                            borderColor: 'rgba(244, 63, 94, 0.35)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            textDecoration: 'none'
                          }}
                          title="Watch 4K Video on Stock"
                        >
                          <Video size={13} />
                          Watch 4K
                        </a>
                      ) : (
                        <button
                          onClick={() => downloadAssetImage(file)}
                          disabled={downloadingId === file.id}
                          className="btn btn-secondary"
                          style={{
                            padding: '6px 8px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#38bdf8',
                            borderColor: 'rgba(56, 189, 248, 0.3)'
                          }}
                          title="Download HD preview image directly to your PC"
                        >
                          <Download size={13} className={downloadingId === file.id ? 'spinner' : ''} />
                          Download HD
                        </button>
                      )}

                      {/* 1-Click Send to Metadata Studio */}
                      <button
                        onClick={() => sendToStudio(file)}
                        className="btn btn-secondary"
                        style={{
                          padding: '6px 8px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: '#c084fc',
                          borderColor: 'rgba(192, 132, 252, 0.3)'
                        }}
                        title="Import this asset into MetaStock Studio to generate metadata or inspire new designs"
                      >
                        <Sparkles size={13} />
                        Use in Studio
                      </button>

                      {/* Generate an AI recreation prompt from the real preview */}
                      <button
                        onClick={() => createAiPrompt(file)}
                        className="btn btn-secondary"
                        style={{
                          padding: '6px 8px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: '#e879f9',
                          borderColor: 'rgba(217, 70, 239, 0.3)'
                        }}
                        title="Generate an accurate text-to-image prompt that recreates this exact asset"
                      >
                        <Wand2 size={13} />
                        AI Prompt
                      </button>
                    </div>

                    {/* External Link */}
                    <a
                      href={file.freepikUrl || file.shutterstockUrl || file.adobeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: '0.7rem',
                        color: 'var(--text-dim)',
                        textAlign: 'center',
                        textDecoration: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        marginTop: 2
                      }}
                    >
                      <ExternalLink size={10} /> View on{' '}
                      {data.platform === 'shutterstock'
                        ? 'Shutterstock'
                        : (data.platform === 'magnific' || data.platform === 'freepik')
                        ? 'Freepik'
                        : 'Adobe Stock'}
                    </a>
                  </div>
                </div>
              );
            })}
          </section>

          {displayFiles.length === 0 && (
            <div
              className="glass-panel"
              style={{
                padding: '40px',
                textAlign: 'center',
                color: 'var(--text-dim)',
                fontSize: '0.9rem'
              }}
            >
              {onlyCrossPosted && filteredFiles.length > 0
                ? 'No cross-posted duplicates found yet. Run “Scan this page” above, or uncheck “Only cross-posted”.'
                : 'No assets match your filter criteria. Try changing the media filter or sort mode.'}
            </div>
          )}
        </>
      )}
    </div>
  );
}
