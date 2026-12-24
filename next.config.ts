import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // A native module: it is loaded as it is, not bundled.
  serverExternalPackages: ["node-pty"],
  // No page may show the app in a frame, where a click meant for that page would press a button here.
  headers: async () => [{ source: "/:path*", headers: [{ key: "X-Frame-Options", value: "DENY" }] }],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // The agent reads and writes outside the project at run time: worktrees, clones and Claude Code's
    // transcripts. Tracing cannot follow those paths, and the app runs from its checkout, so no trace is shipped.
    ignoreIssue: [{ path: "**/lib/agent.ts", title: "Dynamic filesystem access causes tracing of the whole project" }],
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
