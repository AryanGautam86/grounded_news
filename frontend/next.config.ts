import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "https://grounded-news-api.vercel.app";

const nextConfig: NextConfig = {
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
  // The browser only ever talks to this site. /api/* is forwarded to the FastAPI
  // backend, so analytics and admin calls are same-origin (no CORS, no third-party
  // cookies). /api/events has its own route handler (adds the visitor's country).
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
};

export default nextConfig;
