import type { NextConfig } from 'next';

// Static export: plain files, no server, so diagrams never leave the browser (ADR-0008).
const config: NextConfig = {
  output: 'export',
  reactStrictMode: true,
  images: { unoptimized: true },
  // Load only the icons in use, not the whole set.
  experimental: { optimizePackageImports: ['@phosphor-icons/react'] },
};

export default config;
