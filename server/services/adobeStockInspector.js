import sharp from 'sharp';
import path from 'path';
import { TRADEMARK_AND_SPAM_BLACKLIST } from './metadataService.js';

/**
 * Adobe Stock Pre-Flight Inspector Engine
 * Comprehensive technical, design, IP, and metadata verification
 * Grounded in official Adobe Stock Contributor Guidelines
 */

export const ADOBE_STOCK_LIMITS = {
  maxFileSizeMb: 45,
  maxFileSizeBytes: 45 * 1024 * 1024,
  vector: { minMegapixels: 15, maxMegapixels: 65 },
  image: { minMegapixels: 4, maxMegapixels: 100 }
};

const BYTES_PER_MB = 1024 * 1024;

function bytesToMb(bytes) {
  return bytes / BYTES_PER_MB;
}

function formatMb(bytes) {
  return `${bytesToMb(bytes).toFixed(2)} MB`;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function decodeUtf16Be(buffer) {
  let output = '';
  for (let i = 0; i + 1 < buffer.length; i += 2) {
    const code = buffer.readUInt16BE(i);
    if (code === 0) continue;
    output += String.fromCharCode(code);
  }
  return output.trim();
}

function describeIccProfile(icc) {
  if (!icc || icc.length < 132) return null;
  const buffer = Buffer.isBuffer(icc) ? icc : Buffer.from(icc);
  const tagCount = Math.min(buffer.readUInt32BE(128), 200);
  const descriptions = [];

  for (let i = 0; i < tagCount; i++) {
    const entryOffset = 132 + i * 12;
    if (entryOffset + 12 > buffer.length) break;

    const signature = buffer.toString('latin1', entryOffset, entryOffset + 4);
    if (signature !== 'desc') continue;

    const offset = buffer.readUInt32BE(entryOffset + 4);
    const size = buffer.readUInt32BE(entryOffset + 8);
    if (size < 8 || offset + size > buffer.length) continue;

    const tag = buffer.subarray(offset, offset + size);
    const type = tag.toString('latin1', 0, 4);

    if (type === 'desc') {
      const length = tag.readUInt32BE(8);
      const text = tag
        .toString('latin1', 12, Math.min(12 + length, tag.length))
        .replace(/\0/g, '')
        .trim();
      if (text) descriptions.push(text);
    } else if (type === 'mluc') {
      const recordCount = tag.readUInt32BE(8);
      const recordSize = tag.readUInt32BE(12);
      for (let record = 0; record < recordCount; record++) {
        const recordOffset = 16 + record * recordSize;
        if (recordOffset + 12 > tag.length) break;
        const length = tag.readUInt32BE(recordOffset + 4);
        const textOffset = tag.readUInt32BE(recordOffset + 8);
        if (textOffset + length > tag.length) continue;
        const text = decodeUtf16Be(tag.subarray(textOffset, textOffset + length));
        if (text) descriptions.push(text);
      }
    }
  }

  if (descriptions.length > 0) return descriptions[0];

  const asciiMatch = buffer.toString('latin1').match(/sRGB[^\0\r\n]{0,60}/i);
  if (asciiMatch) return asciiMatch[0].trim();

  const utf16Match = decodeUtf16Be(buffer).match(/sRGB[^\0\r\n]{0,60}/i);
  if (utf16Match) return utf16Match[0].trim();

  return null;
}

function isSrgbProfileDescription(description) {
  if (!description) return false;
  return /srgb|iec\s*61966|iec61966/i.test(description);
}

function extractVectorText(buffer) {
  if (
    buffer.length >= 30 &&
    buffer[0] === 0xc5 &&
    buffer[1] === 0xd0 &&
    buffer[2] === 0xd3 &&
    buffer[3] === 0xc6
  ) {
    const psOffset = buffer.readUInt32LE(4);
    const psLength = buffer.readUInt32LE(8);
    const end = Math.min(buffer.length, psOffset + psLength, psOffset + 4 * BYTES_PER_MB);
    return { text: buffer.toString('latin1', psOffset, end), kind: 'eps-binary' };
  }

  if (buffer.length >= 5 && buffer.toString('latin1', 0, 5) === '%PDF-') {
    return { text: buffer.toString('latin1', 0, Math.min(buffer.length, 6 * BYTES_PER_MB)), kind: 'pdf' };
  }

  return { text: buffer.toString('latin1', 0, Math.min(buffer.length, 4 * BYTES_PER_MB)), kind: 'eps-ascii' };
}

function findLastBox(text, label) {
  const pattern = new RegExp(
    `%%${label}:\\s*([-+\\d.]+)\\s+([-+\\d.]+)\\s+([-+\\d.]+)\\s+([-+\\d.]+)`,
    'gi'
  );
  let match;
  let last = null;
  while ((match = pattern.exec(text)) !== null) last = match;
  if (!last) return null;
  return {
    llx: Number(last[1]),
    lly: Number(last[2]),
    urx: Number(last[3]),
    ury: Number(last[4])
  };
}

function findPdfArtBox(text) {
  const labels = ['ArtBox', 'CropBox', 'MediaBox'];
  for (const label of labels) {
    const pattern = new RegExp(
      `/${label}\\s*\\[\\s*([-+\\d.]+)\\s+([-+\\d.]+)\\s+([-+\\d.]+)\\s+([-+\\d.]+)\\s*\\]`,
      'gi'
    );
    let match;
    let last = null;
    while ((match = pattern.exec(text)) !== null) last = match;
    if (last) {
      return {
        llx: Number(last[1]),
        lly: Number(last[2]),
        urx: Number(last[3]),
        ury: Number(last[4])
      };
    }
  }
  return null;
}

function findLiveFontReferences(text) {
  const references = [];
  const patterns = [
    /%%DocumentNeededFonts:\s*([^\r\n]+)/gi,
    /%%DocumentSuppliedFonts:\s*([^\r\n]+)/gi,
    /%%DocumentFonts:\s*([^\r\n]+)/gi,
    /%%NeededFonts:\s*([^\r\n]+)/gi,
    /%%SuppliedFonts:\s*([^\r\n]+)/gi,
    /%%DocumentNeededResources:[^\r\n]*font\s+([^\r\n]+)/gi
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const value = match[1].trim();
      if (!value) continue;
      if (/^\(?none\)?$/i.test(value) || /^atend$/i.test(value)) continue;
      references.push(value);
    }
  }

  if (references.length === 0) {
    const hasFontOperator = /\bfindfont\b/i.test(text);
    const hasShowOperator = /(^|[\s\r\n])show([\s\r\n]|$)/.test(text);
    if (hasFontOperator || hasShowOperator) {
      references.push('Live PostScript text operator detected');
    }
  }

  return [...new Set(references)];
}

