import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The e2e server builds into its own folder so it can run beside a `factory preview` of this worktree.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Nobody else's page may frame the host's controls. No Referrer-Policy here: YouTube's player needs a referrer.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
  // Previews are opened from phones over the tailnet.
  allowedDevOrigins: ["**.ts.net"],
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
