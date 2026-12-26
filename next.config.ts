import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite loads a WASM file from its own package directory, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  poweredByHeader: false,
};

export default config;
