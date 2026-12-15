import { describe, expect, it } from "vitest";
import { AI_PRESENTATION_POLICY, cardDisplayText, presentAiText, presentCampaignCopy, presentOpportunityCopy, truncateDisplayText } from "./ai-presentation";

describe("shared AI presentation policy", () => {
  it("keeps display copy concise while preserving the useful sentence", () => {
    const value = "AI-generated media is exploding in 2026, and audiences are eager for quick, visually engaging cooking content. Produce a series of AI-assisted cooking videos that demonstrate traditional Maltese recipes using Gemini and Google Flow.";
    const result = presentAiText(value, "action");

    expect(result).toContain("Produce a series");
    expect(result.split(/\s+/).length).toBeLessThanOrEqual(AI_PRESENTATION_POLICY.action.maxWords);
    expect(result.length).toBeLessThanOrEqual(AI_PRESENTATION_POLICY.action.maxChars + 1);
  });

  it("removes markdown noise and constrains long titles", () => {
    const result = presentAiText("## **How to Make AI Cooking Videos for Free With Gemini and Google Flow for Lovin Malta Readers Everywhere**", "title");
    expect(result).not.toMatch(/[*#]/);
    expect(result.split(/\s+/).length).toBeLessThanOrEqual(AI_PRESENTATION_POLICY.title.maxWords);
  });

  it("projects opportunity copy through one role-based policy", () => {
    const copy = presentOpportunityCopy({
      title: "How to Make AI Cooking Videos for Free With Gemini and Google Flow",
      rationale: "The article provides a step-by-step guide to creating realistic AI-generated cooking videos using Gemini, Google Flow and free tools. This can support useful local food content.",
      whyNow: "AI-generated media is exploding in 2026. Local publishers can use accessible tools now.",
      developmentDirection: "Produce a series of AI-assisted cooking videos that demonstrate traditional Maltese recipes, then publish them with short written recipe guides.",
      audience: "Readers in Malta who enjoy local food, recipes and practical digital content.",
    });

    expect(copy.title.split(/\s+/).length).toBeLessThanOrEqual(12);
    expect(copy.fit.split(/\s+/).length).toBeLessThanOrEqual(18);
    expect(copy.timing.split(/\s+/).length).toBeLessThanOrEqual(18);
    expect(copy.action.split(/\s+/).length).toBeLessThanOrEqual(20);
    expect(copy.audience.split(/\s+/).length).toBeLessThanOrEqual(14);
  });

  it("truncation never cuts a word or unicode character in half", () => {
    const place = "A quiet morning walk through the old streets of Ħad-Dingli and Rabat with coffee afterwards";
    const cut = truncateDisplayText(place, 54);
    expect(cut).not.toContain("Ħad");
    expect(cut.endsWith("…")).toBe(true);
    expect(truncateDisplayText("Visit Ħamrun today", 100)).toBe("Visit Ħamrun today");
    expect(truncateDisplayText("Supercalifragilisticexpialidocious", 10)).toBe("…");
    const emoji = truncateDisplayText(`Riders ${"🏍️ ".repeat(30)}Malta`, 20);
    expect(emoji).not.toMatch(/[\uD800-\uDBFF]…$/);
    const title = presentAiText("Exploring the quiet limestone streets and gardens around Ħad-Dingli in Malta this weekend morning", "title");
    expect(title).not.toMatch(/Ħad…|Ħa…|Ħ…/);
  });

  it("card text never shows a mid-word fragment (Elena Salon proof)", () => {
    // Values already cap-sliced upstream at exactly 120 chars.
    const offer = "Facials, manicures, pedicures, massages, hair styling, colouring, waxing, threading, lashes, brows and gentle Body treat";
    const description = "Elena Salon is a calm beauty salon offering hair, nail, facials and massage for local guests calmly daily first establis";
    const audience = "Women in Malta who want relaxing beauty treatments, hair care, nails and skin care from a salon calmly daily running Hun";
    for (const value of [offer, description, audience]) expect(value.length).toBe(120);
    expect(cardDisplayText(offer, 240)).toMatch(/Body…$/);
    expect(cardDisplayText(offer, 240)).not.toContain("treat");
    expect(cardDisplayText(description, 320)).toMatch(/first…$/);
    expect(cardDisplayText(description, 320)).not.toContain("establis");
    expect(cardDisplayText(audience, 240)).toMatch(/running…$/);
    expect(cardDisplayText(audience, 240)).not.toContain("Hun");
    // Over the card budget: word-boundary cut with ellipsis, no dangling "and".
    const long = cardDisplayText(`${offer} treatments and wellness rituals for guests who want calm care every week`, 60);
    expect(long.endsWith("…")).toBe(true);
    expect(long).not.toMatch(/\b(?:and|the|of)…$/);
    expect(long.length).toBeLessThanOrEqual(61);
    // Complete short values are shown exactly as stored.
    expect(cardDisplayText("Body treatments, facials and massage", 240))
      .toBe("Body treatments, facials and massage");
    expect(cardDisplayText("A salon first established in Malta.", 240))
      .toBe("A salon first established in Malta.");
    // Dangling tails are marked as cut, not presented as finished.
    expect(cardDisplayText("Facials, manicures and", 240)).toBe("Facials, manicures…");
    expect(cardDisplayText("Facials, manicures,", 240)).toBe("Facials, manicures…");
    expect(cardDisplayText("", 240)).toBe("");
    expect(cardDisplayText(null, 240)).toBe("");
  });

  it("uses the same policy for campaign metadata", () => {
    const copy = presentCampaignCopy({
      name: "A Very Long Campaign Name About Maltese Summer Food Stories and AI Video Experiments for Social Media",
      objective: "Increase engagement and audience interest by publishing a coordinated set of useful local stories across social channels.",
      audience: "People in Malta who follow local food, entertainment, travel and lifestyle stories.",
      message: "A long generated explanation that should become concise for campaign cards while the raw content remains stored elsewhere.",
      cta: "Read the full story and share it with somebody who would enjoy it.",
    });

    expect(copy.name.split(/\s+/).length).toBeLessThanOrEqual(12);
    expect(copy.objective.split(/\s+/).length).toBeLessThanOrEqual(14);
    expect(copy.cta.split(/\s+/).length).toBeLessThanOrEqual(10);
  });
});
