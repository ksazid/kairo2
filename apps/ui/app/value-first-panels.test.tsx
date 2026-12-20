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
    // Visible card text is cut at a word boundary with an ellipsis…
    expect(html).toContain("Body…");
    expect(html).toContain("running…");
    // …and the fragments only survive in the title attribute (full value
    // stays available; the confirmed value itself is never rewritten).
    const visible = html.replace(/title="[^"]*"/g, "");
    expect(visible).not.toContain("Body treat");
    expect(visible).not.toContain("running Hun");
    expect(html).toContain(`title="${offer}"`);
    expect(html).toContain(`title="${audience}"`);
  });
});

describe("empty-offer owner entry (guardrails dead end)", () => {
  it("junk-only brand with no offer field gets type-your-offer, normal brand does not", () => {
    const empty = renderToStaticMarkup(createElement(ValueFirstPanel, {
      brandId: "brand-1", brandName: "Thin Salon",
      fields: [{ fieldKey: "audience.primary", section: "audience", value: "Clients in Valletta", state: "suggested" }],
      cleanCount: 0, onConfirmAll: () => {},
    }));
    expect(empty).toContain("Offer — Unknown");
    expect(empty).toContain("Type your main offer");
    expect(empty).toContain("Confirm offer");
    // One offer question only: no generic sector-pack offer options
    // alongside the manual owner entry.
    expect(empty).not.toContain("What do you mainly offer?");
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
