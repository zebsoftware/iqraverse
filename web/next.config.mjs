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
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendOrigin}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;