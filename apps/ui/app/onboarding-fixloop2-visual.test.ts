/** Fixloop2 visual parity (QA dbeeafe Slice B.5/B.7): media label
 *  visible compact in Calendar week/month/list/drawer, Insights and
 *  Studio at desktop+mobile — never display:none, long attribution
 *  truncates; Studio header matches the actual displayed source
 *  (stock/AI never dressed as Your photo); slow stock recovers via
 *  retry/late load; stock thumbnails fall back on error. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mediaLabelFor } from "../lib/content";
import { TemplateStudio } from "./template-studio";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const uiCss = read("./ui.css");
const studioCss = read("./template-studio.css");
const calendar = read("./calendar/calendar-client.tsx");
const insights = read("./insights/insights-client.tsx");
const studio = read("./template-studio.tsx");
const preview = read("./content/[campaignId]/[assetId]/content-preview-client.tsx");

describe("media label rendering (generic incl. AI)", () => {
  it("AI source labels AI image, attribution capped", () => {
    expect(mediaLabelFor({ mediaSource: "ai" } as never)).toBe("AI image");
    const long = mediaLabelFor({
      mediaSource: "ai", mediaAttribution: "x".repeat(200),
    } as never)!;
    expect(long.startsWith("AI image · ")).toBe(true);
    expect(long.length).toBeLessThanOrEqual(72);
    expect(long.endsWith("…")).toBe(true);
  });
  it("owner/stock labels unchanged", () => {
    expect(mediaLabelFor({ mediaSource: "owner" })).toBe("Your photo");
    expect(mediaLabelFor({ mediaSource: "stock", mediaAttribution: "Jane Doe" }))
      .toContain("Jane Doe");
  });
});

describe("calendar/insights label parity", () => {
  it("calendar renders MediaLabel in week, month, list, drawer, rail", () => {
    // week block, month item, list row, drawer overlay, draft
    // picker, unscheduled rail, publishing activity.
    expect(calendar.match(/<MediaLabel /g)?.length).toBeGreaterThanOrEqual(7);
    expect(calendar).toContain('className="media-source-label"');
    expect(calendar).toContain("title={item.mediaLabel}");
  });
  it("insights renders label in learned card and top rows", () => {
    expect(insights.match(/media-source-label/g)?.length).toBeGreaterThanOrEqual(3);
  });
  it("preview overlays the label on the social media stage", () => {
    expect(preview).toContain("media-source-label social-media-label");
  });
  it("no CSS hides the media label or week em at mobile", () => {
    expect(uiCss).not.toMatch(/\.calendar-block em\s*\{[^}]*display:\s*none/);
    expect(uiCss).not.toMatch(/\.media-source-label[^{]*\{[^}]*display:\s*none/);
    expect(uiCss).toContain(".calendar-block .media-source-label{display:block");
    expect(uiCss).toContain("button .media-source-label{display:block");
  });
  it("label truncates instead of ballooning; insights/list reflow mobile", () => {
    expect(uiCss).toMatch(/\.media-source-label\{[^}]*text-overflow:clip[^}]*white-space:normal/); // loop19: wraps, never ellipsises
    expect(uiCss).toContain(".calendar-block{height:auto;min-height:118px");
    // Mobile reflow replaces the 720px/870px clipped rows.
    expect(uiCss).toContain(".insights-top-row{grid-template-columns:repeat(3,minmax(0,1fr))");
    expect(uiCss).toContain(".calendar-list{min-width:0}");
    expect(uiCss).not.toContain(".insights-top-head{display:none}");
  });
});

describe("studio actual-source header + stock label", () => {
  const render = (photos: Array<Record<string, unknown>>) =>
    renderToStaticMarkup(createElement(TemplateStudio, {
      brandId: "brand-1", brand: "Test Brand",
      photos: photos as never, onSave: async () => {},
    }));
  it("AI photo header/label say AI image, never Your photo", () => {
    const html = render([{ id: "p1", name: "Generated", previewRef: "https://x.test/a.jpg", mediaSource: "ai" }]);
    expect(html).toContain("AI image");
    expect(html).not.toContain("· Your photo");
  });
  it("selected photo without preview does not claim Your photo", () => {
    const html = render([{ id: "p1", name: "No preview" }]);
    expect(html).toContain("Photo placeholder");
    expect(html).not.toContain("· Your photo");
  });
  it("owner photo with preview says Your photo", () => {
    const html = render([{ id: "p1", name: "Mine", previewRef: "https://x.test/a.jpg", mediaSource: "owner" }]);
    expect(html).toContain("Your photo");
  });
  it("stock chips carry a Stock label and thumbnail onError fallback", () => {
    expect(studio).toContain("Stock · {a.attribution}");
    expect(studio).toContain("ts-thumb-fallback");
    expect(studio).toContain("setBrokenThumbs");
    expect(studioCss).toContain(".ts-thumb-fallback");
  });
  it("slow stock recovers: img stays mounted, retry resets state", () => {
    // Late load recovers (onLoad still wired in error state),
    // Retry bumps attempt, async stock arrival resets via src dep.
    expect(studio).toContain("Retry photo");
    expect(studio).toContain("setPhotoAttempt((n)=>n+1)");
    expect(studio).toContain("}, [displayedSrc, photoAttempt]);");
    expect(studio).toContain('photoState==="error" ? "ts-photo-img-error"');
    expect(studioCss).toContain(".ts-photo-img-error{visibility:hidden}");
  });
});
