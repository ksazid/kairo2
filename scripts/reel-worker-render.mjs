#!/usr/bin/env node
// GitHub Actions Reel pilot renderer: FFmpeg only, no secrets, no publish.
// Output: reel-output/reel.mp4 (1080x1920) + manifest.json with SHA-256
// the owner approves before any publishing path is used.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const clean = (v, fallback, max = 120) =>
  String(v ?? "").replace(/[\r\n\t]/g, " ").trim().slice(0, max) || fallback;
const jobId = clean(process.env.JOB_ID, "pilot-1", 64).replace(/[^A-Za-z0-9-]/g, "-");
const brand = clean(process.env.BRAND, "Kairo");
const headline = clean(process.env.HEADLINE, "Hero dish");
const caption = clean(process.env.CAPTION, "");
const duration = Math.min(30, Math.max(5, Number(process.env.DURATION) || 6));
const esc = (s) => s.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/%/g, "\\%");

mkdirSync("reel-output", { recursive: true });
const filters = [
  `drawtext=text='${esc(brand)}':fontsize=54:fontcolor=0x202020:x=(w-text_w)/2:y=240`,
  `drawtext=text='${esc(headline)}':fontsize=96:fontcolor=0x202020:x=(w-text_w)/2:y=(h-text_h)/2`,
  ...(caption ? [`drawtext=text='${esc(caption)}':fontsize=48:fontcolor=0x646464:x=(w-text_w)/2:y=h-360`] : []),
].join(",");

execFileSync("ffmpeg", [
  "-y", "-f", "lavfi", "-i", `color=c=0xf9f7f3:s=1080x1920:r=30:d=${duration}`,
  "-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo`,
  "-vf", filters, "-t", String(duration),
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
  "reel-output/reel.mp4",
], { stdio: "inherit" });

const bytes = readFileSync("reel-output/reel.mp4");
const manifest = {
  jobId, brand, headline, caption, durationSeconds: duration,
  renderer: "github-actions-ffmpeg-pilot",
  outputFile: "reel.mp4", outputBytes: bytes.length,
  outputHash: createHash("sha256").update(bytes).digest("hex"),
  status: "awaiting-approval", published: false,
};
writeFileSync("reel-output/manifest.json", JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest));
