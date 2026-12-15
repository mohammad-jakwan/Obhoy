import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    // Obhoy Help in Bangla is the front door.
    return [
      { source: '/', destination: '/bn', permanent: false },
      // Old staff addresses, kept working because they were already shared.
      { source: '/:lang(bn|en)/desk', destination: '/:lang/triage', permanent: true },
      { source: '/:lang(bn|en)/planner', destination: '/:lang/radar', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'geolocation=(self), microphone=(self), camera=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
