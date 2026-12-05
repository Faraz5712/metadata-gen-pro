import express from 'express';
import { createServer } from 'http';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { generateMetadataWithGroq, checkGroqQuota } from './services/groqService.js';
import { generateMetadataWithGemini, checkGeminiQuota } from './services/geminiService.js';
import { generateMetadataWithOpenAI, checkOpenAIQuota } from './services/openaiService.js';
import { embedMetadataToJpeg } from './services/iptcService.js';
import { generateAdobeStockCsv, generateShutterstockCsv, generateVecteezyCsv, generateFreepikCsv } from './services/csvService.js';
import { ADOBE_STOCK_CATEGORIES, SHUTTERSTOCK_CATEGORIES } from './services/metadataService.js';
import { optimizeImageForAi } from './services/imageOptimizer.js';
import { generatePromptForAsset, generatePromptForImage } from './services/promptService.js';
import { searchTracker } from './services/trackerService.js';
import { scanAssets, findCrossSiteForAsset, CROSS_SITE_DEFS, DEFAULT_TARGETS } from './services/crossSiteService.js';
import { runAdobeStockPreFlight } from './services/adobeStockInspector.js';
import { createSupportSignaling, isAllowedSupportOrigin } from './services/supportSignaling.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);

app.use(cors());
app.use(express.json({ limit: '60mb' }));
app.use(express.urlencoded({ extended: true, limit: '60mb' }));

const httpServer = createServer(app);
const supportSignaling = createSupportSignaling(httpServer);
const allowedSupportOrigins = new Set(
  (process.env.SUPPORT_ALLOWED_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean)
);

