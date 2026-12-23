// @vitest-environment jsdom
/**
 * fresh7457r2 brand-keyed client state: confirming an offer for
 * brand A, then rerendering the panel for brand B, must not feed
 * A's confirmed value into B's freePosts (confirmedValues state
 * leak across brand switch).
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ValueFirstPanel } from "./value-first-panels";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fieldsFor = (offer: string) => [
  { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed", section: "identity" },
  { fieldKey: "audience.primary", value: "Couples and leisure travellers", state: "confirmed", section: "audience" },
  { fieldKey: "identity.products-services", value: offer, state: "suggested", section: "identity" },
];

describe("fresh7457r2 ValueFirstPanel brand switch", () => {
  it("brand A confirmed offer never appears in brand B posts after rerender", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ assets: [] }) })));
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const panel = (brandId: string, brandName: string, offer: string) =>
      createElement(ValueFirstPanel, {
        brandId, brandName, fields: fieldsFor(offer), cleanCount: 0,
        onConfirmAll: () => {}, onConfirmStep: async () => true,
      });

    await act(async () => { root.render(panel("brand-a", "Kempinski", "Kempinski spa days")); });
    const yes = [...container.querySelectorAll("button")]
      .find((b) => b.textContent?.includes("Yes, that’s right"));
    expect(yes, container.textContent ?? "").toBeTruthy();
    await act(async () => { yes!.click(); });
    expect(container.textContent).toContain("Kempinski spa days");

    // Same mounted panel position, new brand: state must reset.
    await act(async () => { root.render(panel("brand-b", "Azure Bay", "Azure Bay boat trips")); });
    expect(container.textContent).not.toContain("Kempinski");
    expect(container.textContent).toContain("Azure Bay");
    await act(async () => { root.unmount(); });
    vi.unstubAllGlobals();
  });
});
