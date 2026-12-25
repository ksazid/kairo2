/** Fixloop28 Slice B (actor/host cues, builder):
 *  supplier/manufacturer/tourism board/booking
 *  platform/guest/diner/blogger/developer/
 *  architect/seller/portal/delivery/client-selfie
 *  stock shapes labelled stock, never owner
 *  "Your photo", person tail included, all
 *  sectors/surfaces (caption/attribution/
 *  structured source+provider/refs/JSON/scrub);
 *  virtual/digital host/stylist, digitally
 *  simulated, CGI render ai, never owner/stock;
 *  virtualPresenter parity retained; owner ONLY
 *  explicit upload/replace proven ref, legit
 *  person/camera/in-house relief only with no
 *  external/AI cue; successor migration 0091
 *  single-source generated (0066-0090
 *  byte-identical). Local only, hybrid flag OFF,
 *  builder not QA. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AI_CUE_DISCLOSURE, EXTERNAL_CUE_STOCK,
  acquisitionLabelClass, attributionIndicatesAi,
  captionWithoutStockAttribution,
  contentWithoutStockAttribution, isExplicitAiValue,
  mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceFromRefs,
  mediaSourceLabel, normalizeMediaSource,
  resolveMediaSource, stockAttributionFromCaption,
} from "./media-source";

const SECTORS = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta",
  "Penthouse for sale in Attard",
  "Balayage in Birkirkara",
];
const ownerRefs = [{ id: "o", kind: "image", source: "uploaded" }];
const stockRefs = [{ id: "s", kind: "image", source: "stock" }];
const unknownRefs = [{ id: "x", kind: "image" }];

const STOCK_SHAPES = [
  "Supplier photo", "Supplier image", "Supplier's photo",
  "Photo from supplier", "Photo supplied by supplier",
  "Supplier-supplied photo", "Our supplier photo",
  "Credit: supplier", "Supplier: Jane Doe",
  "Manufacturer photo", "Manufacturer image",
  "Manufacturer's photo", "Photo by manufacturer",
  "Image from the manufacturer",
  "Tourism board photo", "Tourism board image",
  "Photo from tourism board",
  "Courtesy of tourism board",
  "Tourist board image",
  "Booking platform photo", "Booking platform image",
  "Photo via booking platform",
  "Image from a booking platform",
  "Booking.com photo", "Airbnb listing photo",
  "TripAdvisor image",
  "Guest photo", "Guest selfie", "Guest's selfie",
  "Guest-submitted photo", "Photo by guest",
  "Selfie from a guest", "Hotel guest photo",
  "Diner photo", "Diner selfie", "Diner's photo",
  "Photo by diner", "Food blogger photo",
  "Blogger photo", "Blogger's photo",
  "Photo from blogger", "Travel blogger image",
  "Developer photo", "Developer image",
  "Property developer photo", "Photo from developer",
  "Developer showroom photo",
  "Architect photo", "Architect render",
  "Architect's render", "Architect visualisation",
  "Photo by architect",
  "Seller photo", "Seller image", "Seller's photo",
  "Photo from seller", "Property seller photo",
  "Portal photo", "Portal listing photo",
  "Listing portal image", "Photo from the portal",
  "Delivery photo", "Delivery partner photo",
  "Delivery rider photo", "Delivery app image",
  "Photo from delivery partner", "Courier photo",
  "Client selfie", "Client's selfie",
  "Client selfies", "Selfie by client",
  "Selfie from a client", "Client-submitted selfie",
  "Customer selfie", "Visitor photo",
  "supplierPhoto", "manufacturerImage",
  "tourismBoard", "bookingPlatform", "guestPhoto",
  "guestSelfie", "dinerPhoto", "bloggerPhoto",
  "developerPhoto", "architectPhoto", "sellerPhoto",
  "portalPhoto", "deliveryPhoto", "clientSelfie",
];
const AI_SHAPES = [
  "Virtual host", "Digital host", "Virtual hostess",
  "Virtual stylist", "Digital stylist",
  "Virtual host image", "Digital stylist video",
  "Host: virtual", "Stylist: digital",
  "Host is virtual", "Stylist is digital",
  "Our virtual host",
  "Digitally simulated", "Digitally simulated image",
  "Digitally simulated room", "Digitally rendered",
  "Simulated image", "Simulated photo",
  "CGI render", "CGI visual", "CGI-rendered image",
  "CGI render of the penthouse", "Rendered in CGI",
  "Render: CGI",
  "Virtual presenter", "virtualPresenter",
  "virtualHost", "digitalHost", "virtualStylist",
  "digitalStylist", "digitallySimulated",
  "simulatedImage", "cgiRender", "cgi_render",
  "virtual_host", "digitally_simulated",
];

describe("actor external cue stock (loop28 B)", () => {
  it.each(STOCK_SHAPES)(
    "%s stock, never owner/ai, every surface", (shape) => {
      expect(acquisitionLabelClass(shape)?.kind, shape)
        .toBe("stock");
      expect(attributionIndicatesAi(shape), shape).toBe(false);
      expect(isExplicitAiValue(shape), shape).toBe(false);
      expect(normalizeMediaSource(shape), shape).toBe("stock");
      expect(mediaSourceFromAttribution(shape).mediaSource,
        shape).toBe("stock");
      expect(mediaSourceFromPersistedRecord(
        { provider: shape, source: "uploaded", kind: "image" }),
        shape).toBe("stock");
      expect(mediaSourceFromPersistedRecord(
        { source: shape, kind: "image" }), shape).toBe("stock");
      for (const base of SECTORS) {
        for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
          const info = resolveMediaSource({
            caption: `${base}\n${shape}`, hasMedia: true,
            mediaSource: "owner", refs,
          });
          expect(info.mediaSource, `${base} ${shape}`)
            .toBe("stock");
          expect(mediaSourceLabel(info), shape)
            .toContain("Sample imagery");
          expect(mediaSourceLabel(info), shape)
            .not.toBe("Your photo");
        }
        expect(resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs: [],
        }).mediaSource, shape).toBe("none");
        expect(captionWithoutStockAttribution(
          `${base}\n${shape}`), shape).toBe(base);
      }
      expect(stockAttributionFromCaption(
        `Brunch\n${shape}`), shape).toBeDefined();
      expect(mediaSourceFromRefs(
        ownerRefs, "owner", shape, "Brunch").mediaSource,
        shape).toBe("stock");
    }, 30000);
});

describe("host/simulated/CGI AI cue (loop28 B)", () => {
  it.each(AI_SHAPES)("%s ai, never owner/stock", (shape) => {
    expect(acquisitionLabelClass(shape)?.kind, shape).toBe("ai");
    expect(attributionIndicatesAi(shape), shape).toBe(true);
    expect(isExplicitAiValue(shape), shape).toBe(true);
    expect(normalizeMediaSource(shape), shape).toBe("ai");
    expect(mediaSourceFromAttribution(shape).mediaSource,
      shape).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: shape, source: "uploaded", kind: "image" }),
      shape).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { source: shape, kind: "image" }), shape).toBe("ai");
    for (const base of SECTORS) {
      for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
        const info = resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs,
        });
        expect(info.mediaSource, `${base} ${shape}`).toBe("ai");
        expect(mediaSourceLabel(info), shape).toBe("AI image");
      }
      expect(resolveMediaSource({
        caption: `${base}\n${shape}`, hasMedia: true, refs: [],
      }).mediaSource, shape).toBe("none");
      expect(captionWithoutStockAttribution(
        `${base}\n${shape}`), shape).toBe(base);
    }
    expect(mediaSourceFromRefs(
      ownerRefs, "owner", shape, "Brunch").mediaSource,
      shape).toBe("ai");
    expect(resolveMediaSource({
      caption: `Brunch\nSample imagery · ${shape}`,
      hasMedia: true, mediaSource: "stock",
      refs: stockRefs,
    }).mediaSource, shape).toBe("ai");
  }, 30000);
});

describe("JSON actor/host keys (loop28 B)", () => {
  it("cue keys stock/ai over owner refs, scrubbed", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ supplier: "Jane Doe" }, "stock"],
      [{ manufacturer: "Jane Doe" }, "stock"],
      [{ tourismBoard: "Jane Doe" }, "stock"],
      [{ bookingPlatform: "Jane Doe" }, "stock"],
      [{ guest: "Jane Doe" }, "stock"],
      [{ diner: "Jane Doe" }, "stock"],
      [{ blogger: "Jane Doe" }, "stock"],
      [{ developer: "Jane Doe" }, "stock"],
      [{ architect: "Jane Doe" }, "stock"],
      [{ seller: "Jane Doe" }, "stock"],
      [{ portal: "Jane Doe" }, "stock"],
      [{ delivery: "Jane Doe" }, "stock"],
      [{ client: "Jane Doe" }, "stock"],
      [{ clientSelfie: "Jane Doe" }, "stock"],
      [{ guestSelfie: "Jane Doe" }, "stock"],
      [{ credit: "Tourism board" }, "stock"],
      [{ caption: "Client selfie" }, "stock"],
      [{ media: { supplier: "Jane Doe" } }, "stock"],
      [{ virtualHost: "Velmora" }, "ai"],
      [{ digitalStylist: "Velmora" }, "ai"],
      [{ host: "virtual" }, "ai"],
      [{ stylist: "digital" }, "ai"],
      [{ digitallySimulated: "Velmora" }, "ai"],
      [{ cgiRender: "Velmora" }, "ai"],
      [{ virtualPresenter: "Velmora" }, "ai"],
      [{ credit: "Virtual host" }, "ai"],
      [{ note: "Digitally simulated" }, "ai"],
      [{ caption: "CGI render" }, "ai"],
    ];
    for (const base of SECTORS) {
      for (const [extra, expected] of cases) {
        const doc = JSON.stringify({ caption: base, ...extra });
        for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
          expect(resolveMediaSource({
            caption: doc, hasMedia: true, refs,
            mediaSource: "owner",
          }).mediaSource, doc).toBe(expected);
        }
        expect(resolveMediaSource({
          caption: doc, hasMedia: true, refs: [],
        }).mediaSource, doc).toBe("none");
        expect(contentWithoutStockAttribution(doc), doc)
          .not.toMatch(/Jane Doe|Velmora|Tourism board|Client selfie|Virtual host|Digitally simulated|CGI render/i);
      }
    }
    const site = JSON.stringify({
      caption: SECTORS[0], website: "https://example.com" });
    expect(resolveMediaSource({
      caption: site, hasMedia: true, refs: ownerRefs,
      mediaSource: "owner",
    }).mediaSource).toBe("owner");
    expect(contentWithoutStockAttribution(site))
      .toContain("example.com");
  }, 30000);
});

describe("owner only explicit upload proof (loop28 B)", () => {
  it("proven upload/brand refs + legit relief preserved", () => {
    for (const base of SECTORS) {
      expect(resolveMediaSource({ caption: base,
        hasMedia: true, mediaSource: "owner",
        refs: ownerRefs }).mediaSource).toBe("owner");
      expect(resolveMediaSource({ caption: base,
        hasMedia: true, mediaSource: "owner",
        refs: unknownRefs }).mediaSource).toBe("stock");
      for (const line of ["Photo by Jane Doe",
        "Creator: Jane Doe", "Software: Photoshop",
        "Camera: Sony A7 IV", "Made with love",
        "Our host", "Our stylist", "Virtual tour",
        "Virtual tour of the hotel",
        "Digital camera image",
        "Client photo by our team",
        "Architect photo by our team",
        "Supplier photo by our team",
        "Courtesy of our team", "Thanks to our team",
        "Delivery: 30-45 mins",
        "Free delivery in Mosta",
        "Simulated leather sofa",
        "AI image is never used here",
        "Virtual host is never used here",
        "Not a virtual host",
        "No CGI render here"]) {
        const info = resolveMediaSource({
          caption: `${base}\n${line}`, hasMedia: true,
          mediaSource: "owner", refs: ownerRefs,
        });
        expect(info.mediaSource, line).toBe("owner");
        expect(mediaSourceLabel(info), line).toBe("Your photo");
        expect(captionWithoutStockAttribution(
          `${base}\n${line}`), line).toContain(line);
      }
    }
    expect(mediaSourceFromPersistedRecord(
      { source: "brand-asset", provider: "manual",
        kind: "image" })).toBe("brand");
    expect(mediaSourceFromPersistedRecord(
      { source: "uploaded", kind: "image" })).toBe("owner");
    expect(mediaSourceFromAttribution("Your photo")
      .mediaSource).toBe("stock");
  }, 30000);
});

describe("SQL 0091 actor/host parity (loop28 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0091_content_version_media_source_genai_actor_host_parity.sql",
    import.meta.url), "utf8");
  it("single-source cue patterns + successor header", () => {
    expect(EXTERNAL_CUE_STOCK).toContain("supplier");
    expect(EXTERNAL_CUE_STOCK).toContain("tourism");
    expect(EXTERNAL_CUE_STOCK).toContain("selfie");
    expect(AI_CUE_DISCLOSURE).toContain("host");
    expect(AI_CUE_DISCLOSURE).toContain("simulated");
    for (const shape of ["supplier", "manufacturer",
      "tourism", "booking", "guest", "diner",
      "blogger", "developer", "architect", "seller",
      "portal", "delivery", "client", "selfie",
      "host", "stylist", "simulated", "cgi",
      "virtualpresenter", "virtualhost"]) {
      expect(sql, shape).toContain(shape);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("loop28 Slice B");
    expect(sql).toContain("0066-0090 are left byte-identical");
    expect(sql).toContain(
      "0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084 + 0085 + 0086 + 0087 + 0088 + 0089 + 0090 + 0091");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("media_source_bare_ai_snapshot");
    expect(sql).toContain("b.origin = 'guard'");
    expect(sql).toContain("Hybrid flag OFF is a");
  });
});