async function authenticateSupabaseRequest(req) {
  const authorization = req.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer ([A-Za-z0-9._-]{20,8192})$/);
  if (!tokenMatch) {
    const error = new Error('Sign in before starting or joining screen support.');
    error.statusCode = 401;
    throw error;
  }

  const projectUrlValue = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!projectUrlValue || !anonKey) {
    const error = new Error('Supabase is not configured on the server yet.');
    error.statusCode = 503;
    throw error;
  }

  let projectUrl;
  try {
    projectUrl = new URL(projectUrlValue);
  } catch {
    const error = new Error('The Supabase project URL is invalid.');
    error.statusCode = 503;
    throw error;
  }
  if (projectUrl.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(projectUrl.hostname)) {
    const error = new Error('Supabase must use HTTPS.');
    error.statusCode = 503;
    throw error;
  }

  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${tokenMatch[1]}`,
  };
  const authResponse = await fetch(new URL('/auth/v1/user', projectUrl), {
    headers,
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });
  if (!authResponse.ok) {
    const error = new Error('Your login session is invalid or expired. Please sign in again.');
    error.statusCode = 401;
    throw error;
  }

  const user = await authResponse.json();
  if (!user?.id) {
    const error = new Error('The login provider returned an invalid user.');
    error.statusCode = 401;
    throw error;
  }

  const profileUrl = new URL('/rest/v1/profiles', projectUrl);
  profileUrl.searchParams.set('id', `eq.${user.id}`);
  profileUrl.searchParams.set('select', 'id,username,display_name');
  const profileResponse = await fetch(profileUrl, {
    headers,
    signal: AbortSignal.timeout(8000),
    cache: 'no-store',
  });
  if (!profileResponse.ok) {
    const error = new Error('Could not verify your profile. Check the Supabase profile table and access policies.');
    error.statusCode = 502;
    throw error;
  }
  const profiles = await profileResponse.json();
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile?.id || !profile.username || !profile.display_name) {
    const error = new Error('Your profile is missing. Apply the Supabase schema and sign in again.');
    error.statusCode = 403;
    throw error;
  }
  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024 } // 60MB max per file
});

app.post('/api/support/sessions', async (req, res) => {
  const origin = req.get('origin');
  if (origin && !isAllowedSupportOrigin(origin, req.get('host'), allowedSupportOrigins)) {
    return res.status(403).json({ error: 'This origin is not allowed to start support sessions.' });
  }
  try {
    const identity = await authenticateSupabaseRequest(req);
    res.status(201).json(supportSignaling.createSession(req.ip, identity));
  } catch (error) {
    const status = error.statusCode || 502;
    if (status >= 500) console.error('Remote support authentication error:', error.message);
    res.status(status).json({ error: error.message || 'Could not create support session.' });
  }
});

app.post('/api/support/sessions/:code/join', async (req, res) => {
  const origin = req.get('origin');
  if (origin && !isAllowedSupportOrigin(origin, req.get('host'), allowedSupportOrigins)) {
    return res.status(403).json({ error: 'This origin is not allowed to join support sessions.' });
  }
  try {
    const identity = await authenticateSupabaseRequest(req);
    res.json(supportSignaling.reserveViewer(req.params.code, identity));
  } catch (error) {
    const status = error.statusCode || 502;
    if (status >= 500) console.error('Remote support join authentication error:', error.message);
    res.status(status).json({ error: error.message || 'Could not join support session.' });
  }
});

/**
 * Supported AI engines and their server-side (.env) key names.
 */
const PROVIDER_ENV_KEYS = {
  groq: 'GROQ_API_KEY',
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY'
};

const PROVIDER_ALIASES = {
  groq: 'groq',
  gemini: 'gemini',
  google: 'gemini',
  openai: 'openai',
  chatgpt: 'openai',
  gpt: 'openai'
};

/**
 * Normalizes the incoming provider string (supports aliases like "chatgpt").
 */
function normalizeProvider(provider) {
  const key = String(provider || '').trim().toLowerCase();
  return PROVIDER_ALIASES[key] || key;
}

/**
 * Uses the key supplied by the UI first, then falls back to the .env value.
 */
function resolveApiKey(provider, apiKey) {
  if (apiKey && String(apiKey).trim()) return String(apiKey).trim();
  const envName = PROVIDER_ENV_KEYS[provider];
  return envName ? (process.env[envName] || '').trim() || null : null;
}

/**
 * Accepts either a JSON array of keys (`apiKeys`) or a single key (`apiKey`).
 * The array is tried in order, so a key pool can be rotated automatically.
 */
function parseKeyList(apiKeys, apiKey) {
  let list = [];

  if (apiKeys) {
    try {
      const parsed = typeof apiKeys === 'string' ? JSON.parse(apiKeys) : apiKeys;
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      // Not valid JSON — treat as a single key below.
    }
  }

  if (list.length === 0 && apiKey) list = [apiKey];

  return list
    .map((k) => (typeof k === 'string' ? k : k?.value || k?.key || ''))
    .map((k) => String(k).trim())
    .filter(Boolean);
}

/**
 * Classifies provider errors so the rotation engine knows whether it is worth
 * trying the next key in the pool.
 */
function classifyKeyError(err) {
  const status = Number(err?.status || err?.statusCode || err?.response?.status || 0);
  const code = String(err?.code || err?.error?.code || '');
  const message = String(err?.message || '');

  if (code === 'insufficient_quota') return 'quota';
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403) return 'invalid';

  if (/insufficient_quota|exceeded your current quota|quota exceeded/i.test(message)) return 'quota';
  if (/rate.?limit|too many requests|resource_exhausted|resource exhausted/i.test(message)) return 'rate_limit';
  if (/invalid api key|incorrect api key|api key not valid|api key expired|unauthorized|authentication|permission denied|api_key_invalid/i.test(message)) return 'invalid';

  return 'other';
}

/**
 * Dispatches a generation request to the correct provider for one API key.
 */
function callProvider(provider, key, args) {
  if (provider === 'groq') return generateMetadataWithGroq({ apiKey: key, ...args });
  if (provider === 'gemini') return generateMetadataWithGemini({ apiKey: key, ...args });
  if (provider === 'openai') return generateMetadataWithOpenAI({ apiKey: key, ...args });
  throw new Error(`Unsupported provider: ${provider}`);
}

/**
 * Intelligent EPS and AI Vector extractor:
 * 1. Checks for embedded JPEG thumbnails in the PostScript binary
 * 2. Extracts PostScript header metadata (%%Title, %%Keywords, %%Creator)
 */
function extractVectorDetails(buffer, originalname) {
  const ext = path.extname(originalname).toLowerCase();
  const isVector = ext === '.eps' || ext === '.ai';
  if (!isVector) return { isVector: false, embeddedJpegBuffer: null, extraContext: '' };

  let embeddedJpegBuffer = null;
  let extraContext = '';

  try {
    const startIdx = buffer.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
    if (startIdx !== -1) {
      const endIdx = buffer.indexOf(Buffer.from([0xff, 0xd9]), startIdx);
      if (endIdx !== -1 && endIdx > startIdx) {
        const jpegBuf = buffer.subarray(startIdx, endIdx + 2);
        if (jpegBuf.length > 500 && jpegBuf.length < 15000000) {
          embeddedJpegBuffer = jpegBuf;
          console.log(`[Vector Ingestion] Found and extracted thumbnail for ${originalname} (${jpegBuf.length} bytes)`);
        }
      }
    }

    const headerStr = buffer.toString('latin1', 0, Math.min(buffer.length, 65536));
    const titleMatch = headerStr.match(/%%Title:\s*([^\r\n]+)/i);
    const creatorMatch = headerStr.match(/%%Creator:\s*([^\r\n]+)/i);
    const kwMatch = headerStr.match(/%%Keywords:\s*([^\r\n]+)/i);

    const parts = [];
    if (titleMatch && !titleMatch[1].includes(originalname)) parts.push(`Vector Title: ${titleMatch[1].trim()}`);
    if (creatorMatch) parts.push(`Created with: ${creatorMatch[1].trim()}`);
    if (kwMatch) parts.push(`Embedded Tags: ${kwMatch[1].trim()}`);

    extraContext = parts.join(' | ');
  } catch (err) {
    console.warn(`Vector extraction notice for ${originalname}:`, err.message);
  }

  return { isVector: true, embeddedJpegBuffer, extraContext };
}

// 1. Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'MetaStock AI Server', timestamp: new Date().toISOString() });
});

// 2. Categories lookup
app.get('/api/categories', (req, res) => {
  res.json({
    adobeStock: ADOBE_STOCK_CATEGORIES,
    shutterstock: SHUTTERSTOCK_CATEGORIES
  });
});

// 3. Live Quota / Rate-Limit Checker
app.post('/api/check-quota', async (req, res) => {
  try {
    const { provider: rawProvider = 'groq', apiKey } = req.body;
    const provider = normalizeProvider(rawProvider);
    const keyToUse = resolveApiKey(provider, apiKey);

    if (!keyToUse) {
      return res.status(400).json({ error: `No API key provided for ${provider.toUpperCase()}` });
    }

    if (provider === 'groq') {
      const quota = await checkGroqQuota(keyToUse);
      return res.json({ success: true, quota });
    } else if (provider === 'openai') {
      const quota = await checkOpenAIQuota(keyToUse);
      return res.json({ success: true, quota });
    } else if (provider === 'gemini') {
      const quota = await checkGeminiQuota(keyToUse);
      return res.json({ success: true, quota });
    }

    return res.status(400).json({ error: `Unsupported provider: ${provider}` });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to check quota' });
  }
});

// 4. Generate Metadata (Handles ANY image size: big or small, plus EPS vectors)
app.post('/api/generate', upload.single('image'), async (req, res) => {
  try {
    const {
      provider: rawProvider = 'groq',
      apiKey,
      assetType = 'auto',
      prompt = '',
      model
    } = req.body;

    const provider = normalizeProvider(rawProvider);

    let base64Image = null;
    let mimeType = 'image/jpeg';
    let filename = req.body.filename || (req.file ? req.file.originalname : 'asset');
    let effectiveAssetType = assetType;
    let extraContext = '';

    if (req.file) {
      filename = req.file.originalname;
      const vectorData = extractVectorDetails(req.file.buffer, filename);

      if (vectorData.isVector) {
        effectiveAssetType = 'vector';
        extraContext = vectorData.extraContext;
        if (req.body.base64Image) {
          base64Image = req.body.base64Image;
          mimeType = req.body.mimeType || 'image/jpeg';
        } else if (vectorData.embeddedJpegBuffer) {
          const optimized = await optimizeImageForAi(vectorData.embeddedJpegBuffer, 1024);
          base64Image = optimized.base64;
          mimeType = optimized.mimeType;
        }
      } else {
        if (req.body.base64Image) {
          base64Image = req.body.base64Image;
          mimeType = req.body.mimeType || 'image/jpeg';
        } else {
          const optimized = await optimizeImageForAi(req.file.buffer, 1024);
          base64Image = optimized.base64;
          mimeType = optimized.mimeType;
        }
      }
    } else if (req.body.base64Image) {
      const incomingBuf = Buffer.from(req.body.base64Image, 'base64');
      const optimized = await optimizeImageForAi(incomingBuf, 1024);
      base64Image = optimized.base64;
      mimeType = optimized.mimeType;
    }

    const keyList = parseKeyList(req.body.apiKeys, apiKey);
    if (keyList.length === 0) {
      const envKey = resolveApiKey(provider, '');
      if (envKey) keyList.push(envKey);
    }

    if (keyList.length === 0) {
      return res.status(400).json({
        error: `Missing API Key for ${provider.toUpperCase()}. Please configure your API key in Settings.`
      });
    }

    if (!['groq', 'gemini', 'openai'].includes(provider)) {
      return res.status(400).json({ error: `Unsupported provider: ${provider}` });
    }

    const cleanFilename = filename.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
    const combinedPrompt = [
      prompt || cleanFilename,
      extraContext ? `(Vector Info: ${extraContext})` : '',
      `Filename: ${filename}`
    ].filter(Boolean).join(' ');

    const generateArgs = {
      base64Image,
      mimeType,
      prompt: combinedPrompt,
      assetType: effectiveAssetType,
      model
    };

    // Automatic key rotation: try each key in the pool until one succeeds.
    let result = null;
    let keyUsedIndex = 0;
    const keyFailures = [];

    for (let i = 0; i < keyList.length; i++) {
      try {
        result = await callProvider(provider, keyList[i], generateArgs);
        keyUsedIndex = i;
        break;
      } catch (keyErr) {
        const reason = classifyKeyError(keyErr);

        // Genuine content/processing errors should not burn through the rest of the pool.
        if (reason === 'other') throw keyErr;

        keyFailures.push({ index: i, reason, message: keyErr.message });
        console.warn(
          `[Key Rotation] ${provider} key #${i + 1} failed (${reason}): ${keyErr.message}`
        );
      }
    }

    if (!result) {
      return res.status(429).json({
        error: `All ${keyList.length} ${provider.toUpperCase()} API key(s) are exhausted or invalid. Please add a new key in Settings.`,
        allKeysFailed: true,
        keyFailures
      });
    }

    // Run Comprehensive Adobe Stock Pre-Flight Inspection
    const rawBuffer = req.file ? req.file.buffer : (req.body.base64Image ? Buffer.from(req.body.base64Image, 'base64') : null);
    const fileSize = req.file ? req.file.size : (rawBuffer ? rawBuffer.length : 0);
    const hasCompanion = req.body.hasCompanion === 'true' || req.body.hasCompanion === true;

    let adobeInspection = null;
    try {
      adobeInspection = await runAdobeStockPreFlight({
        buffer: rawBuffer,
        filename,
        fileSize,
        mimeType,
        title: result.title || prompt,
        keywords: result.keywords || [],
        description: result.description || '',
        assetType: effectiveAssetType,
        aiAudit: result.adobeStockAudit || null,
        hasCompanionJpg: hasCompanion
      });
    } catch (inspectErr) {
      console.warn('Pre-flight inspection warning:', inspectErr.message);
    }

    res.json({
      success: true,
      filename,
      metadata: result,
      adobeInspection,
      usage: result.usage,
      rateLimits: result.rateLimits,
      modelUsed: result.modelUsed,
      keyUsedIndex,
      keyCount: keyList.length,
      keyFailures
    });
  } catch (error) {
    console.error('Generation Error:', error);
    res.status(500).json({
      error: error.message || 'Failed to generate metadata'
    });
  }
});

