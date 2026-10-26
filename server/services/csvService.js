/**
 * Formats CSV strings adhering to RFC 4180
 */
function escapeCsv(val) {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

/**
 * Generates Adobe Stock upload CSV
 * Schema: Filename,Title,Keywords,Category,Releases
 */
export function generateAdobeStockCsv(items) {
  const headers = ['Filename', 'Title', 'Keywords', 'Category', 'Releases'];
  const rows = items.map(item => [
    escapeCsv(item.filename),
    escapeCsv(item.title),
    escapeCsv(Array.isArray(item.keywords) ? item.keywords.join(', ') : item.keywords),
    escapeCsv(item.adobeCategory || 'Graphic Resources'),
    escapeCsv('')
  ].join(','));

  return [headers.join(','), ...rows].join('\r\n');
}

/**
 * Generates Shutterstock upload CSV
 * Schema: Filename,Description,Keywords,Categories,Illustration
 */
export function generateShutterstockCsv(items) {
  const headers = ['Filename', 'Description', 'Keywords', 'Categories', 'Illustration'];
  const rows = items.map(item => {
    const isIllustration = item.assetType === 'vector' || item.assetType === 'ai' ? 'yes' : 'no';
    return [
      escapeCsv(item.filename),
      escapeCsv(item.description || item.title),
      escapeCsv(Array.isArray(item.keywords) ? item.keywords.join(', ') : item.keywords),
      escapeCsv(item.shutterstockCategory || 'Vectors/Illustrations'),
      escapeCsv(isIllustration)
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\r\n');
}

/**
 * Generates Vecteezy upload CSV
 * Schema: Filename,Title,Description,Keywords,License
 */
export function generateVecteezyCsv(items) {
  const headers = ['Filename', 'Title', 'Description', 'Keywords', 'License'];
  const rows = items.map(item => [
    escapeCsv(item.filename),
    escapeCsv(item.title),
    escapeCsv(item.description || item.title),
    escapeCsv(Array.isArray(item.keywords) ? item.keywords.join(', ') : item.keywords),
    escapeCsv('Standard')
  ].join(','));

  return [headers.join(','), ...rows].join('\r\n');
}

/**
 * Generates Freepik / Magnific upload CSV
 * Schema: Filename,Title,Keywords,Prompt
 */
export function generateFreepikCsv(items) {
  const headers = ['Filename', 'Title', 'Keywords', 'Prompt'];
  const rows = items.map(item => [
    escapeCsv(item.filename),
    escapeCsv(item.title),
    escapeCsv(Array.isArray(item.keywords) ? item.keywords.join(', ') : item.keywords),
    escapeCsv(item.prompt || item.description || '')
  ].join(','));

  return [headers.join(','), ...rows].join('\r\n');
}