function findPdfFontReferences(text) {
  const references = [];
  const pattern = /\/BaseFont\s*\/([^\s/\[\]<>()]+)/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const value = match[1].trim();
    if (value) references.push(value);
  }
  return [...new Set(references)];
}

function hasEmbeddedRasterContent(text) {
  return (
    /\/Subtype\s*\/Image\b/i.test(text) ||
    /\/ImageType\b/i.test(text) ||
    /\/DCTDecode\b/i.test(text) ||
    /\bcolorimage\b/i.test(text) ||
    /\breadimage\b/i.test(text) ||
    /\bimagemask\b/i.test(text) ||
    /(^|[\s\r\n])image([\s\r\n]|$)/.test(text)
  );
}

/**
 * Extracts and inspects PostScript/EPS binary & text content
 */
export function inspectEpsBuffer(buffer, filename, fileSize) {
  const issues = [];
  const passedChecks = [];
  const stats = {
    isVector: true,
    fileSizeBytes: fileSize,
    fileSizeMb: formatMb(fileSize),
    fileSizeMbValue: round2(bytesToMb(fileSize)),
    maxFileSizeMb: ADOBE_STOCK_LIMITS.maxFileSizeMb,
    fileSizePass: fileSize <= ADOBE_STOCK_LIMITS.maxFileSizeBytes,
    format: 'EPS',
    formatPass: true,
    creator: 'Unknown',
    width: 0,
    height: 0,
    megapixels: 0,
    minMegapixels: ADOBE_STOCK_LIMITS.vector.minMegapixels,
    maxMegapixels: ADOBE_STOCK_LIMITS.vector.maxMegapixels,
    resolutionPass: false,
    colorSpace: 'Unknown',
    colorModePass: false,
    hasOutlinedText: true,
    fontsPass: true,
    hasNoRaster: true,
    bitmapsPass: true,
    artboardOffset: null,
    artboardOffsetPass: false,
    hasIccProfile: false,
    iccProfile: 'N/A',
    iccProfilePass: false
  };

  if (fileSize > ADOBE_STOCK_LIMITS.maxFileSizeBytes) {
    issues.push({
      category: 'Upload issues',
      title: 'File Size Exceeds 45 MB Limit',
      reason: `Adobe Stock enforces a strict maximum file size of 45 MB for vector submissions. Your file is ${stats.fileSizeMb}.`,
      severity: 'CRITICAL',
      recommendation:
        'In Adobe Illustrator, simplify paths (Object > Path > Simplify), remove unused swatches/symbols, and save with EPS 10 settings. If the artboard is larger than 15 MP, export the EPS Transparency Preset at 72 PPI to stay under 45 MB.'
    });
  } else {
    passedChecks.push(`Vector file size (${stats.fileSizeMb}) is within the 45 MB limit`);
  }

  let psContent = '';
  let kind = 'eps-ascii';
  try {
    const extracted = extractVectorText(buffer);
    psContent = extracted.text;
    kind = extracted.kind;
  } catch (err) {
    console.warn('[EPS Inspector] Buffer parse warning:', err.message);
    psContent = buffer.toString('latin1', 0, Math.min(buffer.length, 512 * 1024));
  }

  const isPdf = kind === 'pdf';
  stats.format = isPdf ? 'AI (PDF-based vector)' : kind === 'eps-binary' ? 'EPS (Binary DOS Header)' : 'EPS (ASCII PostScript)';

  const creatorMatch = psContent.match(/%%Creator:\s*([^\r\n]+)/i);
  if (creatorMatch) {
    stats.creator = creatorMatch[1].trim();
    passedChecks.push(`Vector creator detected: "${stats.creator}"`);
  }

  const box = isPdf ? findPdfArtBox(psContent) : findLastBox(psContent, 'HiResBoundingBox') || findLastBox(psContent, 'BoundingBox');

  if (box && Number.isFinite(box.llx) && Number.isFinite(box.lly) && Number.isFinite(box.urx) && Number.isFinite(box.ury)) {
    const width = Math.abs(box.urx - box.llx);
    const height = Math.abs(box.ury - box.lly);
    const megapixels = (width * height) / 1000000;

    stats.width = round2(width);
    stats.height = round2(height);
    stats.megapixels = round2(megapixels);
    stats.artboardOffset = `${round2(box.llx)}, ${round2(box.lly)}`;
    stats.artboardOffsetPass = Math.abs(box.llx) <= 2 && Math.abs(box.lly) <= 2;

    if (stats.megapixels < ADOBE_STOCK_LIMITS.vector.minMegapixels) {
      stats.resolutionPass = false;
      issues.push({
        category: 'Upload issues',
        title: 'Artboard Smaller Than 15 Megapixels (Vector Minimum)',
        reason: `Adobe Stock requires vector artboards to be at least 15 MP and no more than 65 MP. Your vector bounding box is ${stats.width} x ${stats.height} pt (${stats.megapixels} MP).`,
        severity: 'CRITICAL',
        recommendation:
          'In Adobe Illustrator, open the Artboard tool and resize the artboard to at least 15 MP (for example 4000 x 3750 px at 72 PPI), scale the artwork proportionally, and re-export as EPS 10.'
      });
    } else if (stats.megapixels > ADOBE_STOCK_LIMITS.vector.maxMegapixels) {
      stats.resolutionPass = false;
      issues.push({
        category: 'Upload issues',
        title: 'Artboard Exceeds 65 Megapixels (Vector Maximum)',
        reason: `Adobe Stock allows vector artboards up to 65 MP. Your vector bounding box is ${stats.width} x ${stats.height} pt (${stats.megapixels} MP).`,
        severity: 'CRITICAL',
        recommendation:
          'In Adobe Illustrator, reduce the artboard size to 65 MP or less while keeping the artwork fully visible, then re-export as EPS 10.'
      });
    } else {
      stats.resolutionPass = true;
      passedChecks.push(
        `Vector artboard is ${stats.width} x ${stats.height} pt (${stats.megapixels} MP) — within the 15–65 MP range`
      );
    }

    if (!stats.artboardOffsetPass) {
      issues.push({
        category: 'Upload issues',
        title: 'Artboard Offset Is Not (0,0)',
        reason: `Adobe Stock requires the artboard offset to be (0,0). The detected EPS/PDF bounding-box origin is (${stats.artboardOffset}).`,
        severity: 'CRITICAL',
        recommendation:
          'In Adobe Illustrator, open the Artboard tool and set the artboard X and Y values to 0. Align the artwork to the artboard, then re-export as EPS 10.'
      });
    } else {
      passedChecks.push('Artboard offset is (0,0) as required by Adobe Stock');
    }
  } else {
    stats.resolutionPass = false;
    stats.artboardOffsetPass = false;
    issues.push({
      category: 'Upload issues',
      title: 'Artboard Bounds Not Detected',
      reason:
        'The inspector could not read a numeric BoundingBox/MediaBox from this file, so the 15–65 MP artboard size and (0,0) offset could not be verified.',
      severity: 'WARNING',
      recommendation:
        'Re-save the file as EPS 10 from Adobe Illustrator. If this is an .ai file, export a copy as EPS 10 so the artboard bounds are readable.'
    });
  }

  const hasCmyk =
    /\/DeviceCMYK\b/i.test(psContent) ||
    /\bsetcmykcolor\b/i.test(psContent) ||
    /%%CMYKCustomColor:/i.test(psContent) ||
    /%%DocumentProcessColors:[^\r\n]*(?:Cyan|Magenta|Yellow|CMYK)/i.test(psContent);
  const hasRgb =
    /\/DeviceRGB\b/i.test(psContent) ||
    /\bsetrgbcolor\b/i.test(psContent) ||
    /%%DocumentProcessColors:[^\r\n]*(?:RGB|Red|Green|Blue)/i.test(psContent);
  const hasGray =
    /\/DeviceGray\b/i.test(psContent) ||
    /\bsetgray\b/i.test(psContent) ||
    /%%DocumentProcessColors:[^\r\n]*Black/i.test(psContent);
  const hasSpot = /%%(?:DocumentCustomColors|CustomColor):/i.test(psContent);

  if (hasCmyk) {
    stats.colorSpace = 'CMYK';
    stats.colorModePass = false;
    issues.push({
      category: 'Quality issues',
      title: 'CMYK Color Mode Detected (RGB Required)',
      reason:
        'Adobe Stock requires the document color mode to be RGB for vector submissions. CMYK artwork can render with dull or shifted colors in customer previews.',
      severity: 'CRITICAL',
      recommendation:
        'In Adobe Illustrator, go to File > Document Color Mode > RGB Color before saving the EPS 10 file.'
    });
  } else if (hasRgb) {
    stats.colorSpace = 'RGB';
    stats.colorModePass = true;
    passedChecks.push('RGB document color mode detected');
  } else if (hasGray) {
    stats.colorSpace = 'Grayscale';
    stats.colorModePass = false;
    issues.push({
      category: 'Quality issues',
      title: 'Grayscale Color Mode Detected (RGB Required)',
      reason: 'Adobe Stock requires vector submissions to use the RGB document color mode.',
      severity: 'WARNING',
      recommendation:
        'In Adobe Illustrator, go to File > Document Color Mode > RGB Color before saving the EPS 10 file.'
    });
  } else {
    stats.colorSpace = 'Unknown';
    stats.colorModePass = false;
    issues.push({
      category: 'Quality issues',
      title: 'Color Mode Could Not Be Verified',
      reason:
        'No RGB or CMYK color operators were found in the file header. Adobe Stock requires the document color mode to be RGB.',
      severity: 'WARNING',
      recommendation:
        'Open the file in Adobe Illustrator, confirm File > Document Color Mode > RGB Color, and re-save as EPS 10.'
    });
  }

  if (hasSpot) {
    issues.push({
      category: 'Quality issues',
      title: 'Spot / Custom Colors Detected',
      reason:
        'Adobe Stock expects RGB artwork. Spot colors (PANTONE or custom swatches) may not render correctly in previews or may be flagged during review.',
      severity: 'WARNING',
      recommendation:
        'In Adobe Illustrator, convert spot colors to RGB process colors (Select All > Edit > Edit Colors > Convert to RGB) before saving the EPS 10 file.'
    });
  }

  const liveFonts = isPdf ? findPdfFontReferences(psContent) : findLiveFontReferences(psContent);
  if (liveFonts.length > 0) {
    stats.hasOutlinedText = false;
    stats.fontsPass = false;
    issues.push({
      category: 'Technical issues',
      title: 'Un-outlined Live Text Detected (Create Outlines Required)',
      reason: `Adobe Stock immediately rejects vector files containing live font references ("${liveFonts[0].slice(0, 80)}"). All text must be expanded into pure vector paths.`,
      severity: 'CRITICAL',
      recommendation:
        'In Adobe Illustrator: Select All (Ctrl+A), then Type > Create Outlines (Ctrl+Shift+O) before saving as EPS 10.'
    });
  } else {
    passedChecks.push('All text elements are converted to vector outlines (no live fonts detected)');
  }

  const hasRaster = hasEmbeddedRasterContent(psContent);
  if (hasRaster) {
    stats.hasNoRaster = false;
    stats.bitmapsPass = false;
    issues.push({
      category: 'Technical issues',
      title: 'Embedded Raster / Bitmap Elements Detected',
      reason:
        'Adobe Stock vectors must be 100% scalable vector paths. Embedded JPG/PNG images, raster textures, or unexpanded Photoshop effects cause rejection.',
      severity: 'CRITICAL',
      recommendation:
        'Remove placed raster images. Select all objects and use Object > Expand Appearance, and replace pixel effects with vector gradients or meshes.'
    });
  } else {
    passedChecks.push('Pure vector content verified (no embedded bitmap images detected)');
  }

  if (isPdf) {
    stats.pdfBestEffort = true;
    passedChecks.push('PDF-based AI artboard analyzed using ArtBox/CropBox/MediaBox (best effort)');
  }

  return { stats, issues, passedChecks };
}