/**
 * Runs a prompt-generation call through the key pool, rotating on quota/auth
 * failures exactly like the metadata pipeline does.
 */
async function runPromptWithKeyRotation(provider, keyList, runner) {
  let result = null;
  const keyFailures = [];
  let keyUsedIndex = 0;

  for (let i = 0; i < keyList.length; i++) {
    try {
      result = await runner(keyList[i]);
      keyUsedIndex = i;
      break;
    } catch (keyErr) {
      const reason = classifyKeyError(keyErr);
      if (reason === 'other') throw keyErr;
      keyFailures.push({ index: i, reason, message: keyErr.message });
      console.warn(`[Prompt Key Rotation] ${provider} key #${i + 1} failed (${reason}): ${keyErr.message}`);
    }
  }

  return { result, keyUsedIndex, keyCount: keyList.length, keyFailures };
}

function collectPromptKeys(provider, body = {}) {
  const keyList = parseKeyList(body.apiKeys, body.apiKey);
  if (keyList.length === 0) {
    const envKey = resolveApiKey(provider, '');
    if (envKey) keyList.push(envKey);
  }
  return keyList;
}

// 4b. AI Prompt Studio - generate a text-to-image prompt from an asset's real
// metadata + preview thumbnail (Adobe/Bing CDN thumbnails are fetched safely).
app.post('/api/prompt/asset', async (req, res) => {
  try {
    const body = req.body || {};
    const provider = normalizeProvider(body.provider || 'groq');
    if (!['groq', 'gemini', 'openai'].includes(provider)) {
      return res.status(400).json({ error: `Unsupported provider: ${provider}` });
    }

    const keyList = collectPromptKeys(provider, body);
    if (keyList.length === 0) {
      return res.status(400).json({
        error: `Missing API Key for ${provider.toUpperCase()}. Add one in Settings first.`
      });
    }

    const { result, keyUsedIndex, keyCount, keyFailures } = await runPromptWithKeyRotation(
      provider,
      keyList,
      (key) =>
        generatePromptForAsset({
          provider,
          apiKey: key,
          model: body.model || 'auto',
          asset: body.asset || {},
          hint: body.hint || ''
        })
    );

    if (!result) {
      return res.status(429).json({
        error: `All ${keyCount} ${provider.toUpperCase()} key(s) are exhausted or invalid.`,
        allKeysFailed: true,
        keyFailures
      });
    }

    res.json({ success: true, provider, modelUsed: result.modelUsed, keyUsedIndex, keyCount, keyFailures, ...result });
  } catch (error) {
    console.error('Prompt (asset) Error:', error);
    res.status(500).json({ error: error.message || 'Failed to generate prompt' });
  }
});

