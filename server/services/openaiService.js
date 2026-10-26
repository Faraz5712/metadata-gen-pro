import { buildMicrostockPrompt, sanitizeAndRankKeywords } from './metadataService.js';

const OPENAI_API_BASE = 'https://api.openai.com/v1';

/**
 * Curated model catalogue. "auto" mode is resolved live against /v1/models,
 * so newer OpenAI models work without a code change.
 */
export const OPENAI_MODEL_CATALOG = [
  { id: 'auto', label: '🧠 Auto-Select Best Active OpenAI Model' },
  { id: 'gpt-4o', label: 'GPT-4o (Multimodal Vision - Recommended)' },
  { id: 'gpt-4o-mini', label: 'GPT-4o mini (Fast & Cheap Vision)' },
  { id: 'gpt-4.1', label: 'GPT-4.1 (High Accuracy Vision)' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini (Balanced)' },
  { id: 'gpt-4-turbo', label: 'GPT-4 Turbo (Legacy Vision)' },
  { id: 'gpt-5', label: 'GPT-5 (Flagship Reasoning)' },
  { id: 'gpt-5-mini', label: 'GPT-5 mini (Fast Reasoning)' },
];

const VISION_MODEL_PRIORITY = [
  'gpt-4o',
  'gpt-4.1',
  'gpt-4o-mini',
  'gpt-4.1-mini',
  'gpt-4-turbo',
  'gpt-5',
  'gpt-5-mini'
];

const TEXT_MODEL_PRIORITY = [
  'gpt-4o-mini',
  'gpt-4.1-mini',
  'gpt-4o',
  'gpt-4.1',
  'gpt-5-mini',
  'gpt-5'
];

const REASONING_PREFIXES = ['gpt-5', 'o1', 'o3', 'o4'];

function isReasoningModel(modelId) {
  return REASONING_PREFIXES.some((prefix) => modelId.startsWith(prefix));
}

async function openaiFetch(apiKey, endpoint, options = {}) {
  const res = await fetch(`${OPENAI_API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...(options.headers || {})
    }
  });

  if (!res.ok) {
    let message = `OpenAI API request failed (${res.status})`;
    try {
      const errBody = await res.json();
      message = errBody?.error?.message || errBody?.message || message;
    } catch {
      const raw = await res.text().catch(() => '');
      if (raw) message = raw.slice(0, 300);
    }
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  return res;
}

export async function listOpenAIModels(apiKey) {
  if (!apiKey) return [];
  try {
    const res = await openaiFetch(apiKey, '/models');
    const body = await res.json();
    const ids = (body?.data || []).map((m) => m.id).filter(Boolean);
    return ids.sort();
  } catch (err) {
    console.warn('Could not fetch OpenAI models list:', err.message);
    return [];
  }
}

function resolveModel(availableModels, requestedModel, hasImage) {
  const priority = hasImage ? VISION_MODEL_PRIORITY : TEXT_MODEL_PRIORITY;

  if (requestedModel && requestedModel !== 'auto' && availableModels.length > 0) {
    if (availableModels.includes(requestedModel)) return requestedModel;
  }

  for (const candidate of priority) {
    if (!availableModels.length || availableModels.includes(candidate)) return candidate;
  }

  return availableModels[0] || 'gpt-4o';
}

function extractRateLimitHeaders(headers) {
  if (!headers || typeof headers.get !== 'function') return {};
  return {
    remainingRequests: headers.get('x-ratelimit-remaining-requests') || null,
    limitRequests: headers.get('x-ratelimit-limit-requests') || null,
    remainingTokens: headers.get('x-ratelimit-remaining-tokens') || null,
    limitTokens: headers.get('x-ratelimit-limit-tokens') || null,
    resetTokens: headers.get('x-ratelimit-reset-tokens') || null,
    resetRequests: headers.get('x-ratelimit-reset-requests') || null
  };
}

/**
 * Calls the OpenAI (ChatGPT) API with optional vision input and returns
 * structured microstock metadata + token usage.
 */
export async function generateMetadataWithOpenAI({
  apiKey,
  base64Image = null,
  mimeType = 'image/jpeg',
  prompt = '',
  assetType = 'auto',
  model = 'auto'
}) {
  if (!apiKey) {
    throw new Error('OpenAI API Key is missing. Please provide your OpenAI (ChatGPT) API key in Settings.');
  }

  const availableModels = await listOpenAIModels(apiKey);
  const targetModel = resolveModel(availableModels, model, !!base64Image);
  const systemPrompt = buildMicrostockPrompt(assetType, prompt);

  const messages = [];
  if (base64Image) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: systemPrompt },
        {
          type: 'image_url',
          image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${base64Image}` }
        }
      ]
    });
  } else {
    const contextText = prompt || 'Stock graphic illustration and visual asset';
    messages.push({
      role: 'user',
      content: `${systemPrompt}\n\nASSET DETAILS & FILENAME TO ANALYZE:\n${contextText}`
    });
  }

  const payload = {
    model: targetModel,
    messages,
    response_format: { type: 'json_object' }
  };

  if (isReasoningModel(targetModel)) {
    payload.max_completion_tokens = 4000;
  } else {
    payload.temperature = 0.3;
    payload.max_tokens = 1800;
  }

  const res = await openaiFetch(apiKey, '/chat/completions', {
    method: 'POST',
    body: JSON.stringify(payload)
  });

  const body = await res.json();
  const rateLimits = extractRateLimitHeaders(res.headers);
  const rawContent = body?.choices?.[0]?.message?.content;

  const parsed = parseAndFormatResponse(rawContent, assetType);

  const usage = {
    promptTokens: body?.usage?.prompt_tokens || 0,
    completionTokens: body?.usage?.completion_tokens || 0,
    totalTokens: body?.usage?.total_tokens || 0
  };

  return {
    ...parsed,
    usage,
    rateLimits: {
      remainingRequests: rateLimits.remainingRequests || 'Active',
      limitRequests: rateLimits.limitRequests || 'Tier Limit',
      remainingTokens: rateLimits.remainingTokens || 'Active',
      limitTokens: rateLimits.limitTokens || 'Tier Limit',
      resetTokens: rateLimits.resetTokens || 'N/A',
      resetRequests: rateLimits.resetRequests || 'N/A'
    },
    modelUsed: targetModel
  };
}