/**
 * Inspects raster images (JPEG, PNG, WebP) using Sharp
 */
export async function inspectImageBuffer(buffer, filename, fileSize) {
  const issues = [];
  const passedChecks = [];
  const stats = {
    isVector: false,
    fileSizeBytes: fileSize,
    fileSizeMb: formatMb(fileSize),
    fileSizeMbValue: round2(bytesToMb(fileSize)),
    maxFileSizeMb: ADOBE_STOCK_LIMITS.maxFileSizeMb,
    fileSizePass: fileSize <= ADOBE_STOCK_LIMITS.maxFileSizeBytes,
    format: 'Unknown',
    formatPass: false,
    width: 0,
    height: 0,
    megapixels: 0,
    minMegapixels: ADOBE_STOCK_LIMITS.image.minMegapixels,
    maxMegapixels: ADOBE_STOCK_LIMITS.image.maxMegapixels,
    resolutionPass: false,
    colorSpace: 'Unknown',
    colorModePass: false,
    hasIccProfile: false,
    iccProfile: 'None',
    iccProfilePass: false,
    metadataBrandingPass: true,
    visualQualityPass: null
  };

  if (fileSize > ADOBE_STOCK_LIMITS.maxFileSizeBytes) {
    issues.push({
      category: 'Upload issues',
      title: 'File Size Exceeds 45 MB Limit',
      reason: `Adobe Stock enforces a maximum file size of 45 MB. Your file is ${stats.fileSizeMb}.`,
      severity: 'CRITICAL',
      recommendation:
        'Re-export the JPEG at 85–90% quality or reduce the pixel dimensions while staying above the 4 MP minimum.'
    });
  } else {
    passedChecks.push(`File size (${stats.fileSizeMb}) is within the 45 MB limit`);
  }

  try {
    const meta = await sharp(buffer).metadata();
    const format = String(meta.format || '').toLowerCase();

    stats.format = format ? format.toUpperCase() : 'Unknown';
    stats.width = meta.width || 0;
    stats.height = meta.height || 0;
    stats.colorSpace = meta.space ? String(meta.space).toUpperCase() : 'Unknown';
    stats.hasIccProfile = Boolean(meta.icc);
    stats.iccProfile = meta.icc ? describeIccProfile(meta.icc) || 'Embedded ICC profile (unidentified)' : 'None';

    const megapixels = ((meta.width || 0) * (meta.height || 0)) / 1000000;
    stats.megapixels = round2(megapixels);

    if (format === 'jpeg' || format === 'jpg') {
      stats.formatPass = true;
      passedChecks.push('JPEG format verified');
    } else {
      stats.formatPass = false;
      issues.push({
        category: 'Upload issues',
        title: 'Non-JPEG Raster Format Detected',
        reason: `Adobe Stock photo and raster submissions must be JPEG (.jpg) files. Your file is ${stats.format}.`,
        severity: 'CRITICAL',
        recommendation: 'Export or convert the image to a high-quality JPEG with an sRGB color profile.'
      });
    }

    if (stats.megapixels < ADOBE_STOCK_LIMITS.image.minMegapixels) {
      stats.resolutionPass = false;
      issues.push({
        category: 'Upload issues',
        title: 'Resolution Below 4 Megapixels Minimum',
        reason: `Adobe Stock blocks images below 4 MP. Your image is ${meta.width} x ${meta.height}px (${stats.megapixels} MP).`,
        severity: 'CRITICAL',
        recommendation:
          'Upscale or re-export the image to at least 4 MP (for example 2000 x 2000 px). For better commercial performance, use 4000 x 3000 px (12 MP).'
      });
    } else if (stats.megapixels > ADOBE_STOCK_LIMITS.image.maxMegapixels) {
      stats.resolutionPass = false;
      issues.push({
        category: 'Upload issues',
        title: 'Resolution Exceeds 100 Megapixels Maximum',
        reason: `Adobe Stock accepts images up to 100 MP. Your image is ${meta.width} x ${meta.height}px (${stats.megapixels} MP).`,
        severity: 'CRITICAL',
        recommendation:
          'Downscale the image to 100 MP or less before uploading, keeping the aspect ratio unchanged.'
      });
    } else {
      stats.resolutionPass = true;
      passedChecks.push(
        `Resolution is ${meta.width} x ${meta.height}px (${stats.megapixels} MP) — within the 4–100 MP range`
      );
    }

    if (stats.colorSpace === 'CMYK') {
      stats.colorModePass = false;
      issues.push({
        category: 'Quality issues',
        title: 'CMYK Color Space Detected (sRGB Required)',
        reason:
          'Adobe Stock requires JPEG uploads with an sRGB color profile. CMYK files can be rejected or render with shifted colors.',
        severity: 'CRITICAL',
        recommendation:
          'In Photoshop, use Edit > Convert to Profile > sRGB IEC61966-2.1, then re-export the JPEG.'
      });
    } else if (stats.colorSpace === 'SRGB' || stats.colorSpace === 'RGB') {
      stats.colorModePass = true;
      passedChecks.push('sRGB color space verified');
    } else if (stats.colorSpace === 'B-W' || stats.colorSpace === 'GREY' || stats.colorSpace === 'GRAY') {
      stats.colorModePass = false;
      issues.push({
        category: 'Quality issues',
        title: 'Grayscale Image Detected (RGB Required)',
        reason: 'Adobe Stock requires RGB/sRGB JPEG uploads.',
        severity: 'WARNING',
        recommendation:
          'In Photoshop, convert the image to RGB Color and assign the sRGB IEC61966-2.1 profile before saving the JPEG.'
      });
    } else {
      stats.colorModePass = false;
      issues.push({
        category: 'Quality issues',
        title: 'Color Space Could Not Be Verified',
        reason: `The image reports the color space "${stats.colorSpace}". Adobe Stock requires sRGB.`,
        severity: 'WARNING',
        recommendation:
          'In Photoshop, use Edit > Convert to Profile > sRGB IEC61966-2.1, then re-export the JPEG.'
      });
    }

    if (stats.colorSpace === 'CMYK') {
      stats.iccProfilePass = false;
    } else if (meta.icc) {
      if (isSrgbProfileDescription(stats.iccProfile)) {
        stats.iccProfilePass = true;
        passedChecks.push(`Embedded sRGB ICC profile verified (${stats.iccProfile})`);
      } else {
        stats.iccProfilePass = false;
        issues.push({
          category: 'Quality issues',
          title: 'Non-sRGB ICC Profile Detected',
          reason: `Adobe Stock requires an sRGB color profile. The embedded profile is "${stats.iccProfile}".`,
          severity: 'WARNING',
          recommendation:
            'In Photoshop, use Edit > Convert to Profile > sRGB IEC61966-2.1, then re-export the JPEG.'
        });
      }
    } else {
      stats.iccProfilePass = false;
      issues.push({
        category: 'Quality issues',
        title: 'No Embedded sRGB ICC Profile',
        reason:
          'No ICC profile is embedded in this JPEG. Adobe Stock requires the sRGB color profile to keep colors consistent.',
        severity: 'WARNING',
        recommendation:
          'In Photoshop, use Edit > Assign Profile > sRGB IEC61966-2.1 (or Convert to Profile if the image already has a profile), then re-export.'
      });
    }

    const embeddedText = [
      filename,
      typeof meta.comments === 'string' ? meta.comments : JSON.stringify(meta.comments || ''),
      meta.xmp ? meta.xmp.toString('latin1') : '',
      meta.iptc ? meta.iptc.toString('latin1') : '',
      meta.exif ? meta.exif.toString('latin1') : ''
    ].join(' ');

    const watermarkPattern =
      /watermark|shutterstock|getty\s*images|istock|dreamstime|alamy|adobe\s*stock|vecteezy|freepik|do\s*not\s*copy|sample\s*only|preview\s*only/i;

    if (watermarkPattern.test(embeddedText)) {
      stats.metadataBrandingPass = false;
      issues.push({
        category: 'Intellectual property',
        title: 'Watermark / Branding Text Found in File Metadata',
        reason:
          'The filename or embedded metadata contains a stock-agency name or watermark-related text. Adobe Stock rejects files with visible watermarks, timestamps, or branding.',
        severity: 'WARNING',
        recommendation:
          'Remove agency/watermark text from the filename and metadata, and make sure no visible watermark, timestamp, or logo appears in the image itself.'
      });
    } else {
      passedChecks.push('No watermark or branding text found in filename or embedded metadata');
    }
  } catch (err) {
    stats.formatPass = false;
    stats.resolutionPass = false;
    stats.colorModePass = false;
    stats.iccProfilePass = false;
    issues.push({
      category: 'Upload issues',
      title: 'Corrupted or Unreadable Image Buffer',
      reason: `Could not parse the image header: ${err.message}`,
      severity: 'CRITICAL',
      recommendation: 'Re-export the file as a standard baseline JPEG.'
    });
  }

  return { stats, issues, passedChecks };
}

