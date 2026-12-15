import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  BRAND_LEARNING_STEPS,
  BRAND_LEARNING_STEP_MS,
  BrandLearningLoader,
  brandLearningStepIndex,
} from "./brand-learning-loader";

describe("brand learning loader steps", () => {
  it("walks Reading site → Learning your offer → Saving your brand facts and holds on the last step", () => {
    // Generic offer wording: a services salon has no "products" to learn.
    expect([...BRAND_LEARNING_STEPS]).toEqual(["Reading site", "Learning your offer", "Saving your brand facts"]);
    expect(brandLearningStepIndex(0)).toBe(0);
    expect(brandLearningStepIndex(BRAND_LEARNING_STEP_MS - 1)).toBe(0);
    expect(brandLearningStepIndex(BRAND_LEARNING_STEP_MS)).toBe(1);
    expect(brandLearningStepIndex(BRAND_LEARNING_STEP_MS * 2)).toBe(2);
    // A slow request must never wrap back to "Reading site".
    expect(brandLearningStepIndex(BRAND_LEARNING_STEP_MS * 60)).toBe(2);
    expect(brandLearningStepIndex(Number.NaN)).toBe(0);
  });

  it("renders an accessible progressbar at the first step while active, and nothing while idle", () => {
    const html = renderToStaticMarkup(createElement(BrandLearningLoader, { active: true }));
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="3"');
    expect(html).toContain('aria-valuenow="1"');
    expect(html).toContain('aria-valuetext="Reading site — step 1 of 3"');
    expect(html).toContain('aria-current="step"');
    for (const step of BRAND_LEARNING_STEPS) expect(html).toContain(step);

    expect(renderToStaticMarkup(createElement(BrandLearningLoader, { active: false }))).toBe("");
  });
});

describe("content-intelligence spark loader", () => {
  it("full page shows spark, assembling words, format cards and C chips", async () => {
    const { BrandLearningLoader: Loader } = await import("./brand-learning-loader");
    const html = renderToStaticMarkup(createElement(Loader, { active: true, fullPage: true }));
    expect(html).toContain("kairo-processing-page");
    expect(html).toContain("kairo-spark");
    for (const word of ["Audience", "Offer", "Voice", "Post", "Carousel", "Reel", "Building your brand profile", "Offer &amp; prices", "Learning your offer"]) {
      expect(html).toContain(word);
    }
    expect(html).not.toContain("Products &amp; prices");
    expect(html).not.toContain("Learning products");
  });
  it("processing spark is a small aria-hidden animated mark", async () => {
    const { ProcessingSpark } = await import("./kairo-spark");
    const html = renderToStaticMarkup(createElement(ProcessingSpark));
    expect(html).toContain("kairo-spark-button");
    expect(html).toContain('aria-hidden="true"');
  });
});
