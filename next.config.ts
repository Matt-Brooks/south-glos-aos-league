import type { NextConfig } from "next";
import { gameRedirects } from "./src/lib/legacy-redirects";

const nextConfig: NextConfig = {
  // The in-process Postgres used by browser tests loads its own WASM files.
  serverExternalPackages: ["@electric-sql/pglite"],
  redirects: async () => gameRedirects(),
};

export default nextConfig;
