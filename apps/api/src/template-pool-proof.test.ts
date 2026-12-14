import { describe, it } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { RESTAURANT_TEMPLATES, type FilledVariant } from "@kairo/domain/restaurant-templates";
import { renderTemplateJpeg, renderTemplateSvg } from "./template-render";
import { fillTemplateWithDna, type BrandDna } from "@kairo/domain/brand-template-dna";

/** Gated proof generator: POOL_PROOF=1 npx vitest run src/template-pool-proof.test.ts
 * Renders every pool template through the real Satori fallback renderer
 * (Canvix plan geometry is asserted in canvix-adapter tests; production
 * Canvix draft proof is a browser step). Writes Studio thumbnails + board. */
describe.skipIf(!process.env.POOL_PROOF)("template pool proof renders", () => {
  it("renders thumbnails for all templates and a 9-up board", async () => {
    const fonts = await Promise.all([
      readFile(new URL("../assets/fonts/Barlow-Medium.ttf", import.meta.url)),
      readFile(new URL("../assets/fonts/BarlowCondensed-Bold.ttf", import.meta.url)),
    ]).then(([body, heading]) => [
      { name: "Barlow", data: new Uint8Array(body), weight: 500 },
      { name: "Barlow", data: new Uint8Array(heading), weight: 700 },
    ]);
    const sample: Record<string, [string, string]> = {
      post: ["City ride or open road?", "Which one gets your vote this weekend?"],
      carousel: ["Duke 390 pre-ride checklist", "Tyres; Chain; Lights; Fuel"],
      reel: ["Golden hour Duke", "Where would you point the front wheel?"],
    };
    await mkdir(new URL("../../ui/public/template-pool/", import.meta.url), { recursive: true });
    await mkdir("/home/hatch/workspace/kairo-template-pool", { recursive: true });
    const boardIds = ["hero-dish", "checklist-post", "myth-fact", "menu-tour", "checklist-carousel", "proof-carousel", "first-bite", "tip-reel", "countdown-reel"];
    const tiles: Buffer[] = [];
    for (const tpl of RESTAURANT_TEMPLATES) {
      const [headline, body] = sample[tpl.format]!;
      const variant: FilledVariant = {
        templateId: tpl.id, format: tpl.format, variant: 1, layout: tpl.layout,
        media: { source: "placeholder", label: "Add your photo" },
        slots: { brand: "TheDukeMan", photo: "Add your photo", headline: tpl.format === "carousel" ? headline : `${tpl.name}: ${headline}`, body, price: "", cta: "Save this", badge: tpl.badge },
        caption: headline, truth: { pass: true, reasons: [] },
      };
      const jpeg = await renderTemplateJpeg(variant, fonts, { palette: tpl.palette });
      const svg = await renderTemplateSvg(variant, fonts, { palette: tpl.palette });
      await writeFile(new URL(`../../ui/public/template-pool/${tpl.id}.svg`, import.meta.url), svg);
      if (boardIds.includes(tpl.id)) tiles.push(await sharp(jpeg).resize(360, 450, { fit: "cover" }).jpeg().toBuffer());
    }
    const board = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#f9f7f3" } })
      .composite(tiles.map((input, i) => ({ input, left: (i % 3) * 360, top: Math.floor(i / 3) * 450 })))
      .png().toBuffer();
    await writeFile("/home/hatch/workspace/kairo-template-pool/board.png", board);

    // Brand DNA proof: same goal (checklist), contrasting brands.
    const duke: BrandDna = { brandName: "TheDukeMan", sector: "bike-auto", audience: "KTM 390 Duke riders",
      products: ["KTM 390 Duke stories"], offers: [], location: "Malta", voicePhrases: ["explained simply"],
      pillars: ["Tyres; Chain; Lights; Fuel"], proof: [], competitors: [], approvedExamples: [],
      objective: "saves", kit: { colours: ["#1c1a17", "#faf7f2", "#ea580c"], hasPhoto: true } };
    const naan: BrandDna = { brandName: "Naan Bar Malta", sector: "restaurant", audience: "Valletta diners",
      products: ["biryani", "naan", "curry"],
      offers: [{ name: "Chicken Biryani", price: "€10", channel: "instagram", observedDate: "2026-12-03" }],
      location: "Valletta, Malta", voicePhrases: ["warm naan, bold flavour"], pillars: ["Naan; Biryani; Curry; Chai"],
      proof: ["Review quote: lovely naan"], competitors: [], approvedExamples: [],
      objective: "footfall", kit: { colours: ["#fef3c7", "#451a03", "#b45309"], hasPhoto: false } };
    const tiles2: Buffer[] = [];
    for (const dna of [duke, naan]) {
      const v = fillTemplateWithDna("checklist-carousel", dna)[0]!;
      const jpeg = await renderTemplateJpeg(v, fonts, { palette: v.palette });
      tiles2.push(await sharp(jpeg).resize(540, 540, { fit: "cover" }).jpeg().toBuffer());
    }
    const dnaBoard = await sharp({ create: { width: 1080, height: 540, channels: 3, background: "#ffffff" } })
      .composite(tiles2.map((input, i) => ({ input, left: i * 540, top: 0 }))).png().toBuffer();
    await writeFile("/home/hatch/workspace/kairo-template-pool/dna-board.png", dnaBoard);
  }, 120000);
});
