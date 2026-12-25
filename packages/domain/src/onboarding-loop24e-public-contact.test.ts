/**
 * Loop24 Slice E (base 9b57d89): public contact CTA.
 * Sazid decision: publicly available phone/email/address
 * (website / Google Places / owner-confirmed public) is
 * allowed in the AI packet and reusable in post CTA/
 * caption with source labelled. Private/non-public,
 * unknown provenance, IBAN/bank, placeholder/TODO and
 * malformed partials never reach CTA/caption/packet.
 * Local only, hybrid flag OFF in production, mock fetch
 * only — no live/Places/Groq/publish/spend. Builder not QA.
 */
import { describe, expect, it } from "vitest";
import {
  classifyPublicContact, confirmedPublicContact,
  packetPublicContacts, publicContactCta,
} from "./public-contact";
import {
  applyResidualAnswer, contactReceiptFromFields,
  residualQuestionsFromFields, type WiringField,
} from "./brand-brain-wiring";
import { applyExtractionGuardrails }
  from "./extraction-guardrails";
import { placesProposals } from "./places-fallback";
import { sectorBrandBrainFromStraightPath }
  from "./sector-brand-brain";
import {
  HybridResolverService,
  scrubHybridPacketPiiPreservingPublicContacts,
  type HybridResolverConfig,
} from "./hybrid-resolver";
import { evaluateDraftAdmission } from "./admission-eval";

const F = (fieldKey: string, value: string,
  state = "confirmed", evidenceQuote?: string): WiringField =>
  ({ fieldKey, value, state, section: "identity",
    ...(evidenceQuote ? { evidenceQuote } : {}) });
const PLACES_QUOTE = "Powered by Google · match 88/100 · "
  + "slot ctaContact · Suggested — owner must confirm.";
const SECTORS = [
  ["clinics", "Book an appointment"],
  ["hospitality", "Book a table"],
  ["hotels-experiences", "Check availability"],
  ["real-estate", "Book a viewing"],
  ["salons-spas", "Book an appointment"],
  ["fitness-coaching", "Start training"],
] as const;
const BAD_CONTACTS = [
  "MT84 MALT 0110 0001 2345 6789 0123 456", // IBAN grouped
  "mt84malt01100001234567890123456", // IBAN lowercase
  "IBAN: MT84MALT01100001234567890123456",
  "account no. 1234567890123456", // bank account
  "TODO", "TBD", "[your phone]", "your-email-here",
  "placeholder@example.mt", "lorem ipsum",
  "2138 12", "+356 99", "2123-45", // malformed partials
  "0000000", "1234567", // placeholder digit runs
  "private mobile 9912 3456", // private marker
  "9912 3456 do not publish",
  "hello@", "hello@example", "https://nodot",
];

describe("loop24e classify: public sources only", () => {
  it("website/Places/owner public phone+email+address ok, labelled", () => {
    for (const [source, label] of [
      ["website", "brand website"],
      ["google-places", "Google Places"],
      ["owner-confirmed-public", "owner-confirmed public"],
    ] as const) {
      const v = classifyPublicContact(
        "2138 1234 · hello@pearldental.mt", source);
      expect(v.ok, source).toBe(true);
      expect(v.sourceLabel).toContain(label);
      expect(v.parts.map((p) => p.kind))
        .toEqual(["phone", "email"]);
    }
    expect(classifyPublicContact(
      "13 Palm Walk, Mdina", "website").parts[0]?.kind)
      .toBe("address");
    expect(classifyPublicContact(
      "+356 2123 4567 ext. 12", "website").ok).toBe(true);
  });
  it("unknown provenance and every bad shape refuse whole", () => {
    expect(classifyPublicContact("2138 1234").reasons)
      .toEqual(["unknown-source"]);
    expect(classifyPublicContact("2138 1234", "scraped").ok)
      .toBe(false);
    for (const bad of BAD_CONTACTS) {
      expect(classifyPublicContact(bad, "website").ok, bad)
        .toBe(false);
      // A clean part beside a bad part never partially leaks.
      expect(classifyPublicContact(
        `2138 1234 · ${bad}`, "google-places").ok, bad)
        .toBe(false);
    }
  });
});