/**
 * Validates the key and reports live tier / rate-limit information.
 */
export async function checkOpenAIQuota(apiKey) {
  if (!apiKey) {
    throw new Error('No OpenAI API key provided');
  }

  const res = await openaiFetch(apiKey, '/models');
  const headers = extractRateLimitHeaders(res.headers);
  const body = await res.json();
  const modelCount = Array.isArray(body?.data) ? body.data.length : 0;

  return {
    remainingRequests: headers.remainingRequests || 'Key Valid',
    limitRequests: headers.limitRequests || 'Tier Limit',
    remainingTokens: headers.remainingTokens || 'Key Valid',
    limitTokens: headers.limitTokens || 'Tier Limit',
    resetTokens: headers.resetTokens || 'N/A',
    resetRequests: headers.resetRequests || 'N/A',
    availableModels: modelCount
  };
}

function parseAndFormatResponse(rawContent, assetType) {
  if (!rawContent) {
    throw new Error('Received empty response from OpenAI');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawContent);
  } catch (err) {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch (innerErr) {
        throw new Error('Could not parse extracted JSON: ' + innerErr.message);
      }
    } else {
      throw new Error('Could not parse OpenAI output into JSON: ' + rawContent.slice(0, 100));
    }
  }

  const cleanKeywords = sanitizeAndRankKeywords(parsed.keywords || [], assetType);

  return {
    title: (parsed.title || 'Untitled Microstock Asset').trim(),
    description: (parsed.description || parsed.title || '').trim(),
    keywords: cleanKeywords,
    top10Keywords: cleanKeywords.slice(0, 10),
    adobeCategory: parsed.adobeCategory || 'Graphic Resources',
    shutterstockCategory: parsed.shutterstockCategory || 'Vectors/Illustrations',
    detectedAssetType: parsed.detectedAssetType || assetType || 'photo',
    adobeStockAudit: parsed.adobeStockAudit || null
  };
}
