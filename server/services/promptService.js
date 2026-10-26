import { GoogleGenerativeAI } from '@google/generative-ai';
import Groq from 'groq-sdk';
import { optimizeImageForAi } from './imageOptimizer.js';
import { getActiveGroqModels } from './groqService.js';

const THUMB_HOST_ALLOWLIST =
  /(^|\.)(ftcdn\.net|adobe\.com|bing\.net|europosters\.[a-z.]+|shutterstock\.com|freepik\.com|vecteezy\.com)$/i;

const TEXT_MODEL_DEFAULTS = {
  groq: 'llama-3.1-8b-instant',
  gemini: 'gemini-2.0-flash',
  openai: 'gpt-4o-mini'
};

const VISION_MODEL_CANDIDATES = {
  groq: [
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'llama-3.2-90b-vision-preview',
    'llama-3.2-11b-vision-preview'
  ],
  gemini: ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1']
};

const PROMPT_SYSTEM = `You are a world-class text-to-image prompt engineer. Your prompts are used with Midjourney v6, Flux, DALL·E 3, Stable Diffusion XL, Leonardo and Adobe Firefly to recreate a visual asset with maximum fidelity.

GOAL
Write an extremely accurate, generator-ready prompt that recreates the SAME subject, composition, colour palette, style and mood as the reference asset — without copying logos, watermarks, brand names or readable text.

WHAT TO CAPTURE (be specific and visual)
- Subject count, exact arrangement/pose, clothing/objects, interactions.
- Framing, camera angle, perspective, lens and depth of field (for photos).
- Background, environment, negative space, horizon/table/isolated cutout.
- Colour palette (name the dominant + accent colours), gradients, contrast.
- Light direction, quality, time of day, shadows, reflections, glow.
- Texture, material, grain, brush/line style, level of detail.
- Mood, emotion and commercial use-case.
- For vectors/illustrations: flat vector illustration, clean editable shapes, uniform or gradient fills, line weight, geometric construction, isolated background, no photorealism.
- For photos: photorealistic, natural lighting, realistic materials, lens/aperture hints.
- For 3D: render engine look, soft studio lighting, clay/glass/metal materials.

HARD RULES
- Never include artist names, brands, logos, trademarks, celebrities, copyrighted characters or readable text.
- Never mention stock-site UI, watermarks or file names.
- The main "prompt" must be 60-160 words of dense, comma-separated visual phrases in English.
- "negativePrompt" lists what to avoid (e.g. text, watermark, logo, extra fingers, blur, low quality, deformed).
- Platform variants must be adapted: Midjourney uses "--ar X:Y --v 6"; DALL·E 3 is one natural sentence; Stable Diffusion uses weighted tags.
- "accuracyNotes" explains which exact details must be preserved to look like the reference.

RETURN STRICT JSON ONLY, NO MARKDOWN, IN THIS SHAPE:
{
  "prompt": "dense generator-ready prompt",
  "negativePrompt": "things to avoid",
  "style": "e.g. flat vector illustration / photorealistic / 3D render",
  "medium": "e.g. digital vector / photography / 3D",
  "subject": "main subject in one phrase",
  "composition": "framing and arrangement",
  "lighting": "light description",
  "camera": "camera/lens or n/a",
  "aspectRatio": "e.g. 3:2",
  "colorPalette": ["dominant colour", "accent colour"],
  "keywords": ["8-15 visual keywords"],
  "guidance": 7.5,
  "midjourneyPrompt": "prompt --ar 3:2 --v 6",
  "dallePrompt": "single natural-language sentence",
  "stableDiffusionPrompt": "tag-based prompt",
  "accuracyNotes": "details that must match the reference"
}`;

function assetContext(asset = {}) {
  const lines = [];
  const push = (label, value) => {
    if (value === undefined || value === null || value === '') return;
    lines.push(`${label}: ${Array.isArray(value) ? value.join(', ') : value}`);
  };
  push('Title', asset.title);
  push('Description', asset.description);
  push('Keywords', asset.keywords);
  push('Media type', asset.mediaType);
  push('Category', asset.category);
  push('Creator', asset.creator);
  push('Dimensions', asset.dimensions || (asset.width && asset.height ? `${asset.width} x ${asset.height}` : ''));
  push('Aspect ratio', asset.aspectRatio);
  push('Creation date', asset.creationDate);
  push('AI generated', asset.isAI === true ? 'yes' : asset.isAI === false ? 'no' : '');
  return lines.join('\n');
}

