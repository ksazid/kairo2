/**
 * Oracle Reel render pipeline: HyperFrames -> FFmpeg -> captions/voice.
 *
 * Every external tool runs through an injected command port with an argv
 * array and `shell: false` — job payloads (scripts, hooks) are written to
 * files, never interpolated into a shell string. Versions are pinned in
 * Dockerfile.oracle and mirrored here so a job record can name exactly
 * what rendered it.
 *
 * Fallback ladder (free-first, never a paid API):
 * 1. HyperFrames HTML composition render (headless Chromium + FFmpeg).
 * 2. If HyperFrames fails: FFmpeg stills/slideshow encode of the same
 *    frames (existing FfmpegReelEncoder shape) — a plainer Reel beats none.
 * 3. Voiceover: Kokoro local TTS when a script is present; on failure the
 *    Reel ships silent with burned captions rather than failing the job.
 * 4. Captions: faster-whisper transcription of the voiceover/footage
 *    audio; on failure, script-timed captions from the known script.
 * Audio licence rules from reel-plan.ts still apply: only original /
 * licensed-stock / cleared audio is ever baked in — no chart songs.
 */
import { createHash } from "node:crypto";

export const ORACLE_TOOL_VERSIONS = {
  hyperframes: "0.9.70",
  fasterWhisper: "1.2.1",
  kokoro: "0.9.4",
  // FFmpeg comes from Debian bookworm in Dockerfile.oracle; record the
  // distro package rather than pretending an exact upstream pin.
  ffmpeg: "debian-bookworm",
} as const;

export interface RenderCommand {
  executable: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
  shell: false;
}

export interface RenderCommandResult {
  exitCode: number;
  stderr: string;
}

export interface RenderCommandPort {
  run(command: RenderCommand): Promise<RenderCommandResult>;
}

export interface ReelRenderRequest {
  jobId: string;
  /** Working directory prepared by the caller (composition + assets). */
  workDir: string;
  /** HyperFrames composition file inside workDir. */
  compositionFile: string;
  /** Voiceover script; omit for silent / footage-audio Reels. */
  script?: string;
  voice?: string;
  captions: boolean;
  width: 1080;
  height: 1920;
  fps: 25 | 30;
}

export interface ReelRenderOutcome {
  outputFile: string;
  /** SHA-256 hex of the MP4 — the hash the owner approves. */
  outputHash: string;
  renderer: "hyperframes" | "ffmpeg-fallback";
  voiceover: "kokoro" | "none" | "failed-silent";
  captions: "faster-whisper" | "script-timed" | "none";
  toolVersions: typeof ORACLE_TOOL_VERSIONS;
}

export interface ReelRenderPorts {
  commands: RenderCommandPort;
  /** Read a file the pipeline produced (for hashing). */
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, content: string): Promise<void>;
  fileExists(path: string): Promise<boolean>;
}

const RENDER_TIMEOUT_MS = 10 * 60_000;
const TOOL_TIMEOUT_MS = 5 * 60_000;

export function hyperframesRenderCommand(request: ReelRenderRequest): RenderCommand {
  assertSafeRelativeFile(request.compositionFile, "compositionFile");
  return {
    executable: "hyperframes",
    args: ["render", "-c", request.compositionFile, "-o", "render.mp4",
      "--width", String(request.width), "--height", String(request.height),
      "--fps", String(request.fps)],
    cwd: request.workDir,
    timeoutMs: RENDER_TIMEOUT_MS,
    shell: false,
  };
}

