import type { NextConfig } from "next";

// Disable ESLint checks during `next build` to prevent plugin-resolution
// errors in the current CI / local environment. Linting can still be run
// separately in CI or via `npm run lint`.
const nextConfig: NextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
