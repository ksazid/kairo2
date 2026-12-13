import { describe, expect, it, vi } from "vitest";
import {
  HttpReelJobQueue,
  LeaseLostError,
  parseOracleWorkerConfig,
  pollOnce,
  runReelWorkerLoop,
  type ClaimedReelJob,
  type ReelWorkerDeps,
} from "./reel-render-queue";
import {
  renderReel,
  scriptTimedSrt,
  type ReelRenderOutcome,
  type ReelRenderPorts,
  type ReelRenderRequest,
} from "./reel-render-pipeline";

const HASH = "c".repeat(64);
const job: ClaimedReelJob = {
  jobId: "job-1", leaseId: "lease-1", brandId: "b1", contentId: "c1",
  inputFingerprint: "fp-1", uploadUrl: "https://upload.example/job-1",
  request: { compositionFile: "index.html", script: "Hello world", captions: true, width: 1080, height: 1920, fps: 30 },
};
const outcome: ReelRenderOutcome & { outputUrl: string } = {
  outputFile: "output.mp4", outputHash: HASH, renderer: "hyperframes",
  voiceover: "kokoro", captions: "faster-whisper",
  toolVersions: { hyperframes: "0.9.70", fasterWhisper: "1.2.1", kokoro: "0.9.4", ffmpeg: "debian-bookworm" },
  outputUrl: "https://cdn.example/job-1.mp4",
};

function deps(overrides: Partial<ReelWorkerDeps> = {}): ReelWorkerDeps {
  return {
    queue: {
      claim: vi.fn(async () => job),
      heartbeat: vi.fn(async () => {}),
      complete: vi.fn(async () => {}),
      fail: vi.fn(async () => {}),
    },
    render: vi.fn(async () => outcome),
    sleep: vi.fn(async () => {}),
    log: vi.fn(),
    startHeartbeat: vi.fn(() => () => {}),
    ...overrides,
  };
}

describe("oracle worker config", () => {
  it("parses env with defaults and rejects insecure/invalid values", () => {
    const config = parseOracleWorkerConfig({
      KAIRO_QUEUE_URL: "https://api.example.com/", KAIRO_WORKER_TOKEN: "secret",
    });
    expect(config.queueUrl).toBe("https://api.example.com");
    expect(config.pollIntervalMs).toBe(15_000);
    expect(config.heartbeatMs).toBeLessThan(config.leaseMs);
    expect(() => parseOracleWorkerConfig({ KAIRO_WORKER_TOKEN: "x" })).toThrow(/KAIRO_QUEUE_URL/);
    expect(() => parseOracleWorkerConfig({
      KAIRO_QUEUE_URL: "http://api.example.com", KAIRO_WORKER_TOKEN: "x",
    })).toThrow(/https/);
    expect(() => parseOracleWorkerConfig({
      KAIRO_QUEUE_URL: "https://api.example.com", KAIRO_WORKER_TOKEN: "x", KAIRO_POLL_INTERVAL_MS: "5",
    })).toThrow(/KAIRO_POLL_INTERVAL_MS/);
  });
});

