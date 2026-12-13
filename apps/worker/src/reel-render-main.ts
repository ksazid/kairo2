/**
 * Oracle Reel worker entrypoint (Dockerfile.oracle CMD).
 *
 * Wires the queue polling contract to the render pipeline: claim a job,
 * heartbeat while rendering, upload the MP4 to the API-issued signed URL,
 * complete with the SHA-256 the owner will approve. Never publishes.
 * SIGTERM/SIGINT drain the current job, then exit.
 */
import { spawn } from "node:child_process";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderReel, type RenderCommand, type RenderCommandPort } from "./reel-render-pipeline";
import {
  HttpReelJobQueue,
  parseOracleWorkerConfig,
  runReelWorkerLoop,
  type ClaimedReelJob,
} from "./reel-render-queue";

const commandPort: RenderCommandPort = {
  run(command: RenderCommand) {
    return new Promise((resolve, reject) => {
      const child = spawn(command.executable, command.args, {
        cwd: command.cwd, shell: false, stdio: ["ignore", "ignore", "pipe"],
        env: {
          ...process.env,
          // No telemetry / update checks / auto-installs from the renderer.
          DO_NOT_TRACK: "1",
          HYPERFRAMES_NO_TELEMETRY: "1",
          HYPERFRAMES_NO_UPDATE_CHECK: "1",
          HYPERFRAMES_NO_AUTO_INSTALL: "1",
          HYPERFRAMES_SKIP_SKILLS: "1",
        },
      });
      let stderr = "";
      child.stderr.on("data", (chunk: Buffer) => {
        if (stderr.length < 65_536) stderr += chunk.toString("utf8").slice(0, 65_536 - stderr.length);
      });
      const timer = setTimeout(() => child.kill("SIGKILL"), command.timeoutMs);
      child.once("error", (error) => { clearTimeout(timer); reject(error); });
      child.once("close", (code) => { clearTimeout(timer); resolve({ exitCode: code ?? -1, stderr }); });
    });
  },
};

export async function main(env: Record<string, string | undefined> = process.env): Promise<void> {
  const config = parseOracleWorkerConfig(env);
  const queue = new HttpReelJobQueue(config);
  let stopping = false;
  const stop = () => { stopping = true; };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  console.log(`kairo oracle reel worker ${config.workerId} polling ${config.queueUrl}`);

  await runReelWorkerLoop(config, {
    queue,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log: (message) => console.log(message),
    startHeartbeat: (job: ClaimedReelJob) => {
      const timer = setInterval(() => {
        queue.heartbeat(job.jobId, job.leaseId).catch((error: unknown) =>
          console.log(`heartbeat failed for ${job.jobId}: ${error instanceof Error ? error.message : String(error)}`));
      }, config.heartbeatMs);
      timer.unref();
      return () => clearInterval(timer);
    },
    render: async (job) => {
      const workDir = join(tmpdir(), `kairo-reel-${job.jobId.replace(/[^A-Za-z0-9-]/g, "")}`);
      await mkdir(workDir, { recursive: true });
      try {
        // Composition/assets are fetched from the signed job payload by the
        // API integration; the pipeline expects them inside workDir.
        const outcome = await renderReel({ ...job.request, jobId: job.jobId, workDir }, {
          commands: commandPort,
          readFile: async (path) => new Uint8Array(await readFile(path)),
          writeFile: (path, content) => writeFile(path, content, "utf8"),
          fileExists: async (path) => access(path).then(() => true, () => false),
        });
        const bytes = await readFile(join(workDir, outcome.outputFile));
        const upload = await fetch(job.uploadUrl, {
          method: "PUT",
          headers: { "content-type": "video/mp4", "x-kairo-output-hash": outcome.outputHash },
          body: new Uint8Array(bytes),
          signal: AbortSignal.timeout(5 * 60_000),
        });
        if (!upload.ok) throw new Error(`MP4 upload failed with HTTP ${upload.status}`);
        const outputUrl = upload.headers.get("location") ?? job.uploadUrl.split("?")[0]!;
        return { ...outcome, outputUrl };
      } finally {
        await rm(workDir, { recursive: true, force: true });
      }
    },
  }, () => stopping);
  console.log("kairo oracle reel worker stopped");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(`kairo oracle reel worker fatal: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
