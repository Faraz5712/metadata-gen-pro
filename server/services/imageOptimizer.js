import sharp from 'sharp';

/**
 * Optimizes and resizes any image (no matter how big, e.g. 100 Megapixels / 50MB)
 * down to safe dimensions (max 1024px) for Groq & Gemini Vision models.
 * Preserves the original aspect ratio and outputs a lightweight JPEG buffer.
 */
export async function optimizeImageForAi(inputBuffer, maxDimension = 1024) {
  try {
    const optimizedBuffer = await sharp(inputBuffer)
      .rotate() // Auto-orient based on EXIF orientation if present
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: 'inside',
        withoutEnlargement: true
      })
      .jpeg({ quality: 82, progressive: true })
      .toBuffer();

    return {
      base64: optimizedBuffer.toString('base64'),
      mimeType: 'image/jpeg'
    };
  } catch (err) {
    console.warn('Sharp optimization fallback:', err.message);
    return {
      base64: inputBuffer.toString('base64'),
      mimeType: 'image/jpeg'
    };
  }
}
