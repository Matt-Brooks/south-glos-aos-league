import type { NextConfig } from "next";
import { gameRedirects } from "./src/lib/legacy-redirects";

const nextConfig: NextConfig = {
  // The in-process Postgres used by browser tests loads its own WASM files.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Fixed at build time, so each build starts with an empty data cache (src/lib/public-data.ts).
  env: { DATA_CACHE_VERSION: process.env.VERCEL_DEPLOYMENT_ID ?? String(Date.now()) },
  redirects: async () => gameRedirects(),
};

export default nextConfig;
