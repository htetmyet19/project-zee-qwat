import path from "node:path";

import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// One .env for the whole repo: load the repo-root file, not frontend/.env.
// forceReload is required: Next has already loaded (and cached) the env for
// frontend/ by the time this file runs, so a plain call would be a no-op.
const isDev = process.env.NODE_ENV !== "production";
loadEnvConfig(path.resolve(process.cwd(), ".."), isDev, console, true);

const BACKEND_URL = process.env.BACKEND_URL;
if (!BACKEND_URL) {
  throw new Error("BACKEND_URL is not set. Copy .env.example to .env in the repo root.");
}

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  // Cache Components (on in the create-next-app template) is off: every page
  // reads the NEXT_LOCALE cookie in the root layout to set <html lang>, so all
  // routes are per-request anyway, and Cache Components rejects that pattern.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Django URLs end in "/". Without this, Next would 308-redirect
  // "/api/auth/login/" to "/api/auth/login" before the rewrite runs.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: "/api/:path*/", destination: `${BACKEND_URL}/api/:path*/` },
      { source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` },
    ];
  },
};

export default withNextIntl(nextConfig);