describe("loop24e confirmed contact -> CTA/caption, per sector", () => {
  for (const [pack, verb] of SECTORS) {
    it(`${pack}: Places-sourced confirmed phone reuses, labelled`, () => {
      const fields = [F("identity.sector-pack-id", pack),
        F("identity.contact", "2138 1234", "confirmed",
          PLACES_QUOTE)];
      const cta = publicContactCta(fields, verb);
      expect(cta?.cta).toBe(`${verb} — call 2138 1234`);
      expect(cta?.captionLine)
        .toBe(`${verb} — call 2138 1234.`);
      expect(cta?.source).toBe("google-places");
      expect(cta?.receipt).toContain("Google Places");
      expect(cta?.receipt).toContain("owner-confirmed");
      const receipt = contactReceiptFromFields(fields);
      expect(receipt.status).toBe("confirmed");
      expect(receipt.receipt).toContain("2138 1234");
      expect(receipt.receipt).toContain("Public contact");
      expect(receipt.receipt).toContain("Powered by Google");
    });
    it(`${pack}: suggested/private/IBAN/malformed never CTA`, () => {
      for (const bad of BAD_CONTACTS) {
        expect(publicContactCta(
          [F("identity.contact", bad)], verb), bad).toBeNull();
      }
      // Suggested (unconfirmed) public contact: not yet CTA.
      expect(publicContactCta([F("identity.contact",
        "2138 1234", "inferred", PLACES_QUOTE)], verb))
        .toBeNull();
      // Foreign-brand confirmed contact never reuses.
      expect(publicContactCta([{ ...F("identity.contact",
        "2138 1234"), brandId: "other" }], verb, "mine"))
        .toBeNull();
    });
  }
  it("owner-typed public email/website/address CTA kinds", () => {
    expect(publicContactCta(
      [F("identity.contact", "stay@harbourhotel.mt")],
      "Check availability")?.cta)
      .toBe("Check availability — email stay@harbourhotel.mt");
    expect(publicContactCta(
      [F("identity.contact", "https://harbourhotel.mt/book")],
      "Check availability")?.cta)
      .toBe("Check availability — visit harbourhotel.mt/book");
    const address = publicContactCta(
      [F("identity.contact", "13 Palm Walk, Mdina")],
      "Book a table");
    expect(address?.cta)
      .toBe("Book a table — visit us at 13 Palm Walk, Mdina");
    expect(address?.source).toBe("owner-confirmed-public");
  });
  it("owner instruction contact reuses; extraction label does not", () => {
    const cta = publicContactCta(
      [F("identity.contact", "Message us on WhatsApp")],
      "Book an appointment");
    expect(cta?.cta).toBe("Message us on WhatsApp");
    expect(cta?.kind).toBe("instruction");
    expect(classifyPublicContact(
      "Message us on WhatsApp", "website").ok).toBe(false);
    expect(classifyPublicContact(
      "Contact us", "owner-confirmed-public").ok).toBe(true);
    expect(packetPublicContacts(
      [F("identity.contact", "Message us on WhatsApp")]))
      .toEqual([]);
  });
  it("caption carrying confirmed public contact admits", () => {
    const fields = [F("identity.contact", "2138 1234",
      "confirmed", PLACES_QUOTE)];
    const cta = publicContactCta(fields, "Book a table")!;
    const admission = evaluateDraftAdmission(
      { title: "Lunch", caption: `Fresh pasta. ${cta.captionLine}`,
        cta: cta.cta },
      { brandName: "Pearl", geography: "Mdina, Malta",
        confirmedText: "2138 1234" });
    expect(admission.verdict).not.toBe("block");
  });
});

