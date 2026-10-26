/**
 * Microstock Intelligence & Compliance Rules Engine
 * Specializing in Adobe Stock, Shutterstock, and Vecteezy
 */

// Banned words & trademarks that cause instant rejection on Adobe Stock & Shutterstock
export const TRADEMARK_AND_SPAM_BLACKLIST = new Set([
  // Brands & Trademarks
  'apple', 'iphone', 'ipad', 'macbook', 'imac', 'airpods', 'ios',
  'samsung', 'galaxy', 'google', 'android', 'pixel', 'microsoft', 'windows',
  'nike', 'adidas', 'puma', 'reebok', 'under armour',
  'coca-cola', 'coca cola', 'coke', 'pepsi', 'starbucks', 'mcdonalds', "mcdonald's",
  'disney', 'marvel', 'dc comics', 'batman', 'superman', 'spiderman', 'spider-man',
  'barbie', 'lego', 'pokemon', 'pokémon', 'nintendo', 'playstation', 'sony', 'xbox',
  'tesla', 'bmw', 'mercedes', 'mercedes-benz', 'audi', 'ferrari', 'lamborghini', 'porsche', 'ford', 'toyota', 'honda',
  'gucci', 'chanel', 'louis vuitton', 'prada', 'rolex', 'zara', 'h&m',
  'instagram', 'facebook', 'meta', 'tiktok', 'twitter', 'x.com', 'youtube', 'whatsapp', 'snapchat',
  'photoshop', 'illustrator', 'midjourney', 'dall-e', 'dalle', 'stable diffusion', 'chatgpt',

  // Low-quality spam words banned by microstock reviewers
  'best', 'top', 'amazing', 'beautiful', 'gorgeous', 'perfect', 'awesome', 'stunning',
  'cheap', 'free', 'discount', 'download', 'stock photo', 'stock image',
  'high quality', 'high-quality', 'hq', '4k', '8k', 'hd', 'uhd', 'photorealistic',
  'wallpaper', 'trending', 'viral', 'masterpiece', 'award winning'
]);

export const ADOBE_STOCK_CATEGORIES = [
  'Animals',
  'Buildings and Architecture',
  'Business',
  'Drinks',
  'The Environment',
  'States of Mind',
  'Food',
  'Graphic Resources',
  'Hobbies and Leisure',
  'Industry',
  'Landscapes',
  'Lifestyle',
  'People',
  'Plants and Flowers',
  'Culture and Religion',
  'Science',
  'Social Issues',
  'Sports',
  'Technology',
  'Transport',
  'Travel'
];

export const SHUTTERSTOCK_CATEGORIES = [
  'Abstract', 'Animals/Wildlife', 'The Arts', 'Backgrounds/Textures',
  'Beauty/Fashion', 'Buildings/Landmarks', 'Business/Finance', 'Education',
  'Food and Drink', 'Healthcare/Medical', 'Holidays', 'Industrial',
  'Interiors', 'Nature', 'Objects', 'Parks/Outdoor', 'People',
  'Religion', 'Science', 'Signs/Symbols', 'Sports/Recreation',
  'Technology', 'Transportation', 'Vectors/Illustrations'
];

/**
 * Clean and filter raw keywords from AI response:
 * - Removes blacklist/trademark terms
 * - Removes duplicates (case-insensitive)
 * - Limits length and trims
 * - Enforces Adobe Stock Top 10 rule and microstock 40-49 range
 */
export function sanitizeAndRankKeywords(rawKeywords, assetType = 'auto') {
  const seen = new Set();
  const cleaned = [];

  const rawList = Array.isArray(rawKeywords)
    ? rawKeywords
    : String(rawKeywords || '').split(/[,\n]/);

  for (let kw of rawList) {
    if (!kw) continue;
    let word = kw.trim().toLowerCase();
    // Remove leading numbers or bullets (e.g., "1. vector" -> "vector")
    word = word.replace(/^\d+[\.\)\-\s]+/, '').trim();
    // Remove surrounding quotes or punctuation
    word = word.replace(/^[^\w]+|[^\w]+$/g, '');

    if (!word || word.length < 2 || word.length > 35) continue;
    if (seen.has(word)) continue;

    // Check blacklist
    if (TRADEMARK_AND_SPAM_BLACKLIST.has(word)) {
      continue;
    }

    seen.add(word);
    cleaned.push(word);
  }

  // Inject required microstock compliance tags if missing based on asset type
  if (assetType === 'ai') {
    const aiTags = ['generative ai', 'ai generated', 'digital art', 'illustration'];
    for (const tag of aiTags) {
      if (!seen.has(tag)) {
        seen.add(tag);
        // Place towards the middle-tier tags so it doesn't displace subject-matter top 5
        cleaned.splice(Math.min(10, cleaned.length), 0, tag);
      }
    }
  } else if (assetType === 'vector') {
    const vectorTags = ['vector', 'illustration', 'graphic', 'editable vector', 'eps 10'];
    for (const tag of vectorTags) {
      if (!seen.has(tag)) {
        seen.add(tag);
        cleaned.splice(Math.min(10, cleaned.length), 0, tag);
      }
    }
  }

  // Stock guidelines: between 40 and 49 keywords is optimal
  return cleaned.slice(0, 49);
}

