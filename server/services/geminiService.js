import { GoogleGenerativeAI } from '@google/generative-ai';
import { buildMicrostockPrompt, sanitizeAndRankKeywords } from './metadataService.js';

/**
 * Calls Google Gemini API with Vision or Text prompt and returns token usage
 */
export async function generateMetadataWithGemini({
  apiKey,
  base64Image = null,
  mimeType = 'image/jpeg',
  prompt = '',
  assetType = 'auto',
  model = 'gemini-1.5-flash'
}) {
  if (!apiKey) {
    throw new Error('Gemini API Key is missing. Please provide your Google Gemini API key in Settings.');
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const chosenModel = !model || model === 'auto' ? 'gemini-1.5-flash' : model;
  const geminiModel = genAI.getGenerativeModel({
    model: chosenModel,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.3
    }
  });

  const systemPrompt = buildMicrostockPrompt(assetType, prompt);

  let result;
  if (base64Image) {
    result = await geminiModel.generateContent([
      systemPrompt,
      {
        inlineData: {
          data: base64Image,
          mimeType: mimeType || 'image/jpeg'
        }
      }
    ]);
  } else {
    result = await geminiModel.generateContent([
      `${systemPrompt}\n\nUSER PROMPT / TITLE: ${prompt}`
    ]);
  }

  const rawText = result.response.text();
  const usageMetadata = result.response.usageMetadata;
  const usage = {
    promptTokens: usageMetadata?.promptTokenCount || 0,
    completionTokens: usageMetadata?.candidatesTokenCount || 0,
    totalTokens: usageMetadata?.totalTokenCount || 0,
  };

  const formatted = parseAndFormatResponse(rawText, assetType);
  return {
    ...formatted,
    usage,
    rateLimits: {
      remainingRequests: 'Free/Tier Quota',
      limitRequests: '15 RPM / 1500 RPD',
      remainingTokens: 'N/A',
      limitTokens: '1,000,000 TPM',
      resetTokens: 'N/A',
      resetRequests: '1m',
    },
    modelUsed: model || 'gemini-1.5-flash'
  };
}

/**
 * Validates a Gemini API key against the public models endpoint so the key
 * manager can report whether each key in the pool is still usable.
 */
export async function checkGeminiQuota(apiKey) {
  if (!apiKey) {
    throw new Error('No Gemini API key provided');
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
  );

  if (!res.ok) {
    let message = `Gemini key check failed (${res.status})`;
    try {
      const body = await res.json();
      message = body?.error?.message || message;
    } catch {
      // ignore body parse failure
    }
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  const body = await res.json();
  const totalModels = Array.isArray(body?.models) ? body.models.length : 0;

  return {
    remainingRequests: 'Valid Key',
    limitRequests: '15 RPM / 1500 RPD',
    remainingTokens: 'Active',
    limitTokens: '1,000,000 TPM',
    resetTokens: 'N/A',
    resetRequests: 'Daily',
    availableModels: totalModels
  };
}

function parseAndFormatResponse(rawContent, assetType) {  if (!rawContent) {
    throw new Error('Received empty response from Gemini');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawContent);
  } catch (err) {
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      parsed = JSON.parse(jsonMatch[0]);
    } else {
      throw new Error('Could not parse Gemini output into JSON: ' + rawContent.slice(0, 100));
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
