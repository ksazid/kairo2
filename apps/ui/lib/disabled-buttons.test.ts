import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("disabled buttons are visibly disabled with a visible reason", () => {
  it("brand and discover primary buttons dim and lose hover when disabled", () => {
    const css = read("../app/ui.css");
    expect(css).toMatch(/button:disabled \{[^}]*opacity: \.5/);
    expect(css).toMatch(/\.brand-primary-button:disabled[^{]*\{[^}]*opacity: \.45[^}]*cursor: not-allowed/);
    expect(css).toMatch(/\.discover-header-actions > button:disabled[^{]*\{[^}]*opacity: \.45/);
    expect(css).toContain(".brand-primary-button:hover:not(:disabled)");
    expect(css).toContain(".discover-header-actions > button:hover:not(:disabled)");
    expect(css).toMatch(/\.disabled-reason \{/);
  });

  it("Find ideas disabled reason is visible text, not only a title tooltip", () => {
    const brand = read("../app/brand/brand-brain-client.tsx");
    expect(brand).toContain('id="brand-find-ideas-disabled-reason" className="disabled-reason"');
    expect(brand).toContain('aria-describedby={saving || !readinessState.canRun || !brandId ? "brand-find-ideas-disabled-reason"');
    expect(brand).not.toContain("title={!readinessState.canRun ? readinessState.detail");
    const discover = read("../app/discover/discover-client.tsx");
    expect(discover).toContain('id="discover-find-disabled-reason" className="disabled-reason"');
    expect(discover).toContain('id="discover-empty-find-disabled-reason" className="disabled-reason"');
    expect(discover).not.toContain("title={!readiness.canRun ? readiness.detail");
  });
});
