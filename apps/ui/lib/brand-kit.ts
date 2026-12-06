import type { BrandBrainRuntimeData } from "./brand-brain-runtime";

export const BRAND_KIT_SECTIONS = [
  { id: "identity", label: "Identity", detail: "Brand description, audience, and positioning" },
  { id: "voice", label: "Voice", detail: "How the brand speaks and writes" },
  { id: "visuals", label: "Visuals", detail: "How the brand looks" },
  { id: "rules", label: "Content rules", detail: "Themes and boundaries for new content" },
  { id: "examples", label: "Examples", detail: "Examples of on-brand writing" },
] as const;

export type BrandKitSection = typeof BRAND_KIT_SECTIONS[number]["id"];

const fieldDefinitions = [
  ["identity", "identity.description", "identity", "Brand description"],
  ["identity", "identity.category", "identity", "Category"],
  ["identity", "identity.products-services", "identity", "Products and services"],
  ["identity", "audience.primary", "audience", "Primary audience"],
  ["identity", "positioning.value-proposition", "positioning", "Value proposition"],
  ["identity", "positioning.differentiation", "positioning", "What makes you different"],
  ["voice", "voice.tone", "voice", "Tone of voice"],
  ["voice", "identity.language", "identity", "Content language"],
  ["voice", "voice.vocabulary", "voice", "Preferred words"],
  ["voice", "voice.prohibited-wording", "voice", "Words to avoid"],
  ["visuals", "content.visual-direction", "content-strategy", "Visual direction"],
  ["visuals", "content.color-direction", "content-strategy", "Color palette", "Enter one to three six-digit hex colors: background, text, accent. Confirmed colors also guide generated photos."],
  ["visuals", "content.typography-direction", "content-strategy", "Typography guidance", "Saved as guidance. Carousel exports currently use Kairo’s built-in font."],
  ["visuals", "content.imagery-direction", "content-strategy", "Imagery guidance"],
  ["visuals", "content.logo-guidance", "content-strategy", "Logo usage guidance"],
  ["rules", "content.pillars", "content-strategy", "Content themes"],
  ["rules", "content.preferred-topics", "content-strategy", "Preferred topics"],
  ["rules", "goals.objectives", "goals", "Content objectives"],
  ["rules", "boundaries.excluded-topics", "boundaries", "Topics to avoid", "If none apply, enter “No excluded topics”."],
  ["rules", "boundaries.claims-to-avoid", "boundaries", "Claims to avoid"],
  ["rules", "boundaries.prohibited-subjects", "boundaries", "Existing prohibited subjects"],
  ["rules", "boundaries.owner-directive", "boundaries", "Owner’s content rules"],
  ["examples", "voice.examples", "voice", "Examples of on-brand copy", "Paste approved examples. Avoid private information."],
] as const satisfies readonly (readonly [BrandKitSection, string, string, string, string?])[];

const existingOnly = new Set(["boundaries.prohibited-subjects", "boundaries.owner-directive"]);

export function projectBrandKit(data?: Pick<BrandBrainRuntimeData, "brain">) {
  const values = new Map(data?.brain.map(field => [field.fieldKey, field]));
  return fieldDefinitions.map(([group, fieldKey, section, label, help]) => {
    const field = values.get(fieldKey);
    const active = field?.state !== "stale" && field?.value.trim() ? field : undefined;
    return {
      group, fieldKey, section, label, help,
      value: active?.value ?? "",
      version: field?.version,
      status: !active ? "Not set" : active.state === "confirmed" ? "Confirmed" : "Needs review",
    } as const;
  }).filter(field => !existingOnly.has(field.fieldKey) || field.status !== "Not set");
}

export type BrandKitField = ReturnType<typeof projectBrandKit>[number];


export const BRAND_PALETTE_FIELD = "content.color-direction";
export const BRAND_PALETTE_ERROR = "Enter one to three six-digit hex colors, for example #102030, #F8F8F8, #8840BE.";

export function normalizeBrandPalette(input: string): string | undefined {
  const values = input.trim().split(/[,;\s]+/u);
  return values.length <= 3 && values.every(value => /^#[0-9a-f]{6}$/iu.test(value))
    ? values.map(value => value.toUpperCase()).join(", ")
    : undefined;
}
