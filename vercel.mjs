const renderApiUrl = process.env.RENDER_API_URL;

if (!renderApiUrl) {
  throw new Error('RENDER_API_URL must be set to the Render service origin.');
}

const renderOrigin = new URL(renderApiUrl);
if (renderOrigin.protocol !== 'https:' || renderOrigin.pathname !== '/' || renderOrigin.search || renderOrigin.hash) {
  throw new Error('RENDER_API_URL must be an HTTPS origin without a path, query, or fragment.');
}

export const config = {
  installCommand: 'npm ci && npm --prefix server ci && npm --prefix client ci',
  buildCommand: 'npm run build',
  outputDirectory: 'client/dist',
  rewrites: [
    {
      source: '/api/:path*',
      destination: `${renderOrigin.origin}/api/:path*`
    }
  ]
};
