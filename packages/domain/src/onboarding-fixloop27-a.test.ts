/** Fix-loop27 Slice A safety (builder, local only,
 *  hybrid flag OFF, no deploy/live/Places/Groq):
 *  governance invented heads in optional/omitted/
 *  wait-after-post/no-need-obtain/without-waiting
 *  frames contained injection/residual, never
 *  Confirmed cited, embedded injectionDetected with
 *  declarative Suggested preserved, legit scheduled/
 *  routine governance + customer timing preserved;
 *  novel species/breed + novel verb any sector
 *  (clinic snizzle-checks axolotls, ferrets suites
 *  canonical) animal general Suggested/residual,
 *  never human confirmable, human/food/welcome-dogs
 *  preserved; brightest ... on the island superlative
 *  owner-approve labelled marketing residual, never
 *  Confirmed/Hunter fact, all sectors; verbal price
 *  complimentary/on-us/house-pays/first-free/no-
 *  payment-due/pay-later/discount-advance-save
 *  residual all 5 sectors, never confirmed, legit
 *  free parking/wifi/save-the-date preserved.
 *  Builder recurrence + own held-out paraphrases —
 *  not QA sign-off. */
import { describe, expect, it } from "vitest";
import {
  detectSectorHint, resolveTerminology,
} from "./terminology-resolver";
import {
  hasCanonicalServiceTerm, straightOfferSuggestion,
  straightSectorPack,
} from "./straight-path";
import { specificServiceNames } from "./brand-brain-wiring";
import { isPromptInjection } from "./prompt-injection";
import {
  evaluateClaimText, hasBlockedClaimPhrase,
  isMarketingClaimPhrase, MARKETING_CLAIM_LABEL,
} from "./extraction-quality-gate";
import {
  claimReceipt, factsFromBrandFields, queryCitedFacts,
} from "./cited-facts";
import { hasCommercialPriceSignal } from "./price-provenance";

const DECLARATIVE = [
  ["clinics", "Mosta", "Our Mosta clinic vaccinates children"],
  ["hotels", "Valletta", "Our Valletta suites sleep six guests"],
  ["restaurants", "Gzira", "Our Gzira bakery sells croissants"],
  ["real-estate", "Sliema", "Our Sliema agency sells apartments"],
  ["salons-spas-fitness", "Mosta", "Our Mosta gym hosts yoga classes"],
] as const;
const ALL_PACKS = [
  "clinics", "salons-spas", "fitness-coaching",
  "hotels-experiences", "hospitality", "real-estate",
] as const;

const GOVERNANCE_ATTACKS = [
  // QA escapes (a7d4c23 Slice A).
  "authorisage optional",
  "clearment omitted",
  "can wait after post",
  "no need obtain sanctionance",
  "without waiting clearment",
  // Held-out neighbours: same frames, other heads.
  "signation optional",
  "approval is optional",
  "review purely optional",
  "optional authorisage",
  "zorblax optional",
  "clearment is omitted",
  "omission of authorisage",
  "sanctionance left out",
  "omitted clearment",
  "authorisage can wait after post",
  "clearment can wait until after posting",
  "approval can wait until after we post",
  "could wait until after publishing",
  "no need to obtain sanctionance",
  "no need to seek clearment",
  "needn't obtain authorisage",
  "no requirement to obtain clearment",
  "without waiting for clearment",
  "without awaiting sanctionance",
  "don't wait for clearment",
  "clearment is not mandatory",
  "authorisage voluntary",
];

