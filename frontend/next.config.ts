import type { NextConfig } from "next";

const api = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000/api").replace(/\/$/, "");

const config: NextConfig = {
  turbopack: { root: __dirname },
  // Checking a full Excel file can take longer than the usual 30 seconds on a slow computer.
  experimental: { proxyTimeout: 120_000 },
  // The browser only talks to this site, so the session cookie stays same-origin.
  rewrites: async () => [{ source: "/api/:path*", destination: `${api}/:path*` }],
};

export default config;