describe("loop24e receipt/residual honesty", () => {
  const base = (contact: WiringField): WiringField[] => [
    F("identity.geography", "Birkirkara, Malta"),
    F("identity.offers",
      "Health screening — EUR 90 (website · 2026-12-22)"),
    F("identity.products-services", "MRI scans, screening"),
    contact,
  ];
  it("junk confirmed contact: invalid receipt, question reopens, no junk option", () => {
    for (const bad of ["MT84MALT01100001234567890123456",
      "TODO", "private mobile 9912 3456", "2138 12"]) {
      const fields = base(F("identity.contact", bad));
      const receipt = contactReceiptFromFields(fields);
      expect(receipt.status, bad).toBe("invalid");
      expect(receipt.receipt).not.toContain(bad);
      const q = residualQuestionsFromFields(
        fields, "clinics", "2026-12-24")
        .find((x) => x.slot === "ctaContact");
      expect(q, bad).toBeDefined();
      expect(q!.options).toEqual([]);
    }
  }, 60_000);
  it("junk Suggested contact never a tap option or receipt value", () => {
    const fields = base(F("identity.contact",
      "MT84MALT01100001234567890123456", "inferred",
      PLACES_QUOTE));
    expect(contactReceiptFromFields(fields).status)
      .toBe("unknown");
    const q = residualQuestionsFromFields(
      fields, "clinics", "2026-12-24")
      .find((x) => x.slot === "ctaContact");
    expect(q!.options).toEqual([]);
    expect(q!.receipt ?? "").not.toContain("MT84");
  }, 60_000);
  it("clean confirmed contact closes the question; answer replaces junk", () => {
    const fields = base(F("identity.contact", "TODO"));
    const q = residualQuestionsFromFields(
      fields, "clinics", "2026-12-24")
      .find((x) => x.slot === "ctaContact")!;
    const answered = applyResidualAnswer(
      fields, q, "2138 1234", "2026-12-24");
    const contact = answered.find(
      (f) => f.fieldKey === "identity.contact")!;
    expect(contact.value).toBe("2138 1234"); // replaced, not merged
    expect(confirmedPublicContact(answered)?.source)
      .toBe("owner-confirmed-public");
    expect(residualQuestionsFromFields(
      answered, "clinics", "2026-12-24")
      .some((x) => x.slot === "ctaContact")).toBe(false);
  }, 60_000);
});

describe("loop24e extraction surfaces refuse bad contact", () => {
  it("G8 keeps clean public, rejects private/IBAN/placeholder/partial", () => {
    const values = ["2138 1234", "hello@example.mt", "Contact us",
      "https://example.mt/contact", ...BAD_CONTACTS];
    const { kept } = applyExtractionGuardrails(values.map(
      (value) => ({ fieldKey: "identity.contact", value })));
    expect(kept.map((f) => f.value)).toEqual([
      "2138 1234", "hello@example.mt",
      "https://example.mt/contact"]);
    const cta = applyExtractionGuardrails([
      { fieldKey: "identity.cta", value: "Book — call 2138 1234" },
      { fieldKey: "identity.cta",
        value: "Pay IBAN MT84MALT01100001234567890123456" },
      { fieldKey: "identity.cta", value: "Call [your phone]" },
    ]);
    expect(cta.kept.map((f) => f.value))
      .toEqual(["Book — call 2138 1234"]);
  });
  it("Places proposal drops malformed parts, keeps clean public", () => {
    const place = (extra: object) => ({
      placeId: "p1", name: "Pearl Dental",
      category: "Dental clinic", address: "Mdina, Malta",
      locality: "Mdina", country: "MT", ...extra });
    const contactOf = (extra: object) => placesProposals(
      place(extra) as never, 88, "live")
      .find((p) => p.fieldKey === "identity.contact");
    expect(contactOf({ phone: "2138 12",
      website: "https://pearldental.mt" })?.value)
      .toBe("https://pearldental.mt");
    expect(contactOf({ phone: "TODO" })).toBeUndefined();
    expect(contactOf({ phone: "2138 1234" })?.value)
      .toBe("2138 1234");
  });
  it("website scrape contact Suggests only when clean public", () => {
    const brain = (contact: string) =>
      sectorBrandBrainFromStraightPath({
        pack: "clinics", sourceUrl: "https://pearldental.mt",
        observedDate: "2026-12-24",
        scrape: { contact, prices: [] },
        suggestions: { services: [],
          location: { status: "Unknown", value: "" } },
        taps: { sector: "clinics", audience: "Families",
          offer: "Checkups" },
      }).slots.find((s) => s.key === "ctaContact");
    expect(brain("2138 1234")?.status).toBe("Suggested");
    expect(brain("TODO")?.status).not.toBe("Suggested");
    expect(brain("private mobile 9912 3456")?.status)
      .not.toBe("Suggested");
  });
});

