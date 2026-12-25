import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ValueFirstPanel } from "./value-first-panels";

// Elena Salon proof: setup/value-first cards showed cap-sliced fragments
// ("Body treat", "running Hun") as if they were finished values.
const offer = "Facials, manicures, pedicures, massages, hair styling, colouring, waxing, threading, lashes, brows and gentle Body treat";
const audience = "Women in Malta who want relaxing beauty treatments, hair care, nails and skin care from a salon calmly daily running Hun";

describe("value-first card text truncation", () => {
  it("renders word-boundary ellipsis instead of mid-word fragments", () => {
    expect(offer.length).toBe(120);
    expect(audience.length).toBe(120);
    const html = renderToStaticMarkup(createElement(ValueFirstPanel, {
      brandId: "brand-1",
      brandName: "Elena Salon",
      fields: [
        { fieldKey: "audience.primary", section: "audience", value: audience, state: "suggested" },
        { fieldKey: "identity.products-services", section: "identity", value: offer, state: "suggested" },
      ],
      cleanCount: 0,
      onConfirmAll: () => {},
    }));
    // Whole-value fragment gate (fix-loop8 A.1): the cap-sliced
    // final item residuals the service slot — no Yes card, owner
    // types; word-boundary truncation itself is covered in
    // ai-presentation / brand-dna-view-model tests.
    expect(html).not.toContain("Body…");
    expect(html).toContain("Which treatments should we fill first?");
    // Audience fragment (120-char cap slice, sentence-like) is no
    // longer a Yes-step value at all (OPA quote sanitization): the
    // owner gets people options instead of confirming a fragment.
    expect(html).not.toContain("running…");
    expect(html).toContain("Local clients");
    // …and the fragments only survive in the title attribute (full value
    // stays available; the confirmed value itself is never rewritten).
    const visible = html.replace(/title="[^"]*"/g, "");
    expect(visible).not.toContain("Body treat");
    expect(visible).not.toContain("running Hun");
    expect(html).not.toContain(`title="${offer}"`);
    expect(html).not.toContain(`title="${audience}"`);
  });
});

describe("empty-offer owner entry (guardrails dead end)", () => {
  it("junk-only brand with no offer field gets type-your-offer, normal brand does not", () => {
    const empty = renderToStaticMarkup(createElement(ValueFirstPanel, {
      brandId: "brand-1", brandName: "Thin Salon",
      fields: [{ fieldKey: "audience.primary", section: "audience", value: "Clients in Valletta", state: "suggested" }],
      cleanCount: 0, onConfirmAll: () => {},
    }));
    // Sector known from name: sector offer chips first, never
    // Offer Unknown typing (fresh-proof hotel/restaurant failure).
    expect(empty).not.toContain("Offer — Unknown");
    // QA A.5 dedupe: one service ask — the residual question
    // (typed entry + evidenced chip), not a second ask-later offer.
    expect(empty).toContain("Which treatments should we fill first?");
    expect(empty).toContain("Type your answer");
    expect(empty).toContain("Hair and beauty treatments");
    const normal = renderToStaticMarkup(createElement(ValueFirstPanel, {
      brandId: "brand-1", brandName: "Elena Salon",
      fields: [
        { fieldKey: "audience.primary", section: "audience", value: audience, state: "suggested" },
        { fieldKey: "identity.products-services", section: "identity", value: offer, state: "suggested" },
      ],
      cleanCount: 0, onConfirmAll: () => {},
    }));
    expect(normal).not.toContain("Type your main offer");
  });
});

describe("gaps3 Places branch pick UI (existing panel design)", () => {
  it("exposes branchOptions as Suggested owner pick with mock attribution", () => {
    const html = renderToStaticMarkup(createElement(ValueFirstPanel, {
      brandId: "brand-1", brandName: "ProDent Care",
      fields: [{ fieldKey: "identity.branch-options", section: "identity", value: "San Gwann, Malta | Siggiewi, Malta", state: "inferred" }],
      placesFallback: { status: "branch-pick", mode: "mock-shadow",
        attribution: "Source: Google Places mock/shadow fixture (not live data) — owner must confirm before use.",
        branchOptions: [
          { placeId: "a", name: "ProDent Care", address: "San Gwann, Malta", locality: "San Gwann", category: "Dental clinic", score: 90 },
          { placeId: "b", name: "ProDent Care", address: "Siggiewi, Malta", locality: "Siggiewi", category: "Dental clinic", score: 88 },
        ] },
      cleanCount: 0, onConfirmAll: () => {},
    }));
    expect(html).toContain("Which branch should posts promote?");
    expect(html).toContain("San Gwann, Malta");
    expect(html).toContain("Siggiewi, Malta");
    expect(html).toContain("mock/shadow fixture (not live data)");
    expect(html).toContain("nothing counts as fact until you tap");
  });
});

describe("stock-now preview admission (Duke fragment leak)", () => {
  it("unchecked persisted/raw brand media never renders as Your photo; guide title casing clean", () => {
    const fragment = "https://hotel.example/uploads/duke-mark-fragment.png";
    const html = renderToStaticMarkup(createElement(ValueFirstPanel, {
      brandId: "brand-1", brandName: "Hair C Beauty",
      fields: [
        { fieldKey: "identity.sector-pack-id", section: "identity", value: "salons-spas", state: "confirmed" },
        { fieldKey: "identity.products-services", section: "identity", value: "Hair and beauty treatments", state: "confirmed" },
        { fieldKey: "audience.primary", section: "audience", value: "Local clients", state: "confirmed" },
        { fieldKey: "identity.location", section: "identity", value: "Zejtun, Malta", state: "confirmed" },
        { fieldKey: "content.brand-photos", section: "content", value: fragment, state: "confirmed" },
        { fieldKey: "content.preview-media", section: "content",
          value: JSON.stringify([{ id: "brand-photo-0", url: fragment, attribution: "Your photo" }]),
          state: "confirmed" },
      ],
      cleanCount: 3, onConfirmAll: () => {},
    }));
    expect(html).not.toContain("Your photo");
    expect(html).not.toContain(fragment);
    expect(html).toContain("Your guide to hair and beauty treatments");
    expect(html).not.toContain("Your guide to Hair and Beauty");
  });
});