// 4c. AI Prompt Studio - generate a prompt from an uploaded image
app.post('/api/prompt/image', upload.single('image'), async (req, res) => {
  try {
    const body = req.body || {};
    const provider = normalizeProvider(body.provider || 'gemini');
    if (!['groq', 'gemini', 'openai'].includes(provider)) {
      return res.status(400).json({ error: `Unsupported provider: ${provider}` });
    }

    let base64Image = body.base64Image || null;
    let mimeType = body.mimeType || 'image/jpeg';
    if (req.file) {
      base64Image = req.file.buffer.toString('base64');
      mimeType = req.file.mimetype || 'image/jpeg';
    }
    if (!base64Image) {
      return res.status(400).json({ error: 'Please upload an image.' });
    }

    const keyList = collectPromptKeys(provider, body);
    if (keyList.length === 0) {
      return res.status(400).json({
        error: `Missing API Key for ${provider.toUpperCase()}. Add one in Settings first.`
      });
    }

    const { result, keyUsedIndex, keyCount, keyFailures } = await runPromptWithKeyRotation(
      provider,
      keyList,
      (key) =>
        generatePromptForImage({
          provider,
          apiKey: key,
          model: body.model || 'auto',
          base64Image,
          mimeType,
          hint: body.hint || ''
        })
    );

    if (!result) {
      return res.status(429).json({
        error: `All ${keyCount} ${provider.toUpperCase()} key(s) are exhausted or invalid.`,
        allKeysFailed: true,
        keyFailures
      });
    }

    res.json({ success: true, provider, modelUsed: result.modelUsed, keyUsedIndex, keyCount, keyFailures, ...result });
  } catch (error) {
    console.error('Prompt (image) Error:', error);
    res.status(500).json({ error: error.message || 'Failed to generate prompt from image' });
  }
});