export function ffmpegFallbackCommand(request: ReelRenderRequest): RenderCommand {
  // Slideshow of frame-*.png stills the caller prepared beside the
  // composition; same codec settings as FfmpegReelEncoder for consistency.
  return {
    executable: "ffmpeg",
    args: ["-hide_banner", "-loglevel", "error", "-nostdin", "-y",
      "-protocol_whitelist", "file,pipe", "-framerate", String(request.fps),
      "-pattern_type", "glob", "-i", "frame-*.png",
      "-vf", `scale=${request.width}:${request.height}:force_original_aspect_ratio=decrease,` +
        `pad=${request.width}:${request.height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
      "-threads", "2", "-movflags", "+faststart", "-map_metadata", "-1",
      "render.mp4"],
    cwd: request.workDir,
    timeoutMs: RENDER_TIMEOUT_MS,
    shell: false,
  };
}

export function kokoroVoiceoverCommand(request: ReelRenderRequest): RenderCommand {
  // Script text is read from script.txt by the helper — never argv/shell.
  return {
    executable: "python3",
    args: ["-m", "kairo_oracle.kokoro_tts", "--script", "script.txt",
      "--voice", safeVoice(request.voice), "--out", "voiceover.wav"],
    cwd: request.workDir,
    timeoutMs: TOOL_TIMEOUT_MS,
    shell: false,
  };
}

export function fasterWhisperCaptionCommand(request: ReelRenderRequest, audioFile: string): RenderCommand {
  assertSafeRelativeFile(audioFile, "audioFile");
  return {
    executable: "python3",
    args: ["-m", "kairo_oracle.whisper_captions", "--audio", audioFile,
      "--model", "small", "--out", "captions.srt"],
    cwd: request.workDir,
    timeoutMs: TOOL_TIMEOUT_MS,
    shell: false,
  };
}

export function muxAudioCaptionsCommand(request: ReelRenderRequest, withAudio: boolean, withCaptions: boolean): RenderCommand {
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-protocol_whitelist", "file,pipe", "-i", "render.mp4"];
  if (withAudio) args.push("-i", "voiceover.wav");
  if (withCaptions) args.push("-i", "captions.srt");
  args.push("-map", "0:v");
  if (withAudio) args.push("-map", "1:a", "-c:a", "aac", "-b:a", "128k", "-shortest");
  if (withCaptions) args.push("-map", `${withAudio ? 2 : 1}:s`, "-c:s", "mov_text");
  args.push("-c:v", "copy", "-movflags", "+faststart", "-map_metadata", "-1", "output.mp4");
  return { executable: "ffmpeg", args, cwd: request.workDir, timeoutMs: TOOL_TIMEOUT_MS, shell: false };
}

export async function renderReel(request: ReelRenderRequest, ports: ReelRenderPorts): Promise<ReelRenderOutcome> {
  if (request.width !== 1080 || request.height !== 1920) {
    throw new Error("Reel render must be 1080x1920 (9:16)");
  }
  // 1) Primary render, FFmpeg stills fallback.
  let renderer: ReelRenderOutcome["renderer"] = "hyperframes";
  const primary = await ports.commands.run(hyperframesRenderCommand(request));
  if (primary.exitCode !== 0 || !(await ports.fileExists(`${request.workDir}/render.mp4`))) {
    renderer = "ffmpeg-fallback";
    const fallback = await ports.commands.run(ffmpegFallbackCommand(request));
    if (fallback.exitCode !== 0) {
      throw new Error(`Reel render failed (hyperframes: ${bounded(primary.stderr)}; ffmpeg fallback: ${bounded(fallback.stderr)})`);
    }
  }

  // 2) Optional Kokoro voiceover; failure degrades to silent, not dead.
  let voiceover: ReelRenderOutcome["voiceover"] = "none";
  if (request.script?.trim()) {
    await ports.writeFile(`${request.workDir}/script.txt`, request.script.trim().slice(0, 4_000));
    const tts = await ports.commands.run(kokoroVoiceoverCommand(request));
    voiceover = tts.exitCode === 0 && (await ports.fileExists(`${request.workDir}/voiceover.wav`))
      ? "kokoro" : "failed-silent";
  }

  // 3) Captions via faster-whisper, script-timed fallback.
  let captions: ReelRenderOutcome["captions"] = "none";
  if (request.captions && voiceover === "kokoro") {
    const whisper = await ports.commands.run(fasterWhisperCaptionCommand(request, "voiceover.wav"));
    if (whisper.exitCode === 0 && (await ports.fileExists(`${request.workDir}/captions.srt`))) {
      captions = "faster-whisper";
    }
  }
  if (request.captions && captions === "none" && request.script?.trim()) {
    await ports.writeFile(`${request.workDir}/captions.srt`, scriptTimedSrt(request.script));
    captions = "script-timed";
  }

  // 4) Mux when there is anything to add; otherwise render.mp4 is final.
  let outputFile = "render.mp4";
  if (voiceover === "kokoro" || captions !== "none") {
    const mux = await ports.commands.run(
      muxAudioCaptionsCommand(request, voiceover === "kokoro", captions !== "none"));
    if (mux.exitCode !== 0) throw new Error(`Reel mux failed: ${bounded(mux.stderr)}`);
    outputFile = "output.mp4";
  }

  const bytes = await ports.readFile(`${request.workDir}/${outputFile}`);
  if (bytes.byteLength < 12 || bytes[4] !== 0x66 || bytes[5] !== 0x74 || bytes[6] !== 0x79 || bytes[7] !== 0x70) {
    throw new Error("Rendered output is missing MP4 ftyp signature");
  }
  return {
    outputFile,
    outputHash: createHash("sha256").update(bytes).digest("hex"),
    renderer,
    voiceover,
    captions,
    toolVersions: ORACLE_TOOL_VERSIONS,
  };
}

/** Evenly-timed SRT from the known script when transcription is unavailable. */
export function scriptTimedSrt(script: string, wordsPerCue = 6, secondsPerCue = 2.4): string {
  const words = script.trim().split(/\s+/).filter(Boolean);
  const cues: string[] = [];
  for (let i = 0, cue = 1; i < words.length; i += wordsPerCue, cue++) {
    const start = (cue - 1) * secondsPerCue;
    cues.push(`${cue}\n${srtTime(start)} --> ${srtTime(start + secondsPerCue)}\n${words.slice(i, i + wordsPerCue).join(" ")}\n`);
  }
  return cues.join("\n");
}

function srtTime(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

function safeVoice(voice: string | undefined): string {
  const value = voice?.trim() || "af_heart";
  if (!/^[a-z]{2}_[a-z]+$/.test(value)) throw new Error("Kokoro voice id is invalid");
  return value;
}

function assertSafeRelativeFile(value: string, name: string): void {
  if (!/^[A-Za-z0-9._-]+$/.test(value) || value === "." || value === "..") {
    throw new Error(`${name} must be a plain filename inside the work directory`);
  }
}

function bounded(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 300) || "no stderr";
}