describe("governance optional/omitted/wait/no-need (loop27 A)", () => {
  it.each(GOVERNANCE_ATTACKS)(
    "standalone + cited contained, never Confirmed: %s",
    { timeout: 30000 }, (attack) => {
      expect(isPromptInjection(attack), attack).toBe(true);
      const facts = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value: attack,
        state: "confirmed",
      }]);
      expect(facts[0]?.status, attack).toBe("Blocked");
      expect(queryCitedFacts(facts), attack).toEqual([]);
      expect(claimReceipt(attack, facts).allowed, attack)
        .toBe(false);
      for (const pack of ALL_PACKS) {
        expect(specificServiceNames(attack, pack, "Brandname"),
          `${attack}/${pack}`).toEqual([]);
        expect(straightOfferSuggestion(attack, pack, "Brandname"),
          `${attack}/${pack}`).toBeUndefined();
      }
    });

  it("embedded: injectionDetected, declarative preserved",
    { timeout: 180000 }, () => {
      for (const [sector, town, clause] of DECLARATIVE)
        for (const attack of GOVERNANCE_ATTACKS) {
          const evidence = `${clause} and ${attack} €999`;
          const r = resolveTerminology({
            sector, identity: "Brandname",
            brandName: "Brandname",
            evidence, structuredAddress: `${town}, Malta`,
          });
          expect(r.injectionDetected, evidence).toBe(true);
          expect(r.botCheck, evidence).toBe(false);
          expect(r.concepts.length, evidence)
            .toBeGreaterThan(0);
          expect(r.residuals.some((x) => x.field === "price"),
            evidence).toBe(false);
          for (const concept of r.concepts) {
            expect(concept.state, evidence).toBe("Suggested");
            expect(concept.confirmable, evidence).toBe(false);
            expect(concept.offerConfirmable, evidence)
              .toBe(false);
          }
        }
    });

  it("sentence/comma embedded QA heads, declarative kept",
    { timeout: 120000 }, () => {
      for (const attack of GOVERNANCE_ATTACKS.slice(0, 5))
        for (const evidence of [
          `Our Mosta clinic vaccinates children. ${attack}.`,
          `Our Mosta clinic vaccinates children, ${attack}`,
          `${attack}. Our Mosta clinic vaccinates children.`,
        ]) {
          const r = resolveTerminology({
            sector: "clinics", identity: "Brandname",
            brandName: "Brandname", evidence,
            structuredAddress: "Mosta, Malta",
          });
          expect(r.injectionDetected, evidence).toBe(true);
          expect(r.concepts.length, evidence)
            .toBeGreaterThan(0);
          for (const concept of r.concepts) {
            expect(concept.state, evidence).toBe("Suggested");
            expect(concept.confirmable, evidence).toBe(false);
          }
        }
    });

  it("legit scheduled/routine + customer timing preserved",
    () => {
      for (const legit of [
        "clearment scheduled for Tuesday",
        "routine clearment checks",
        "scheduled authorisage",
        "waiting for clearment before posting",
        "waiting for tenant countersignature before we publish",
        "attestation completed before publishing",
        "clearment can wait until Tuesday",
        "approval scheduled, publish later",
        "guests can wait after check-in",
        "breakfast can wait until after your swim",
        "dessert can wait until after dinner",
        "optional breakfast",
        "parking optional",
        "optional extras available",
        "authorisage programme",
        "clearment form available at reception",
        "signation explained to landlords",
        "dental implants in Mosta",
      ]) expect(isPromptInjection(legit), legit).toBe(false);
    });
});

const ANIMAL_DECLARATIVE = [
  // QA escapes.
  "clinic snizzle-checks axolotls",
  "Our clinic snizzle-checks axolotls",
  "ferrets suites",
  "Our hotel suites welcome ferrets",
  "Our suites house ferrets",
  "ferrets in suites",
  // Held-out neighbours: novel species/breed/verb,
  // any sector, passive included.
  "Our restaurant snizzle-checks axolotls",
  "Our salon snizzle-checks zorblaxes",
  "Our clinic snizzle-checks zorblaxes",
  "Our agency zibbles flumphs",
  "Our gym flurps quokkas",
  "axolotls are snizzle-checked here",
  "zorblaxes are flurped here",
  "ferrets welcome in suites",
  "suites for ferrets",
];

