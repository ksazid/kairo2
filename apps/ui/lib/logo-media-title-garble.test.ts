import { describe, expect, it } from "vitest";
import { freePosts } from "./value-first";

/** Fresh 9ce0d50: "Your guide to personal Training in Gzira". */
describe("guide title casing", () => {
  it("sentence-cases the offer phrase in headline, caption and why", () => {
    const fields = [
      { fieldKey: "identity.sector-pack-id", section: "identity", value: "fitness-coaching", state: "confirmed" },
      { fieldKey: "identity.products-services", section: "identity", value: "Personal Training, Group Classes", state: "confirmed" },
      { fieldKey: "identity.geography", section: "identity", value: "Gzira, Malta", state: "confirmed" },
      { fieldKey: "audience.primary", section: "audience", value: "Athletes in Malta", state: "confirmed" },
    ];
    const posts = freePosts("4Strength Gym", fields);
    expect(posts).toHaveLength(3);
    const all = posts.map((p) => `${p.headline} ${p.caption} ${p.why}`).join(" ");
    expect(all).not.toContain("personal Training");
    expect(posts[2]?.headline).toContain("personal training");
    expect(posts[2]?.headline).toContain("Gzira");
    // Why-line audience sentence-cased, not raw Title Case.
    expect(all).not.toContain("for Athletes in Malta");
    expect(all).toContain("athletes in Malta");
  });
});
