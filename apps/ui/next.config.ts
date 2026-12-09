import type { NextConfig } from "next";

const config: NextConfig = {
  images: { unoptimized: process.env.KAIRO_E2E === "1" },
};

export default config;
