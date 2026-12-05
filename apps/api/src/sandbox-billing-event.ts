import { createHmac, timingSafeEqual } from "node:crypto";

const events = [
  "checkout.session.completed",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;
type BillingEventType = typeof events[number];
export type SandboxBillingEvent = {
  id: string;
  type: BillingEventType;
  object: Record<string, unknown>;
};

export class BillingEventError extends Error {}

export function verifySandboxBillingEvent(
  raw: Buffer,
  signature: string | undefined,
  secret: string,
  now = new Date(),
): SandboxBillingEvent | null {
  if (raw.length < 1 || raw.length > 256_000 || !signature || signature.length > 1024) {
    throw new BillingEventError("Missing or invalid event signature.");
  }
  const stamps: string[] = [];
  const signatures: string[] = [];
  for (const part of signature.split(",")) {
    const [key, value] = part.trim().split("=", 2);
    if (key === "t" && value) stamps.push(value);
    if (key === "v1" && value && /^[a-f0-9]{64}$/i.test(value)) signatures.push(value);
  }
  const stamp = stamps[0];
  if (!stamp || stamps.length !== 1 || !/^\d{1,12}$/.test(stamp) || Math.abs(now.getTime() / 1000 - Number(stamp)) > 300) {
    throw new BillingEventError("Missing or expired event signature.");
  }
  const expected = createHmac("sha256", secret).update(stamp + ".").update(raw).digest();
  if (!signatures.some(value => timingSafeEqual(expected, Buffer.from(value, "hex")))) {
    throw new BillingEventError("Invalid event signature.");
  }
  let event: Record<string, unknown> | null;
  try { event = asObject(JSON.parse(raw.toString("utf8"))); }
  catch { throw new BillingEventError("Invalid billing event."); }
  if (!event || event.livemode !== false || !providerId(event.id, "evt") || typeof event.type !== "string") {
    throw new BillingEventError("Invalid or non-sandbox billing event.");
  }
  if (!(events as readonly string[]).includes(event.type)) return null;
  const object = asObject(asObject(event.data)?.object);
  if (!object) throw new BillingEventError("Invalid billing event.");
  return { id: event.id as string, type: event.type as BillingEventType, object };
}

export function asObject(input: unknown): Record<string, unknown> | null {
  return input !== null && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : null;
}

export function providerId(input: unknown, prefix: "evt" | "sub" | "cs_test" | "cus" | "price" | "in"): string | null {
  return typeof input === "string" && input.length <= 160 && input.startsWith(prefix + "_") &&
    /^[A-Za-z0-9_]+$/.test(input) && input.length > prefix.length + 1 ? input : null;
}
