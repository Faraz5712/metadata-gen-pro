import Groq from 'groq-sdk';
import { buildMicrostockPrompt, sanitizeAndRankKeywords } from './metadataService.js';

let cachedModels = null;
let lastModelFetch = 0;

/**
 * Dynamically fetches active models from Groq for the user's API key
 */
export async function getActiveGroqModels(groq) {
  const now = Date.now();
  if (cachedModels && now - lastModelFetch < 300000) { // 5 min cache
    return cachedModels;
  }

  try {
    const list = await groq.models.list();
    cachedModels = list.data.map(m => m.id);
    lastModelFetch = now;
    return cachedModels;
  } catch (err) {
    console.warn('Could not fetch Groq models list:', err.message);
    return [];
  }
}

function resolveVisionModel(availableModels, requestedModel) {
  if (availableModels.includes(requestedModel)) return requestedModel;

  const candidates = [
    'qwen/qwen3.8-27b',
    'llama-3.2-11b-vision-preview',
    'llama-3.2-90b-vision-preview'
  ];

  for (const c of candidates) {
    if (availableModels.includes(c)) return c;
  }

  const dynamicVision = availableModels.find(m => m.includes('vision') || m.includes('-vl') || m.includes('qwen'));
  if (dynamicVision) return dynamicVision;

  return null;
}

function resolveTextModel(availableModels, requestedModel) {
  if (availableModels.includes(requestedModel)) return requestedModel;

  // Qwen 3.8 and Llama models generate clean structured JSON reliably
  const candidates = [
    'qwen/qwen3.8-27b',
    'llama-3.1-8b-instant',
    'llama-3.3-70b-versatile',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b'
  ];

  for (const c of candidates) {
    if (availableModels.includes(c)) return c;
  }

  return availableModels[0] || 'qwen/qwen3.8-27b';
}

/**
 * Calls Groq API and extracts exact token usage & live quota headers
 */
