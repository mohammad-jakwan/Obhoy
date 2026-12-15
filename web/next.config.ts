import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    // Obhoy Help in English is the front door; Bangla is at /bn.
    return [
      { source: '/', destination: '/en', permanent: false },
      // Addresses typed without a language open in English.
      { source: '/:page(triage|radar|privacy)', destination: '/en/:page', permanent: false },
      { source: '/status/:id', destination: '/en/status/:id', permanent: false },
      { source: '/desk', destination: '/en/triage', permanent: true },
      { source: '/planner', destination: '/en/radar', permanent: true },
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
