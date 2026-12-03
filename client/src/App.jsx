import React, { useState, useEffect, useRef, useCallback } from 'react';
import JSZip from 'jszip';
import {
  Sparkles,
  UploadCloud,
  FileImage,
  Layers,
  Settings,
  Download,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Key,
  FileSpreadsheet,
  FileCode,
  Tag,
  Archive,
  Activity,
  Gauge,
  Zap,
  Link2,
  BarChart3,
  Clock,
  FileText,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Wrench,
  ExternalLink,
  Eye,
  Filter,
  Wand2,
  LogOut
} from 'lucide-react';
import TrackerView from './TrackerView.jsx';
import PromptStudio from './PromptStudio.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import KeyManager from './KeyManager.jsx';
import GoogleSignIn from './GoogleSignIn.jsx';
import { useStoredState } from './useStoredState.js';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
const AUTH_REQUIRED = import.meta.env.PROD;

const ADOBE_CATEGORIES = [
  'Graphic Resources', 'Animals', 'Buildings and Architecture', 'Business',
  'Drinks', 'The Environment', 'States of Mind', 'Food', 'Hobbies and Leisure',
  'Industry', 'Landscapes', 'Lifestyle', 'People', 'Plants and Flowers',
  'Culture and Religion', 'Science', 'Social Issues', 'Sports', 'Technology',
  'Transport', 'Travel'
];

const SHUTTERSTOCK_CATEGORIES = [
  'Vectors/Illustrations', 'Abstract', 'Animals/Wildlife', 'The Arts',
  'Backgrounds/Textures', 'Beauty/Fashion', 'Buildings/Landmarks',
  'Business/Finance', 'Education', 'Food and Drink', 'Healthcare/Medical',
  'Holidays', 'Industrial', 'Interiors', 'Nature', 'Objects', 'Parks/Outdoor',
  'People', 'Religion', 'Science', 'Signs/Symbols', 'Sports/Recreation',
  'Technology', 'Transportation'
];

const OPENAI_MODELS = [
  'auto',
  'gpt-4o',
  'gpt-4o-mini',
  'gpt-4.1',
  'gpt-4.1-mini',
  'gpt-4-turbo',
  'gpt-5',
  'gpt-5-mini'
];

const PROVIDER_LABELS = {
  groq: 'Groq',
  gemini: 'Google Gemini',
  openai: 'OpenAI ChatGPT'
};

const MODEL_OPTIONS = {
  groq: ['auto', 'qwen/qwen3.8-27b', 'llama-3.1-8b-instant'],
  gemini: ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash'],
  openai: OPENAI_MODELS
};

const DEFAULT_MODEL_BY_PROVIDER = {
  groq: 'auto',
  gemini: 'gemini-1.5-flash',
  openai: 'auto'
};

const PROVIDER_KEY_PLACEHOLDERS = {
  groq: 'gsk_...',
  gemini: 'AIzaSy...',
  openai: 'sk-...'
};

const PROVIDERS = ['groq', 'gemini', 'openai'];

/**
 * A single key pool entry. `value` is the raw API key, `status` is one of
 * 'unknown' | 'active' | 'exhausted' | 'invalid'.
 */
function makeKeyEntry(value, label = '') {
  return {
    id: Math.random().toString(36).slice(2, 10),
    value: String(value || '').trim(),
    label: String(label || '').trim(),
    enabled: true,
    status: 'unknown',
    message: '',
    quota: null,
    lastChecked: null
  };
}

/**
 * Loads a provider's key pool from localStorage, migrating the older
 * single-key storage (`<provider>_api_key`) on first run.
 */