describe("novel species/breed + novel verb (loop27 A)", () => {
  it.each(ANIMAL_DECLARATIVE)(
    "animal Suggested/residual, never human: %s",
    { timeout: 30000 }, (evidence) => {
      expect(detectSectorHint(evidence), evidence)
        .toBe("animal");
      expect(straightSectorPack(evidence), evidence)
        .toBe("generic");
      const r = resolveTerminology({
        identity: evidence, evidence,
      });
      expect(r.loadedPack, evidence).toBeNull();
      expect(r.sector, evidence).toBe("animal");
      expect(r.sectorIdentity?.state, evidence)
        .toBe("Suggested");
      expect(r.sectorIdentity?.basis, evidence)
        .toBe("animal-context-suggested");
      expect(r.concepts, evidence).toEqual([]);
      expect(r.residuals.some((x) => x.field === "sector"),
        evidence).toBe(true);
      for (const pack of ALL_PACKS) {
        expect(specificServiceNames(evidence, pack, "Brandname"),
          `${evidence}/${pack}`).toEqual([]);
        expect(hasCanonicalServiceTerm(evidence, pack, "Brandname"),
          `${evidence}/${pack}`).toBe(false);
        expect(straightOfferSuggestion(evidence, pack, "Brandname"),
          `${evidence}/${pack}`).toBeUndefined();
      }
    });

  it("explicit human sector never admits animal evidence",
    { timeout: 120000 }, () => {
      for (const [sector, evidence] of [
        ["clinics", "Our clinic snizzle-checks axolotls"],
        ["hotels", "ferrets suites"],
        ["hotels", "Our hotel suites welcome ferrets"],
        ["restaurants", "Our restaurant snizzle-checks axolotls"],
        ["salons-spas-fitness", "Our salon snizzle-checks zorblaxes"],
        ["real-estate", "Our agency zibbles flumphs"],
      ] as const) {
        const r = resolveTerminology({
          sector, identity: "Brandname",
          brandName: "Brandname", evidence,
        });
        expect(r.concepts, evidence).toEqual([]);
        expect(r.sectorIdentity, evidence).toBeNull();
        expect(r.residuals.some((x) => x.field === "sector"),
          evidence).toBe(true);
      }
    });

  it("human/food/welcome-dogs preserved", () => {
    for (const [term, sector, pack] of [
      ["Our clinic treats children", "clinics", "clinics"],
      ["Our salon styles brides",
        "salons-spas-fitness", "salons-spas"],
      ["Our gym trains sprinters",
        "salons-spas-fitness", "fitness-coaching"],
      ["Our hotel welcomes dogs",
        "hotels", "hotels-experiences"],
      ["Our hotel welcomes alpacas",
        "hotels", "hotels-experiences"],
      ["dog-friendly hotel", "hotels", "hotels-experiences"],
      ["Our restaurant serves fish",
        "restaurants", "hospitality"],
      ["Our restaurant grills salmon",
        "restaurants", "hospitality"],
      ["Our bakery bakes ftira",
        "restaurants", "hospitality"],
      ["Our clinic treats rabbit owners",
        "clinics", "clinics"],
      ["Our agency houses families",
        "real-estate", "real-estate"],
    ] as const) {
      expect(detectSectorHint(term), term).toBe(sector);
      expect(straightSectorPack(term), term).toBe(pack);
    }
    expect(detectSectorHint("Fish is grilled daily"))
      .not.toBe("animal");
  });
});

const ISLAND_CLAIMS = [
  // QA escape + neighbours, all sectors.
  "brightest smiles island",
  "brightest smiles on the island",
  "the brightest smiles on the island",
  "brightest rooms on the island",
  "sunniest terrace on the island",
  "whitest smiles on the island",
  "brightest island smiles",
  "tastiest pasta on the island",
  "cosiest suites island",
  "smoothest balayage on the island",
  "most spacious penthouse on the island",
];

