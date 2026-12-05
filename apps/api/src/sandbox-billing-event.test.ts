import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySandboxBillingEvent } from "./sandbox-billing-event";

const secret = "local-test-signature";
const now = new Date("2026-12-05T00:00:00Z");
const base = { id: "evt_001", type: "invoice.paid", livemode: false, data: { object: { id: "in_001" } } };
const stamp = now.getTime() / 1000;
const sign = (raw: Buffer, time = stamp) => "t=" + time + ",v1=" + createHmac("sha256", secret).update(time + ".").update(raw).digest("hex");
describe("sandbox billing event signatures", () => {
  it("verifies the exact bytes and returns only supported test events", () => {
    const raw = Buffer.from(JSON.stringify(base));
    expect(verifySandboxBillingEvent(raw, sign(raw), secret, now)).toEqual({id:"evt_001",type:"invoice.paid",object:{id:"in_001"}});
    const unsupported = Buffer.from(JSON.stringify({...base,type:"customer.created"}));
    expect(verifySandboxBillingEvent(unsupported,sign(unsupported),secret,now)).toBeNull();
  });
  it("rejects stale signatures, changed bodies and non-sandbox payloads", () => {
    const raw = Buffer.from(JSON.stringify(base));
    expect(() => verifySandboxBillingEvent(raw, sign(raw, stamp - 301), secret, now)).toThrow(/expired/);
    expect(() => verifySandboxBillingEvent(Buffer.concat([raw,Buffer.from(" ")]), sign(raw), secret, now)).toThrow(/signature/);
    const live = Buffer.from(JSON.stringify({...base,livemode:true}));
    expect(() => verifySandboxBillingEvent(live,sign(live),secret,now)).toThrow(/non-sandbox/);
  });
});