describe("queue polling contract", () => {
  it("claims, renders and completes to awaiting-approval (never publishes)", async () => {
    const d = deps();
    expect(await pollOnce(d)).toBe("rendered");
    expect(d.queue.complete).toHaveBeenCalledWith("job-1", "lease-1", outcome);
    expect(d.queue.fail).not.toHaveBeenCalled();
  });

  it("idle and unreachable queue are outcomes, not crashes", async () => {
    expect(await pollOnce(deps({
      queue: { claim: async () => null, heartbeat: async () => {}, complete: async () => {}, fail: async () => {} },
    }))).toBe("idle");
    expect(await pollOnce(deps({
      queue: {
        claim: async () => { throw new Error("ECONNREFUSED"); },
        heartbeat: async () => {}, complete: async () => {}, fail: async () => {},
      },
    }))).toBe("queue-unreachable");
  });

  it("records retryable render failures and discards lease-lost output", async () => {
    const d = deps({ render: vi.fn(async () => { throw new Error("ffmpeg exited 1"); }) });
    expect(await pollOnce(d)).toBe("failed");
    expect(d.queue.fail).toHaveBeenCalledWith("job-1", "lease-1", "ffmpeg exited 1", true);

    const lost = deps({
      queue: {
        claim: async () => job, heartbeat: async () => {},
        complete: async () => { throw new LeaseLostError("gone"); }, fail: vi.fn(async () => {}),
      },
    });
    expect(await pollOnce(lost)).toBe("lease-lost");
    expect(lost.queue.fail).not.toHaveBeenCalled();
  });

  it("backs off exponentially while unreachable, then stops cleanly", async () => {
    const sleeps: number[] = [];
    let claims = 0;
    const d = deps({
      queue: {
        claim: async () => { claims++; throw new Error("down"); },
        heartbeat: async () => {}, complete: async () => {}, fail: async () => {},
      },
      sleep: async (ms) => { sleeps.push(ms); },
    });
    await runReelWorkerLoop(
      { pollIntervalMs: 1_000, maxPollBackoffMs: 4_000 }, d, () => claims >= 4);
    expect(sleeps).toEqual([1_000, 2_000, 4_000, 4_000]);
  });

  it("HTTP client sends bearer token and maps 204/409", async () => {
    const config = parseOracleWorkerConfig({
      KAIRO_QUEUE_URL: "https://api.example.com", KAIRO_WORKER_TOKEN: "tok",
    });
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchFn = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith("/claim")) return new Response(null, { status: 204 });
      return new Response(null, { status: 409 });
    });
    const queue = new HttpReelJobQueue(config, fetchFn as unknown as typeof fetch);
    expect(await queue.claim()).toBeNull();
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    await expect(queue.heartbeat("job-1", "lease-1")).rejects.toThrow(LeaseLostError);
    await expect(queue.fail("job-1", "lease-1", "x", true)).resolves.toBeUndefined();
  });
});

describe("render pipeline fallbacks", () => {
  const request: ReelRenderRequest = {
    jobId: "job-1", workDir: "/tmp/job-1", compositionFile: "index.html",
    script: "Fresh naan, baked to order every single morning", captions: true,
    width: 1080, height: 1920, fps: 30,
  };
  const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0, 0, 0, 0]);

  function ports(failExecutables: string[]): ReelRenderPorts & { files: Map<string, string> } {
    const files = new Map<string, string>();
    return {
      files,
      commands: {
        run: async (command) => {
          expect(command.shell).toBe(false);
          const shouldFail = failExecutables.includes(command.executable) ||
            (command.executable === "python3" && failExecutables.includes(command.args[1]!));
          if (!shouldFail) {
            const flagIndex = Math.max(command.args.indexOf("-o"), command.args.indexOf("--out"));
            const out = flagIndex >= 0 ? command.args[flagIndex + 1]! : command.args.at(-1)!;
            files.set(`${command.cwd}/${out}`, "ok");
          }
          return { exitCode: shouldFail ? 1 : 0, stderr: shouldFail ? "boom" : "" };
        },
      },
      readFile: async () => mp4,
      writeFile: async (path, content) => { files.set(path, content); },
      fileExists: async (path) => files.has(path),
    };
  }

  it("happy path: hyperframes + kokoro + whisper, hash of output", async () => {
    const result = await renderReel(request, ports([]));
    expect(result.renderer).toBe("hyperframes");
    expect(result.voiceover).toBe("kokoro");
    expect(result.captions).toBe("faster-whisper");
    expect(result.outputHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("hyperframes failure falls back to ffmpeg stills", async () => {
    const result = await renderReel(request, ports(["hyperframes"]));
    expect(result.renderer).toBe("ffmpeg-fallback");
  });

  it("kokoro failure degrades to silent + script-timed captions", async () => {
    const p = ports(["kairo_oracle.kokoro_tts"]);
    const result = await renderReel(request, p);
    expect(result.voiceover).toBe("failed-silent");
    expect(result.captions).toBe("script-timed");
    expect(p.files.get("/tmp/job-1/captions.srt")).toContain("Fresh naan");
  });

  it("both renderers failing fails the job; SRT timing is sane", async () => {
    await expect(renderReel(request, ports(["hyperframes", "ffmpeg"]))).rejects.toThrow(/render failed/);
    expect(scriptTimedSrt("one two three four five six seven")).toContain("00:00:02,400 --> 00:00:04,800");
  });
});