function parseJsonLoose(raw) {
  if (!raw) throw new Error('The AI returned an empty response.');
  const text = String(raw).trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('The AI response did not contain valid JSON.');
    return JSON.parse(match[0]);
  }
}

function normalizeResult(parsed, fallbackAspect = '1:1') {
  const arr = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []);
  const str = (v) => (v === undefined || v === null ? '' : String(v).trim());

  const prompt = str(parsed.prompt);
  if (!prompt) throw new Error('The AI did not return a prompt. Please try again.');

  return {
    prompt,
    negativePrompt: str(parsed.negativePrompt),
    style: str(parsed.style),
    medium: str(parsed.medium),
    subject: str(parsed.subject),
    composition: str(parsed.composition),
    lighting: str(parsed.lighting),
    camera: str(parsed.camera),
    aspectRatio: str(parsed.aspectRatio) || fallbackAspect,
    colorPalette: arr(parsed.colorPalette),
    keywords: arr(parsed.keywords),
    guidance: Number.isFinite(Number(parsed.guidance)) ? Number(parsed.guidance) : null,
    midjourneyPrompt: str(parsed.midjourneyPrompt),
    dallePrompt: str(parsed.dallePrompt),
    stableDiffusionPrompt: str(parsed.stableDiffusionPrompt),
    accuracyNotes: str(parsed.accuracyNotes)
  };
}

function resolveVisionModel(provider, requested) {
  const candidates = VISION_MODEL_CANDIDATES[provider] || [];
  if (requested && requested !== 'auto' && candidates.includes(requested)) return requested;
  return candidates[0] || requested;
}

/**
 * Groq model availability depends on the key/plan, so ask the live model list
 * instead of assuming a hard-coded default exists.
 */
async function resolveGroqModel(apiKey, requested, needsVision) {
  let available = [];
  try {
    available = await getActiveGroqModels(new Groq({ apiKey }));
  } catch {
    available = [];
  }
  const picks = needsVision
    ? [...VISION_MODEL_CANDIDATES.groq]
    : ['qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];

  if (requested && requested !== 'auto' && (available.length === 0 || available.includes(requested))) {
    return requested;
  }
  for (const candidate of picks) {
    if (available.includes(candidate)) return candidate;
  }
  if (needsVision) {
    const dynamic = available.find((m) =>
      /(vision|-vl|qwen|llama-4|scout|maverick|omni)/i.test(m)
    );
    if (dynamic) return dynamic;
  }
  return available[0] || picks[0];
}

async function fetchThumbnail(url) {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return null;
    if (!THUMB_HOST_ALLOWLIST.test(parsed.hostname)) return null;
    const res = await fetch(parsed.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
      },
      signal: AbortSignal.timeout(20000)
    });
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) return null;
    return await optimizeImageForAi(buffer, 1024);
  } catch {
    return null;
  }
}

async function callGemini({ apiKey, model, systemPrompt, userText, image }) {
  const genAI = new GoogleGenerativeAI(apiKey);
  const geminiModel = genAI.getGenerativeModel({
    model: model || TEXT_MODEL_DEFAULTS.gemini,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.45,
      maxOutputTokens: 2400
    }
  });

  const parts = [{ text: `${systemPrompt}\n\n${userText}` }];
  if (image) {
    parts.push({ inlineData: { data: image.base64, mimeType: image.mimeType || 'image/jpeg' } });
  }

  const result = await geminiModel.generateContent(parts);
  return result.response.text();
}

