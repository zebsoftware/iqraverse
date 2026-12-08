const backendOrigin = process.env.IQRAVERSE_API_ORIGIN || 'http://127.0.0.1:3001';

const allowedOrigins = [
  'http://127.0.0.1:3001',
  'https://iqraverse-production-c4667bc0.up.railway.app',
];

if (!allowedOrigins.includes(backendOrigin)) {
  throw new Error('Invalid IqraVerse backend origin');
}

const nextConfig = {
  reactStrictMode: true,

  // Disable this site's own Screen Capture API where supported. This does not
  // prevent OS screenshots or another app from capturing the browser window.
  // Apply to all document routes so client-side navigation cannot bypass it.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [{ key: 'Permissions-Policy', value: 'display-capture=()' }],
      },
    ];
  },

  async rewrites() {
    // Preserve the existing local demo rewrite; production uses the protected route handler.
    return backendOrigin === 'http://127.0.0.1:3001'
      ? {
          beforeFiles: [
            { source: '/api/v1/:path*', destination: `${backendOrigin}/api/v1/:path*` },
          ],
        }
      : { beforeFiles: [] };
  },
};

export default nextConfig;