// 4d. Dedicated Adobe Stock Pre-Flight Inspector (On-Demand)
app.post('/api/inspect-adobestock', upload.single('file'), async (req, res) => {
  try {
    const rawBuffer = req.file ? req.file.buffer : (req.body.base64Image ? Buffer.from(req.body.base64Image, 'base64') : null);
    const filename = req.body.filename || (req.file ? req.file.originalname : 'asset');
    const fileSize = req.file ? req.file.size : (rawBuffer ? rawBuffer.length : 0);
    const title = req.body.title || '';
    const keywords = req.body.keywords ? (Array.isArray(req.body.keywords) ? req.body.keywords : String(req.body.keywords).split(',')) : [];
    const description = req.body.description || '';
    const assetType = req.body.assetType || 'auto';
    const hasCompanionJpg = req.body.hasCompanionJpg === 'true' || req.body.hasCompanionJpg === true;

    const inspection = await runAdobeStockPreFlight({
      buffer: rawBuffer,
      filename,
      fileSize,
      title,
      keywords,
      description,
      assetType,
      hasCompanionJpg
    });

    res.json({ success: true, inspection });
  } catch (err) {
    console.error('Inspect Adobe Stock Error:', err);
    res.status(500).json({ error: err.message || 'Inspection failed' });
  }
});