async function callOpenAI({ apiKey, model, systemPrompt, userText, image }) {
  const targetModel = image ? resolveVisionModel('openai', model) : model && model !== 'auto' ? model : TEXT_MODEL_DEFAULTS.openai;
  const content = image
    ? [
        { type: 'text', text: `${systemPrompt}\n\n${userText}` },
        { type: 'image_url', image_url: { url: `data:${image.mimeType || 'image/jpeg'};base64,${image.base64}` } }
      ]
    : `${systemPrompt}\n\n${userText}`;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: targetModel,
      messages: [{ role: 'user', content }],
      response_format: { type: 'json_object' },
      temperature: 0.45,
      max_tokens: 2400
    })
  });

  if (!res.ok) {
    let message = `OpenAI request failed (${res.status})`;
    try {
      const body = await res.json();
      message = body?.error?.message || message;
    } catch {
      // ignore
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  const body = await res.json();
  return body?.choices?.[0]?.message?.content || '';
}

async function callGroq({ apiKey, model, systemPrompt, userText, image }) {
  const groq = new Groq({ apiKey });
  const targetModel = model && model !== 'auto' ? model : VISION_MODEL_CANDIDATES.groq[0];

  const content = image
    ? [
        { type: 'text', text: `${systemPrompt}\n\n${userText}` },
        { type: 'image_url', image_url: { url: `data:${image.mimeType || 'image/jpeg'};base64,${image.base64}` } }
      ]
    : `${systemPrompt}\n\n${userText}`;

  const run = (jsonMode) =>
    groq.chat.completions.create({
      model: targetModel,
      messages: [{ role: 'user', content }],
      temperature: 0.45,
      max_tokens: 2400,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {})
    });

  try {
    const completion = await run(true);
    return completion?.choices?.[0]?.message?.content || '';
  } catch (err) {
    const message = String(err?.message || '');
    if (/response_format|json_validate|json_object|json mode/i.test(message)) {
      const completion = await run(false);
      return completion?.choices?.[0]?.message?.content || '';
    }
    throw err;
  }
}

async function callProvider(provider, opts) {
  if (provider === 'gemini') return callGemini(opts);
  if (provider === 'openai') return callOpenAI(opts);
  if (provider === 'groq') return callGroq(opts);
  throw new Error(`Unsupported provider: ${provider}`);
}

export async function generatePromptForAsset({ provider = 'groq', apiKey, model = 'auto', asset = {}, hint = '' }) {
  const context = assetContext(asset);
  const image = asset.thumbnail ? await fetchThumbnail(asset.thumbnail) : null;
  const userText = [
    'REFERENCE ASSET (ground truth metadata):',
    context || 'No metadata supplied.',
    image ? 'An image preview of the exact asset is attached. Analyse it carefully and reproduce it faithfully.' : '',
    hint ? `EXTRA USER INSTRUCTIONS: ${hint}` : '',
    'Write the JSON prompt now.'
  ]
    .filter(Boolean)
    .join('\n\n');

  const targetModel =
    provider === 'groq'
      ? await resolveGroqModel(apiKey, model, !!image)
      : image
      ? resolveVisionModel(provider, model)
      : model && model !== 'auto'
      ? model
      : TEXT_MODEL_DEFAULTS[provider];

  const raw = await callProvider(provider, {
    apiKey,
    model: targetModel,
    systemPrompt: PROMPT_SYSTEM,
    userText,
    image
  });

  return {
    ...normalizeResult(parseJsonLoose(raw), asset.aspectRatio || '1:1'),
    usedImage: !!image,
    provider,
    modelUsed: targetModel
  };
}

export async function generatePromptForImage({
  provider = 'gemini',
  apiKey,
  model = 'auto',
  base64Image,
  mimeType = 'image/jpeg',
  hint = ''
}) {
  if (!base64Image) throw new Error('Please upload an image first.');

  const image = await optimizeImageForAi(Buffer.from(base64Image, 'base64'), 1024);
  const userText = [
    'Analyse the attached image and write a prompt that recreates it as closely as possible.',
    hint ? `EXTRA USER INSTRUCTIONS: ${hint}` : '',
    'Write the JSON prompt now.'
  ]
    .filter(Boolean)
    .join('\n\n');

  const targetModel =
    provider === 'groq' ? await resolveGroqModel(apiKey, model, true) : resolveVisionModel(provider, model);

  const raw = await callProvider(provider, {
    apiKey,
    model: targetModel,
    systemPrompt: PROMPT_SYSTEM,
    userText,
    image
  });

  return {
    ...normalizeResult(parseJsonLoose(raw), '1:1'),
    usedImage: true,
    provider,
    modelUsed: targetModel
  };
}