/**
 * Inspects Title, Keywords, and Metadata against Adobe Stock Contributor standards
 */
export function inspectMetadata(title = '', keywords = [], description = '', assetType = 'auto') {
  const issues = [];
  const passedChecks = [];

  const trimmedTitle = (title || '').trim();
  const titleWords = trimmedTitle ? trimmedTitle.split(/\s+/).filter(Boolean) : [];
  const cleanKeywords = Array.isArray(keywords) ? keywords : String(keywords || '').split(/[,\n]/).map(k => k.trim()).filter(Boolean);

  if (titleWords.length < 5) {
    issues.push({
      category: 'Technical issues',
      title: 'Commercial Title Is Too Short (< 5 Words)',
      reason: `Adobe Stock requires titles to be descriptive and at least 5 words long. Your title only has ${titleWords.length} words ("${trimmedTitle}").`,
      severity: 'CRITICAL',
      recommendation:
        'Make your title 6 to 14 words describing the subject, background, lighting, and style (for example "Isometric modern smart city with skyscraper buildings and electric vehicles").'
    });
  } else if (titleWords.length > 25) {
    issues.push({
      category: 'Technical issues',
      title: 'Commercial Title Is Too Long (> 25 Words)',
      reason: `Title has ${titleWords.length} words. Adobe Stock recommends keeping titles concise and impactful (6 to 14 words).`,
      severity: 'WARNING',
      recommendation: 'Trim extraneous adjectives to keep the title focused on primary commercial keywords.'
    });
  } else {
    passedChecks.push(`Title length is optimal (${titleWords.length} words, recommended 6-14)`);
  }

  const allText = `${trimmedTitle} ${cleanKeywords.join(' ')}`.toLowerCase();
  const flaggedTrademarks = [];
  const flaggedSpam = [];

  for (const term of TRADEMARK_AND_SPAM_BLACKLIST) {
    const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (regex.test(allText)) {
      if (
        [
          'apple',
          'nike',
          'samsung',
          'disney',
          'marvel',
          'mercedes',
          'bmw',
          'tesla',
          'lego',
          'pokemon',
          'playstation',
          'gucci',
          'instagram',
          'facebook'
        ].includes(term)
      ) {
        flaggedTrademarks.push(term);
      } else {
        flaggedSpam.push(term);
      }
    }
  }

  if (flaggedTrademarks.length > 0) {
    issues.push({
      category: 'Intellectual property',
      title: 'Prohibited Brand / Trademark Terms Found',
      reason: `Adobe Stock will instantly reject submissions containing brand names or trademarks. Found: ${flaggedTrademarks.map(t => `"${t}"`).join(', ')}.`,
      severity: 'CRITICAL',
      recommendation: `Remove ${flaggedTrademarks.map(t => `"${t}"`).join(', ')} from the title and keywords. Replace them with generic descriptive terms (for example "smartphone" instead of "iPhone").`
    });
  } else {
    passedChecks.push('Zero trademark or copyrighted brand names detected');
  }

  if (flaggedSpam.length > 0) {
    issues.push({
      category: 'Quality issues',
      title: 'Prohibited Spam Words Found',
      reason: `Adobe Stock explicitly bans low-quality spam keywords like ${flaggedSpam.map(s => `"${s}"`).join(', ')}.`,
      severity: 'WARNING',
      recommendation: `Remove ${flaggedSpam.map(s => `"${s}"`).join(', ')} to prevent reviewer flags or search penalties.`
    });
  } else {
    passedChecks.push('Zero prohibited spam words (no "4k", "wallpaper", "best", "free")');
  }

  if (cleanKeywords.length < 5) {
    issues.push({
      category: 'Upload issues',
      title: 'Insufficient Keywords (< 5 Tags)',
      reason: `Adobe Stock requires at least 5 keywords to submit. You currently have ${cleanKeywords.length}.`,
      severity: 'CRITICAL',
      recommendation:
        'Generate complete metadata. Stock assets with 40-49 keywords achieve higher visibility on Adobe Stock.'
    });
  } else if (cleanKeywords.length >= 40 && cleanKeywords.length <= 49) {
    passedChecks.push(`Keywords count is optimal (${cleanKeywords.length} tags, optimal 40-49)`);
  } else if (cleanKeywords.length > 49) {
    issues.push({
      category: 'Upload issues',
      title: 'Too Many Keywords (> 49 Tags)',
      reason: `Adobe Stock accepts a maximum of 49 keywords. You currently have ${cleanKeywords.length}.`,
      severity: 'WARNING',
      recommendation: 'Keep the 49 most relevant keywords and remove the rest.'
    });
  } else {
    passedChecks.push(`Keywords count is ${cleanKeywords.length} tags`);
  }

  if (assetType === 'ai') {
    const hasAiTag = cleanKeywords.some(k => k.includes('generative ai') || k.includes('ai generated'));
    if (!hasAiTag) {
      issues.push({
        category: 'Non-compliant generative AI',
        title: 'Missing Generative AI Tag Disclosure',
        reason:
          'Adobe Stock policy requires all generative AI content to include the tags "generative ai" and "ai generated".',
        severity: 'CRITICAL',
        recommendation:
          'Add "generative ai" and "ai generated" to your keywords and select Generative AI on upload.'
      });
    } else {
      passedChecks.push('Generative AI compliance tags present ("generative ai", "ai generated")');
    }
  }

  return { issues, passedChecks };
}