// 5. In-file IPTC / EXIF Embedder (for JPEG)
app.post('/api/embed-iptc', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file uploaded' });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.jpg' && ext !== '.jpeg') {
      return res.status(400).json({
        error: `In-file IPTC embedding currently supports .jpg and .jpeg files. For ${ext}, please use the CSV export feature.`
      });
    }

    const title = req.body.title || '';
    const description = req.body.description || title;
    let keywords = req.body.keywords;
    if (typeof keywords === 'string') {
      keywords = keywords.split(',').map(k => k.trim());
    }

    const updatedBuffer = embedMetadataToJpeg(req.file.buffer, {
      title,
      description,
      keywords
    });

    const outputFilename = req.body.filename || req.file.originalname;
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(outputFilename)}"`);
    res.send(updatedBuffer);
  } catch (error) {
    console.error('Embedding Error:', error);
    res.status(500).json({ error: error.message || 'Failed to embed IPTC metadata' });
  }
});

// 6. CSV Exporter for Adobe Stock, Shutterstock, Vecteezy, and Magnific
app.post('/api/export-csv', (req, res) => {
  try {
    const { platform = 'adobe', items = [] } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'No items provided for CSV export' });
    }

    let csvContent = '';
    let filename = '';

    if (platform === 'adobe') {
      csvContent = generateAdobeStockCsv(items);
      filename = 'adobe_stock_metadata.csv';
    } else if (platform === 'shutterstock') {
      csvContent = generateShutterstockCsv(items);
      filename = 'shutterstock_metadata.csv';
    } else if (platform === 'vecteezy') {
      csvContent = generateVecteezyCsv(items);
      filename = 'vecteezy_metadata.csv';
    } else if (platform === 'freepik' || platform === 'magnific') {
      csvContent = generateFreepikCsv(items);
      filename = 'magnific_freepik_metadata.csv';
    } else {
      return res.status(400).json({ error: 'Unknown platform specified for CSV' });
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvContent);
  } catch (error) {
    console.error('CSV Export Error:', error);
    res.status(500).json({ error: error.message || 'Failed to generate CSV' });
  }
});