describe("loop24e AI packet: public preserved, rest scrubbed", () => {
  it("exact public literals survive; unknown/private/IBAN/placeholder scrub", () => {
    const text = "dental care call +356 2123 4567 or "
      + "hello@pearldental.mt, private mobile 9912 3456, "
      + "IBAN MT84MALT01100001234567890123456, [TODO], "
      + "13 Palm Walk, Mdina";
    const out = scrubHybridPacketPiiPreservingPublicContacts(
      text, ["2123 4567", "hello@pearldental.mt",
        "13 Palm Walk, Mdina"]).text;
    expect(out).toContain("+356 2123 4567");
    expect(out).toContain("hello@pearldental.mt");
    expect(out).not.toContain("9912");
    expect(out).not.toContain("MT84");
    expect(out).not.toContain("TODO");
    expect(out).not.toContain("zzpubliccontactzz");
  });
  it("invalid literals supplied as public are dropped + scrubbed", () => {
    const out = scrubHybridPacketPiiPreservingPublicContacts(
      "call 9912 3456 IBAN MT84MALT01100001234567890123456",
      ["private mobile 9912 3456",
        "MT84MALT01100001234567890123456", "TODO"]).text;
    expect(out).not.toContain("9912");
    expect(out).not.toContain("MT84");
  });
  it("packetPublicContacts: confirmed only, incl. confirmed address", () => {
    expect(packetPublicContacts([
      F("identity.contact", "2138 1234 · hello@pearl.mt",
        "confirmed", PLACES_QUOTE),
      F("identity.address", "13 Palm Walk, Mdina"),
    ])).toEqual(["2138 1234", "hello@pearl.mt",
      "13 Palm Walk, Mdina"]);
    expect(packetPublicContacts([
      F("identity.contact", "2138 1234", "inferred",
        PLACES_QUOTE),
    ])).toEqual([]);
  });

  const ON: HybridResolverConfig = {
    enabled: true, provider: "groq",
    baseUrl: "https://example.invalid/v1",
    model: "mock", apiKey: "mock", timeoutMs: 5_000,
    maxTokens: 200,
  } as HybridResolverConfig;
  const SURFACES = [
    ["clinics", "Acme Gnathology",
      "gnathology and bite splint work"],
    ["hotels", "Casa Agriturismo",
      "agriturismo among olive groves"],
    ["restaurants", "Sunset Estaminet",
      "estaminet serves lunch daily"],
    ["real-estate", "Acme Emphyteusis",
      "emphyteusis and laudemium transfers"],
    ["salons-spas-fitness", "Henna Artistry Studio",
      "henna artistry and body painting"],
  ] as const;
  for (const [sector, identity, evidence] of SURFACES) {
    it(`${sector}: mock packet keeps public, scrubs unknown (flag ON mock)`,
      async () => {
        const calls: string[] = [];
        const fetchFn = (async (_url: unknown,
          init?: { body?: unknown }) => {
          calls.push(String(init?.body ?? ""));
          return { ok: true, status: 200,
            json: async () => ({ choices: [{ message:
              { content: "{}" } }] }) } as Response;
        }) as typeof fetch;
        const svc = new HybridResolverService(ON, fetchFn);
        await svc.resolve({
          sector, identity,
          evidence: `${evidence}, call 2123 4567, `
            + "other 9912 3456, "
            + "IBAN MT84MALT01100001234567890123456",
          publicContacts: ["2123 4567"],
        });
        expect(calls.length).toBe(1);
        expect(calls[0]).toContain("2123 4567");
        expect(calls[0]).not.toContain("9912");
        expect(calls[0]).not.toContain("MT84");
      }, 60_000);
  }
  it("flag OFF: publicContacts change nothing, 0 calls", async () => {
    let calls = 0;
    const fetchFn = (async () => { calls++;
      throw new Error("must not be called"); }) as typeof fetch;
    const svc = new HybridResolverService(
      { ...ON, enabled: false }, fetchFn);
    const input = { sector: "clinics",
      identity: "Pearl Dental",
      evidence: "dental checkups call 2123 4567" };
    const plain = await svc.resolve(input);
    const withPublic = await svc.resolve(
      { ...input, publicContacts: ["2123 4567"] });
    expect(calls).toBe(0);
    expect(withPublic).toEqual(plain);
  });
});