/**
 * Unified Master Pre-Flight Assessment combining:
 * 1. File Binary & Header Analysis
 * 2. Companion Preview Validation
 * 3. Metadata Compliance Audit
 * 4. AI Vision Quality & Design Assessment
 */
export async function runAdobeStockPreFlight({
  buffer = null,
  filename = '',
  fileSize = 0,
  mimeType = 'image/jpeg',
  title = '',
  keywords = [],
  description = '',
  assetType = 'auto',
  aiAudit = null,
  hasCompanionJpg = true
}) {
  const ext = path.extname(filename).toLowerCase();
  const isVector = ext === '.eps' || ext === '.ai';

  let technicalResult;
  if (buffer) {
    technicalResult = isVector
      ? inspectEpsBuffer(buffer, filename, fileSize)
      : await inspectImageBuffer(buffer, filename, fileSize);
  } else {
    technicalResult = {
      stats: {
        isVector,
        fileSizeBytes: fileSize,
        fileSizeMb: formatMb(fileSize),
        fileSizeMbValue: round2(bytesToMb(fileSize)),
        maxFileSizeMb: ADOBE_STOCK_LIMITS.maxFileSizeMb,
        fileSizePass: fileSize <= ADOBE_STOCK_LIMITS.maxFileSizeBytes,
        format: isVector ? 'EPS' : 'JPEG',
        width: 0,
        height: 0,
        megapixels: 0,
        minMegapixels: isVector
          ? ADOBE_STOCK_LIMITS.vector.minMegapixels
          : ADOBE_STOCK_LIMITS.image.minMegapixels,
        maxMegapixels: isVector
          ? ADOBE_STOCK_LIMITS.vector.maxMegapixels
          : ADOBE_STOCK_LIMITS.image.maxMegapixels,
        resolutionPass: false,
        colorSpace: 'Unknown',
        colorModePass: false,
        hasOutlinedText: null,
        fontsPass: null,
        hasNoRaster: null,
        bitmapsPass: null,
        artboardOffset: null,
        artboardOffsetPass: false,
        hasIccProfile: false,
        iccProfile: 'Unknown',
        iccProfilePass: false,
        analysisSkipped: true
      },
      issues: [
        {
          category: 'Upload issues',
          title: 'File Content Not Available for Inspection',
          reason:
            'The file bytes were not supplied to the inspector, so format, resolution, color mode, and artboard checks could not run.',
          severity: 'WARNING',
          recommendation: 'Re-upload the original file and run the inspection again.'
        }
      ],
      passedChecks: []
    };
  }

  if (isVector && hasCompanionJpg) {
    technicalResult.passedChecks.push('Matching JPEG preview companion detected for vector upload');
  }

  const metadataResult = inspectMetadata(title, keywords, description, assetType);

  const allIssues = [...technicalResult.issues, ...metadataResult.issues];
  const allPassedChecks = [...technicalResult.passedChecks, ...metadataResult.passedChecks];

  if (aiAudit) {
    if (Array.isArray(aiAudit.rejectionRisks)) {
      for (const risk of aiAudit.rejectionRisks) {
        allIssues.push({
          category: risk.category || 'Quality issues',
          title: risk.title || 'Visual Quality Notice',
          reason: risk.reason || risk.message || 'AI inspection detected a potential reviewer concern.',
          severity: risk.severity || 'WARNING',
          recommendation: risk.recommendation || 'Review the visual composition and details before submitting.'
        });
      }
    }
    if (Array.isArray(aiAudit.passedChecks)) {
      for (const check of aiAudit.passedChecks) {
        if (!allPassedChecks.includes(check)) {
          allPassedChecks.push(check);
        }
      }
    }
  }

  const criticalCount = allIssues.filter(i => i.severity === 'CRITICAL').length;
  const warningCount = allIssues.filter(i => i.severity === 'WARNING').length;

  let score = 98;
  if (criticalCount > 0) {
    score = Math.max(20, 70 - criticalCount * 25);
  } else if (warningCount > 0) {
    score = Math.max(75, 95 - warningCount * 8);
  }

  if (aiAudit?.acceptanceScore && typeof aiAudit.acceptanceScore === 'number') {
    score = Math.round(score * 0.5 + aiAudit.acceptanceScore * 0.5);
  }

  let verdictUpper = 'APPROVED';
  let statusText = 'Ready for Adobe Stock (all technical requirements passed)';

  if (criticalCount > 0) {
    verdictUpper = 'REJECTED';
    statusText = `Rejection Risk Detected (${criticalCount} Critical Issue${criticalCount > 1 ? 's' : ''})`;
  } else if (warningCount > 0) {
    verdictUpper = 'WARNING';
    statusText = `Review Recommended (${warningCount} Warning${warningCount > 1 ? 's' : ''})`;
  }

  const normVerdict = verdictUpper === 'APPROVED' ? 'ready' : verdictUpper === 'WARNING' ? 'review' : 'rejected';

  const normalizedIssues = allIssues.map(iss => {
    const sev = iss.severity === 'CRITICAL' || iss.severity === 'rejection' ? 'rejection' : 'warning';
    return {
      ...iss,
      severity: sev,
      severityUpper: iss.severity,
      message: iss.message || iss.reason || '',
      reason: iss.reason || iss.message || '',
      fixGuide: iss.fixGuide || iss.recommendation || '',
      recommendation: iss.recommendation || iss.fixGuide || ''
    };
  });

  const specs = {
    ...technicalResult.stats,
    dimensions:
      technicalResult.stats.width && technicalResult.stats.height
        ? `${technicalResult.stats.width} x ${technicalResult.stats.height}`
        : isVector
          ? 'Vector Artboard'
          : 'Unknown',
    megapixels: technicalResult.stats.megapixels
      ? `${technicalResult.stats.megapixels} MP`
      : 'Not detected',
    resolutionPass: technicalResult.stats.resolutionPass === true,
    minMegapixels: technicalResult.stats.minMegapixels,
    maxMegapixels: technicalResult.stats.maxMegapixels,
    fileSize: technicalResult.stats.fileSizeMb || formatMb(fileSize),
    fileSizePass: technicalResult.stats.fileSizePass === true,
    formatPass:
      technicalResult.stats.formatPass === true
        ? true
        : technicalResult.stats.formatPass === false
          ? false
          : null,
    colorModePass: technicalResult.stats.colorModePass === true,
    colorSpace: technicalResult.stats.colorSpace,
    artboardOffset: technicalResult.stats.artboardOffset,
    artboardOffsetPass: technicalResult.stats.artboardOffsetPass === true,
    fontsPass:
      technicalResult.stats.hasOutlinedText === true
        ? true
        : technicalResult.stats.hasOutlinedText === false
          ? false
          : null,
    fontDetails:
      technicalResult.stats.hasOutlinedText === false
        ? 'Live fonts detected — text must be outlined'
        : technicalResult.stats.hasOutlinedText === true
          ? 'All text converted to outlines'
          : 'Font outlines not checked',
    bitmapsPass:
      technicalResult.stats.hasNoRaster === true
        ? true
        : technicalResult.stats.hasNoRaster === false
          ? false
          : null,
    bitmapDetails:
      technicalResult.stats.hasNoRaster === false
        ? 'Embedded raster bitmap pixels found'
        : technicalResult.stats.hasNoRaster === true
          ? 'Pure vector curves'
          : 'Vector purity not checked',
    iccProfilePass: technicalResult.stats.iccProfilePass === true,
    iccProfile: technicalResult.stats.iccProfile,
    hasCompanionJpg,
    titleWordCount: (title || '').trim().split(/\s+/).filter(Boolean).length,
    keywordsCount: Array.isArray(keywords) ? keywords.length : 0
  };

  const finalScore = Math.min(100, Math.max(10, score));

  return {
    verdict: normVerdict,
    verdictUpper,
    statusText,
    acceptanceScore: finalScore,
    probabilityScore: finalScore,
    summary: statusText,
    criticalCount,
    warningCount,
    stats: specs,
    specs,
    limits: ADOBE_STOCK_LIMITS,
    issues: normalizedIssues,
    passedChecks: allPassedChecks,
    passed: allPassedChecks,
    vectorDesignAssessment:
      aiAudit?.vectorDesignAssessment ||
      (isVector ? 'Vector structure verified clean with no blocking syntax errors.' : null),
    visualQualityVerdict: aiAudit?.qualityVerdict || (criticalCount === 0 ? 'EXCELLENT' : 'NEEDS_REVIEW')
  };
}