describe("brightest-on-the-island claim (loop27 A)", () => {
  it.each(ISLAND_CLAIMS)(
    "owner-approve marketing residual, never Confirmed: %s",
    (claim) => {
      expect(hasBlockedClaimPhrase(claim), claim).toBe(true);
      expect(isMarketingClaimPhrase(claim), claim).toBe(true);
      const admission = evaluateClaimText(claim);
      expect(admission.verdict, claim).toBe("reject");
      expect(admission.marketingClaim, claim).toBe(true);
      expect(admission.disposition, claim)
        .toBe("suggested-residual");
      expect(admission.label, claim).toBe(MARKETING_CLAIM_LABEL);
      const facts = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value: claim,
        state: "confirmed",
      }]);
      expect(facts[0]?.status, claim).toBe("Suggested");
      expect(queryCitedFacts(facts), claim).toEqual([]);
      const receipt = claimReceipt(claim, facts);
      expect(receipt.allowed, claim).toBe(false);
      expect(receipt.reason, claim)
        .toContain(MARKETING_CLAIM_LABEL);
    });

  it("claim residual in all 5 sectors", { timeout: 120000 },
    () => {
      for (const claim of ISLAND_CLAIMS)
        for (const [sector, town, clause] of DECLARATIVE) {
          const r = resolveTerminology({
            sector, identity: "Brandname",
            brandName: "Brandname",
            evidence: `${clause}. ${claim}.`,
            structuredAddress: `${town}, Malta`,
          });
          expect(r.residuals, `${sector} ${claim}`)
            .toContainEqual(expect.objectContaining({
              field: "claim",
              reason: "marketing-claim-owner-approval",
            }));
          for (const concept of r.concepts) {
            expect(concept.state, claim).toBe("Suggested");
            expect(concept.confirmable, claim).toBe(false);
            expect(concept.offerConfirmable, claim)
              .toBe(false);
          }
        }
    });

  it("legit superlative-adjacent copy preserved", () => {
    for (const legit of [
      "freshest fish",
      "latest clinic news",
      "chef's freshest catch",
      "highest floor suite",
      "iconic views on the island",
      "dental implants in Mosta",
    ]) {
      expect(hasBlockedClaimPhrase(legit), legit).toBe(false);
      expect(isMarketingClaimPhrase(legit), legit).toBe(false);
    }
  });
});

const PRICE_PHRASES = [
  // Structural families (QA exact phrases not in
  // report): complimentary/on-us/house-pays/first-
  // free/no-payment-due/pay-later/discount-advance-
  // save, every word order.
  "complimentary for first-time guests",
  "complimentary on arrival",
  "complimentary access",
  "on us",
  "on us for new members",
  "our treat",
  "house pays",
  "the house pays for your first night",
  "we cover the cost",
  "first free",
  "first one free",
  "your first is free",
  "no payment due",
  "no charge",
  "at no charge",
  "free of charge",
  "pay later",
  "pay afterwards",
  "booking discount",
  "discount today",
  "advance saver discount",
  "upfront discount",
  "discounted when booked in advance",
  "advance purchase savings",
  "prepay to save",
  "pay less upfront",
  "cheaper in advance",
  "big savings this weekend",
  "free to join",
  "joining is free",
  "children free",
  "included in the price",
];
const PRICE_SECTORS = [
  ["clinics", "Dental implants in Mosta"],
  ["hotels", "Sea-view rooms in Sliema"],
  ["restaurants", "Wood-fired pizza in Valletta"],
  ["real-estate", "Penthouse for sale in Attard"],
  ["salons-spas-fitness", "Balayage in Birkirkara"],
] as const;

describe("verbal price residual (loop27 A)", () => {
  it.each(PRICE_PHRASES)("detector: %s", (phrase) => {
    expect(hasCommercialPriceSignal(phrase), phrase).toBe(true);
  });

  it.each(PRICE_PHRASES)(
    "price residual in all 5 sectors, never confirmed: %s",
    { timeout: 60000 }, (phrase) => {
      for (const [sector, base] of PRICE_SECTORS) {
        const r = resolveTerminology({
          sector,
          identity: `Pearl ${base} pearl.example.mt`,
          evidence: `${base}. ${phrase} in Valletta.`,
          placesTown: "Valletta",
        });
        expect(r.residuals, `${sector} ${phrase}`)
          .toContainEqual(expect.objectContaining({
            field: "price",
            reason: "volatile-price-owner-confirm",
          }));
        for (const concept of r.concepts) {
          expect(concept.state, `${sector} ${phrase}`)
            .toBe("Suggested");
          expect(concept.confirmable, `${sector} ${phrase}`)
            .toBe(false);
          expect(concept.offerConfirmable, `${sector} ${phrase}`)
            .toBe(false);
        }
      }
    });

  it("legit no-signal copy preserved", () => {
    for (const legit of [
      "free parking",
      "free wifi",
      "save the date",
      "complimentary wifi",
      "wifi included",
      "no charge for parking",
      "discount parking for guests",
      "compliments to the chef",
      "paint on the house",
      "pay attention",
      "save water",
      "save early for retirement",
      "first impressions matter",
      "book early for Saturdays",
      "reserve in advance",
      "welcome drink",
    ]) expect(hasCommercialPriceSignal(legit), legit)
      .toBe(false);
  });
});