// 7. Stock Contributor & Market Tracker Search (Adobe Stock, Shutterstock & Magnific / Freepik)
app.post('/api/tracker/search', async (req, res) => {
  try {
    const {
      platform = 'adobe',
      mode = 'creator',
      query = '',
      maxPages = 3,
      sstkKey = '',
      sstkSecret = '',
      adobeApiKey = '',
      adobeApiKeyAuth = 'bearer',
      sort = 'popular'
    } = req.body;

    if (!query || !query.trim()) {
      return res.status(400).json({ error: 'Please enter a search query, Contributor ID/Username, or Asset ID.' });
    }
    const result = await searchTracker({
      platform,
      mode,
      query,
      maxPages,
      sstkKey,
      sstkSecret,
      adobeApiKey,
      adobeApiKeyAuth,
      sort
    });
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Tracker Search Error:', error);
    res.status(error.statusCode || 500).json({ error: error.message || 'Failed to search stock tracker' });
  }
});

// 8. Real-time Image Proxy Downloader (downloads 500px, 1000px HD preview, or Magnific/Freepik CDN directly)
app.get('/api/tracker/download-image', async (req, res) => {
  try {
    const { url, filename = 'stock-preview.jpg', hd = 'false' } = req.query;
    if (!url) {
      return res.status(400).json({ error: 'Missing image URL' });
    }

    let targetUrl = url;
    if (hd === 'true' || hd === true) {
      targetUrl = url.replace('500_F_', '1000_F_');
    }

    let referer = 'https://stock.adobe.com/';
    if (url.includes('magnific.com') || url.includes('freepik.com')) {
      referer = 'https://www.magnific.com/';
    } else if (url.includes('shutterstock.com')) {
      referer = 'https://www.shutterstock.com/';
    }

    const imageRes = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': referer
      }
    });

    if (!imageRes.ok && (hd === 'true' || hd === true)) {
      // Fallback to original 500px url if 1000px is not found
      const fallbackRes = await fetch(url);
      if (fallbackRes.ok) {
        const buffer = Buffer.from(await fallbackRes.arrayBuffer());
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
        return res.send(buffer);
      }
    }

    if (!imageRes.ok) {
      return res.status(imageRes.status).json({ error: 'Failed to fetch image from Adobe Stock CDN' });
    }

    const buffer = Buffer.from(await imageRes.arrayBuffer());
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    res.send(buffer);
  } catch (error) {
    console.error('Image Download Error:', error);
    res.status(500).json({ error: error.message || 'Failed to download image' });
  }
});

// 9. Tracker CSV Exporter
app.post('/api/tracker/export-csv', (req, res) => {
  try {
    const { files = [], title = 'stock_analytics', platform = 'adobe' } = req.body;
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: 'No files to export' });
    }

    const isFreepik = platform === 'freepik' || platform === 'magnific';
    const isSstk = platform === 'shutterstock';
    const urlHeader = isFreepik ? 'Freepik / Magnific URL' : isSstk ? 'Shutterstock URL' : 'Adobe Stock URL';

    const headers = ['Rank', 'Asset ID', 'Title', 'Downloads', 'Upload Date', 'Media Type', 'Category', 'Creator', 'Is AI', 'Keywords', urlHeader];
    
    function escapeCsv(val) {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    }

    const rows = files.map((f, i) => [
      escapeCsv(i + 1),
      escapeCsv(f.id),
      escapeCsv(f.title),
      escapeCsv(f.downloads),
      escapeCsv(f.creationDate || 'N/A'),
      escapeCsv(f.mediaType || 'Photo'),
      escapeCsv(f.category || 'General'),
      escapeCsv(f.creator || 'N/A'),
      escapeCsv(f.isAI ? 'Yes' : 'No'),
      escapeCsv(Array.isArray(f.keywords) ? f.keywords.join(', ') : f.keywords || ''),
      escapeCsv(f.freepikUrl || f.shutterstockUrl || f.adobeUrl || (isFreepik ? 'https://www.freepik.com' : `https://stock.adobe.com/${f.id}`))
    ].join(','));

    const csvContent = [headers.join(','), ...rows].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${title}.csv"`);
    res.send(csvContent);
  } catch (error) {
    console.error('Tracker CSV Export Error:', error);
    res.status(500).json({ error: error.message || 'Failed to export CSV' });
  }
});

// 10. Cross-Site Duplicate Finder — supported targets metadata
app.get('/api/tracker/cross-site/sites', (_req, res) => {
  res.json({
    success: true,
    defaultTargets: DEFAULT_TARGETS,
    sites: Object.entries(CROSS_SITE_DEFS).map(([key, def]) => ({
      key,
      name: def.name,
      kind: def.kind,
      color: def.color,
      home: def.home,
      live: def.kind !== 'manual'
    }))
  });
});

