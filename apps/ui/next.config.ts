import type { NextConfig } from "next";

// QA only: use bundled fixture images without the dev optimizer.
export default { images: { unoptimized: process.env.KAIRO_E2E === "1" } } satisfies NextConfig;
