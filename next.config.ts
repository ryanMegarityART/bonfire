import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The e2e server builds into its own folder so it can run beside a `factory preview` of this worktree.
  distDir: process.env.NEXT_DIST_DIR || ".next",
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
