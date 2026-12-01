const backendOrigin =
  process.env.IQRAVERSE_API_ORIGIN ||
  'http://127.0.0.1:3001';

const allowedOrigins = [
  'http://127.0.0.1:3001',
  'https://iqraverse-production-c4667bc0.up.railway.app',
];

if (!allowedOrigins.includes(backendOrigin)) {
  throw new Error('Invalid IqraVerse backend origin');
}

const nextConfig = {
  reactStrictMode: true,

  async rewrites() {
    // Preserve the existing local demo rewrite; production uses the protected route handler.
    return backendOrigin === 'http://127.0.0.1:3001'
      ? { beforeFiles: [{ source: '/api/v1/:path*', destination: `${backendOrigin}/api/v1/:path*` }] }
      : { beforeFiles: [] };
  },
};

export default nextConfig;