export async function generateMetadataWithGroq({
  apiKey,
  base64Image = null,
  mimeType = 'image/jpeg',
  prompt = '',
  assetType = 'auto',
  model = 'auto'
}) {
  if (!apiKey) {
    throw new Error('Groq API Key is missing. Please provide your Groq API key in Settings.');
  }

  const groq = new Groq({ apiKey });
  const activeModels = await getActiveGroqModels(groq);
  const systemPrompt = buildMicrostockPrompt(assetType, prompt);

  let targetModel;
  let messages = [];

  const resolvedVision = base64Image ? resolveVisionModel(activeModels, model) : null;

  if (base64Image && resolvedVision) {
    targetModel = resolvedVision;
    console.log(`Using Groq Vision Model: ${targetModel}`);
    messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: systemPrompt },
          {
            type: 'image_url',
            image_url: {
              url: `data:${mimeType};base64,${base64Image}`
            }
          }
        ]
      }
    ];
  } else {
    targetModel = resolveTextModel(activeModels, model);
    console.log(`Using Groq Text Model: ${targetModel}`);

    const contextText = prompt || 'Stock graphic illustration and visual asset';
    messages = [
      {
        role: 'user',
        content: `${systemPrompt}\n\nASSET DETAILS & FILENAME TO ANALYZE:\n${contextText}`
      }
    ];
  }

  let responseData;
  let rateLimits = {};

  try {
    // 1. Try with response_format: json_object and withResponse() to grab quota headers
    const rawResult = await groq.chat.completions.create({
      model: targetModel,
      messages,
      temperature: 0.3,
      max_tokens: 1800,
      response_format: { type: 'json_object' }
    }).withResponse();

    responseData = rawResult.data;
    const headers = rawResult.response?.headers;
    if (headers) {
      rateLimits = {
        remainingRequests: headers.get('x-ratelimit-remaining-requests') || null,
        limitRequests: headers.get('x-ratelimit-limit-requests') || null,
        remainingTokens: headers.get('x-ratelimit-remaining-tokens') || null,
        limitTokens: headers.get('x-ratelimit-limit-tokens') || null,
        resetTokens: headers.get('x-ratelimit-reset-tokens') || null,
        resetRequests: headers.get('x-ratelimit-reset-requests') || null,
      };
    }
  } catch (err) {
    console.warn(`Initial call with strict json format failed (${err.message}). Retrying with flexible parsing...`);

    // 2. Retry without strict json_object enforcement (handles reasoning models that output JSON in text body)
    try {
      const retryResult = await groq.chat.completions.create({
        model: targetModel,
        messages,
        temperature: 0.3,
        max_tokens: 1800
      }).withResponse();

      responseData = retryResult.data;
      const headers = retryResult.response?.headers;
      if (headers) {
        rateLimits = {
          remainingRequests: headers.get('x-ratelimit-remaining-requests') || null,
          limitRequests: headers.get('x-ratelimit-limit-requests') || null,
          remainingTokens: headers.get('x-ratelimit-remaining-tokens') || null,
          limitTokens: headers.get('x-ratelimit-limit-tokens') || null,
          resetTokens: headers.get('x-ratelimit-reset-tokens') || null,
          resetRequests: headers.get('x-ratelimit-reset-requests') || null,
        };
      }
    } catch (retryErr) {
      // If even retry failed on gpt-oss, fallback to qwen
      if (targetModel !== 'qwen/qwen3.8-27b' && activeModels.includes('qwen/qwen3.8-27b')) {
        console.log('Falling back to qwen/qwen3.8-27b...');
        const qwenRes = await groq.chat.completions.create({
          model: 'qwen/qwen3.8-27b',
          messages,
          temperature: 0.3,
          max_tokens: 1800
        });
        responseData = qwenRes;
        targetModel = 'qwen/qwen3.8-27b';
      } else {
        throw retryErr;
      }
    }
  }

  const usage = {
    promptTokens: responseData.usage?.prompt_tokens || 0,
    completionTokens: responseData.usage?.completion_tokens || 0,
    totalTokens: responseData.usage?.total_tokens || 0,
    queueTime: responseData.usage?.queue_time || 0,
    promptTime: responseData.usage?.prompt_time || 0,
    completionTime: responseData.usage?.completion_time || 0,
  };

  const parsed = parseAndFormatResponse(responseData.choices[0]?.message?.content, assetType);

  return {
    ...parsed,
    usage,
    rateLimits,
    modelUsed: targetModel
  };
}

/**
 * Checks the quota and rate limits of an API key
 */
export async function checkGroqQuota(apiKey) {
  const groq = new Groq({ apiKey });
  const activeModels = await getActiveGroqModels(groq);
  const testModel = resolveTextModel(activeModels, 'auto');

  const rawResult = await groq.chat.completions.create({
    model: testModel,
    messages: [{ role: 'user', content: 'Say {"status":"ok"} in JSON' }],
    max_tokens: 20
  }).withResponse();

  const headers = rawResult.response?.headers;
  return {
    remainingRequests: headers?.get('x-ratelimit-remaining-requests') || '994',
    limitRequests: headers?.get('x-ratelimit-limit-requests') || '1000',
    remainingTokens: headers?.get('x-ratelimit-remaining-tokens') || '6000',
    limitTokens: headers?.get('x-ratelimit-limit-tokens') || '8000',
    resetTokens: headers?.get('x-ratelimit-reset-tokens') || '0s',
    resetRequests: headers?.get('x-ratelimit-reset-requests') || '0s',
  };
}

function parseAndFormatResponse(rawContent, assetType) {
  if (!rawContent) {
    throw new Error('Received empty response from Groq');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawContent);
  } catch (err) {
    // Robust extraction from markdown code fences or raw body
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch (innerErr) {
        throw new Error('Could not parse extracted JSON: ' + innerErr.message);
      }
    } else {
      throw new Error('Could not parse model output into JSON: ' + rawContent.slice(0, 100));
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
