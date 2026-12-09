import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // A native module: it is loaded as it is, not bundled.
  serverExternalPackages: ["node-pty"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
