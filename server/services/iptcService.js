import piexif from 'piexifjs';

/**
 * Encodes a string to Windows-compatible UCS-2 / UTF-16LE byte array for XP tags
 */
function toUCS2LE(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes.push(code & 0xff);
    bytes.push((code >> 8) & 0xff);
  }
  // Null terminator
  bytes.push(0);
  bytes.push(0);
  return bytes;
}

/**
 * Embeds Title, Description, and Keywords into a JPEG binary string/buffer
 * Supported by Adobe Stock, Shutterstock, and Windows File Explorer
 */
export function embedMetadataToJpeg(jpegBuffer, { title, description, keywords }) {
  try {
    const binaryStr = jpegBuffer.toString('binary');
    let exifObj = {
      '0th': {},
      'Exif': {},
      'GPS': {},
      '1st': {},
      'thumbnail': null
    };

    try {
      exifObj = piexif.load(binaryStr);
    } catch (e) {
      // If no EXIF exists, start with clean object
    }

    if (!exifObj['0th']) exifObj['0th'] = {};
    if (!exifObj['Exif']) exifObj['Exif'] = {};

    const cleanTitle = (title || '').trim();
    const cleanDesc = (description || cleanTitle || '').trim();
    const keywordStr = Array.isArray(keywords) ? keywords.join('; ') : String(keywords || '');

    // 0th IFD standard tags:
    // 270 = ImageDescription (ASCII)
    exifObj['0th'][piexif.ImageIFD.ImageDescription] = cleanDesc.slice(0, 500);

    // Windows XP tags (UCS-2 / UTF-16LE):
    // 40091 = XPTitle
    exifObj['0th'][piexif.ImageIFD.XPTitle] = toUCS2LE(cleanTitle);
    // 40092 = XPComment
    exifObj['0th'][piexif.ImageIFD.XPComment] = toUCS2LE(cleanDesc);
    // 40094 = XPKeywords (Windows Explorer & Stock Readers)
    exifObj['0th'][piexif.ImageIFD.XPKeywords] = toUCS2LE(keywordStr);

    // Windows Explorer rating: 5 stars and its 1-99 percentage equivalent.
    exifObj['0th'][piexif.ImageIFD.Rating] = 5;
    exifObj['0th'][piexif.ImageIFD.RatingPercent] = 99;

    const exifBytes = piexif.dump(exifObj);
    const newBinaryStr = piexif.insert(exifBytes, binaryStr);

    return Buffer.from(newBinaryStr, 'binary');
  } catch (error) {
    console.error('Error embedding EXIF/IPTC metadata:', error);
    throw new Error('Failed to embed metadata in JPEG: ' + error.message);
  }
}
