import type { NextConfig } from "next";

const config: NextConfig = {
  // Browser fixtures use bundled images. Serve them directly so navigation
  // does not depend on the dev server's image optimizer.
  images: { unoptimized: process.env.KAIRO_E2E === "1" },
};

export default config;
