import { describe, expect, it } from "vitest";
import { draftLeadReply, leadLogCsv, triageLeadMessage, whatsappHandoffLink } from "./leads-reviews";

describe("leads & reviews v1", () => {
  it("classifies lead, complaint, spam, praise and question", () => {
    expect(triageLeadMessage("How much is the biryani? Can I book a table for 4?").intent).toBe("lead");
    expect(triageLeadMessage("Terrible, I want a refund").escalate).toBe(true);
    expect(triageLeadMessage("Great food", 1).intent).toBe("complaint");
    expect(triageLeadMessage("DM me to earn crypto $$$").intent).toBe("spam");
    expect(triageLeadMessage("Amazing, best in Malta!", 5).intent).toBe("praise");
    expect(triageLeadMessage("Do you open on Sundays?").intent).toBe("lead");
    expect(triageLeadMessage("Nice photo").intent).toBe("question");
  });

  it("drafts grounded replies without inventing prices or numbers", () => {
    const lead = draftLeadReply({ brandName: "Spicee Hutt", message: "Price for biryani?", confirmedFacts: ["Chicken Biryani is €10 in store."] });
    expect(lead.draft).toContain("€10");
    expect(lead.draft).not.toContain("wa.me");
    const noFact = draftLeadReply({ brandName: "Spicee Hutt", message: "Price?" });
    expect(noFact.draft).not.toMatch(/€|\$/);
    const complaint = draftLeadReply({ brandName: "Spicee Hutt", message: "Worst service, refund please", whatsappNumber: "+356 9972 0222" });
    expect(complaint.triage.escalate).toBe(true);
    expect(complaint.draft).toContain("https://wa.me/35699720222");
    expect(draftLeadReply({ brandName: "X", message: "free iphone click link in bio to win" }).draft).toBe("");
  });

  it("builds WhatsApp links only from owner-entered numbers and exports CSV", () => {
    expect(whatsappHandoffLink(undefined, "hi")).toBeUndefined();
    expect(whatsappHandoffLink("123", "hi")).toBeUndefined();
    expect(whatsappHandoffLink("+356 9972 0222", "hi there")).toBe("https://wa.me/35699720222?text=hi%20there");
    const csv = leadLogCsv([{ at: "2026-12-12T00:00:00Z", source: "Instagram comment", intent: "lead", message: 'Price "please"?', draft: "Thanks" }]);
    expect(csv).toContain('"Price ""please""?"');
  });
});
