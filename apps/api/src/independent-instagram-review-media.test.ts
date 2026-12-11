import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { matchesIndependentlyReviewedMedia as matches } from "./independent-instagram-review-media";

const original = Buffer.from("sample bytes");
const expected = { sizeBytes: original.length, sha256: createHash("sha256").update(original).digest("hex") };
const complete = (...chunks: Uint8Array[]) => new ReadableStream<Uint8Array>({
  start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); },
});
const deadline = () => AbortSignal.timeout(1000);

describe("independently reviewed media byte check", () => {
  it("accepts exact bytes regardless of stream chunk boundaries", async () => {
    await expect(matches(complete(original.subarray(0, 3), original.subarray(3)), expected, deadline())).resolves.toBe(true);
  });
  it("rejects replacement bytes with the same length", async () => {
    const replacement = Buffer.from("Sample bytes");
    expect(replacement.length).toBe(original.length);
    await expect(matches(complete(replacement), expected, deadline())).resolves.toBe(false);
  });
  it("rejects both truncated and oversized streams", async () => {
    await expect(matches(complete(original.subarray(1)), expected, deadline())).resolves.toBe(false);
    await expect(matches(complete(original, Buffer.from("x")), expected, deadline())).resolves.toBe(false);
  });
  it("cancels a stream that exceeds the pilot bound or lacks a trusted digest", async () => {
    for (const input of [{ ...expected, sizeBytes: 9 * 1024 * 1024 }, { ...expected, sha256: "" }]) {
      const cancel = vi.fn();
      await expect(matches(new ReadableStream({ cancel }), input, deadline())).resolves.toBe(false);
      expect(cancel).toHaveBeenCalledOnce();
    }
  });
  it("fails closed on a storage error or abort", async () => {
    await expect(matches(new ReadableStream({ start(c) { c.error(new Error("storage failed")); } }), expected, deadline())).resolves.toBe(false);
    const cancel = vi.fn();
    const controller = new AbortController();
    const result = matches(new ReadableStream({ cancel }), expected, controller.signal);
    controller.abort();
    await expect(result).resolves.toBe(false);
    expect(cancel).toHaveBeenCalledOnce();
  });
});
