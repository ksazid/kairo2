import type { NextConfig } from "next";

// QA only: use bundled fixture assets without the dev optimizer.
export default { images: { unoptimized: process.env.KAIRO_E2E === "1" } } satisfies NextConfig;
