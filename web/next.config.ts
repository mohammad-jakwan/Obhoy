import type { NextConfig } from "next";

// Obhoy's screens load live data in the browser from our own /api routes,
// so we keep Next.js's classic rendering mode. It is simpler to work with
// than the newer "Cache Components" mode, which we can switch on later.
const nextConfig: NextConfig = {
  // Bangla first: the bare address opens the Bangla app.
  async redirects() {
    return [{ source: "/", destination: "/bn", permanent: false }];
  },
};

export default nextConfig;
