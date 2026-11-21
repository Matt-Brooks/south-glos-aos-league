import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The in-process Postgres used by browser tests loads its own WASM files.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