// 11. Cross-Site Duplicate Finder — batch scan of tracked assets against other stock sites
app.post('/api/tracker/cross-site', async (req, res) => {
  try {
    const {
      assets = [],
      targets = DEFAULT_TARGETS,
      sstkKey = '',
      sstkSecret = '',
      sourcePlatform = '',
      maxCandidates = 14,
      concurrency = 3
    } = req.body || {};

    if (!Array.isArray(assets) || assets.length === 0) {
      return res.status(400).json({ error: 'No assets provided to scan.' });
    }
    const safeTargets = (Array.isArray(targets) ? targets : DEFAULT_TARGETS).filter((t) => CROSS_SITE_DEFS[t]);
    if (safeTargets.length === 0) {
      return res.status(400).json({ error: 'No valid target sites selected.' });
    }

    const capped = assets.slice(0, 40).map((a) => ({
      id: String(a.id || ''),
      title: a.title || '',
      thumbnail: a.thumbnail || '',
      thumbnailHd: a.thumbnailHd || a.thumbnail || '',
      keywords: Array.isArray(a.keywords) ? a.keywords.slice(0, 20) : [],
      mediaType: a.mediaType || 'Photo',
      creator: a.creator || ''
    })).filter((a) => a.id && a.thumbnail);

    if (capped.length === 0) {
      return res.status(400).json({ error: 'None of the provided assets had a usable preview thumbnail.' });
    }

    const { results, summary } = await scanAssets(capped, {
      targets: safeTargets,
      sstkKey,
      sstkSecret,
      sourcePlatform,
      maxCandidates: Math.max(4, Math.min(24, Number(maxCandidates) || 14)),
      concurrency: Math.max(1, Math.min(6, Number(concurrency) || 3))
    });

    res.json({ success: true, results, summary });
  } catch (error) {
    console.error('Cross-Site Scan Error:', error);
    res.status(500).json({ error: error.message || 'Failed to scan for cross-site duplicates' });
  }
});

// 12. Cross-Site Duplicate Finder — single asset scan
app.post('/api/tracker/cross-site/asset', async (req, res) => {
  try {
    const { asset, targets = DEFAULT_TARGETS, sstkKey = '', sstkSecret = '', sourcePlatform = '', maxCandidates = 14 } = req.body || {};
    if (!asset || !asset.thumbnail) {
      return res.status(400).json({ error: 'A single asset with a preview thumbnail is required.' });
    }
    const safeTargets = (Array.isArray(targets) ? targets : DEFAULT_TARGETS).filter((t) => CROSS_SITE_DEFS[t]);
    const result = await findCrossSiteForAsset(
      {
        id: String(asset.id || ''),
        title: asset.title || '',
        thumbnail: asset.thumbnail,
        thumbnailHd: asset.thumbnailHd || asset.thumbnail,
        keywords: Array.isArray(asset.keywords) ? asset.keywords.slice(0, 20) : [],
        mediaType: asset.mediaType || 'Photo'
      },
      {
        targets: safeTargets.length ? safeTargets : DEFAULT_TARGETS,
        sstkKey,
        sstkSecret,
        sourcePlatform,
        maxCandidates: Math.max(4, Math.min(24, Number(maxCandidates) || 14))
      }
    );
    res.json({ success: true, result });
  } catch (error) {
    console.error('Cross-Site Asset Scan Error:', error);
    res.status(500).json({ error: error.message || 'Failed to scan asset for cross-site duplicates' });
  }
});

const clientDistPath = path.resolve(__dirname, '../client/dist');
app.use(express.static(clientDistPath));
app.get('*', (req, res) => {
  const indexPath = path.join(clientDistPath, 'index.html');
  if (req.path.startsWith('/api/') || !existsSync(indexPath)) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.sendFile(indexPath);
});

httpServer.listen(PORT, () => {
  console.log(`🚀 MetaStock AI Backend Server running on http://localhost:${PORT}`);
});
