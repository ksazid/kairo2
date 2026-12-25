/** Loop24 Slice D builder wiring test (not independent QA):
 *  the stock publish prompt renders exactly the three shared
 *  options, each wired to its real path — explicit upload
 *  (owner), existing explicit generate-image (AI, labelled),
 *  dismiss-and-continue (Publish stock) — and the same
 *  mediaLabel rides preview, Posts grid and publish dialog. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const preview = read("./[campaignId]/[assetId]/content-preview-client.tsx");
const posts = read("./content-client.tsx");
const uiCss = read("../ui.css");

describe("Loop24 Slice D stock publish prompt wiring", () => {
  it("renders the shared three options in order, no legacy labels", () => {
    expect(preview).toContain("stockPublishPromptOptions({ rawChannel: item.rawChannel })");
    expect(preview).toContain("stockPromptOptions.map((option)");
    expect(preview).not.toContain("Add your own photo");
    expect(preview).not.toContain("Publish with stock");
  });

  it("Add your photo is the explicit upload replace path", () => {
    expect(preview).toContain('option.id === "add-your-photo"');
    expect(preview).toContain("replaceStockWithUpload(event.target.files?.[0])");
    expect(preview).toContain('accept="image/jpeg,image/png,image/webp"');
  });

  it("Generate AI runs the existing explicit generate-image action", () => {
    expect(preview).toContain('option.id === "generate-ai"');
    expect(preview).toContain('await run("generate-image")');
    // Unsaved caption / unsupported channel disable honestly.
    expect(preview).toContain("Save your caption first, then Generate AI.");
    expect(preview).toContain("stockPromptGenerateReason");
    // Failure keeps stock: copy says so, server generates first.
    expect(preview).toContain("the stock photo stays until the AI image is ready");
  });

  it("Publish stock dismisses and continues approve/publish unblocked", () => {
    expect(preview).toContain("setStockPromptDismissed(true)");
    expect(preview).toContain("nothing is blocked");
  });

  it("labelled stock/AI on preview stage, prompt, Posts and publish dialog", () => {
    // Preview stage overlay + prompt + details + dialog all
    // render the one mediaLabel with its structured source.
    expect(preview.match(/data-media-source=\{item\.mediaSource\}/g)?.length)
      .toBeGreaterThanOrEqual(4);
    expect(preview).toContain("Publish stock: this approved version publishes with the labelled stock photo");
    expect(preview).toContain("AI image, not your photo.");
    // Posts grid badge carries the same label/source.
    expect(posts).toContain('data-media-source={item.mediaSource}');
    expect(posts).toContain("{item.mediaLabel}</span>");
  });

  it("prompt options are 44px, focus-visible and stack on mobile", () => {
    expect(uiCss).toContain(".stock-publish-prompt-option { min-height: 44px;");
    expect(uiCss).toContain(".stock-publish-prompt-option:focus-within");
    expect(uiCss).toContain("@media (max-width: 560px) { .stock-publish-prompt-options { flex-direction: column; }");
    expect(uiCss).not.toMatch(/\.stock-publish-prompt[^{]*\{[^}]*display:\s*none/);
  });
});