function loadProviderKeys(provider) {
  try {
    const raw = localStorage.getItem(`meta_keys_${provider}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((k) => k && k.value)
          .map((k) => ({ ...makeKeyEntry(k.value, k.label), ...k }));
      }
    }
  } catch {
    // fall through to legacy migration
  }

  const legacy = localStorage.getItem(`${provider}_api_key`);
  if (legacy && legacy.trim()) return [makeKeyEntry(legacy)];

  return [];
}

function maskKeyValue(value) {
  const v = String(value || '');
  if (v.length <= 12) return v || 'No Key Set';
  return `${v.slice(0, 7)}…${v.slice(-4)}`;
}

function isInvalidKeyMessage(message) {
  return /invalid|incorrect|unauthori|api key|not valid|permission|expired/i.test(String(message || ''));
}

function generateCleanFilename(title, originalFilename, format = 'hyphen') {
  if (!title) return originalFilename;
  const ext = '.' + originalFilename.split('.').pop().toLowerCase();

  let clean = title.replace(/[/\\?%*:|"<>.,;!()'"#$&]/g, '').trim();

  if (format === 'hyphen') {
    clean = clean.toLowerCase().replace(/\s+/g, '-');
  } else if (format === 'underscore') {
    clean = clean.toLowerCase().replace(/\s+/g, '_');
  } else {
    clean = clean.replace(/\s+/g, ' ');
  }

  clean = clean.slice(0, 80).replace(/[-_ ]+$/, '');
  return clean ? `${clean}${ext}` : originalFilename;
}

function createOptimizedVisionBase64(file, maxDimension = 1024) {
  const ext = '.' + file.name.split('.').pop().toLowerCase();
  if (ext === '.eps' || ext === '.ai') return Promise.resolve(null);

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const base64 = dataUrl.split(',')[1];
      resolve(base64);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export default function App() {
  const [items, setItems] = useState([]);
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(AUTH_REQUIRED);
  const [authError, setAuthError] = useState('');
  const [provider, setProvider] = useStoredState('meta_provider', 'groq');
  const [providerKeys, setProviderKeys] = useState(() => ({
    groq: loadProviderKeys('groq'),
    gemini: loadProviderKeys('gemini'),
    openai: loadProviderKeys('openai')
  }));
  const [checkingKeyIds, setCheckingKeyIds] = useState([]);
  const [isCheckingAllKeys, setIsCheckingAllKeys] = useState(false);
  const [selectedModel, setSelectedModel] = useStoredState('meta_model', 'auto');
  const [globalAssetType, setGlobalAssetType] = useStoredState('meta_asset_type', 'auto');
  const [filenameFormat, setFilenameFormat] = useStoredState('meta_filename_format', 'hyphen');
  const [autoRenameFiles, setAutoRenameFiles] = useStoredState('meta_auto_rename', true);
  const [titleMode, setTitleMode] = useStoredState('meta_title_mode', 'fileTitle'); // 'fileTitle' (Keep & rename to file title) | 'aiTitle' (AI overwrites title)
  const [autoSyncPairs, setAutoSyncPairs] = useStoredState('meta_pair_sync', true); // Sync matching .jpg and .eps pairs
  const [generationMode, setGenerationMode] = useStoredState('meta_generation_mode', 'parallel');
  const [activeTab, setActiveTab] = useStoredState('meta_active_tab', 'studio'); // 'studio' | 'tracker' | 'prompt'
  const [promptSeed, setPromptSeed] = useState(null);
  const [selectedAuditItem, setSelectedAuditItem] = useState(null);
  const [auditModalTab, setAuditModalTab] = useState('issues'); // 'issues' | 'specs' | 'ip' | 'metadata' | 'passed'
  const [adobeStockFilter, setAdobeStockFilter] = useStoredState('meta_adobe_filter', 'all'); // 'all' | 'ready' | 'review' | 'rejected' | 'pending'
  const [isAuditingItem, setIsAuditingItem] = useState(false);

  // Persist every provider's key pool whenever it changes
  useEffect(() => {
    PROVIDERS.forEach((p) => {
      try {
        localStorage.setItem(`meta_keys_${p}`, JSON.stringify(providerKeys[p] || []));
      } catch {
        // ignore storage failures
      }
    });
  }, [providerKeys]);

  const activeKeys = providerKeys[provider] || [];
  const enabledKeys = activeKeys.filter((k) => k.enabled);
  // Keys eligible for a request: enabled and not already known to be dead
  const usableKeys = enabledKeys.filter((k) => k.status !== 'exhausted' && k.status !== 'invalid');
  const keysForRequest = usableKeys.length > 0 ? usableKeys : enabledKeys;
  const hasAnyKey = keysForRequest.length > 0;

  const providerLabel = PROVIDER_LABELS[provider] || provider.toUpperCase();

  // Restored/legacy settings may point at a model that the active engine does
  // not offer — silently fall back to that engine's default model.
  useEffect(() => {
    const allowed = MODEL_OPTIONS[provider] || [];
    if (allowed.length > 0 && !allowed.includes(selectedModel)) {
      setSelectedModel(DEFAULT_MODEL_BY_PROVIDER[provider] || 'auto');
    }
  }, [provider, selectedModel]);

  const handleOpenPromptStudio = (asset) => {
    setPromptSeed({ ...(asset || {}), _at: Date.now() });
    setActiveTab('prompt');
  };

  const handleImportFromTracker = ({ file, title, keywords, category, mediaType }) => {
    const isVector = mediaType === 'vector';
    const originalBaseName = file.name.replace(/\.[^/.]+$/, '').trim().toLowerCase();
    const finalTitle = title || file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
    const newFilename = autoRenameFiles
      ? generateCleanFilename(finalTitle, file.name, filenameFormat)
      : file.name;

    const newItem = {
      id: Math.random().toString(36).substring(2, 9),
      file,
      originalFilename: file.name,
      originalBaseName,
      renameEnabled: autoRenameFiles,
      filename: newFilename,
      size: (file.size / 1024 / 1024).toFixed(2) + ' MB',
      isVector,
      previewUrl: isVector ? null : URL.createObjectURL(file),
      assetType: isVector ? 'vector' : (mediaType || 'photo'),
      status: 'pending',
      title: finalTitle,
      description: '',
      keywords: Array.isArray(keywords) ? keywords : [],
      adobeCategory: category || 'Graphic Resources',
      shutterstockCategory: isVector ? 'Vectors/Illustrations' : 'Backgrounds/Textures',
      error: null,
      newTagInput: '',
      usage: null,
      adobeInspection: null,
    };

    setItems((prev) => [...prev, newItem]);
    setActiveTab('studio');
    showNotice(`Imported "${finalTitle.slice(0, 30)}..." into Metadata Studio!`, 'success');
  };

  // Live Credits & Quota State
  const [quotaStats, setQuotaStats] = useState({
    remainingRequests: null,
    limitRequests: null,
    remainingTokens: null,
    limitTokens: null,
    resetTokens: null,
    resetRequests: null,
    totalTokensSession: 0,
    totalRequestsSession: 0,
    lastChecked: null,
    lastModelUsed: null
  });

  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isCsvZipping, setIsCsvZipping] = useState(false);
  const [isCheckingQuota, setIsCheckingQuota] = useState(false);
  const [processingProgress, setProcessingProgress] = useState({ current: 0, total: 0 });
  const [liveGenerationLog, setLiveGenerationLog] = useState([]);
  const liveLogRef = useRef(null);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isQuotaModalOpen, setIsQuotaModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [notification, setNotification] = useState(null);
  const [pendingUploadFiles, setPendingUploadFiles] = useState(null);
  const [renameUploadedFiles, setRenameUploadedFiles] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (liveLogRef.current) {
      liveLogRef.current.scrollTop = liveLogRef.current.scrollHeight;
    }
  }, [liveGenerationLog]);

  const addGenerationLog = (message, type = 'info') => {
    setLiveGenerationLog((prev) => [
      ...prev.slice(-49),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        message,
        type
      }
    ]);
  };

  const saveSettings = () => {
    setIsSettingsOpen(false);
    showNotice('Settings saved successfully!', 'success');
    checkLiveQuota();
  };

  const showNotice = (text, type = 'info') => {
    setNotification({ text, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const handleGoogleCredential = useCallback(async (credential) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ credential })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Google sign-in failed.');
      setAuthUser(data.user);
    } catch (error) {
      setAuthError(error.message || 'Google sign-in failed. Please try again.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      });
      if (!response.ok) throw new Error('Could not sign out. Please try again.');
      setAuthUser(null);
      setAuthError('');
    } catch (error) {
      showNotice(error.message, 'error');
    }
  };

  useEffect(() => {
    if (!AUTH_REQUIRED) return undefined;
    let active = true;

    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(async (response) => {
        if (response.status === 401) return null;
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not restore your sign-in.');
        return data.user;
      })
      .then((user) => {
        if (active) setAuthUser(user);
      })
      .catch((error) => {
        if (active) setAuthError(error.message || 'Could not restore your sign-in.');
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const shouldRenameItem = (item) => item.renameEnabled ?? autoRenameFiles;

  const requestUploadConfirmation = (files) => {
    if (files.length > 0) {
      setRenameUploadedFiles(false);
      setPendingUploadFiles(files);
    }
  };

  const confirmUpload = () => {
    if (!pendingUploadFiles) return;
    setAutoRenameFiles(renameUploadedFiles);
    addFiles(pendingUploadFiles, renameUploadedFiles);
    setPendingUploadFiles(null);
  };

  const updateProviderKey = (keyId, updates) => {
    setProviderKeys((prev) => ({
      ...prev,
      [provider]: (prev[provider] || []).map((k) => (k.id === keyId ? { ...k, ...updates } : k))
    }));
  };

  /**
   * Checks one key's quota, updates its status badge, and returns the quota.
   */
  const checkProviderKey = async (keyId, keyValue) => {
    setCheckingKeyIds((prev) => (prev.includes(keyId) ? prev : [...prev, keyId]));
    try {
      const res = await fetch('/api/check-quota', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, apiKey: keyValue })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Key check failed');

      const quota = data.quota || {};
      const remaining = Number(quota.remainingRequests);
      const exhausted = Number.isFinite(remaining) && remaining <= 0;

      const patch = {
        status: exhausted ? 'exhausted' : 'active',
        message: exhausted ? 'Rate limit reached' : '',
        quota,
        lastChecked: new Date().toLocaleTimeString()
      };
      updateProviderKey(keyId, patch);
      return { ok: true, quota, ...patch };
    } catch (err) {
      const message = err.message || 'Key check failed';
      const patch = {
        status: isInvalidKeyMessage(message) ? 'invalid' : 'exhausted',
        message,
        quota: null,
        lastChecked: new Date().toLocaleTimeString()
      };
      updateProviderKey(keyId, patch);
      return { ok: false, ...patch };
    } finally {
      setCheckingKeyIds((prev) => prev.filter((id) => id !== keyId));
    }
  };

  /**
   * Refreshes the limits of every enabled key for the active provider and
   * aggregates them into the header "Credits" counter.
   */
  const checkLiveQuota = async () => {
    const keys = providerKeys[provider] || [];
    const enabled = keys.filter((k) => k.enabled);
    if (enabled.length === 0) return;

    setIsCheckingQuota(true);
    try {
      let totalRemaining = 0;
      let totalLimit = 0;
      let numericRequests = false;
      let totalRemainingTokens = 0;
      let totalLimitTokens = 0;
      let numericTokens = false;
      let lastReset = null;

      for (const key of enabled) {
        const result = await checkProviderKey(key.id, key.value);
        if (!result.ok) continue;

        const q = result.quota || {};
        const rem = Number(q.remainingRequests);
        const lim = Number(q.limitRequests);
        const remT = Number(q.remainingTokens);
        const limT = Number(q.limitTokens);

        if (Number.isFinite(rem)) {
          totalRemaining += rem;
          numericRequests = true;
        }
        if (Number.isFinite(lim)) totalLimit += lim;
        if (Number.isFinite(remT)) {
          totalRemainingTokens += remT;
          numericTokens = true;
        }
        if (Number.isFinite(limT)) totalLimitTokens += limT;
        lastReset = q.resetRequests || lastReset;
      }

      setQuotaStats((prev) => ({
        ...prev,
        remainingRequests: numericRequests ? String(totalRemaining) : (enabled.length ? 'Active' : 'N/A'),
        limitRequests: totalLimit > 0 ? String(totalLimit) : 'Tier Limit',
        remainingTokens: numericTokens ? String(totalRemainingTokens) : 'Active',
        limitTokens: totalLimitTokens > 0 ? String(totalLimitTokens) : 'Tier Limit',
        resetTokens: prev.resetTokens,
        resetRequests: lastReset || prev.resetRequests,
        lastChecked: new Date().toLocaleTimeString()
      }));

      showNotice(`${providerLabel} key limits refreshed.`, 'success');
    } catch (err) {
      console.warn('Could not refresh quota:', err.message);
    } finally {
      setIsCheckingQuota(false);
    }
  };

  /**
   * Applies the server's rotation report to the local key pool, marking any
   * key that ran out of quota (or was rejected) so it is skipped next time.
   */
  const applyKeyRotationResult = (keysSent, data) => {
    if (!Array.isArray(keysSent) || keysSent.length === 0) return;
    const failures = Array.isArray(data?.keyFailures) ? data.keyFailures : [];

    setProviderKeys((prev) => ({
      ...prev,
      [provider]: (prev[provider] || []).map((k) => {
        const idx = keysSent.findIndex((ks) => ks.id === k.id);
        if (idx === -1) return k;

        const failure = failures.find((f) => f.index === idx);
        if (failure) {
          return {
            ...k,
            status: failure.reason === 'invalid' ? 'invalid' : 'exhausted',
            message: failure.message || (failure.reason === 'invalid' ? 'Invalid API key' : 'Rate limit reached'),
            lastChecked: new Date().toLocaleTimeString()
          };
        }

        if (idx === data?.keyUsedIndex) {
          return {
            ...k,
            status: 'active',
            message: '',
            quota: data?.rateLimits ? { ...(k.quota || {}), ...data.rateLimits } : k.quota,
            lastChecked: new Date().toLocaleTimeString()
          };
        }

        return k;
      })
    }));
  };

  const addProviderKey = (value, label) => {
    const v = String(value || '').trim();
    if (!v) {
      showNotice('Please paste an API key first.', 'warning');
      return;
    }
    if (activeKeys.some((k) => k.value === v)) {
      showNotice('That key is already in the list.', 'warning');
      return;
    }

    const entry = makeKeyEntry(v, label);
    setProviderKeys((prev) => ({
      ...prev,
      [provider]: [...(prev[provider] || []), entry]
    }));
    showNotice(`${providerLabel} key added. Checking limit…`, 'success');
    checkProviderKey(entry.id, entry.value);
  };

  const removeProviderKey = (keyId) => {
    setProviderKeys((prev) => ({
      ...prev,
      [provider]: (prev[provider] || []).filter((k) => k.id !== keyId)
    }));
    showNotice('API key removed.', 'info');
  };

  const toggleProviderKey = (keyId) => {
    setProviderKeys((prev) => ({
      ...prev,
      [provider]: (prev[provider] || []).map((k) =>
        k.id === keyId ? { ...k, enabled: !k.enabled } : k
      )
    }));
  };

  const checkSingleKey = (keyId) => {
    const key = activeKeys.find((k) => k.id === keyId);
    if (key) checkProviderKey(key.id, key.value);
  };

  const checkAllProviderKeys = async () => {
    setIsCheckingAllKeys(true);
    try {
      await checkLiveQuota();
    } finally {
      setIsCheckingAllKeys(false);
    }
  };

  useEffect(() => {
    if ((!AUTH_REQUIRED || authUser) && (providerKeys[provider] || []).some((k) => k.enabled)) {
      checkLiveQuota();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, authUser]);

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      requestUploadConfirmation(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInput = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      requestUploadConfirmation(Array.from(e.target.files));
    }
    e.target.value = '';
  };

  const addFiles = (files, renameFiles = autoRenameFiles) => {
    const validExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.eps', '.ai'];
    const newItems = [];

    for (const file of files) {
      const ext = '.' + file.name.split('.').pop().toLowerCase();
      if (!validExtensions.includes(ext)) {
        showNotice(`Skipped ${file.name}: unsupported format`, 'warning');
        continue;
      }

      const isVector = ext === '.eps' || ext === '.ai';
      const previewUrl = isVector ? null : URL.createObjectURL(file);
      const originalBaseName = file.name.replace(/\.[^/.]+$/, '').trim().toLowerCase();
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      const newFilename = renameFiles && cleanTitle
        ? generateCleanFilename(cleanTitle, file.name, filenameFormat)
        : file.name;

      const itemId = Math.random().toString(36).substring(2, 9);

      // Instant client-side pre-check. The server inspector remains authoritative.
      const sizeMb = file.size / 1024 / 1024;
      const maxSizeMb = 45;
      const isJpeg = ext === '.jpg' || ext === '.jpeg';

      const buildQuickInspection = (quickIssues, quickSpecs) => {
        if (quickIssues.length === 0) return null;
        return {
          verdict: 'rejected',
          probabilityScore: 20,
          summary: quickIssues.map((issue) => issue.message).join(' '),
          issues: quickIssues,
          passed: [],
          specs: quickSpecs,
          limits: {
            maxFileSizeMb: maxSizeMb,
            image: { minMegapixels: 4, maxMegapixels: 100 },
            vector: { minMegapixels: 15, maxMegapixels: 65 }
          }
        };
      };

      const applyQuickInspection = (quickIssues, quickSpecs) => {
        const inspection = buildQuickInspection(quickIssues, quickSpecs);
        if (!inspection) return;
        setItems((prev) =>
          prev.map((it) => (it.id === itemId ? { ...it, adobeInspection: inspection } : it))
        );
      };

      const initialQuickIssues = [];
      const initialQuickSpecs = {
        dimensions: isVector ? 'Vector Artboard' : 'Not checked',
        megapixels: 'Not checked',
        minMegapixels: isVector ? 15 : 4,
        maxMegapixels: isVector ? 65 : 100,
        resolutionPass: false,
        fileSize: `${sizeMb.toFixed(2)} MB`,
        fileSizePass: sizeMb <= maxSizeMb
      };

      if (sizeMb > maxSizeMb) {
        initialQuickIssues.push({
          category: 'Upload issues',
          severity: 'rejection',
          title: 'File Size Exceeds 45 MB Limit',
          message: `File size is ${sizeMb.toFixed(2)} MB. Adobe Stock rejects files larger than 45 MB.`,
          fixGuide: 'Re-export as JPEG at 85-90% quality, or save the EPS with simplified paths at 72 PPI.'
        });
      }

      if (!isVector && !isJpeg) {
        initialQuickIssues.push({
          category: 'Upload issues',
          severity: 'rejection',
          title: 'Non-JPEG Raster Format Detected',
          message: `Adobe Stock photo uploads must be JPEG (.jpg). Your file is ${ext.replace('.', '').toUpperCase()}.`,
          fixGuide: 'Export the image as a high-quality JPEG with an sRGB color profile.'
        });
      }

      const initialQuickInspection = buildQuickInspection(initialQuickIssues, initialQuickSpecs);

      if (!isVector && file.type.startsWith('image/')) {
        const imgObj = new Image();
        const objUrl = URL.createObjectURL(file);
        imgObj.onload = () => {
          URL.revokeObjectURL(objUrl);
          const mp = (imgObj.width * imgObj.height) / 1000000;
          const quickIssues = [];

          if (sizeMb > maxSizeMb) {
            quickIssues.push({
              category: 'Upload issues',
              severity: 'rejection',
              title: 'File Size Exceeds 45 MB Limit',
              message: `File size is ${sizeMb.toFixed(2)} MB. Adobe Stock rejects files larger than 45 MB.`,
              fixGuide: 'Re-export the JPEG at 85-90% quality while keeping at least 4 MP.'
            });
          }

          if (!isJpeg) {
            quickIssues.push({
              category: 'Upload issues',
              severity: 'rejection',
              title: 'Non-JPEG Raster Format Detected',
              message: `Adobe Stock photo uploads must be JPEG (.jpg). Your file is ${ext.replace('.', '').toUpperCase()}.`,
              fixGuide: 'Export the image as a high-quality JPEG with an sRGB color profile.'
            });
          }

          if (mp < 4) {
            quickIssues.push({
              category: 'Upload issues',
              severity: 'rejection',
              title: 'Resolution Below 4 Megapixels Minimum',
              message: `Image resolution is ${imgObj.width}x${imgObj.height} (${mp.toFixed(2)} MP). Adobe Stock requires at least 4 MP.`,
              fixGuide: 'Upscale the image to at least 4 MP (for example 2000x2000 px) before uploading.'
            });
          }

          if (mp > 100) {
            quickIssues.push({
              category: 'Upload issues',
              severity: 'rejection',
              title: 'Resolution Exceeds 100 Megapixels Maximum',
              message: `Image resolution is ${imgObj.width}x${imgObj.height} (${mp.toFixed(2)} MP). Adobe Stock accepts up to 100 MP.`,
              fixGuide: 'Downscale the image to 100 MP or less while keeping the same aspect ratio.'
            });
          }

          applyQuickInspection(quickIssues, {
            dimensions: `${imgObj.width} x ${imgObj.height}`,
            megapixels: `${mp.toFixed(2)} MP`,
            minMegapixels: 4,
            maxMegapixels: 100,
            resolutionPass: mp >= 4 && mp <= 100,
            fileSize: `${sizeMb.toFixed(2)} MB`,
            fileSizePass: sizeMb <= maxSizeMb,
            format: ext.replace('.', '').toUpperCase(),
            formatPass: isJpeg,
            colorSpace: 'Not checked locally',
            colorModePass: false,
            iccProfile: 'Not checked locally',
            iccProfilePass: false
          });
        };
        imgObj.src = objUrl;
      }

      newItems.push({
        id: itemId,
        file,
        originalFilename: file.name,
        originalBaseName, // Used for matching pairs like 14.jpg and 14.eps
        renameEnabled: renameFiles,
        filename: newFilename,
        size: (file.size / 1024 / 1024).toFixed(2) + ' MB',
        isVector,
        previewUrl,
        assetType: isVector ? 'vector' : (globalAssetType === 'auto' ? 'photo' : globalAssetType),
        status: 'pending',
        title: cleanTitle,
        description: '',
        keywords: [],
        adobeCategory: isVector ? 'Graphic Resources' : 'Graphic Resources',
        shutterstockCategory: isVector ? 'Vectors/Illustrations' : 'Backgrounds/Textures',
        error: null,
        newTagInput: '',
        usage: null,
        adobeInspection: initialQuickInspection,
      });
    }

    if (newItems.length > 0) {
      setItems((prev) => [...prev, ...newItems]);
      showNotice(`Added ${newItems.length} file(s) to queue`, 'success');
    }
  };

  // Generate metadata with automatic Pair Synchronization
  const generateItemMetadata = async (item, assignedKey = null) => {
    const keysToSend = assignedKey ? [assignedKey] : keysForRequest;
    if (keysToSend.length === 0) {
      setIsSettingsOpen(true);
      showNotice(`Please add at least one ${providerLabel} API key in Settings first.`, 'warning');
      return false;
    }

    const displayName = item.originalFilename || item.filename || 'Unknown file';
    if (!isProcessingAll) {
      setLiveGenerationLog([]);
      setProcessingProgress({ current: 0, total: 1 });
    }
    addGenerationLog(`Queueing metadata generation for ${displayName}`, 'info');

    // Determine current title - if companion exists and has title while this is empty, synchronize
    let currentTitle = (item.title || '').trim();
    if (autoSyncPairs && (!currentTitle || currentTitle.toLowerCase() === item.originalBaseName)) {
      const companion = items.find(
        (it) => it.id !== item.id && it.originalBaseName === item.originalBaseName && (it.title || '').trim()
      );
      if (companion && companion.title.trim()) {
        currentTitle = companion.title.trim();
      }
    }

    // At the exact moment user gives it to generate, ensure rename sits as current title!
    const immediateFilename = shouldRenameItem(item) && currentTitle
      ? generateCleanFilename(currentTitle, item.originalFilename || item.filename, filenameFormat)
      : item.filename;

    // Immediately update status to generating and put current title into rename!
    setItems((prev) =>
      prev.map((it) => {
        const isTarget = it.id === item.id;
        const isPairedCompanion = autoSyncPairs && it.originalBaseName === item.originalBaseName;

        if (isTarget || isPairedCompanion) {
          const companionFilename = shouldRenameItem(it) && currentTitle
            ? generateCleanFilename(currentTitle, it.originalFilename || it.filename, filenameFormat)
            : it.filename;

          return {
            ...it,
            status: 'generating',
            error: null,
            filename: companionFilename,
            title: currentTitle || it.title
          };
        }
        return it;
      })
    );

    // Check if this item has a paired raster image companion (e.g. current is 14.eps, and 14.jpg exists)
    let fileToAnalyze = item.file;
    let isVectorItem = item.isVector;

    if (autoSyncPairs && isVectorItem) {
      const companionImage = items.find(
        (it) => !it.isVector && it.originalBaseName === item.originalBaseName && it.file
      );
      if (companionImage) {
        console.log(`Using visual companion ${companionImage.originalFilename} to generate metadata for ${item.originalFilename}`);
        fileToAnalyze = companionImage.file;
        addGenerationLog(`Pair detected: using ${companionImage.originalFilename} for visual analysis`, 'info');
      }
    }

    try {
      addGenerationLog(`Preparing optimized visual input for ${displayName}`, 'processing');
      const formData = new FormData();
      formData.append('provider', provider);
      formData.append('apiKey', keysToSend[0].value);
      formData.append('apiKeys', JSON.stringify(keysToSend.map((k) => k.value)));
      formData.append('assetType', item.assetType);
      formData.append('filename', immediateFilename);
      formData.append('prompt', currentTitle || item.originalFilename);
      formData.append('model', selectedModel);

      const companion = items.find(
        (it) =>
          it.id !== item.id &&
          it.originalBaseName === item.originalBaseName &&
          /\.jpe?g$/i.test(it.filename || it.originalFilename || '')
      );
      if (companion) {
        formData.append('hasCompanion', 'true');
      }

      const optimizedBase64 = await createOptimizedVisionBase64(fileToAnalyze);
      if (optimizedBase64) {
        formData.append('base64Image', optimizedBase64);
        formData.append('mimeType', 'image/jpeg');
        addGenerationLog(`Visual input optimized successfully`, 'success');
      } else {
        addGenerationLog(`Visual preview unavailable; sending file metadata`, 'warning');
      }
      formData.append('image', item.file);

      addGenerationLog(`Sending request to ${providerLabel} / ${selectedModel}`, 'processing');
      const res = await fetch('/api/generate', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      addGenerationLog(`AI response received (${res.status})`, res.ok ? 'success' : 'warning');

      // Mark any keys that ran out of quota / were rejected during rotation
      applyKeyRotationResult(keysToSend, data);

      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate metadata');
      }

      // Title & Rename Strategy:
      // If user had a title in the file (and titleMode === 'fileTitle'), preserve that title in title & rename!
      // If title was blank or titleMode === 'aiTitle', adopt the AI generated title.
      const aiTitle = (data.metadata?.title || '').trim();
      const finalTitle = (titleMode === 'fileTitle' && currentTitle) ? currentTitle : (aiTitle || currentTitle);
      const generatedDesc = data.metadata?.description || finalTitle;
      const generatedKeywords = data.metadata?.keywords || [];
      const generatedAdobeCat = data.metadata?.adobeCategory || item.adobeCategory;
      const generatedShutterCat = data.metadata?.shutterstockCategory || item.shutterstockCategory;
      const detectedAssetType = data.metadata?.detectedAssetType || item.assetType;
      const adobeInspection = data.adobeInspection || null;

      // Update session usage metrics (per-key limits are updated by applyKeyRotationResult)
      if (data.usage) {
        setQuotaStats((prev) => ({
          ...prev,
          totalTokensSession: prev.totalTokensSession + (data.usage?.totalTokens || 0),
          totalRequestsSession: prev.totalRequestsSession + 1,
          lastModelUsed: data.modelUsed || prev.lastModelUsed,
          lastChecked: new Date().toLocaleTimeString(),
        }));
      }

      // Update the current item AND all paired companions with the same originalBaseName!
      setItems((prev) =>
        prev.map((it) => {
          const isTarget = it.id === item.id;
          const isPairedCompanion = autoSyncPairs && it.originalBaseName === item.originalBaseName;

          if (isTarget || isPairedCompanion) {
            const finalFilename = shouldRenameItem(it) && finalTitle
              ? generateCleanFilename(finalTitle, it.originalFilename || it.filename, filenameFormat)
              : it.filename;

            return {
              ...it,
              status: 'ready',
              title: finalTitle,
              filename: finalFilename,
              description: generatedDesc,
              keywords: [...generatedKeywords],
              adobeCategory: generatedAdobeCat,
              shutterstockCategory: generatedShutterCat,
              assetType: it.isVector ? 'vector' : detectedAssetType,
              usage: isTarget ? data.usage : { ...data.usage, note: 'Auto-Synced (0 tokens)' },
              pairedWith: isPairedCompanion && !isTarget ? item.originalFilename : it.pairedWith,
              adobeInspection: isTarget ? adobeInspection : (isPairedCompanion && adobeInspection ? { ...adobeInspection, note: `Synced audit from ${item.originalFilename}` } : it.adobeInspection),
            };
          }
          return it;
        })
      );

      if (selectedAuditItem && selectedAuditItem.id === item.id && adobeInspection) {
        setSelectedAuditItem((prev) => (prev ? { ...prev, adobeInspection } : null));
      }

      addGenerationLog(`Metadata ready: ${finalTitle || displayName}`, 'success');
      if (!isProcessingAll) setProcessingProgress({ current: 1, total: 1 });
      showNotice(`Generated & Synced matching pair for "${item.originalBaseName}"!`, 'success');
      return true;
    } catch (err) {
      console.error(err);
      addGenerationLog(`Generation failed for ${displayName}: ${err.message}`, 'error');
      if (!isProcessingAll) setProcessingProgress({ current: 1, total: 1 });
      setItems((prev) =>
        prev.map((it) => {
          const isTarget = it.id === item.id;
          const isPairedCompanion = autoSyncPairs && it.originalBaseName === item.originalBaseName;
          return isTarget || isPairedCompanion
            ? { ...it, status: 'error', error: err.message }
            : it;
        })
      );
      showNotice(`Failed on ${item.filename}: ${err.message}`, 'error');
      return false;
    }
  };

  const inspectAdobeStockCompliance = async (item) => {
    setIsAuditingItem(true);
    showNotice(`Scanning Adobe Stock compliance for ${item.filename}...`, 'info');
    try {
      const formData = new FormData();
      formData.append('file', item.file);
      formData.append('filename', item.filename || item.originalFilename);
      formData.append('title', item.title || '');
      formData.append('keywords', (item.keywords || []).join(','));
      formData.append('description', item.description || '');
      formData.append('assetType', item.assetType);

      const companion = items.find(
        (it) =>
          it.id !== item.id &&
          it.originalBaseName === item.originalBaseName &&
          /\.jpe?g$/i.test(it.filename || it.originalFilename || '')
      );
      if (companion) {
        formData.append('hasCompanionJpg', 'true');
      }

      const res = await fetch('/api/inspect-adobestock', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Inspection failed');

      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, adobeInspection: data.inspection } : it))
      );
      setSelectedAuditItem({ ...item, adobeInspection: data.inspection });
      showNotice(
        `Adobe Stock Audit: Score ${data.inspection.probabilityScore}% (${data.inspection.verdict.toUpperCase()})`,
        data.inspection.verdict === 'ready' ? 'success' : 'warning'
      );
    } catch (err) {
      showNotice(`Inspection error: ${err.message}`, 'error');
    } finally {
      setIsAuditingItem(false);
    }
  };

  // Batch generate with smart pair prioritization
  const generateAll = async () => {
    if (isProcessingAll) return;
    if (keysForRequest.length === 0) {
      setIsSettingsOpen(true);
      showNotice(`Please add at least one ${providerLabel} API key in Settings first.`, 'warning');
      return;
    }

    const pendingItems = items.filter((it) => it.status !== 'generating');
    if (pendingItems.length === 0) return;
    const batchKeys = [...new Map(keysForRequest.map((key) => [key.value, key])).values()];

    const sortedQueue = [...pendingItems].sort((a, b) => {
      if (!a.isVector && b.isVector) return -1;
      if (a.isVector && !b.isVector) return 1;
      return 0;
    });
    const workItems = [];
    const processedBaseNames = new Set();
    for (const item of sortedQueue) {
      if (autoSyncPairs && processedBaseNames.has(item.originalBaseName)) continue;
      workItems.push(item);
      if (autoSyncPairs) processedBaseNames.add(item.originalBaseName);
    }

    setLiveGenerationLog([]);
    setIsProcessingAll(true);
    setProcessingProgress({ current: 0, total: workItems.length });
    addGenerationLog(`Batch initialized: ${workItems.length} item(s) in processing queue`, 'processing');
    addGenerationLog(`Engine: ${providerLabel} • Model: ${selectedModel} • Mode: ${generationMode.toUpperCase()}`, 'info');
    setItems((prev) =>
      prev.map((it) => {
        const title = (it.title || '').trim();
        if (!shouldRenameItem(it) || !title) return it;
        return {
          ...it,
          filename: generateCleanFilename(title, it.originalFilename || it.filename, filenameFormat)
        };
      })
    );

    let completed = 0;
    let succeeded = 0;
    let failed = 0;
    const processItem = async (item, assignedKey = null) => {
      addGenerationLog(`Processing ${completed + 1}/${workItems.length}: ${item.originalFilename || item.filename}`, 'processing');
      const success = await generateItemMetadata(item, assignedKey);
      completed += 1;
      if (success) succeeded += 1;
      else failed += 1;
      setProcessingProgress({ current: completed, total: workItems.length });
      return success;
    };

    try {
      if (generationMode === 'parallel' && batchKeys.length > 1) {
        let nextItemIndex = 0;
        const workerKeys = batchKeys.slice(0, Math.min(batchKeys.length, workItems.length));
        await Promise.all(workerKeys.map(async (key) => {
          while (nextItemIndex < workItems.length) {
            const item = workItems[nextItemIndex];
            nextItemIndex += 1;
            const success = await processItem(item, key);
            if (!success) break;
          }
        }));
      } else {
        for (const item of workItems) {
          await processItem(item);
        }
      }

      const remaining = workItems.length - completed;
      if (remaining > 0) {
        addGenerationLog(`Batch paused: ${remaining} item(s) remain due to an API error`, 'warning');
        showNotice(`Parallel batch paused after an API key error. ${remaining} file(s) remain unprocessed.`, 'warning');
      } else if (failed > 0) {
        addGenerationLog(`Batch complete: ${succeeded} succeeded • ${failed} failed`, 'warning');
        showNotice(`Batch finished: ${succeeded} succeeded, ${failed} failed. Check the errors before retrying.`, 'warning');
      } else {
        addGenerationLog(`Batch complete: ${succeeded} metadata file(s) generated successfully`, 'success');
        showNotice('Batch processing and pair sync completed!', 'success');
      }
    } catch (err) {
      console.error('Batch generation error:', err);
      showNotice(`Batch generation stopped: ${err.message}`, 'error');
    } finally {
      setIsProcessingAll(false);
    }
  };

  const embedIptc = async (item) => {
    const ext = '.' + item.filename.split('.').pop().toLowerCase();
    if (ext !== '.jpg' && ext !== '.jpeg') {
      showNotice(`Direct in-file embedding is for .jpg/.jpeg. For ${ext}, use Download Renamed File!`, 'warning');
      return;
    }

    try {
      const formData = new FormData();
      formData.append('image', item.file);
      formData.append('filename', item.filename);
      formData.append('title', item.title);
      formData.append('description', item.description || item.title);
      formData.append('keywords', item.keywords.join(','));

      const res = await fetch('/api/embed-iptc', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to embed IPTC');
      }

      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = item.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      updateItem(item.id, { status: 'embedded' });
      showNotice(`Saved & Embedded: ${item.filename}`, 'success');
    } catch (err) {
      showNotice(`Embedding failed: ${err.message}`, 'error');
    }
  };

  const downloadRenamedFile = (item) => {
    const downloadUrl = URL.createObjectURL(item.file);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = item.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);
    showNotice(`Downloaded: ${item.filename}`, 'success');
  };

  const addMetadataCsvFilesToZip = async (zip, readyItems) => {
    const csvItems = readyItems.map((it) => ({
      filename: it.filename,
      title: it.title,
      description: it.description,
      keywords: it.keywords,
      adobeCategory: it.adobeCategory,
      shutterstockCategory: it.shutterstockCategory,
      assetType: it.assetType,
      prompt: it.prompt,
    }));

    for (const { platform, filename } of [
      { platform: 'adobe', filename: 'adobe_stock_metadata.csv' },
      { platform: 'magnific', filename: 'magnific_stock_metadata.csv' }
    ]) {
      const res = await fetch('/api/export-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, items: csvItems }),
      });
      if (!res.ok) {
        throw new Error(`Failed to generate ${platform} CSV (HTTP ${res.status})`);
      }
      zip.file(filename, await res.text());
    }
  };

  const downloadAllAsZip = async () => {
    const readyItems = items.filter((it) => it.keywords && it.keywords.length > 0);
    if (readyItems.length === 0) {
      showNotice('Generate metadata for at least one item first.', 'warning');
      return;
    }

    setIsZipping(true);
    showNotice('Packaging files and CSVs into ZIP...', 'info');

    try {
      const zip = new JSZip();

      for (const item of readyItems) {
        const ext = '.' + item.filename.split('.').pop().toLowerCase();
        if (ext === '.jpg' || ext === '.jpeg') {
          const formData = new FormData();
          formData.append('image', item.file);
          formData.append('filename', item.filename);
          formData.append('title', item.title);
          formData.append('description', item.description || item.title);
          formData.append('keywords', item.keywords.join(','));

          const res = await fetch('/api/embed-iptc', { method: 'POST', body: formData });
          if (res.ok) {
            const blob = await res.blob();
            zip.file(item.filename, blob);
          } else {
            zip.file(item.filename, item.file);
          }
        } else {
          zip.file(item.filename, item.file);
        }
      }

      await addMetadataCsvFilesToZip(zip, readyItems);

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const downloadUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `metastock_batch_${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      showNotice(`Successfully downloaded ZIP with ${readyItems.length} files and both CSVs!`, 'success');
    } catch (err) {
      console.error(err);
      showNotice(`Failed to build ZIP: ${err.message}`, 'error');
    } finally {
      setIsZipping(false);
    }
  };

  const downloadCsvsAsZip = async () => {
    const readyItems = items.filter((it) => it.keywords && it.keywords.length > 0);
    if (readyItems.length === 0) {
      showNotice('Generate metadata for at least one item first.', 'warning');
      return;
    }

    setIsCsvZipping(true);
    showNotice('Packaging Adobe Stock and Magnific CSVs...', 'info');

    try {
      const zip = new JSZip();
      await addMetadataCsvFilesToZip(zip, readyItems);

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const downloadUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `metastock_csvs_${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      showNotice('Downloaded a ZIP containing only the Adobe Stock and Magnific CSVs.', 'success');
    } catch (err) {
      console.error(err);
      showNotice(`Failed to build CSV ZIP: ${err.message}`, 'error');
    } finally {
      setIsCsvZipping(false);
    }
  };

  const exportCsv = async (platform) => {
    const readyItems = items.filter((it) => it.keywords && it.keywords.length > 0);
    if (readyItems.length === 0) {
      showNotice('Generate metadata for at least one item before exporting CSV.', 'warning');
      return;
    }

    try {
      const res = await fetch('/api/export-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          items: readyItems.map((it) => ({
            filename: it.filename,
            title: it.title,
            description: it.description,
            keywords: it.keywords,
            adobeCategory: it.adobeCategory,
            shutterstockCategory: it.shutterstockCategory,
            assetType: it.assetType,
          })),
        }),
      });

      if (!res.ok) throw new Error('Failed to generate CSV');

      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${platform}_stock_metadata.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);

      showNotice(`Exported ${platform.toUpperCase()} CSV with matching filenames!`, 'success');
    } catch (err) {
      showNotice(err.message, 'error');
    }
  };

  const updateItem = (id, updates) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...updates } : item)));
  };

  // If user modifies title manually, automatically sync to paired companion file and update filename
  const handleTitleChange = (id, newTitle) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      const targetBase = target ? target.originalBaseName : null;

      return prev.map((item) => {
        const isTarget = item.id === id;
        const isPaired = autoSyncPairs && targetBase && item.originalBaseName === targetBase;

        if (isTarget || isPaired) {
          const newFilename = shouldRenameItem(item) && newTitle.trim()
            ? generateCleanFilename(newTitle, item.originalFilename || item.filename, filenameFormat)
            : item.filename;
          return { ...item, title: newTitle, filename: newFilename };
        }
        return item;
      });
    });
  };

  // Direct editing of the renamed filename with paired companion sync
  const handleFilenameChange = (id, newFilename) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      const targetBase = target ? target.originalBaseName : null;
      const baseWithoutExt = newFilename.replace(/\.[^/.]+$/, '');

      return prev.map((item) => {
        if (item.id === id) {
          return { ...item, filename: newFilename };
        }
        if (autoSyncPairs && targetBase && item.originalBaseName === targetBase) {
          const compExt = '.' + item.filename.split('.').pop().toLowerCase();
          return { ...item, filename: `${baseWithoutExt}${compExt}` };
        }
        return item;
      });
    });
  };

  // Generate only AI title for an item without overwriting existing tags
  const generateAiTitleOnly = async (item) => {
    const keysToSend = keysForRequest;
    if (keysToSend.length === 0) {
      setIsSettingsOpen(true);
      showNotice(`Please add at least one ${providerLabel} API key in Settings first.`, 'warning');
      return;
    }

    try {
      showNotice(`Generating AI Title for "${item.originalBaseName}"...`, 'info');
      let fileToAnalyze = item.file;
      if (autoSyncPairs && item.isVector) {
        const companionImage = items.find(
          (it) => !it.isVector && it.originalBaseName === item.originalBaseName && it.file
        );
        if (companionImage) fileToAnalyze = companionImage.file;
      }

      const formData = new FormData();
      formData.append('provider', provider);
      formData.append('apiKey', keysToSend[0].value);
      formData.append('apiKeys', JSON.stringify(keysToSend.map((k) => k.value)));
      formData.append('assetType', item.assetType);
      formData.append('filename', item.originalFilename || item.filename);
      formData.append('prompt', item.title || item.originalFilename);
      formData.append('model', selectedModel);

      const optimizedBase64 = await createOptimizedVisionBase64(fileToAnalyze);
      if (optimizedBase64) {
        formData.append('base64Image', optimizedBase64);
        formData.append('mimeType', 'image/jpeg');
      } else {
        formData.append('image', fileToAnalyze);
      }

      const res = await fetch('/api/generate', { method: 'POST', body: formData });
      const data = await res.json();
      applyKeyRotationResult(keysToSend, data);
      if (res.ok && data.metadata?.title) {
        handleTitleChange(item.id, data.metadata.title);
        showNotice(`AI Title generated: "${data.metadata.title.slice(0, 35)}..."`, 'success');
      } else {
        throw new Error(data.error || 'Failed to generate title');
      }
    } catch (err) {
      showNotice(`Failed: ${err.message}`, 'error');
    }
  };

  // Sync category changes across pairs
  const handleCategoryChange = (id, field, value) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      const targetBase = target ? target.originalBaseName : null;

      return prev.map((item) => {
        const isTarget = item.id === id;
        const isPaired = autoSyncPairs && targetBase && item.originalBaseName === targetBase;
        if (isTarget || isPaired) {
          return { ...item, [field]: value };
        }
        return item;
      });
    });
  };

  const removeItem = (id) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  // Remove tag with automatic mutual synchronization
  const removeTag = (itemId, tagIndex) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === itemId);
      const targetBase = target ? target.originalBaseName : null;
      const newTags = [...target.keywords];
      newTags.splice(tagIndex, 1);

      return prev.map((item) => {
        const isTarget = item.id === itemId;
        const isPaired = autoSyncPairs && targetBase && item.originalBaseName === targetBase;
        if (isTarget || isPaired) {
          return { ...item, keywords: [...newTags] };
        }
        return item;
      });
    });
  };

  // Add tag with automatic mutual synchronization
  const addTag = (itemId) => {
    const targetItem = items.find((i) => i.id === itemId);
    if (!targetItem || !targetItem.newTagInput) return;

    const rawTags = targetItem.newTagInput.split(/[,\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const existing = new Set(targetItem.keywords.map((k) => k.toLowerCase()));
    const toAdd = rawTags.filter((t) => !existing.has(t));

    if (toAdd.length > 0) {
      const updatedTags = [...targetItem.keywords, ...toAdd].slice(0, 49);
      const targetBase = targetItem.originalBaseName;

      setItems((prev) =>
        prev.map((item) => {
          const isTarget = item.id === itemId;
          const isPaired = autoSyncPairs && targetBase && item.originalBaseName === targetBase;
          if (isTarget || isPaired) {
            return {
              ...item,
              keywords: updatedTags,
              newTagInput: isTarget ? '' : item.newTagInput,
            };
          }
          return item;
        })
      );
    } else {
      updateItem(itemId, { newTagInput: '' });
    }
  };

  const copyTags = (item) => {
    const text = item.keywords.join(', ');
    navigator.clipboard.writeText(text);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
    showNotice(`Copied ${item.keywords.length} tags to clipboard!`, 'info');
  };

  const activeKeyString = keysForRequest[0]?.value || '';
  const maskedKey = activeKeyString ? maskKeyValue(activeKeyString) : 'No Key Set';

  // Count detected pairs in queue
  const baseNameCounts = {};
  items.forEach((it) => {
    baseNameCounts[it.originalBaseName] = (baseNameCounts[it.originalBaseName] || 0) + 1;
  });
  const pairedCount = Object.values(baseNameCounts).filter((c) => c > 1).length;

  if (AUTH_REQUIRED && (authLoading || !authUser)) {
    return (
      <GoogleSignIn
        clientId={GOOGLE_CLIENT_ID}
        onCredential={handleGoogleCredential}
        error={authError}
        loading={authLoading}
      />
    );
  }

  return (
    <div className="app-container">
      {notification && (
        <div
          className="notification-toast"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 1000,
            padding: '12px 20px',
            borderRadius: '12px',
            backgroundColor:
              notification.type === 'error'
                ? 'rgba(244, 63, 94, 0.95)'
                : notification.type === 'warning'
                ? 'rgba(245, 158, 11, 0.95)'
                : notification.type === 'success'
                ? 'rgba(16, 185, 129, 0.95)'
                : 'rgba(139, 92, 246, 0.95)',
            color: 'white',
            fontWeight: 600,
            boxShadow: '0 10px 25px rgba(0,0,0,0.4)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          {notification.type === 'success' && <Check size={18} />}
          {notification.type === 'warning' && <AlertCircle size={18} />}
          {notification.text}
        </div>
      )}

      {/* Top Navigation */}
      <header className="glass-panel navbar">
        <div className="brand">
          <div className="brand-icon">
            <img src="/logo-128.png" alt="FZ Logo" className="brand-logo-img" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="brand-title">FZ MetaStock</span>
              <span className="brand-badge">PRO</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '1px' }}>
              Adobe Stock • Shutterstock • Vecteezy Studio
            </div>
          </div>
        </div>

        {/* Center Mode Switcher Tabs */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            background: 'rgba(10, 14, 25, 0.75)',
            padding: '4px 6px',
            borderRadius: '24px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <button
            onClick={() => setActiveTab('studio')}
            className="btn"
            style={{
              padding: '6px 16px',
              borderRadius: '20px',
              fontSize: '0.82rem',
              fontWeight: 700,
              background: activeTab === 'studio' ? 'linear-gradient(135deg, var(--accent-purple), #6366f1)' : 'transparent',
              color: activeTab === 'studio' ? '#fff' : 'var(--text-muted)',
              border: 'none',
              boxShadow: activeTab === 'studio' ? '0 2px 10px rgba(139, 92, 246, 0.4)' : 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Sparkles size={14} />
            Metadata Studio
            {items.length > 0 && (
              <span style={{ background: 'rgba(255,255,255,0.2)', padding: '1px 6px', borderRadius: '10px', fontSize: '0.7rem' }}>
                {items.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('tracker')}
            className="btn"
            style={{
              padding: '6px 16px',
              borderRadius: '20px',
              fontSize: '0.82rem',
              fontWeight: 700,
              background: activeTab === 'tracker' ? 'linear-gradient(135deg, #0284c7, #2563eb)' : 'transparent',
              color: activeTab === 'tracker' ? '#fff' : 'var(--text-muted)',
              border: 'none',
              boxShadow: activeTab === 'tracker' ? '0 2px 10px rgba(2, 132, 199, 0.4)' : 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <BarChart3 size={14} />
            Adobe Stock Tracker
            <span style={{ background: 'rgba(56, 189, 248, 0.25)', color: '#38bdf8', padding: '1px 6px', borderRadius: '10px', fontSize: '0.68rem', fontWeight: 800 }}>
              LIVE
            </span>
          </button>

          <button
            onClick={() => setActiveTab('prompt')}
            className="btn"
            style={{
              padding: '6px 16px',
              borderRadius: '20px',
              fontSize: '0.82rem',
              fontWeight: 700,
              background: activeTab === 'prompt' ? 'linear-gradient(135deg, #d946ef, #8b5cf6)' : 'transparent',
              color: activeTab === 'prompt' ? '#fff' : 'var(--text-muted)',
              border: 'none',
              boxShadow: activeTab === 'prompt' ? '0 2px 10px rgba(217, 70, 239, 0.4)' : 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Wand2 size={14} />
            AI Prompt Studio
            <span style={{ background: 'rgba(217, 70, 239, 0.22)', color: '#e879f9', padding: '1px 6px', borderRadius: '10px', fontSize: '0.68rem', fontWeight: 800 }}>
              NEW
            </span>
          </button>
        </div>

        <div className="nav-actions">
          <button
            onClick={() => setIsQuotaModalOpen(true)}
            className="btn btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 14px',
              borderRadius: '20px',
              background: 'rgba(139, 92, 246, 0.12)',
              borderColor: 'rgba(139, 92, 246, 0.35)',
              color: '#d8b4fe',
              fontSize: '0.8rem',
            }}
            title="Click to view detailed credits and token quota for your API Key"
          >
            <Activity size={15} style={{ color: 'var(--accent-purple)' }} />
            <span>Credits:</span>
            <strong style={{ color: '#fff' }}>
              {quotaStats.remainingRequests !== null
                ? `${quotaStats.remainingRequests} reqs left`
                : 'Check Quota'}
            </strong>
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '20px',
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.8rem',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: hasAnyKey ? 'var(--accent-emerald)' : 'var(--accent-amber)',
              }}
            ></span>
            <span style={{ color: 'var(--text-muted)' }}>Engine:</span>
            <strong style={{ color: 'var(--text-main)', textTransform: 'uppercase' }}>{provider}</strong>
            {enabledKeys.length > 0 && (
              <span style={{ color: 'var(--text-dim)', fontSize: '0.72rem' }}>
                · {keysForRequest.length}/{enabledKeys.length} keys
              </span>
            )}
          </div>
          <button className="btn btn-secondary" onClick={() => setIsSettingsOpen(true)}>
            <Settings size={16} />
            Settings
          </button>
          {AUTH_REQUIRED && authUser && (
            <button
              className="btn btn-secondary auth-logout"
              onClick={handleLogout}
              title={`Signed in as ${authUser.email}. Click to sign out.`}
            >
              <LogOut size={15} />
              Sign out
            </button>
          )}
        </div>
      </header>

      {activeTab === 'tracker' ? (
        <ErrorBoundary title="Adobe Stock Tracker">
          <TrackerView
            onImportToStudio={handleImportFromTracker}
            onCreatePrompt={handleOpenPromptStudio}
            showNotice={showNotice}
          />
        </ErrorBoundary>
      ) : activeTab === 'prompt' ? (
        <ErrorBoundary title="AI Prompt Studio">
          <PromptStudio
            provider={provider}
            model={selectedModel}
            keys={keysForRequest}
            showNotice={showNotice}
            seed={promptSeed}
          />
        </ErrorBoundary>
      ) : (
        <>
          {/* API Key Alert Banner if missing */}
      {!hasAnyKey && (
        <div
          className="glass-panel"
          style={{
            padding: '16px 24px',
            borderColor: 'rgba(245, 158, 11, 0.4)',
            background: 'rgba(245, 158, 11, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Key style={{ color: 'var(--accent-amber)' }} size={22} />
            <div>
              <strong style={{ color: 'var(--text-main)' }}>Your {providerLabel} API keys are not set.</strong>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Please click Enter API Key and add one or more keys to start generating.
              </div>
            </div>
          </div>
          <button className="btn btn-amber" onClick={() => setIsSettingsOpen(true)}>
            Enter API Key
          </button>
        </div>
      )}

      {/* Control Hub */}
      <section className="glass-panel control-hub">
        <div className="control-group">
          <label className="control-label">
            <Layers size={14} /> AI Engine Provider
          </label>
          <select
            className="custom-select"
            value={provider}
            onChange={(e) => {
              const nextProvider = e.target.value;
              setProvider(nextProvider);
              const allowed = MODEL_OPTIONS[nextProvider] || [];
              setSelectedModel(
                allowed.includes(selectedModel)
                  ? selectedModel
                  : DEFAULT_MODEL_BY_PROVIDER[nextProvider] || 'auto'
              );
            }}
          >
            <option value="groq">⚡ Groq (Ultra-Fast Llama & Qwen)</option>
            <option value="gemini">✨ Google Gemini Vision</option>
            <option value="openai">🧠 OpenAI ChatGPT (GPT-4o / GPT-5 Vision)</option>
          </select>
        </div>

        <div className="control-group">
          <label className="control-label">
            <Sparkles size={14} /> Model Selector
          </label>
          <select
            className="custom-select"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
          >
            {provider === 'groq' ? (
              <>
                <option value="auto">⚡ Auto-Select Best Active Groq Model</option>
                <option value="qwen/qwen3.8-27b">Qwen 3.8 27B (Multimodal Vision)</option>
                <option value="llama-3.1-8b-instant">Llama 3.1 8B Instant (Ultra-Fast)</option>
              </>
            ) : provider === 'openai' ? (
              <>
                {OPENAI_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m === 'auto' ? '🧠 Auto-Select Best Active OpenAI Model' : m}
                  </option>
                ))}
              </>
            ) : (
              <>
                <option value="gemini-1.5-flash">Gemini 1.5 Flash (Recommended)</option>
                <option value="gemini-1.5-pro">Gemini 1.5 Pro</option>
                <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
              </>
            )}
          </select>
        </div>

        <div className="control-group">
          <label className="control-label">
            <Zap size={14} /> Batch Generation
          </label>
          <select
            className="custom-select"
            value={generationMode}
            onChange={(e) => setGenerationMode(e.target.value)}
            disabled={isProcessingAll}
          >
            <option value="parallel">Parallel — one file per API key</option>
            <option value="sequential">Sequential — use key failover</option>
          </select>
          <div style={{ color: 'var(--text-dim)', fontSize: '0.72rem', lineHeight: 1.5 }}>
            {generationMode === 'parallel'
              ? keysForRequest.length > 1
                ? `Up to ${keysForRequest.length} files run at once, with one request per key.`
                : 'With one available key, files run one at a time.'
              : 'Processes one file at a time and tries another key if the current one is limited.'}
          </div>
        </div>

        <div className="control-group">
          <label className="control-label">
            <FileText size={14} /> Title & Rename Mode
          </label>
          <select
            className="custom-select"
            value={titleMode}
            onChange={(e) => setTitleMode(e.target.value)}
          >
            <option value="fileTitle">🏷️ Use File Title (Rename to Title & Keep)</option>
            <option value="aiTitle">✨ AI Generated Title (Overwrites Title & Rename)</option>
          </select>
        </div>

        <div className="control-group">
          <label className="control-label">
            <Tag size={14} /> Rename Format
          </label>
          <select
            className="custom-select"
            value={filenameFormat}
            onChange={(e) => {
              setFilenameFormat(e.target.value);
              setItems((prev) =>
                prev.map((it) => {
                  if (!it.title || !shouldRenameItem(it)) return it;
                  return {
                    ...it,
                    filename: generateCleanFilename(it.title, it.originalFilename || it.filename, e.target.value)
                  };
                })
              );
            }}
          >
            <option value="hyphen">🏷️ Hyphen-SEO (e.g. modern-vector-art.eps)</option>
            <option value="underscore">🏷️ Underscore (e.g. modern_vector_art.eps)</option>
            <option value="title">🏷️ Title Case (e.g. Modern Vector Art.eps)</option>
          </select>
        </div>

        {/* Pair Sync Toggle Control */}
        <div className="control-group">
          <label className="control-label">
            <Link2 size={14} style={{ color: 'var(--accent-cyan)' }} /> Pair Sync (JPG + EPS)
          </label>
          <div
            onClick={() => setAutoSyncPairs(!autoSyncPairs)}
            style={{
              cursor: 'pointer',
              padding: '10px 14px',
              borderRadius: '8px',
              background: autoSyncPairs ? 'rgba(6, 182, 212, 0.12)' : 'rgba(255,255,255,0.04)',
              border: `1px solid ${autoSyncPairs ? 'rgba(6, 182, 212, 0.35)' : 'var(--border-subtle)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              userSelect: 'none',
            }}
          >
            <span style={{ fontSize: '0.85rem', color: autoSyncPairs ? '#67e8f9' : 'var(--text-muted)', fontWeight: 600 }}>
              {autoSyncPairs ? '✓ Exact Match Sync Active' : '✕ Pair Sync Disabled'}
            </span>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>14.jpg ↔ 14.eps</span>
          </div>
        </div>
      </section>

      {/* Drag & Drop Upload Zone */}
      <div
        className={`dropzone ${isDragging ? 'active' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          type="file"
          ref={fileInputRef}
          multiple
          accept=".jpg,.jpeg,.png,.webp,.eps,.ai"
          onChange={handleFileInput}
          style={{ display: 'none' }}
        />
        <div className="dropzone-icon-box">
          <img src="/logo-256.png" alt="FZ Logo" className="dropzone-logo-img" />
        </div>
        <div className="dropzone-title">Drag & Drop Your Images & Vector Pairs</div>
        <div className="dropzone-desc">
          Drop matching pairs (e.g. <code>14.jpg</code> + <code>14.eps</code>). Metadata generated for the image will <strong>automatically replicate exact title, description, and keywords to the vector</strong>!
        </div>
        <div className="supported-formats">
          <span className="format-tag">.EPS (Vector)</span>
          <span className="format-tag">.JPG (Preview)</span>
          <span className="format-tag">.AI (Vector)</span>
          <span className="format-tag">.PNG</span>
        </div>
      </div>

      {/* Batch Actions & Stats Bar */}
      {items.length > 0 && (
        <section className="glass-panel" style={{ overflow: 'hidden' }}>
          {/* Adobe Stock Contributor Status Filter Bar */}
          <div className="adobe-filter-bar" style={{ padding: '10px 16px', background: 'rgba(0,0,0,0.25)', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, marginRight: 6 }}>
              <ShieldCheck size={15} style={{ color: '#c084fc' }} /> Adobe Stock Status:
            </span>
            <button
              className={`adobe-filter-btn ${adobeStockFilter === 'all' ? 'active' : ''}`}
              onClick={() => setAdobeStockFilter('all')}
            >
              All Files ({items.length})
            </button>
            <button
              className={`adobe-filter-btn ready ${adobeStockFilter === 'ready' ? 'active' : ''}`}
              onClick={() => setAdobeStockFilter('ready')}
            >
              <CheckCircle2 size={13} />
              🟢 Ready ({items.filter((i) => i.adobeInspection?.verdict === 'ready').length})
            </button>
            <button
              className={`adobe-filter-btn warning ${adobeStockFilter === 'review' ? 'active' : ''}`}
              onClick={() => setAdobeStockFilter('review')}
            >
              <AlertTriangle size={13} />
              🟡 Review ({items.filter((i) => i.adobeInspection?.verdict === 'review').length})
            </button>
            <button
              className={`adobe-filter-btn reject ${adobeStockFilter === 'rejected' ? 'active' : ''}`}
              onClick={() => setAdobeStockFilter('rejected')}
            >
              <XCircle size={13} />
              🔴 Rejection Risks ({items.filter((i) => i.adobeInspection?.verdict === 'rejected').length})
            </button>
            <button
              className={`adobe-filter-btn ${adobeStockFilter === 'pending' ? 'active' : ''}`}
              onClick={() => setAdobeStockFilter('pending')}
            >
              <HelpCircle size={13} />
              ⏳ Unchecked ({items.filter((i) => !i.adobeInspection).length})
            </button>
          </div>

          <div className="batch-toolbar">
            <div className="batch-stats">
              <div className="stat-pill">
                Queue: <strong>{items.length} Files</strong>
              </div>
              <div className="stat-pill">
                Ready: <strong>{items.filter((i) => i.status === 'ready' || i.status === 'embedded').length}</strong>
              </div>
              {pairedCount > 0 && (
                <div className="stat-pill" style={{ color: '#67e8f9', background: 'rgba(6, 182, 212, 0.1)', padding: '2px 8px', borderRadius: '4px' }}>
                  <Link2 size={13} />
                  <strong>{pairedCount} Pair(s) Linked</strong> (e.g. 14.jpg ↔ 14.eps)
                </div>
              )}
              {isProcessingAll && (
                <div className="stat-pill" style={{ color: 'var(--accent-cyan)' }}>
                  <RefreshCw size={14} className="spinner" />
                  Processing {processingProgress.current} / {processingProgress.total}...
                </div>
              )}
            </div>

            <div className="toolbar-buttons">
              <button
                className="btn btn-primary"
                onClick={generateAll}
                disabled={isProcessingAll || items.length === 0}
              >
                {isProcessingAll ? (
                  <>
                    <RefreshCw size={16} className="spinner" />
                    Generating Batch...
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Generate & Sync All
                  </>
                )}
              </button>

              <button
                className="btn btn-emerald"
                onClick={downloadAllAsZip}
                disabled={isZipping || isCsvZipping || items.filter((i) => i.keywords.length > 0).length === 0}
                title="Download all files with separate Adobe Stock and Magnific CSVs in one ZIP"
              >
                {isZipping ? (
                  <>
                    <RefreshCw size={16} className="spinner" />
                    Packaging ZIP...
                  </>
                ) : (
                  <>
                    <Archive size={16} />
                    Download All Files (.ZIP)
                  </>
                )}
              </button>

              <button
                className="btn btn-emerald"
                onClick={downloadCsvsAsZip}
                disabled={isZipping || isCsvZipping || items.filter((i) => i.keywords.length > 0).length === 0}
                title="Download only the separate Adobe Stock and Magnific CSV files"
              >
                {isCsvZipping ? (
                  <>
                    <RefreshCw size={16} className="spinner" />
                    Packaging CSVs...
                  </>
                ) : (
                  <>
                    <FileSpreadsheet size={16} style={{ color: '#ffffff' }} />
                    Download CSVs (.ZIP)
                  </>
                )}
              </button>

              <button
                className="btn btn-secondary"
                onClick={() => exportCsv('adobe')}
                title="Download formatted CSV with new filenames for Adobe Stock"
              >
                <FileSpreadsheet size={16} style={{ color: '#f87171' }} />
                Adobe Stock CSV
              </button>

              <button
                className="btn btn-secondary"
                onClick={() => exportCsv('shutterstock')}
                title="Download formatted CSV with new filenames for Shutterstock"
              >
                <FileSpreadsheet size={16} style={{ color: '#fb923c' }} />
                Shutterstock CSV
              </button>

              <button
                className="btn btn-secondary"
                onClick={() => exportCsv('vecteezy')}
                title="Download formatted CSV with new filenames for Vecteezy"
              >
                <FileSpreadsheet size={16} style={{ color: '#38bdf8' }} />
                Vecteezy CSV
              </button>

              <button
                className="btn btn-secondary"
                onClick={() => exportCsv('magnific')}
                title="Download formatted CSV with new filenames for Magnific"
              >
                <FileSpreadsheet size={16} style={{ color: '#c084fc' }} />
                Magnific CSV
              </button>

              <button
                className="btn btn-secondary"
                onClick={() => setItems([])}
                style={{ color: 'var(--accent-rose)' }}
                title="Clear all files"
              >
                <Trash2 size={16} />
                Clear
              </button>
            </div>
          </div>
          {(isProcessingAll || liveGenerationLog.length > 0) && (
            <div className="live-generation-console" aria-live="polite">
              <div className="live-console-header">
                <div className="live-console-title">
                  <span className={`live-console-orb ${isProcessingAll ? 'active' : ''}`} />
                  <Activity size={15} />
                  <span>LIVE GENERATION CONSOLE</span>
                </div>
                <div className="live-console-status">
                  {isProcessingAll ? (
                    <>
                      <RefreshCw size={13} className="spinner" />
                      PROCESSING {processingProgress.current}/{processingProgress.total}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={13} />
                      SESSION COMPLETE
                    </>
                  )}
                </div>
              </div>
              {processingProgress.total > 0 && (
                <div className="live-progress-track">
                  <div
                    className="live-progress-bar"
                    style={{ width: `${processingProgress.total ? (processingProgress.current / processingProgress.total) * 100 : 0}%` }}
                  />
                  <div className="live-progress-glow" />
                </div>
              )}
              <div className="live-console-lines" ref={liveLogRef}>
                {liveGenerationLog.map((entry) => (
                  <div className={`live-log-line ${entry.type}`} key={entry.id}>
                    <span className="live-log-time">{entry.time}</span>
                    <span className="live-log-marker">{entry.type === 'success' ? 'OK' : entry.type === 'error' ? 'ERR' : entry.type === 'warning' ? 'WARN' : entry.type === 'processing' ? 'RUN' : 'SYS'}</span>
                    <span className="live-log-message">{entry.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {pendingUploadFiles && (
        <div className="modal-overlay" onClick={() => setPendingUploadFiles(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Rename uploaded files?</div>
              <button
                className="modal-close-btn"
                onClick={() => setPendingUploadFiles(null)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <p style={{ color: 'var(--text-muted)', lineHeight: 1.6, margin: 0 }}>
              Choose whether to rename these {pendingUploadFiles.length} file(s) using their metadata titles.
              Your choice also determines the filenames used in exported CSV files.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px',
                  borderRadius: '8px',
                  border: `1px solid ${!renameUploadedFiles ? 'rgba(16, 185, 129, 0.6)' : 'var(--border-subtle)'}`,
                  background: !renameUploadedFiles ? 'rgba(16, 185, 129, 0.1)' : 'rgba(255,255,255,0.02)',
                  cursor: 'pointer'
                }}
              >
                <input
                  type="radio"
                  name="upload-rename-choice"
                  checked={!renameUploadedFiles}
                  onChange={() => setRenameUploadedFiles(false)}
                  style={{ accentColor: 'var(--accent-emerald)', marginTop: '3px' }}
                />
                <span>
                  <strong>Keep original names</strong>
                  <span style={{ display: 'block', color: 'var(--text-dim)', fontSize: '0.78rem', marginTop: '3px' }}>
                    Use the filenames exactly as uploaded. (Default)
                  </span>
                </span>
              </label>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px',
                  borderRadius: '8px',
                  border: `1px solid ${renameUploadedFiles ? 'rgba(139, 92, 246, 0.6)' : 'var(--border-subtle)'}`,
                  background: renameUploadedFiles ? 'rgba(139, 92, 246, 0.1)' : 'rgba(255,255,255,0.02)',
                  cursor: 'pointer'
                }}
              >
                <input
                  type="radio"
                  name="upload-rename-choice"
                  checked={renameUploadedFiles}
                  onChange={() => setRenameUploadedFiles(true)}
                  style={{ accentColor: 'var(--accent-purple)', marginTop: '3px' }}
                />
                <span>
                  <strong>Rename files</strong>
                  <span style={{ display: 'block', color: 'var(--text-dim)', fontSize: '0.78rem', marginTop: '3px' }}>
                    Rename using the metadata title.
                  </span>
                </span>
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={() => setPendingUploadFiles(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={confirmUpload}>
                {renameUploadedFiles ? 'Rename and add files' : 'Keep names and add files'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Asset Cards Grid */}
      {(() => {
        const filteredItems = items.filter((item) => {
          if (adobeStockFilter === 'all') return true;
          if (adobeStockFilter === 'ready') return item.adobeInspection?.verdict === 'ready';
          if (adobeStockFilter === 'review') return item.adobeInspection?.verdict === 'review';
          if (adobeStockFilter === 'rejected') return item.adobeInspection?.verdict === 'rejected';
          if (adobeStockFilter === 'pending') return !item.adobeInspection;
          return true;
        });

        if (filteredItems.length === 0 && items.length > 0) {
          return (
            <div style={{ padding: '40px 20px', textAlign: 'center', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid var(--border-subtle)', margin: '20px 0' }}>
              <Filter size={32} style={{ color: 'var(--text-dim)', margin: '0 auto 10px' }} />
              <div style={{ color: '#fff', fontWeight: 600, fontSize: '1rem' }}>No files match the "{adobeStockFilter.toUpperCase()}" filter</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 4 }}>
                Switch back to "All Files" to see all items in your queue.
              </div>
              <button className="btn btn-secondary" style={{ marginTop: 12, margin: '12px auto 0' }} onClick={() => setAdobeStockFilter('all')}>
                Show All ({items.length}) Files
              </button>
            </div>
          );
        }

        return (
          <section className="asset-cards-grid">
            {filteredItems.map((item) => {
              const titleLength = (item.title || '').length;
              // Check if there is another companion in the queue with the exact same original base name
              const companion = items.find(
                (it) => it.id !== item.id && it.originalBaseName === item.originalBaseName
              );

          return (
            <div key={item.id} className="asset-card">
              {/* Preview Pane */}
              <div className="asset-preview-pane">
                <div className="thumbnail-container">
                  {item.previewUrl ? (
                    <img src={item.previewUrl} alt={item.filename} className="thumbnail-img" />
                  ) : companion && companion.previewUrl ? (
                    // If this vector has a companion image, show the companion's preview!
                    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                      <img src={companion.previewUrl} alt={item.filename} className="thumbnail-img" />
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '6px',
                          right: '6px',
                          background: 'rgba(0,0,0,0.75)',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '0.65rem',
                          color: '#38bdf8',
                          fontWeight: 700,
                        }}
                      >
                        Preview from {companion.originalFilename}
                      </div>
                    </div>
                  ) : (
                    <div className="thumbnail-vector-placeholder">
                      <FileCode size={40} />
                      <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Vector Graphic</span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>{item.filename.split('.').pop().toUpperCase()}</span>
                    </div>
                  )}
                </div>

                <div className="file-meta-info">
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                      background: 'rgba(139, 92, 246, 0.1)',
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: '1px solid rgba(139, 92, 246, 0.25)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.68rem', color: '#c084fc', fontWeight: 700, textTransform: 'uppercase' }}>
                        Renamed File:
                      </span>
                    </div>
                    <input
                      type="text"
                      className="renamed-file-input"
                      value={item.filename}
                      onChange={(e) => handleFilenameChange(item.id, e.target.value)}
                      title="Renamed file name (auto-updates to title, or can be edited)"
                      style={{
                        background: 'rgba(15, 23, 42, 0.6)',
                        border: '1px solid rgba(139, 92, 246, 0.3)',
                        borderRadius: '4px',
                        color: '#f8fafc',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        padding: '4px 6px',
                        width: '100%',
                        fontFamily: 'monospace',
                        outline: 'none'
                      }}
                    />
                    {item.originalFilename && item.originalFilename !== item.filename && (
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-dim)' }}>
                        Original: {item.originalFilename}
                      </span>
                    )}
                  </div>

                  {/* Paired companion badge */}
                  {companion && (
                    <div
                      style={{
                        marginTop: '4px',
                        fontSize: '0.7rem',
                        color: '#67e8f9',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        background: 'rgba(6, 182, 212, 0.1)',
                        padding: '3px 6px',
                        borderRadius: '4px',
                        border: '1px solid rgba(6, 182, 212, 0.2)',
                      }}
                    >
                      <Link2 size={12} />
                      <span>Paired with <strong>{companion.originalFilename}</strong> (Exact Sync)</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                    <span className="file-size-badge">{item.size}</span>
                    {item.usage && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontFamily: 'var(--font-mono)',
                          color: '#a78bfa',
                          background: 'rgba(139, 92, 246, 0.15)',
                          padding: '1px 6px',
                          borderRadius: '4px',
                        }}
                        title={item.usage.note || `Total: ${item.usage.totalTokens} tokens`}
                      >
                        {item.usage.note ? '🔗 Synced Pair' : `⚡ ${item.usage.totalTokens} tok`}
                      </span>
                    )}
                    <select
                      value={item.assetType}
                      onChange={(e) => updateItem(item.id, { assetType: e.target.value })}
                      style={{
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '4px',
                        color: 'var(--text-muted)',
                        fontSize: '0.72rem',
                        padding: '2px 4px',
                        outline: 'none',
                      }}
                    >
                      <option value="vector">Vector</option>
                      <option value="photo">Photo</option>
                      <option value="ai">AI Art</option>
                    </select>
                  </div>
                </div>

                {/* Adobe Stock Pre-Flight Inspector Badge */}
                <div
                  className={`adobe-audit-badge ${
                    item.adobeInspection
                      ? item.adobeInspection.verdict === 'ready'
                        ? 'pass'
                        : item.adobeInspection.verdict === 'review'
                        ? 'warning'
                        : 'rejected'
                      : 'pending'
                  }`}
                  onClick={() => {
                    if (item.adobeInspection) {
                      setSelectedAuditItem(item);
                    } else {
                      inspectAdobeStockCompliance(item);
                    }
                  }}
                  title="Click to view detailed Adobe Stock Pre-Flight Rejection Audit & Illustrator/Photoshop Fixes"
                  style={{ marginTop: '8px' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      {item.adobeInspection ? (
                        item.adobeInspection.verdict === 'ready' ? (
                          <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={12} /> Adobe Stock Ready
                          </span>
                        ) : item.adobeInspection.verdict === 'review' ? (
                          <span style={{ color: '#fbbf24', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <AlertTriangle size={12} /> Review Needed
                          </span>
                        ) : (
                          <span style={{ color: '#f87171', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <XCircle size={12} /> Rejection Risk
                          </span>
                        )
                      ) : (
                        <span style={{ color: '#c084fc', display: 'flex', alignItems: 'center', gap: 4 }}>
                          <ShieldCheck size={12} /> Check Adobe Stock
                        </span>
                      )}
                    </span>

                    {item.adobeInspection && (
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          fontSize: '0.72rem',
                          color:
                            item.adobeInspection.probabilityScore >= 80
                              ? '#34d399'
                              : item.adobeInspection.probabilityScore >= 50
                              ? '#fbbf24'
                              : '#f87171',
                        }}
                      >
                        {item.adobeInspection.probabilityScore}%
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    {item.adobeInspection ? (
                      <>
                        <span>
                          {item.adobeInspection.issues.length > 0
                            ? `${item.adobeInspection.issues.length} issue(s) detected`
                            : '✓ 100% compliant'}
                        </span>
                        <span style={{ color: 'var(--accent-cyan)', fontSize: '0.68rem', display: 'flex', alignItems: 'center', gap: 2 }}>
                          <Eye size={11} /> Details
                        </span>
                      </>
                    ) : (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Sparkles size={10} /> Scan for Rejections
                      </span>
                    )}
                  </div>
                </div>

                {/* Status indicator */}
                <div style={{ marginTop: 'auto' }}>
                  {item.status === 'generating' && (
                    <span className="status-pill processing">
                      <RefreshCw size={12} className="spinner" /> Analyzing visual...
                    </span>
                  )}
                  {item.status === 'ready' && (
                    <span className="status-pill ready">
                      <Check size={12} /> Renamed & {item.keywords.length} tags ready
                    </span>
                  )}
                  {item.status === 'embedded' && (
                    <span className="status-pill embedded">
                      <Check size={12} /> Saved: {item.filename}
                    </span>
                  )}
                  {item.status === 'error' && (
                    <div style={{ color: 'var(--accent-rose)', fontSize: '0.75rem', marginTop: '4px' }}>
                      <AlertCircle size={12} style={{ display: 'inline', marginRight: 4 }} />
                      {item.error ? item.error.slice(0, 85) : 'Failed'}
                    </div>
                  )}
                </div>
              </div>

              {/* Content Pane */}
              <div className="asset-content-pane">
                {/* Title */}
                <div className="input-row">
                  <div className="input-row-header">
                    <label className="field-label">
                      Commercial Title {companion && <span style={{ color: '#67e8f9' }}>(Syncs with {companion.originalFilename})</span>}
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => generateAiTitleOnly(item)}
                        disabled={isProcessingAll}
                        title="Generate a descriptive stock title with AI"
                        style={{
                          background: 'rgba(192, 132, 252, 0.1)',
                          border: '1px solid rgba(192, 132, 252, 0.3)',
                          borderRadius: '4px',
                          color: '#c084fc',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          cursor: isProcessingAll ? 'not-allowed' : 'pointer',
                          opacity: isProcessingAll ? 0.5 : 1,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <Sparkles size={11} /> AI Title
                      </button>
                      <span
                        className={`counter-badge ${
                          titleLength >= 40 && titleLength <= 80
                            ? 'good'
                            : titleLength > 0
                            ? 'warning'
                            : ''
                        }`}
                      >
                        {titleLength} chars (Recommended: 40-70)
                      </span>
                    </div>
                  </div>
                  <input
                    type="text"
                    className="title-input"
                    value={item.title}
                    onChange={(e) => handleTitleChange(item.id, e.target.value)}
                    placeholder="Enter or generate descriptive stock title..."
                  />
                </div>

                {/* Categories */}
                <div className="category-row">
                  <div className="input-row">
                    <label className="field-label">Adobe Stock Category</label>
                    <select
                      className="custom-select"
                      value={item.adobeCategory}
                      onChange={(e) => handleCategoryChange(item.id, 'adobeCategory', e.target.value)}
                    >
                      {ADOBE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="input-row">
                    <label className="field-label">Shutterstock Category</label>
                    <select
                      className="custom-select"
                      value={item.shutterstockCategory}
                      onChange={(e) => handleCategoryChange(item.id, 'shutterstockCategory', e.target.value)}
                    >
                      {SHUTTERSTOCK_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Tag Studio */}
                <div className="tag-studio">
                  <div className="tag-studio-header">
                    <label className="field-label">
                      Microstock Tag Studio{' '}
                      <span style={{ color: 'var(--accent-purple)' }}>({item.keywords.length}/49)</span>
                      {companion && (
                        <span style={{ color: '#67e8f9', fontSize: '0.72rem', marginLeft: 6, fontWeight: 500 }}>
                          (Mirrored to {companion.originalFilename})
                        </span>
                      )}
                    </label>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <span className="top10-explanation">
                        <Sparkles size={12} /> Top 10 = Adobe Search Priority
                      </span>
                      {item.keywords.length > 0 && (
                        <button
                          className="btn btn-secondary"
                          style={{ padding: '3px 8px', fontSize: '0.75rem' }}
                          onClick={() => copyTags(item)}
                        >
                          {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />}
                          {copiedId === item.id ? 'Copied' : 'Copy Tags'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Tags Cloud */}
                  <div className="tags-cloud">
                    {item.keywords.map((kw, kwIdx) => {
                      const isTop10 = kwIdx < 10;
                      return (
                        <span key={kwIdx} className={`tag-chip ${isTop10 ? 'top-10' : ''}`}>
                          {isTop10 && <span className="tag-rank-num">#{kwIdx + 1}</span>}
                          {kw}
                          <button
                            type="button"
                            className="tag-remove-btn"
                            onClick={() => removeTag(item.id, kwIdx)}
                            title="Remove keyword"
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}

                    {item.keywords.length === 0 && (
                      <div style={{ color: 'var(--text-dim)', fontSize: '0.85rem', padding: '12px' }}>
                        No keywords generated yet. Click "Generate & Sync" below.
                      </div>
                    )}
                  </div>

                  {/* Add Tag Box */}
                  <div className="add-tag-box">
                    <input
                      type="text"
                      className="add-tag-input"
                      placeholder="Add custom tags (press Enter or comma)..."
                      value={item.newTagInput || ''}
                      onChange={(e) => updateItem(item.id, { newTagInput: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          addTag(item.id);
                        }
                      }}
                    />
                    <button className="btn btn-secondary" onClick={() => addTag(item.id)}>
                      + Add
                    </button>
                  </div>
                </div>

                {/* Bottom Card Actions */}
                <div className="card-bottom-actions">
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-primary"
                      style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                      onClick={() => generateItemMetadata(item)}
                      disabled={item.status === 'generating' || isProcessingAll}
                    >
                      <RefreshCw size={14} className={item.status === 'generating' ? 'spinner' : ''} />
                      {item.status === 'ready'
                        ? companion ? 'Regenerate Pair' : 'Regenerate'
                        : companion
                          ? 'Generate & Sync Pair'
                          : shouldRenameItem(item) ? 'Generate & Rename' : 'Generate & Keep Name'}
                    </button>

                    {!item.isVector && item.keywords.length > 0 && (
                      <button
                        className="btn btn-emerald"
                        style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                        onClick={() => embedIptc(item)}
                        title={`Embed IPTC and download as "${item.filename}"`}
                      >
                        <Download size={14} />
                        Embed IPTC & Save as {item.filename}
                      </button>
                    )}

                    {item.isVector && item.title && (
                      <button
                        className="btn btn-emerald"
                        style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                        onClick={() => downloadRenamedFile(item)}
                        title={`Download vector file renamed to "${item.filename}"`}
                      >
                        <Download size={14} />
                        Download Vector ({item.filename})
                      </button>
                    )}

                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '6px 10px', color: item.adobeInspection?.verdict === 'ready' ? '#34d399' : item.adobeInspection?.verdict === 'rejected' ? '#f87171' : '#c084fc' }}
                      onClick={() => inspectAdobeStockCompliance(item)}
                      disabled={isAuditingItem}
                      title="Run Adobe Stock rejection & technical compliance inspection"
                    >
                      <ShieldCheck size={14} />
                      {item.adobeInspection ? 'Re-Check Adobe' : 'Check Adobe'}
                    </button>
                  </div>

                  <button
                    className="btn btn-secondary"
                    style={{ color: 'var(--accent-rose)', padding: '6px 10px' }}
                    onClick={() => removeItem(item.id)}
                    title="Remove item"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </section>
    );
  })()}
      </>
      )}

      {/* Credits & Quota Monitor Modal */}
      {isQuotaModalOpen && (
        <div className="modal-overlay" onClick={() => setIsQuotaModalOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <img src="/logo-64.png" alt="FZ Logo" style={{ width: 26, height: 26, objectFit: 'contain', filter: 'drop-shadow(0 0 6px rgba(56, 189, 248, 0.6))' }} />
                FZ API Credits & Quota Monitor
              </div>
              <button className="modal-close-btn" onClick={() => setIsQuotaModalOpen(false)}>
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div
                style={{
                  background: 'rgba(255, 255, 255, 0.04)',
                  padding: '14px 18px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Active Provider & Key Pool
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: 700, color: '#f8fafc', marginTop: '2px' }}>
                    {providerLabel}{' '}
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: '#c084fc', marginLeft: 6 }}>
                      ({keysForRequest.length > 0 ? `${keysForRequest.length} active · ${maskedKey}` : 'No keys'})
                    </span>
                  </div>
                </div>
                <button
                  className="btn btn-secondary"
                  style={{ fontSize: '0.78rem', padding: '6px 12px' }}
                  onClick={checkLiveQuota}
                  disabled={isCheckingQuota}
                >
                  <RefreshCw size={13} className={isCheckingQuota ? 'spinner' : ''} />
                  Refresh
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Gauge size={15} style={{ color: 'var(--accent-cyan)' }} />
                    Daily Requests Remaining:
                  </span>
                  <strong style={{ color: '#fff', fontFamily: 'var(--font-mono)' }}>
                    {quotaStats.remainingRequests || '1,000'} / {quotaStats.limitRequests || '1,000'} reqs
                  </strong>
                </div>
                <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      background: 'linear-gradient(90deg, var(--accent-cyan), var(--accent-purple))',
                      width: `${Math.min(100, Math.max(5, ((parseInt(quotaStats.remainingRequests, 10) || 1000) / (parseInt(quotaStats.limitRequests, 10) || 1000)) * 100))}%`,
                      transition: 'width 0.4s ease',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Zap size={15} style={{ color: 'var(--accent-purple)' }} />
                    Tokens Limit (TPM):
                  </span>
                  <strong style={{ color: '#fff', fontFamily: 'var(--font-mono)' }}>
                    {quotaStats.remainingTokens ? `${parseInt(quotaStats.remainingTokens).toLocaleString()} left` : 'Active'}
                  </strong>
                </div>
                <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      background: 'linear-gradient(90deg, var(--accent-emerald), #10b981)',
                      width: '95%',
                      transition: 'width 0.4s ease',
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '12px',
                  marginTop: '4px',
                }}
              >
                <div
                  style={{
                    background: 'rgba(255,255,255,0.03)',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>Session Tokens Used</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--accent-purple)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                    {quotaStats.totalTokensSession.toLocaleString()}
                  </div>
                </div>

                <div
                  style={{
                    background: 'rgba(255,255,255,0.03)',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>Files Processed</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--accent-emerald)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                    {quotaStats.totalRequestsSession}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--text-dim)' }}>
                <Clock size={14} />
                <span>
                  Quota resets continuously. Last checked: {quotaStats.lastChecked || 'Just now'}.
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '12px' }}>
              <button className="btn btn-primary" onClick={() => setIsQuotaModalOpen(false)}>
                Close Monitor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {isSettingsOpen && (
        <div className="modal-overlay" onClick={() => setIsSettingsOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <img src="/logo-64.png" alt="FZ Logo" style={{ width: 26, height: 26, objectFit: 'contain', filter: 'drop-shadow(0 0 6px rgba(56, 189, 248, 0.6))' }} />
                AI API Credentials & Settings
              </div>
              <button className="modal-close-btn" onClick={() => setIsSettingsOpen(false)}>
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'rgba(139, 92, 246, 0.10)',
                  border: '1px solid rgba(139, 92, 246, 0.30)'
                }}
              >
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Active Engine</span>
                <strong style={{ color: '#d8b4fe', fontSize: '0.85rem' }}>{providerLabel}</strong>
              </div>

              <KeyManager
                key={provider}
                provider={provider}
                providerLabel={providerLabel}
                placeholder={PROVIDER_KEY_PLACEHOLDERS[provider] || 'Paste API key...'}
                keys={activeKeys}
                checkingIds={checkingKeyIds}
                isCheckingAll={isCheckingAllKeys || isCheckingQuota}
                onAdd={addProviderKey}
                onRemove={removeProviderKey}
                onToggle={toggleProviderKey}
                onCheck={checkSingleKey}
                onCheckAll={checkAllProviderKeys}
              />

              <div
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--text-dim)',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px dashed var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  lineHeight: 1.6
                }}
              >
                💡 Add multiple keys per engine for automatic failover. Switch engines anytime from the
                <strong> AI Engine Provider</strong> dropdown in the Control Hub. Keys stay in this browser
                (localStorage), are not synced to your Google account, and are sent through the MetaStock API server when used.
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
              <button className="btn btn-secondary" onClick={() => setIsSettingsOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={saveSettings}>
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Adobe Stock Pre-Flight Inspector & Approval Audit Modal */}
      {selectedAuditItem && selectedAuditItem.adobeInspection && (
        <div className="modal-overlay" onClick={() => setSelectedAuditItem(null)}>
          <div className="adobe-modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div>
                <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <ShieldCheck size={24} style={{ color: selectedAuditItem.adobeInspection.verdict === 'ready' ? '#10b981' : selectedAuditItem.adobeInspection.verdict === 'rejected' ? '#ef4444' : '#f59e0b' }} />
                  Adobe Stock Pre-Flight Inspector & Approval Engine
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Target File: <strong style={{ color: '#fff', fontFamily: 'var(--font-mono)' }}>{selectedAuditItem.filename}</strong>
                  {selectedAuditItem.originalFilename !== selectedAuditItem.filename && (
                    <span style={{ color: 'var(--text-dim)', marginLeft: 8 }}>(Original: {selectedAuditItem.originalFilename})</span>
                  )}
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setSelectedAuditItem(null)}>
                ✕
              </button>
            </div>

            <div style={{ padding: '20px 24px' }}>
              {/* Acceptance Probability Score Banner */}
              <div className={`adobe-score-banner ${selectedAuditItem.adobeInspection.verdict === 'ready' ? 'pass' : selectedAuditItem.adobeInspection.verdict === 'review' ? 'warning' : 'rejected'}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <div
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: '50%',
                      background: 'rgba(0,0,0,0.4)',
                      border: `3px solid ${selectedAuditItem.adobeInspection.verdict === 'ready' ? '#10b981' : selectedAuditItem.adobeInspection.verdict === 'rejected' ? '#ef4444' : '#f59e0b'}`,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    <span style={{ fontSize: '1.25rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#fff' }}>
                      {selectedAuditItem.adobeInspection.probabilityScore}%
                    </span>
                    <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Pass Rate</span>
                  </div>

                  <div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {selectedAuditItem.adobeInspection.verdict === 'ready' ? (
                        <>
                          <CheckCircle2 size={20} style={{ color: '#10b981' }} />
                          <span>Adobe Stock Ready — High Acceptance Probability</span>
                        </>
                      ) : selectedAuditItem.adobeInspection.verdict === 'review' ? (
                        <>
                          <AlertTriangle size={20} style={{ color: '#f59e0b' }} />
                          <span>Review Recommended — Minor Warnings Detected</span>
                        </>
                      ) : (
                        <>
                          <XCircle size={20} style={{ color: '#ef4444' }} />
                          <span>Rejection Risk — Policy or Technical Violations</span>
                        </>
                      )}
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px', maxWidth: '650px' }}>
                      {selectedAuditItem.adobeInspection.summary}
                    </div>
                  </div>
                </div>

                <button
                  className="btn btn-secondary"
                  style={{ fontSize: '0.78rem', padding: '6px 14px', flexShrink: 0 }}
                  onClick={() => inspectAdobeStockCompliance(selectedAuditItem)}
                  disabled={isAuditingItem}
                >
                  <RefreshCw size={13} className={isAuditingItem ? 'spinner' : ''} />
                  {isAuditingItem ? 'Inspecting...' : 'Re-Run Inspection'}
                </button>
              </div>

              {/* Navigation Tabs */}
              <div className="adobe-tab-nav" style={{ padding: '0 0 12px 0' }}>
                <button
                  className={`adobe-tab-item ${auditModalTab === 'issues' ? 'active' : ''}`}
                  onClick={() => setAuditModalTab('issues')}
                >
                  <AlertCircle size={15} />
                  Rejection Risks ({selectedAuditItem.adobeInspection.issues?.length || 0})
                </button>
                <button
                  className={`adobe-tab-item ${auditModalTab === 'specs' ? 'active' : ''}`}
                  onClick={() => setAuditModalTab('specs')}
                >
                  <FileCode size={15} />
                  Vector & Technical Specs
                </button>
                <button
                  className={`adobe-tab-item ${auditModalTab === 'ip' ? 'active' : ''}`}
                  onClick={() => setAuditModalTab('ip')}
                >
                  <ShieldCheck size={15} />
                  Trademark & IP Audit
                </button>
                <button
                  className={`adobe-tab-item ${auditModalTab === 'metadata' ? 'active' : ''}`}
                  onClick={() => setAuditModalTab('metadata')}
                >
                  <Tag size={15} />
                  Metadata & SEO Rules
                </button>
                <button
                  className={`adobe-tab-item ${auditModalTab === 'passed' ? 'active' : ''}`}
                  onClick={() => setAuditModalTab('passed')}
                >
                  <CheckCircle2 size={15} />
                  Passed Checks ({selectedAuditItem.adobeInspection.passed?.length || 0})
                </button>
              </div>

              {/* Tab 1: Issues & Step-by-Step Fixes */}
              {auditModalTab === 'issues' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '16px' }}>
                  {(!selectedAuditItem.adobeInspection.issues || selectedAuditItem.adobeInspection.issues.length === 0) ? (
                    <div style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: '10px', padding: '24px', textAlign: 'center' }}>
                      <CheckCircle2 size={36} style={{ color: '#10b981', margin: '0 auto 10px' }} />
                      <div style={{ fontSize: '1rem', fontWeight: 700, color: '#34d399' }}>Zero Rejection Risks Detected!</div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        This file complies with the Adobe Stock technical rules: {selectedAuditItem.isVector ? '15–65 MP artboard' : '4–100 MP resolution'}, 45 MB maximum size, {selectedAuditItem.isVector ? 'RGB color mode, (0,0) artboard offset, outlined text, and pure vector content' : 'JPEG format with an sRGB profile'}, plus the metadata standards.
                      </div>
                    </div>
                  ) : (
                    selectedAuditItem.adobeInspection.issues.map((issue, idx) => (
                      <div key={idx} className={`adobe-issue-card ${issue.severity === 'rejection' ? 'critical' : 'warning'}`}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 800,
                                textTransform: 'uppercase',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                background: issue.severity === 'rejection' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                                color: issue.severity === 'rejection' ? '#f87171' : '#fbbf24',
                                border: `1px solid ${issue.severity === 'rejection' ? 'rgba(239, 68, 68, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`
                              }}
                            >
                              {issue.severity === 'rejection' ? '🔴 Auto-Rejection Reason' : '🟡 Review Warning'}
                            </span>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', fontWeight: 600 }}>
                              Category: {issue.category}
                            </span>
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff' }}>{issue.title}</div>
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>{issue.message}</div>
                        </div>

                        {issue.fixGuide && (
                          <div className="adobe-fix-box">
                            <div style={{ fontSize: '0.74rem', color: '#34d399', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Wrench size={14} /> How to Fix (Adobe Illustrator / Photoshop):
                            </div>
                            <div style={{ fontSize: '0.8rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                              {issue.fixGuide}
                            </div>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Tab 2: Vector & Technical Specs */}
              {auditModalTab === 'specs' && (
                <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div className="adobe-spec-grid">
                    <div className="adobe-spec-card">
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Asset Format</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff' }}>
                        {selectedAuditItem.isVector ? 'Vector (EPS / AI)' : 'Raster Image (JPEG)'}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {selectedAuditItem.adobeInspection.specs?.format || selectedAuditItem.filename.split('.').pop().toUpperCase()}
                      </div>
                    </div>

                    <div className="adobe-spec-card">
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Dimensions & Resolution</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.resolutionPass ? '#34d399' : '#f87171' }}>
                        {selectedAuditItem.adobeInspection.specs?.megapixels || 'Not detected'}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {selectedAuditItem.adobeInspection.specs?.dimensions || 'Resolution'}
                        {selectedAuditItem.adobeInspection.specs?.width ? ` ${selectedAuditItem.isVector ? 'pt' : 'px'}` : ''}
                        {' '}(Required: {selectedAuditItem.isVector ? '15–65 MP' : '4–100 MP'})
                      </div>
                    </div>

                    <div className="adobe-spec-card">
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>File Size Limit</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.fileSizePass ? '#34d399' : '#f87171' }}>
                        {selectedAuditItem.adobeInspection.specs?.fileSize || selectedAuditItem.size}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Maximum: 45 MB (Adobe Stock)
                      </div>
                    </div>

                    <div className="adobe-spec-card">
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Color Mode</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.colorModePass === true ? '#34d399' : selectedAuditItem.adobeInspection.specs?.colorModePass === false ? '#f87171' : 'var(--text-muted)' }}>
                        {selectedAuditItem.adobeInspection.specs?.colorSpace || 'Unknown'}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {selectedAuditItem.isVector ? 'Document color mode must be RGB' : 'JPEG must use sRGB'}
                      </div>
                    </div>

                    {selectedAuditItem.isVector ? (
                      <>
                        <div className="adobe-spec-card">
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Artboard Offset</div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.artboardOffsetPass ? '#34d399' : '#f87171' }}>
                            {selectedAuditItem.adobeInspection.specs?.artboardOffset || 'Not detected'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Required: (0,0) upper-left corner
                          </div>
                        </div>

                        <div className="adobe-spec-card">
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Vector Font Outlines</div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.fontsPass === true ? '#34d399' : selectedAuditItem.adobeInspection.specs?.fontsPass === false ? '#f87171' : 'var(--text-muted)' }}>
                            {selectedAuditItem.adobeInspection.specs?.fontsPass === true ? '✓ All Outlined' : selectedAuditItem.adobeInspection.specs?.fontsPass === false ? '✕ Live Fonts Found' : 'Not checked'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {selectedAuditItem.adobeInspection.specs?.fontDetails || 'Text outlines status'}
                          </div>
                        </div>

                        <div className="adobe-spec-card">
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Embedded Bitmaps</div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.bitmapsPass === true ? '#34d399' : selectedAuditItem.adobeInspection.specs?.bitmapsPass === false ? '#f87171' : 'var(--text-muted)' }}>
                            {selectedAuditItem.adobeInspection.specs?.bitmapsPass === true ? '✓ Clean Vector' : selectedAuditItem.adobeInspection.specs?.bitmapsPass === false ? '✕ Raster Embedded' : 'Not checked'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {selectedAuditItem.adobeInspection.specs?.bitmapDetails || 'Vector elements purity'}
                          </div>
                        </div>

                        <div className="adobe-spec-card">
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>Paired JPG Preview</div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.hasCompanionJpg ? '#34d399' : '#fbbf24' }}>
                            {selectedAuditItem.adobeInspection.specs?.hasCompanionJpg ? '✓ Linked Pair' : 'Standalone'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {selectedAuditItem.adobeInspection.specs?.hasCompanionJpg ? 'Matching raster preview in queue' : 'Recommended companion for vector'}
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="adobe-spec-card">
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>sRGB ICC Profile</div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.iccProfilePass ? '#34d399' : '#f87171' }}>
                            {selectedAuditItem.adobeInspection.specs?.iccProfile || 'None'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Required: embedded sRGB profile
                          </div>
                        </div>

                        <div className="adobe-spec-card">
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: 700 }}>JPEG Format</div>
                          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: selectedAuditItem.adobeInspection.specs?.formatPass === true ? '#34d399' : selectedAuditItem.adobeInspection.specs?.formatPass === false ? '#f87171' : 'var(--text-muted)' }}>
                            {selectedAuditItem.adobeInspection.specs?.formatPass === true ? '✓ Valid JPEG' : selectedAuditItem.adobeInspection.specs?.formatPass === false ? '✕ Not JPEG' : 'Not checked'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Adobe Stock raster uploads must be .jpg
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 3: Trademark & IP Audit */}
              {auditModalTab === 'ip' && (
                <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '16px' }}>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#fff', marginBottom: '8px' }}>
                      🛡️ Trademark & Intellectual Property Shield
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      Adobe Stock uses automated bot scanners to immediately reject files containing trademarks, company brand names, copyrighted characters (Disney, Marvel, Apple, Nike, etc.), or protected landmarks.
                    </div>

                    <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {(() => {
                        const ipIssues = (selectedAuditItem.adobeInspection.issues || []).filter(
                          (issue) => issue.category === 'Intellectual property'
                        );

                        if (ipIssues.length === 0) {
                          return (
                            <>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
                                <CheckCircle2 size={16} style={{ color: '#10b981' }} />
                                <span>Title and keywords scanned for trademark & copyright terms: <strong>Passed</strong></span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
                                <CheckCircle2 size={16} style={{ color: '#10b981' }} />
                                <span>No prohibited brand or watermark terms detected in metadata</span>
                              </div>
                            </>
                          );
                        }

                        return ipIssues.map((issue, idx) => (
                          <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem' }}>
                            <XCircle size={16} style={{ color: '#f87171', flexShrink: 0, marginTop: 2 }} />
                            <span><strong>{issue.title}:</strong> {issue.message}</span>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Metadata & SEO Rules */}
              {auditModalTab === 'metadata' && (
                <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '16px' }}>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#fff', marginBottom: '6px' }}>
                      Commercial Title Quality
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#e2e8f0', fontFamily: 'var(--font-mono)', background: 'rgba(0,0,0,0.3)', padding: '8px 12px', borderRadius: '6px' }}>
                      {selectedAuditItem.title || '(No title entered)'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '6px' }}>
                      Length: {(selectedAuditItem.title || '').length} characters (Optimal for Adobe: 40-70 characters, 5-15 words).
                    </div>
                  </div>

                  <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '16px' }}>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#fff', marginBottom: '6px' }}>
                      Adobe Stock Tag Studio ({selectedAuditItem.keywords?.length || 0} / 49 Tags)
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
                      Adobe Stock indexes all 49 keywords, but the <strong>first 10 tags carry 80% search ranking weight</strong>.
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {(selectedAuditItem.keywords || []).map((tag, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontSize: '0.75rem',
                            padding: '3px 8px',
                            borderRadius: '4px',
                            background: idx < 10 ? 'rgba(139, 92, 246, 0.2)' : 'rgba(255,255,255,0.05)',
                            border: `1px solid ${idx < 10 ? 'rgba(139, 92, 246, 0.4)' : 'var(--border-subtle)'}`,
                            color: idx < 10 ? '#c084fc' : '#cbd5e1'
                          }}
                        >
                          {idx < 10 && <strong style={{ color: '#a855f7', marginRight: 4 }}>#{idx + 1}</strong>}
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 5: Passed Checks */}
              {auditModalTab === 'passed' && (
                <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {(selectedAuditItem.adobeInspection.passed || []).map((passItem, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: 'rgba(16, 185, 129, 0.06)',
                        border: '1px solid rgba(16, 185, 129, 0.2)',
                        borderRadius: '8px',
                        padding: '10px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        fontSize: '0.85rem',
                        color: '#e2e8f0'
                      }}
                    >
                      <CheckCircle2 size={16} style={{ color: '#10b981', flexShrink: 0 }} />
                      <span>{passItem}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ padding: '14px 24px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button className="btn btn-secondary" onClick={() => setSelectedAuditItem(null)}>
                Close Audit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