/**
 * Builds the high-conversion prompt for Groq / Gemini
 */
export function buildMicrostockPrompt(assetType = 'auto', additionalContext = '') {
  return `You are the world's #1 Microstock Metadata Optimizer and Senior Adobe Stock Asset Quality Reviewer.
Analyze this visual asset thoroughly to generate high-ranking metadata AND an Adobe Stock Quality & Rejection Pre-Flight Audit.

ASSET TYPE CONTEXT: ${assetType.toUpperCase()} ${additionalContext ? `\nUser Notes: ${additionalContext}` : ''}

MICROSTOCK COMPLIANCE RULES:
1. TITLE:
   - 6 to 14 words.
   - Clear, concise, commercially attractive.
   - Describe the main subject, action, context, and visual style.
   - NO spam words (do NOT use: 4k, 8k, best, stunning, amazing, wallpaper, free).
   - NO brand or trademark names (no Apple, Nike, etc.).

2. DESCRIPTION:
   - 1 to 2 detailed sentences describing the image.

3. KEYWORDS (CRITICAL):
   - Provide EXACTLY 45 to 49 unique, highly relevant keywords separated by commas.
   - THE FIRST 10 KEYWORDS ARE THE MOST IMPORTANT (carry 80% search weight on Adobe Stock):
     * Keywords 1-5: The primary literal subjects and direct objects.
     * Keywords 6-10: Primary actions, environment, setting, and dominant colors.
     * Keywords 11-25: Secondary details, mood, lighting, background elements, concepts.
     * Keywords 26-40: Commercial use cases, related topics, artistic/photographic style.
     * Keywords 41-49: Synonyms, technical attributes.
   - If AI-Generated, include: "generative ai", "ai generated", "digital art".
   - If Vector, include: "vector", "illustration", "graphic", "editable vector", "scalable".
   - If Photography, include: "photography", camera perspective (e.g. "close up", "aerial view"), lighting style.
   - NEVER include trademarks or spam words.

4. CATEGORIES:
   - Adobe Stock Category (choose exactly 1 from official list)
   - Shutterstock Primary Category (choose exactly 1 from official list)

5. ADOBE STOCK REJECTION AUDIT & DESIGN QUALITY ASSESSMENT:
   Inspect this asset against official Adobe Stock rejection reasons:
   - Technical issues: focus, camera shake, digital noise, pixelation, compression artifacts.
   - Vector design issues: if illustration/vector, check for messy auto-trace paths, jagged outlines, poor anchor point placement, color harmony.
   - Intellectual property: check for visible brand logos, trademarks, copyrighted characters, recognizable private property.
   - Generative AI defects: if AI art, check for deformed anatomy (hands, extra fingers, asymmetric eyes), gibberish pseudo-letters, melted objects.
   - Give an acceptanceScore (0 to 100) and list any rejectionRisks with exact category ("Technical issues", "Intellectual property", "Quality issues", "Non-compliant generative AI", or "Upload issues") and a clear recommendation on how to fix it in Illustrator or Photoshop.

RETURN STRICT JSON ONLY IN THIS EXACT FORMAT (NO MARKDOWN WRAPPERS, NO CODE BLOCKS, JUST RAW JSON):
{
  "title": "Descriptive commercial title here",
  "description": "Comprehensive description of the visual asset here.",
  "keywords": ["keyword1", "keyword2", "keyword3", ...],
  "adobeCategory": "One official Adobe Stock category",
  "shutterstockCategory": "One official Shutterstock category",
  "detectedAssetType": "ai" | "photo" | "vector",
  "adobeStockAudit": {
    "acceptanceScore": 95,
    "qualityVerdict": "EXCELLENT" | "GOOD" | "NEEDS_REVIEW" | "HIGH_RISK_REJECTION",
    "vectorDesignAssessment": "Assessment of vector paths, styling, color balance, composition...",
    "rejectionRisks": [
      {
        "category": "Technical issues" | "Quality issues" | "Intellectual property" | "Non-compliant generative AI" | "Upload issues",
        "title": "Specific issue title",
        "reason": "Detailed Adobe Stock reviewer rejection reason explanation",
        "severity": "CRITICAL" | "WARNING" | "INFO",
        "recommendation": "Step-by-step instructions to fix this problem in design software"
      }
    ],
    "passedChecks": [
      "Passed validation check 1",
      "Passed validation check 2"
    ]
  }
}`;
}
