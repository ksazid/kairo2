/**
 * Specificity wiring (2026-12-21, shadow 25/25 first in
 * ~/workspace/specificity-wiring-shadow). Live consumer for sector
 * Brand Brain: slots map onto live Brand fields with receipts,
 * residual questions are NAMED (max 3) in the existing setup panel,
 * answering confirms geography/offers/services so freePosts drafts
 * regenerate with location/service/price. Suggested never enters
 * drafts before owner answer; nothing auto-confirms. Old unnamed
 * residual count path preserved commented in callers, not deleted.
 */
import { evaluateSectorBrandBrain, type SectorBrandBrain } from "./sector-brand-brain";
import {
  OFFER_CLUSTERS,
  canonicalTermOccurrences,
  hasCanonicalServiceTerm, identityEvidenceText, isFragmentServicePhrase,
  isGenericServicePhrase, isListingFragmentValue,
  isTemplateServicePhrase, isUnevidencedClusterOffer, offerTokens,
  clauseResidueTokens, hasBracketResidue, isIdentityShapedClause,
  isStreetMarkerToken, primaryOfferCluster,
  stripBrandNamePrefix, stripSectorLabels,
  structuredAddressLocalities, valueResidueTokens,
} from "./straight-path";
import { formatPriceProvenance, normalizePriceProvenance, parsePriceProvenance, stripPriceProvenance } from "./price-provenance";
import { AUDIENCE_BY_PACK, parseTypedFactReceipt, sanitizeAudienceValue } from "./typed-fact";
import { resolveTerminology, type TerminologyResult } from "./terminology-resolver";
import {
  hasConjunctionFragmentEdge, MALTA_TOWNS,
} from "./terminology-packs";
import { localitiesIn, deglueBrandName, evaluateClaimText, hasBlockedClaimPhrase, isMarketingClaimPhrase, MARKETING_CLAIM_LABEL, hasGarbleClause, isClaimFieldKey, isGluedNameGarble, isPriceGarble, isTaglineOrNavJunk, normalizeTownName, repairTextEncoding, suppressGarbleClauses, suppressPriceFragments } from "./extraction-quality-gate";
export { deglueBrandName, isTaglineOrNavJunk, normalizeTownName };
export { evaluateClaimText, hasGarbleClause, isClaimFieldKey, isMarketingClaimPhrase, isPriceGarble, MARKETING_CLAIM_LABEL, suppressGarbleClauses };
export type { ClaimAdmission } from "./extraction-quality-gate";
export {
  hasGarbleToken, isGarbleClaimPhrase, isGarbleToken, isTruncatedFinalToken,
  isTruncatedToken, repairGarblePhrase, repairGarbleText, repairGarbleToken,
} from "./extraction-quality-gate";
export { sanitizeAudienceValue } from "./typed-fact";
import {
  classifyPublicContact, confirmedContactProblem,
  confirmedPublicContact, publicContactSourceFromField,
} from "./public-contact";
export {
  classifyPublicContact, confirmedPublicContact,
  packetPublicContacts, publicContactCta,
  type PublicContactCta, type PublicContactSource,
} from "./public-contact";
export { formatPriceProvenance, hasProvenancedPrice, normalizePriceProvenance, parsePriceProvenance, priceContext, pricedOfferCompatible, type PriceContext } from "./price-provenance";
import type {
  SemanticSentenceRoute,
} from "./semantic-evidence-config";
export { categoryExpertiseLabel, identityFirstOfferOptions, primaryOfferCluster } from "./straight-path";

export interface WiringField {
  fieldKey: string; value: string; state: string; section?: string; version?: number;
  evidenceQuote?: string;
  /** Explicit caller-asserted town provenance (fix-loop6 A.3):
   *  structured-address provenance is granted ONLY by this
   *  explicit field or an explicit identity.address /
   *  context structuredAddress caller field — never by
   *  evidenceQuote text, however address-shaped or labelled. */
  townProvenance?: "structured-address" | "places";
  /** Owning brand when known: foreign-brand fields are rejected
   *  by draft/residual consumers (fresh f069237 cross-brand). */
  brandId?: string;
}


/** Dedicated website-domain writer (fix-loop4 QA f9db1f9 B.2
 *  integration): competitor-host authority reads ONLY a
 *  confirmed identity.website field, so the writer must exist
 *  or brand photos fall back to labelled stock. The writer
 *  takes a confirmed structured website domain ONLY — an
 *  existing confirmed identity.website single URL/domain, or a
 *  context websiteUrl the caller marks owner-confirmed
 *  (structured onboarding input). Free-text identity.* fields
 *  (description/contact/offers/geography/name/category) are
 *  NEVER scanned: a rival/partner URL mentioned there must not
 *  self-certify that host. Shared CDN/social hosts are not a
 *  brand website domain. No confirmed structured domain =>
 *  no field => honest stock/residual fallback. */
export const BRAND_WEBSITE_FIELD_KEY = "identity.website";
/* Shared-host default-deny by REGISTRABLE domain ownership
   (QA 4e9ec08 Slice B): tiktok/x/linkedin/tripadvisor/
   booking/linktr.ee/storage.googleapis/s3.amazonaws/
   firebasestorage persisted as confirmed identity.website
   and a rival photo on the same platform rendered "Your
   photo". Ownership is structural, not a host list:
   - the registrable domain (public suffix + one label) is
     the ownership unit; a platform registrable domain
     (social / booking / review / link-in-bio / storage /
     CDN / site-builder / marketplace / directory) is shared
     by every tenant on a path or subdomain, so it can never
     certify this brand, whatever subdomain/path was entered;
   - a distinctive platform label denies under any TLD
     (tripadvisor.co.uk, tiktok.*), and a registrable label
     that is itself a generic platform word (booking.*,
     sites.*, storage.*, links.*) denies by shape;
   - a tenant shape <tenant>.<platform-label>.<domain>
     (pearl.storage.example.com, pearl.sites.example.com)
     denies even when the platform domain is unknown;
   - only a registrable domain the brand itself can own
     (pearldental.mt, pearldental.com.mt, shop.pearldental.mt)
     confirms. Trailing-dot FQDNs normalise.
   OLD PATH DISABLED: 16-host suffix list — every other
   shared platform confirmed as brand-owned. */
const PLATFORM_REGISTRABLE_DOMAINS = new Set((
  // Social / video / messaging / publishing platforms.
  "tiktok.com x.com twitter.com linkedin.com instagram.com facebook.com "
  + "fb.com meta.com threads.net snapchat.com pinterest.com youtube.com "
  + "youtu.be vimeo.com twitch.tv discord.com discord.gg telegram.org t.me "
  + "whatsapp.com wa.me messenger.com reddit.com quora.com medium.com "
  + "substack.com wordpress.com blogger.com blogspot.com tumblr.com "
  + "flickr.com behance.net dribbble.com soundcloud.com spotify.com "
  + "google.com googleapis.com gstatic.com googleusercontent.com "
  + "microsoft.com amazon.com apple.com adobe.com github.com gitlab.com "
  // Travel / booking / review / delivery / appointment platforms.
  + "booking.com tripadvisor.com airbnb.com expedia.com hotels.com vrbo.com "
  + "agoda.com kayak.com skyscanner.net trivago.com opentable.com "
  + "thefork.com deliveroo.com ubereats.com bolt.eu wolt.com trip.com "
  + "yelp.com yell.com trustpilot.com glassdoor.com indeed.com "
  + "fresha.com treatwell.com booksy.com vagaro.com mindbodyonline.com "
  + "classpass.com eventbrite.com meetup.com calendly.com setmore.com "
  + "simplybook.me bookeo.com resmio.com quandoo.com fresha.co.uk "
  // Link-in-bio / profile platforms.
  + "linktr.ee linktree.com beacons.ai bio.link linkin.bio campsite.bio "
  + "taplink.cc solo.to allmylinks.com carrd.co about.me flow.page "
  + "linkpop.com shor.by later.com hootsuite.com buffer.com "
  // Storage / CDN / cloud tenant suffixes.
  + "amazonaws.com firebasestorage.app firebaseapp.com web.app appspot.com "
  + "cloudfront.net akamaized.net akamaihd.net cloudinary.com imagekit.io "
  + "imgix.net fastly.net azureedge.net windows.net digitaloceanspaces.com "
  + "linodeobjects.com backblazeb2.com wasabisys.com supabase.co supabase.in "
  + "vercel.app netlify.app pages.dev workers.dev github.io gitlab.io "
  + "herokuapp.com azurewebsites.net cloudfunctions.net run.app fly.dev "
  + "railway.app onrender.com repl.co replit.dev glitch.me surge.sh now.sh "
  + "deno.dev webflow.io wixsite.com squarespace.com weebly.com "
  + "strikingly.com godaddysites.com wp.com shopify.com myshopify.com "
  + "bigcartel.com ecwid.com square.site squarespace-cdn.com wixstatic.com "
  + "staticflickr.com ytimg.com twimg.com fbcdn.net cdninstagram.com "
  + "unsplash.com pexels.com pixabay.com shutterstock.com gettyimages.com "
  + "istockphoto.com ebay.com etsy.com aliexpress.com notion.site notion.so "
  + "gitbook.io readme.io framer.website bubbleapps.io glide.page softr.app "
  + "wix.com godaddy.com namecheap.com hostinger.com bluehost.com siteground.com "
  // QA de6323e B: 32 fresh shared hosts confirmed ownable —
  // social/federated, profile/link, creator-commerce, food,
  // file/image and CDN tenant platforms.
  + "mastodon.social mastodon.online mstdn.social bsky.app bsky.social "
  + "threads.com g.page business.site stan.store gumroad.com zomato.com "
  + "glovoapp.com glovo.com dropbox.com imgur.com r2.dev "
  + "cloudflarestorage.com b-cdn.net patreon.com ko-fi.com "
  + "buymeacoffee.com bandcamp.com mixcloud.com anchor.fm podbean.com "
  + "buzzsprout.com teachable.com thinkific.com kajabi.com podia.com "
  + "circle.so slack.com airtable.com typeform.com jotform.com goo.gl "
  + "bit.ly tinyurl.com canva.com canva.site figma.com framer.app "
  + "squareup.com toasttab.com chownow.com doordash.com grubhub.com "
  + "just-eat.com takeaway.com foodora.com talabat.com swiggy.com "
  + "sevenrooms.com resy.com exploretock.com viator.com getyourguide.com "
  + "klook.com headout.com tiqets.com feverup.com ticketmaster.com "
  + "hostelworld.com lastminute.com loveholidays.com zenoti.com "
  + "phorest.com timely.com acuityscheduling.com linkfire.com "
  + "toneden.io hypeddit.com onlyfans.com fansly.com "
  // QA 75a6f1d B: duda.co tenant shared host confirmed
  // ownable. Site-builder / tenant-host class: the
  // registrable domain is the builder's, every tenant
  // sits on a subdomain/path, so it can never certify
  // this brand. Distinctive builder labels deny under
  // any TLD below; a brand's own registrable domain
  // (pearldental.co, pearldental.mt) still confirms.
  + "duda.co duda.com jimdo.com jimdofree.com jimdosite.com "
  // QA 4b9b08a B: pearl.tilda.ws tenant confirmed 51/52.
  // Tilda tenant hosts sit on <tenant>.tilda.ws; the
  // registrable domain is the builder's, never the
  // brand's. Distinctive builder label denies any TLD
  // below; own pearldental.ws still confirms.
  + "tilda.ws tilda.cc tilda.com "
  + "site123.me site123.com webador.com mozello.com "
  + "ucraft.net ucraft.com cargo.site format.com "
  + "pixpa.com smugmug.com zenfolio.com photoshelter.com "
  + "crevado.com dunked.com portfoliobox.net carbonmade.com "
  + "beehiiv.com convertkit.com mailchimp.com hubspot.com "
  + "salesforce.com zoho.com odoo.com monday.com ghost.io "
  // QA 9270369 B: pearl.dorik.io / transistor.fm /
  // captivate.fm / siter.io tenants confirmed ownable.
  // Site-builder + podcast-host tenant class: the
  // registrable domain is the platform's, every tenant
  // sits on a subdomain, so it can never certify a brand.
  // Distinctive platform labels deny under any TLD below;
  // a brand's own registrable domain still confirms.
  + "dorik.io dorik.com siter.io siter.com transistor.fm "
  + "captivate.fm simplecast.com libsyn.com spreaker.com "
  + "podomatic.com fireside.fm rss.com podpage.com "
  + "brizy.io brizy.com nicepage.com webwave.me yola.com "
  + "webs.com homestead.com mobirise.com "
  // QA 5c718e5 B: typedream/castos/flodesk apex shared
  // platforms confirmed ownable. Site-builder / podcast /
  // email-marketing tenant class: the registrable domain
  // is the platform's, every tenant sits on a subdomain
  // or path, so the apex can never certify a brand.
  // Distinctive platform labels deny under any TLD below;
  // a brand's own registrable domain still confirms.
  + "typedream.com typedream.app castos.com castos.fm "
  + "flodesk.com flodesk.page mailerlite.com brevo.com "
  + "sendinblue.com campaignmonitor.com constantcontact.com "
  + "aweber.com getresponse.com activecampaign.com "
  + "omnisend.com klaviyo.com iterable.com buttondown.com "
  + "tinyletter.com redcircle.com podigee.com acast.com "
  + "megaphone.fm chartable.com podchaser.com "
  + "unicornplatform.com webstudio.is teleporthq.io "
  + "flutterflow.io adalo.com thunkable.com weweb.io "
  + "builder.io contentful.com storyblok.com prismic.io "
  + "hygraph.com super.so relume.io locofy.ai animaapp.com "
  + "youcanbook.me timetap.com appointy.com savvycal.com "
  + "tidycal.com oncehub.com checkfront.com fareharbor.com "
  + "rezdy.com bokun.io trekksoft.com regiondo.com "
  + "xola.com tickettailor.com pretix.eu fienta.com "
  + "humanitix.com trybooking.com billetto.com "
  + "lemonsqueezy.com paddle.com vinted.com depop.com "
  + "poshmark.com mercari.com offerup.com craigslist.org "
  + "gumtree.com temu.com shein.com wish.com "
  // QA 03b9af0 B shared-platform apex leaks 16:
  // webflow/framer/bubble/softr/glide/notion/carrd/
  // beacons/substack/vercel/netlify/heroku/firebase/
  // gitbook/mindbody apex confirmed ownable. The
  // registrable domain is the platform's, every tenant
  // sits on a subdomain/path, so apex + tenant
  // subdomains deny; a brand's own registrable domain
  // (pearldental.mt, bubble.mt, glide.mt) still
  // confirms -- generic words bubble/glide deny only
  // on their platform domains, distinctive labels
  // deny under any TLD below.
  + "webflow.com webflow.io framer.com framer.website "
  + "framer.app bubble.io bubbleapps.io softr.io "
  + "softr.app glideapps.com glide.page glide.com "
  + "notion.so notion.site notion.com carrd.co "
  + "carrd.com beacons.ai beacons.page substack.com "
  + "vercel.app vercel.com netlify.app netlify.com "
  + "herokuapp.com heroku.com firebaseapp.com "
  + "firebase.com web.app gitbook.io gitbook.com "
  + "mindbody.io mindbodyonline.com mindbody.com "
  // QA 6dfffc7 B tenant apex leaks: replit.app/dev,
  // streamlit.app and hf.space apex confirmed ownable
  // (tenant subdomains already denied by shape). The
  // registrable domain is the platform's, every tenant
  // sits on a subdomain/path, so apex + tenant deny;
  // a brand's own registrable domain still confirms.
  + "replit.app replit.dev replit.com repl.co "
  + "streamlit.app streamlit.io hf.space huggingface.co "
  // QA bb66961 B tenant/shared hosts denied fail:
  // render/codepen/codesandbox/stackblitz/super.site/
  // typepad/livejournal apex confirmed ownable.
  // Code-playground, site-builder and blog-platform
  // tenant class: registrable domain is the
  // platform's, every tenant on subdomain/path, so
  // apex + tenant deny. Generic words render/super
  // deny only on exact platform domains (render.mt /
  // super.mt own domains still confirm); distinctive
  // labels deny under any TLD below.
  + "render.com codepen.io codepen.com codesandbox.io "
  + "codesandbox.com stackblitz.com stackblitz.io "
  + "super.site typepad.com typepad.co.uk "
  + "livejournal.com livejournal.ru jsfiddle.net "
  + "jsbin.com observablehq.com dreamwidth.org"
).split(" "));
/* Distinctive platform labels deny under any TLD/suffix. */
const PLATFORM_REGISTRABLE_LABELS = new Set((
  "tiktok linkedin tripadvisor instagram facebook whatsapp telegram "
  + "snapchat pinterest youtube airbnb expedia deliveroo linktree "
  + "firebasestorage googleapis amazonaws cloudfront akamaized fbcdn "
  + "cdninstagram googleusercontent wixsite myshopify squarespace "
  + "wordpress blogspot appspot firebaseapp herokuapp azurewebsites "
  + "cloudinary shopify wixstatic unsplash pexels trustpilot eventbrite "
  + "calendly booksy fresha treatwell opentable "
  + "mastodon mstdn bsky threads gumroad zomato glovo glovoapp dropbox "
  + "imgur patreon bandcamp teachable thinkific kajabi airtable typeform "
  + "canva figma doordash grubhub viator getyourguide klook hostelworld "
  + "zenoti phorest stan cloudflarestorage "
  // QA 75a6f1d B builder labels under any TLD.
  + "duda jimdo jimdofree jimdosite site123 webador mozello tilda "
  + "ucraft strikingly pixpa smugmug zenfolio photoshelter "
  + "crevado dunked portfoliobox carbonmade beehiiv convertkit "
  + "mailchimp hubspot salesforce zoho odoo monday ghost "
  // QA 9270369 B builder/podcast tenant labels, any TLD.
  + "dorik siter transistor captivate simplecast libsyn "
  + "spreaker podomatic fireside podpage brizy nicepage "
  + "webwave yola webs homestead mobirise "
  // QA 5c718e5 B builder/podcast/email tenant labels.
  + "typedream castos flodesk mailerlite brevo "
  + "sendinblue campaignmonitor constantcontact aweber "
  + "getresponse activecampaign omnisend klaviyo iterable "
  + "buttondown tinyletter redcircle podigee acast "
  + "megaphone chartable podchaser unicornplatform "
  + "webstudio teleporthq flutterflow adalo thunkable "
  + "weweb contentful storyblok prismic hygraph relume "
  + "locofy youcanbookme timetap appointy savvycal "
  + "tidycal oncehub checkfront fareharbor rezdy bokun "
  + "trekksoft regiondo xola tickettailor pretix fienta "
  + "humanitix trybooking billetto lemonsqueezy paddle "
  + "vinted depop poshmark mercari offerup craigslist "
  + "gumtree temu shein "
  // QA 03b9af0 B distinctive shared-platform labels
  // deny under any TLD (webflow/framer/softr/notion/
  // carrd/beacons/substack/vercel/netlify/heroku/
  // firebase/gitbook/mindbody); bubble/glide are
  // generic brand words and deny only on the exact
  // platform registrable domains above.
  + "webflow framer softr glideapps bubbleapps notion "
  + "carrd beacons substack vercel netlify heroku "
  + "firebase gitbook mindbody mindbodyonline "
  // QA 6dfffc7 B distinctive tenant labels any TLD
  // (hf is short/generic and denies only on hf.space
  // above, never a brand's own hf.<ccTLD>).
  + "replit streamlit huggingface "
  // QA bb66961 B distinctive tenant labels any TLD.
  + "codepen codesandbox stackblitz typepad "
  + "livejournal jsfiddle jsbin observablehq dreamwidth"
).split(" "));
/* A registrable label that is itself a generic platform word
   is a shared host by shape (booking.mt, sites.com,
   storage.example, links.page), never one brand's domain. */
const GENERIC_PLATFORM_LABELS = new Set((
  "link links bio profile profiles page pages site sites website web app apps "
  + "cloud host hosting storage cdn assets media files uploads platform "
  + "portal directory listings marketplace booking bookings reservations "
  + "reviews social connect hub online digital places maps search business"
).split(" "));
/* Intermediate tenant-shape labels: <tenant>.<label>.<domain>. */
const TENANT_SHAPE_LABELS = new Set((
  "storage s3 blob cdn assets uploads static files media images photos "
  + "firebasestorage firebase apps app sites site pages page web host cloud "
  + "platform tenants clients customers users profiles links bio booking "
  + "shop store"
).split(" "));
/* Two-label public suffixes (com.mt, co.uk, com.au…): the
   registrable domain is suffix + one label. */
const SECOND_LEVEL_SUFFIXES = new Set((
  "co com org net ac gov edu sch nhs me plc ltd"
).split(" "));
export function registrableDomain(host: string): string | undefined {
  const labels = host.toLowerCase().replace(/\.+$/, "").split(".")
    .filter(Boolean);
  if (labels.length < 2) return undefined;
  const tld = labels[labels.length - 1]!;
  const suffixLabels = tld.length === 2
    && SECOND_LEVEL_SUFFIXES.has(labels[labels.length - 2]!) ? 2 : 1;
  if (labels.length <= suffixLabels) return undefined;
  return labels.slice(labels.length - suffixLabels - 1).join(".");
}
export function isSharedPlatformHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/\.+$/, "")
    .replace(/^www\./, "");
  const registrable = registrableDomain(normalized);
  if (!registrable) return true;
  if (PLATFORM_REGISTRABLE_DOMAINS.has(registrable)) return true;
  const registrableLabel = registrable.split(".")[0]!;
  /* QA 0835924 B tenant over-block: vercel.mt /
     netlify.mt are own registrable domains on the
     Malta ccTLD, exactly like bubble.mt / render.mt
     -- the distinctive-label any-TLD deny still
     covers the platform apexes (vercel.app/.com,
     netlify.app/.com, exact above) and tenant
     subdomains on them (pearl.vercel.app), and any
     other TLD spelling of the platform label. */
  /* Loop23 B safety: only the established own-.mt
     labels (vercel/netlify, incl. vercel.com.mt)
     relieve; other distinctive platform labels on
     .mt (replit.mt/streamlit.mt/heroku.mt) deny --
     a denied own domain is a coverage residual, a
     confirmed platform tenant is wrong-confirmed. */
  if ((registrableLabel === "vercel"
      || registrableLabel === "netlify")
    && registrable.endsWith(".mt"))
    return false;
  if (PLATFORM_REGISTRABLE_LABELS.has(registrableLabel)) return true;
  if (GENERIC_PLATFORM_LABELS.has(registrableLabel)) return true;
  /* Structural label shape (QA de6323e B): a registrable label
     carrying a platform component (b-cdn.net, pearl-storage.*,
     *-hosting.*) or a bare short code label (g.page, r2.dev)
     is a shared/tenant host by shape, not a proven brand
     domain. OLD PATH DISABLED: exact label set only. */
  if (registrableLabel.length <= 1) return true;
  if (registrableLabel.length <= 3 && /\d/.test(registrableLabel)) return true;
  if (registrableLabel.includes("cdn")
    || registrableLabel.includes("storage")
    || registrableLabel.includes("hosting")) return true;
  if (registrableLabel.split("-").some((part) =>
    GENERIC_PLATFORM_LABELS.has(part))) return true;
  // Tenant shape: labels beyond the registrable domain with a
  // platform/storage label between tenant and registrable.
  const labels = normalized.split(".");
  const beyond = labels.slice(0, labels.length - registrable.split(".").length);
  if (beyond.length >= 2
    && beyond.slice(1).some((label) => TENANT_SHAPE_LABELS.has(label))) return true;
  return false;
}
export function confirmedWebsiteDomain(value = ""): string | undefined {
  const single = value.trim();
  if (!single || /\s/.test(single)) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(single) ? single : `https://${single}`);
    if (url.username || url.password) return undefined;
    // Trailing-dot FQDN normalises to the same domain
    // (QA 4e9ec08: pearldental.mt. never confirmed/repaired).
    const host = url.hostname.toLowerCase().replace(/\.+$/, "")
      .replace(/^www\./, "");
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)) return undefined;
    if (host === "localhost" || host.endsWith(".localhost")
      || host.endsWith(".local") || host.endsWith(".internal")) return undefined;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return undefined;
    if (isSharedPlatformHost(host)) return undefined;
    /* DEFAULT DENY tenant shape (QA de6323e B): ownable only
       as a proven registrable brand domain shape. A subdomain
       beyond the registrable domain is a tenant slot on an
       unknown platform (brand.<platform>.*, brand.business.
       site, brand.r2.dev, brand.b-cdn.net) unless it is a
       single own-site function label (shop./book./menu.…).
       Asset subdomains (cdn./storage./assets.…) deny here too:
       a file host is not the brand website, whoever owns the
       registrable domain. (A photo ON cdn.<brand-domain>
       still matches the confirmed brand host by subdomain in
       template-media.) Branch/tenant subdomains re-enter as
       the registrable domain. OLD PATH DISABLED: any subdomain
       of an unlisted platform confirmed as brand-owned. */
    const registrable = registrableDomain(host);
    const beyond = host.split(".").slice(
      0, host.split(".").length - (registrable?.split(".").length ?? 0));
    const OWN_SITE_SUBDOMAINS = new Set([
      "shop", "store", "book", "booking", "appointments", "menu",
      "order", "orders", "en", "mt",
    ]);
    /* Single non-asset subdomain under a ccTLD registrable
       domain (apexclinic.example.mt, sliema.pearldental.mt)
       is an own-domain branch shape the owner can prove;
       a tenant subdomain under a generic TLD registrable
       (brand.<unknown-platform>.com/.social/.site/.dev)
       remains default-deny. Asset labels deny everywhere.
       QA 9270369 B: generic-use ccTLDs (.io/.fm/.co/.me/
       .tv/.cc/.ws/.gg/.sh/.ly/.to) are platform TLDs, not
       country branch shapes — pearl.<unknown>.io is a
       tenant slot exactly like pearl.<unknown>.com, so
       the branch allowance excludes them structurally,
       whatever platform sits on them. */
    const GENERIC_USE_CCTLDS = new Set([
      "io", "fm", "co", "me", "tv", "cc", "ws", "gg", "sh",
      "ly", "to", "gl", "im", "am", "ai", "app", "dev",
      /* QA 5c718e5 B tenant denied 57/72: generic ccTLD
         tenant leaks pearl.qorvia.st/vc/bz/mu/ag/sc/tc/
         vg/ms/lc/mn/as -- ccTLDs marketed generically are
         platform TLDs, not country branch shapes, so a
         tenant subdomain on them denies exactly like
         pearl.<unknown>.com. The brand's own registrable
         domain on the same ccTLD (pearldental.st) and
         own-site subdomains (shop.pearldental.st) still
         confirm; a branch subdomain under a real country
         ccTLD (sliema.pearldental.mt) still confirms. */
      "st", "vc", "bz", "mu", "ag", "sc", "tc", "vg",
      "ms", "lc", "mn", "as", "ac", "ad", "af", "al",
      "bi", "bo", "cd", "cf", "ci", "cm", "cx", "dj",
      "dm", "gs", "gy", "hn", "je", "ki", "la", "li",
      "lk", "md", "mw", "na", "nu", "pr", "pw", "sb",
      "sm", "so", "su", "tk", "tl", "tm", "tt", "vu",
      "yt", "zm", "ga", "gq", "gd", "gf", "gm", "gn",
      "gp", "gt", "gw", "hm", "ht", "jm", "kn", "ky",
      "mh", "mp", "mq", "mr", "mv", "nc", "nf", "nr",
      "pf", "pg", "pm", "pn", "re", "rw", "sj", "sl",
      "sr", "sz", "td", "tf", "tg", "tj", "tn", "tz",
      "va", "wf", "ye",
    ]);
    const ASSET_SUBDOMAINS = new Set([
      "storage", "cdn", "assets", "uploads", "static", "files",
      "images", "s3", "blob", "firebasestorage",
    ]);
    const registrableTld = registrable?.split(".").at(-1) ?? "";
    const ccTldBranch = beyond.length === 1
      && !ASSET_SUBDOMAINS.has(beyond[0]!)
      && registrableTld.length === 2
      && !GENERIC_USE_CCTLDS.has(registrableTld);
    if (beyond.length > 0
      && !(beyond.length === 1 && OWN_SITE_SUBDOMAINS.has(beyond[0]!))
      && !ccTldBranch)
      return undefined;
    /* Handle/profile/asset path shape on ANY host is a tenant
       slot, not a website domain: /@handle, /profile/<brand>,
       /company/<brand>, or a direct asset file. An own-domain
       page path (/book, /menu) still confirms the domain. */
    const segments = url.pathname.split("/").filter(Boolean)
      .map((segment) => {
        let decoded = segment;
        try { decoded = decodeURIComponent(segment); } catch { /* keep raw */ }
        return decoded.toLowerCase();
      });
    if (segments.some((segment) => segment.startsWith("@")))
      return undefined;
    if (segments[0] && ["profile", "profiles", "company", "companies",
      "user", "users", "people", "channel", "channels", "in"]
      .includes(segments[0])) return undefined;
    /* Tenant-shaped path on a shared/unknown host (QA ee2c703
       B: /u /biz /business /listing /merchant /seller /~
       /creator confirmed the apex): a tenant-slot segment
       followed by a tenant slug is a platform tenant page,
       whoever owns the registrable domain, so the apex can
       never certify as this brand's website (repair strips/
       replaces the invalid confirmed row). A locale prefix
       (/mt/biz/<slug>) is the same shape. A bare own-site
       page with no tenant slug (/business, /listings) is not
       a tenant slot and still confirms. OLD PATH DISABLED:
       profile/company/handle shapes only, tenant paths
       confirmed the shared apex. */
    const TENANT_PATH_SEGMENTS = new Set([
      "u", "biz", "business", "businesses", "listing", "listings",
      "merchant", "merchants", "seller", "sellers", "creator",
      "creators", "vendor", "vendors", "partner", "partners",
      "tenant", "tenants", "member", "members", "account",
      "accounts", "venue", "venues", "storefront", "shopfront",
      "brand", "brands", "host", "hosts", "provider", "providers",
    ]);
    const tenantAt = (index: number) =>
      TENANT_PATH_SEGMENTS.has(segments[index] ?? "")
      && segments.length > index + 1;
    if (tenantAt(0)) return undefined;
    if (/^[a-z]{2}(?:-[a-z]{2})?$/.test(segments[0] ?? "")
      && tenantAt(1)) return undefined;
    // Tilde tenant slot: /~<slug> or /~/<slug>.
    if (segments.some((segment) => segment.startsWith("~")
      && segment.length > 1)) return undefined;
    if (segments[0] === "~" && segments.length > 1) return undefined;
    if (/\.(?:jpe?g|png|gif|webp|svg|pdf|mp4|mov|zip)$/i
      .test(url.pathname)) return undefined;
    return host;
  } catch { return undefined; }
}
export interface WebsiteWriterContext {
  websiteUrl?: string;
  /** Caller assertion: websiteUrl is the owner-confirmed
   *  structured onboarding domain, not extracted free text. */
  websiteConfirmed?: boolean;
}
export function identityWebsiteField(
  fields: readonly WiringField[], context: WebsiteWriterContext = {},
): WiringField | undefined {
  const existing = fields.find((f) => f.fieldKey === BRAND_WEBSITE_FIELD_KEY
    && f.state === "confirmed");
  const host = confirmedWebsiteDomain(existing?.value ?? "")
    ?? (context.websiteConfirmed
      ? confirmedWebsiteDomain(context.websiteUrl ?? "") : undefined);
  if (!host) return undefined;
  return {
    fieldKey: BRAND_WEBSITE_FIELD_KEY, section: "identity",
    value: `https://${host}`, state: "confirmed",
    evidenceQuote: "Owner-confirmed structured website domain",
    ...(existing?.brandId ? { brandId: existing.brandId } : {}),
    ...(existing?.version ? { version: existing.version } : {}),
  };
}
/** Fields with the confirmed identity.website writer applied:
 *  replaces any inferred/stale website row with the single
 *  confirmed structured domain. Repair path (QA 4e9ec08): a
 *  confirmed-but-invalid website row (shared platform, prose,
 *  credentials) is REPLACEABLE — a valid structured context
 *  domain replaces it, and with no valid domain the invalid
 *  confirmed row is stripped from the projection so it never
 *  displays/certifies as the brand website and the owner can
 *  be re-asked. A valid confirmed row always wins.
 *  OLD PATH DISABLED: invalid confirmed row persisted forever
 *  and blocked every repair. */
export function withIdentityWebsiteField<T extends WiringField>(
  fields: readonly T[], context: WebsiteWriterContext = {},
): T[] {
  const writer = identityWebsiteField(fields, context);
  if (!writer) {
    return fields.filter((f) => !(f.fieldKey === BRAND_WEBSITE_FIELD_KEY
      && f.state === "confirmed"
      && !confirmedWebsiteDomain(f.value)));
  }
  return [
    ...fields.filter((f) => f.fieldKey !== BRAND_WEBSITE_FIELD_KEY),
    writer as T,
  ];
}

/** Slot -> live field. Hero/service slots share products-services;
 *  price slots share offers (channel+date provenance in the value). */
export const SLOT_FIELD_MAP: Record<string, { fieldKey: string; section: string }> = {
  name: { fieldKey: "identity.name", section: "identity" },
  sector: { fieldKey: "identity.sector-pack-id", section: "identity" },
  location: { fieldKey: "identity.geography", section: "identity" },
  audience: { fieldKey: "audience.primary", section: "audience" },
  heroOffer: { fieldKey: "identity.products-services", section: "identity" },
  specialties: { fieldKey: "identity.products-services", section: "identity" },
  cuisine: { fieldKey: "identity.products-services", section: "identity" },
  amenity: { fieldKey: "identity.products-services", section: "identity" },
  roomTypes: { fieldKey: "identity.products-services", section: "identity" },
  services: { fieldKey: "identity.products-services", section: "identity" },
  focus: { fieldKey: "identity.products-services", section: "identity" },
  treatments: { fieldKey: "identity.products-services", section: "identity" },
  offerPrice: { fieldKey: "identity.offers", section: "identity" },
  setMenuPrice: { fieldKey: "identity.offers", section: "identity" },
  consultation: { fieldKey: "identity.offers", section: "identity" },
  stayOffer: { fieldKey: "identity.offers", section: "identity" },
  treatmentOffer: { fieldKey: "identity.offers", section: "identity" },
  ctaContact: { fieldKey: "identity.contact", section: "identity" },
  tone: { fieldKey: "voice.tone", section: "voice" },
  objective: { fieldKey: "goals.objectives", section: "goals" },
  enrichment: { fieldKey: "identity.products-services", section: "identity" },
};
const SERVICE_SLOT: Record<string, string> = {
  clinics: "specialties", hospitality: "cuisine",
  "hotels-experiences": "amenity", "real-estate": "focus",
  "salons-spas": "treatments", "fitness-coaching": "treatments",
};
const PRICE_SLOT: Record<string, string> = {
  clinics: "consultation", hospitality: "setMenuPrice",
  "hotels-experiences": "stayOffer", "real-estate": "offerPrice",
  "salons-spas": "treatmentOffer", "fitness-coaching": "treatmentOffer",
};

/** Proof/workspace test labels never reach customer copy:
 *  "TEST Clinic — 69f6ff9 The Dental Practice" -> "The Dental Practice". */
const TEST_SHA_TOKEN = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi;
const SECTOR_LABEL = "(?:Clinics?(?:,?\\s*(?:Dental|&|and)\\s*Aesthetics?)?|Dental(?:\\s*&\\s*Aesthetics?)?|Hotels?(?:\\s*(?:&|and|/)\\s*Experiences?)?|Restaurants?(?:\\s*(?:&|and|/)\\s*Caf[eé]s?)?|Caf[eé]s?|Real\\s+Estate|Salons?(?:,?\\s*(?:Spas?|&|and)\\s*(?:Fitness|Barbers?))?|Spas?|Fitness(?:\\s*(?:&|and)\\s*Coaching)?|Sector|Brand)";
/** Common words that may follow a capitalised TEST in real copy
 *  ("TEST DRIVE", "TEST DRAFT") — never a workspace brand label.
 *  TEST DRAFT stays distinct: it is a draft state, not a brand. */
const TEST_FOLLOWER_WORD = /^(?:DRAFT|DRIVE|DRIVES|RESULTS?|BOOKING|APPOINTMENT|SESSION|CLASS|MENU|OFFER|EVENT|DAY|WEEK|MODE|RUN|VERSION|PHASE|GROUP|CASE|CASES|QUESTION|QUESTIONS|ANSWER|ANSWERS|PAPER|EXAM|EXAMS)$/;
/** Strip proof/workspace labels wherever they sit, in every layer
 *  (display, headline, caption, CTA, offer): "TEST <sha> Sector -
 *  Name", "<sha> Sector - Name", and the bare forms that leaked in
 *  fresh 7457f5b r2 — "TEST Kempinski" and "TEST r2 Hotel -
 *  Kempinski" — mid-sentence included (fresh f069237: TEST prefix
 *  leaked into captions because only the display name was
 *  stripped, and only at string start). This is the single source
 *  for TEST stripping; hasTestShaLabel derives from it below.
 *  Uppercase TEST only: a lowercase "blood test" is real copy,
 *  and "TEST DRAFT" is a draft state, kept distinct.
 *  OLD PATH DISABLED 2026-12-22: case-insensitive TEST anywhere +
 *  sector strip anchored at ^ only.
 *  OLD PATH DISABLED 2026-12-23 (r2): only TEST+sha / TEST+sector+
 *  dash / TEST+dash shapes stripped, so bare "TEST <Name>" and
 *  "TEST r2 Hotel - <Name>" leaked into display and drafts. */
export function stripTestShaLabel(value = ""): string {
  return repairTextEncoding(value)
    // "TEST r2 Hotel - Name" / "TEST <sha> Sector - Name" /
    // "TEST r2 - Name": round/sha token + optional sector + dash.
    .replace(new RegExp(`\\bTEST\\b(?!\\s+DRAFT\\b)\\s+(?:(?:r\\d+|round\\s*\\d+|v\\d+)\\s+)?(?:[0-9a-f]{7,40}\\s+)?(?:${SECTOR_LABEL}\\s*)?[-—–:]\\s*`, "gi"), " ")
    .replace(new RegExp(`\\bTEST\\b\\s+(?:[0-9a-f]{7,40}\\s+)?${SECTOR_LABEL}\\s*[-—–:]\\s*`, "gi"), " ")
    .replace(new RegExp(`\\b[0-9a-f]{7,40}\\s+${SECTOR_LABEL}\\s*[-—–:]\\s*`, "gi"), " ")
    .replace(/\bTEST\b(?!\s+DRAFT\b)\s*[-—–:]\s*/g, " ")
    .replace(/\bTEST\b(?!\s+DRAFT\b)(?=\s+[0-9a-f]{7,40}\b)/g, " ")
    // Bare "TEST <Proper Name>" / "TEST r2 <Proper Name>", leading
    // or mid-sentence: TEST is the workspace label, the capitalised
    // name that follows is the brand and stays. A common-word
    // follower (DRAFT/DRIVE/RESULTS…) is real copy and stays whole.
    .replace(/\bTEST\b\s+(?:(?:r\d+|round\s*\d+|v\d+)\s+)?(?=[A-ZÀ-Þ][\p{L}'-]*\b)/gu,
      (match, offset: number, whole: string) => {
        const follower = whole.slice(offset + match.length)
          .match(/^[A-ZÀ-Þ][\p{L}'-]*/u)?.[0] ?? "";
        return TEST_FOLLOWER_WORD.test(follower.toUpperCase()) ? match : " ";
      })
    // A lone trailing/standalone TEST label ("Kempinski TEST").
    .replace(/\bTEST\b(?!\s+DRAFT\b)(?=\s*(?:[.!?]|$))/g, " ")
    .replace(TEST_SHA_TOKEN, " ")
    .replace(/^\s*(?:Clinic|Hotel|Restaurant|Real Estate|Salon|Fitness)\s*[-—–:]\s*/i, "")
    .replace(/[ \t]+[-—–:][ \t]*$/,"")
    .replace(/^[ \t]*[-—–:][ \t]*/,"")
    // Paragraph breaks preserved; only inline runs collapse.
    .replace(/[ \t]{2,}/g, " ").trim();
}
/** True when copy still carries a proof/workspace label. Single
 *  source: the label exists exactly when stripping changes the
 *  value (encoding repair / whitespace alone do not count), so
 *  detection can never diverge from stripping again (r2: bare
 *  "TEST Kempinski" stripped nowhere and detected nowhere).
 *  OLD PATH DISABLED 2026-12-23: hand-rolled TEST+sha/dash regex
 *  that missed every bare-TEST shape the strip also missed. */
export function hasTestShaLabel(value = ""): boolean {
  const comparable = repairTextEncoding(value)
    .replace(/[ \t]{2,}/g, " ").trim();
  return stripTestShaLabel(value) !== comparable;
}
export function displayBrandName(name = ""): string {
  // Deglue extraction-concatenated names at display too, so a stored
  // "GeorgeHotel" never renders/captions glued (fresh f069237).
  // No raw fallback: a name that is only a TEST/sha label displays
  // as empty, never as the raw label (r2 "TEST Kempinski" leak).
  // OLD PATH DISABLED 2026-12-23: `cleaned || name` resurrected
  // the raw TEST label whenever stripping emptied the name.
  return deglueBrandName(stripTestShaLabel(name)).trim();
}
const live = (fields: readonly WiringField[], fieldKey: string) =>
  fields.find((f) => f.fieldKey === fieldKey && f.state === "confirmed" && f.value?.trim())
  ?? fields.find((f) => f.fieldKey === fieldKey && f.state !== "stale" && f.value?.trim());
  // OLD PATH DISABLED 2026-12-21: first non-stale copy, inferred could shadow confirmed.

/** Draft-writer specificity (shadow 9/9, ~/workspace/draft-writer-shadow).
 *  Owner residual answer is price provenance: stamp channel+date so
 *  the writer guard passes deterministically. */
const PRICE_RE = /(?:EUR|€|GBP|£|USD|\$)\s?[\d,]+(?:\.\d{2})?/;
/* OLD PATH DISABLED 2026-12-21 (permanent regression): canonical-only
   PROV_RE rejected deep "(source channel: website; observed date)"
   provenance. One format now: parse both, emit canonical only.
const PROV_RE = /\((\w[\w -]*)\s*·\s*(\d{4}-\d{2}-\d{2})\)/;
*/
export function stampOwnerProvenance(value: string, date: string): string {
  const v = normalizePriceProvenance(value.trim());
  return PRICE_RE.test(v) && !parsePriceProvenance(v) ? `${v} ${formatPriceProvenance("owner", date)}` : v;
}
/** Honest-unknown price/offer wording ("price not stated on website",
 *  "no current dated offer", "no priced set menu") is receipt/Unknown
 *  state, never draft copy and never a Yes-confirmable suggestion. */
export const NOT_STATED_RE = /\b(?:not stated|no\b[^.;]*\bstated\b|price not|offer not|none stated|not shown on (?:the )?website|no current dated|no priced|no (?:set menu |menu )?price (?:is )?(?:shown|listed|published)|price (?:is )?not (?:shown|listed|published))\b/i;
export function isNotStatedPhrase(value = ""): boolean {
  return NOT_STATED_RE.test(value);
}

/** Suggestion quality gate (gaps2 shadow): generic nav labels,
 *  unevidenced café/brunch/bakery, scraped audience verb-phrases and
 *  not-stated wording must never be the first/Yes-confirmable option.
 *  `evidence` is text OUTSIDE the suggestion itself (brand name,
 *  category, description) — a café suggestion cannot evidence itself. */
export function unsafeOfferText(raw: string, pack: string): boolean {
  const value = stripPriceProvenance(raw);
  if (pack === "hospitality" && /\b(?:gioiell\w*|jewell?ery|jewell?ers?|goldsmiths?|bijouterie|orafi?)\b/i.test(value)) return true;
  return hasGarbleClause(value) || /(?:https?:\/\/|www\.|<[^>]+>|&(?:nbsp|amp);|[|]{2,}|\.{3}|…|\b(?:read more|add to cart|privacy policy|accept cookies|view details)\b)/i.test(value);
}

/** Ask for a typed answer when town sources disagree. Never infer a replacement. */
export function conflictingTown(fields: readonly WiringField[], value: string): boolean {
  const town = localitiesIn(value);
  if (!town.length) return false;
  /* Only explicit caller fields conflict a town (fix-loop6
     A.3): identity.address value and the Places fallback town
     segment. Free-text geography/contact values and every
     evidenceQuote — address-shaped or injection-labelled —
     never nullify a Places town.
     OLD PATH DISABLED: geography/address/contact value+quote
     localities conflicted the Places option away. */
  /* Locality segment only (fix-loop7 A.3): a street-name town
     token in identity.address ("Triq il-Hamrun, Qormi") never
     conflicts the Qormi locality. */
  const evidenceTowns = fields.filter(f => f.state !== "stale"
    && /^(?:identity\.(?:address|places-fallback))$/.test(f.fieldKey))
    .flatMap(f => f.fieldKey === "identity.places-fallback"
      ? localitiesIn(parsePlacesFallbackField(f)?.town ?? "")
      : structuredAddressLocalities(f.value,
          { structuredCaller: true })
        .flatMap((canonical) => localitiesIn(canonical)));
  return evidenceTowns.some(other => !town.includes(other));
}

export function isJunkSuggestion(value = "", opts: {
  pack?: string; evidence?: string; brandName?: string;
  /** Service/offer value: generic = absence of an exact
   *  canonical term for the pack (fix-loop5 A.1). Audience/
   *  tone/contact values are not service phrases and never
   *  judged by canonical-service absence. */
  service?: boolean;
} = {}): boolean {
  const t = value.trim().toLowerCase();
  if (!t) return true;
  // Bracket default-deny parity (fix-loop10 A.1): non-ASCII /
  // invalid-date / www bracket residue is junk as a tappable
  // suggestion on every surface, service or not.
  if (hasBracketResidue(opts.pack ?? "", value, opts.brandName ?? ""))
    return true;
  // Generic range/offerings wording and sector labels are
  // non-answers, never a confirmable suggestion (A.3/A.4).
  // Evidenced cluster labels ("Restaurant dining and menus")
  // stay confirmable taps — generic-for-closing is not junk.
  /* Generic/label/template/fragment wording is junk as a
     suggestion (fix-loop4 A.3), except the exact evidenced
     cluster label, which stays a confirmable tap option —
     generic-for-closing is not junk when evidenced. */
  const exactCluster = opts.pack
    ? (OFFER_CLUSTERS[opts.pack] ?? []).find(
      (cluster) => value.trim().toLowerCase() === cluster.label.toLowerCase())
    : undefined;
  /* Exact cluster label is a tap option ONLY when independent
     evidence evidences that cluster; with no evidence supplied
     it stays a label, not junk, for non-service callers. */
  const evidencedClusterLabel = Boolean(exactCluster
    && (opts.evidence === undefined
      || primaryOfferCluster(opts.pack!, opts.evidence, opts.brandName ?? "")?.key === exactCluster.key));
  if (opts.service && !stripSectorLabels(stripBrandNamePrefix(value, opts.brandName ?? "")))
    return true;
  // Priced offer subject: provenance receipt tokens are not
  // residue ("Seafood Platter — EUR 34.90 (website · date)").
  const subject = stripPriceProvenance(value);
  if (opts.service && isGenericServiceValue(subject, opts.pack, opts.brandName)
    && !evidencedClusterLabel)
    return true;
  // Direct fragment+filler ("Zorblax specialty coffee galore")
  // is residual, never a confirmable suggestion (fix-loop6 A.1).
  if (opts.service
    && isFragmentServicePhrase(subject, opts.pack ?? "", opts.brandName ?? ""))
    return true;
  if (isPriceGarble(value)) return true;
  if (isNotStatedPhrase(t)) return true;
  if (/^(?:restaurant menu|menu|menus|our menu|main menu|food menu|drink menu)$/.test(t)) return true;
  if (/^restaurant dining(?: and menus?)?$/.test(t) && opts.pack && opts.pack !== "hospitality") return true;
  if (/caf[eé][^.;]*brunch[^.;]*bakery|brunch[^.;]*bakery/.test(t)
    && !/caf[eé]|brunch|bakery|coffee|pastry|pastries|croissant/i.test(opts.evidence ?? "")) return true;
  // Offer-first identity gate (gaps3): a cluster suggestion that the
  // evidenced primary cluster contradicts is junk as first/Yes tap —
  // physio clinic never "Dental treatments", restaurant never
  // café/brunch (brunch on a menu is not café-primary evidence),
  // barber never "Nails…". Evidence excludes the suggestion itself.
  if (opts.pack && opts.evidence !== undefined
    && isUnevidencedClusterOffer(value, opts.pack, opts.evidence, opts.service, opts.brandName ?? "")) return true;
  // Final-proof taxonomy gates: identity evidence decides mutually
  // exclusive service modes. Pro Lets (lettings) never sales/sellers;
  // a barber never hair-styling/treatments/facials/waxing.
  const ev = (opts.evidence ?? "").toLowerCase();
  if (opts.pack === "real-estate" && ev) {
    const lettingsEv = /\b(?:lettings?|rentals?|tenants?|landlords?|to let|pro\s?lets?)\b/.test(ev);
    const salesEv = /\b(?:property sales|residential sales|commercial sales|for sale|sellers?)\b/.test(ev);
    if (lettingsEv && !salesEv && /\b(?:sales|sellers?)\b/.test(t)) return true;
    if (salesEv && !lettingsEv && /\b(?:lettings?|rentals?|tenants?|landlords?)\b/.test(t)) return true;
  }
  // Cross-sector cleaning junk (fresh proof Pillars real-estate):
  // a cleaning add-on/cluster on an agency site is not the offer.
  // Dental cleaning in clinics is a real service and stays.
  if (opts.pack && opts.pack !== "home-services" && opts.pack !== "generic"
    && /\bcleaning\b/.test(t) && !/\b(?:dental|teeth)[- ]cleaning\b/.test(t)) return true;
  if (opts.pack === "salons-spas" && /\bbarber(?:ing|shop)?\b/.test(ev)
    && /\b(?:treatments?|hair styling|facials?|waxing|manicures?|pedicures?|nails?)\b/.test(t)
    && !/\bbarber/.test(t)) return true;
  // Website quote/sentence audience is junk as a tap option; the
  // sector-pack audience is offered instead (OPA proof).
  if (/["“”]/.test(value) && !sanitizeAudienceValue(value)) return true;
  if (/\b(?:cooking|baking) for\b/.test(t)) return true;
  if (/^people \w+ing for (?:property|sale|rent|baker)/.test(t)) return true;
  // Offer = nav/tagline junk, glued-name garble (fresh f069237).
  if (isTaglineOrNavJunk(value)) return true;
  if (isGluedNameGarble(value)) return true;
  /* Nav-label junk, exact-canonical exemption (fix-loop17
     Slice A): "home staging" is a real-estate service,
     not the Home nav label — a whole value that IS an
     exact canonical term for the pack never nav-junks on
     its first token. Bare "home"/"about us" still junk. */
  const subjectTokens = offerTokens(subject);
  const exactCanonicalSubject = Boolean(opts.pack)
    && canonicalTermOccurrences(subjectTokens, opts.pack)
      .some((occ) => occ.start === 0
        && occ.end === subjectTokens.length);
  if (!exactCanonicalSubject
    && /^(?:follow us|christmas wishes|home|about(?: us)?|contact(?: us)?)\b/.test(t)) return true;
  return false;
}

/** Unverifiable superlative/cure claim copy. It belongs in
 *  boundaries.claims-to-avoid (a warning list), never in draft
 *  copy: a caption carrying it blocks at admission/truth gate and
 *  the whole save fails (live restaurant 0/3). */
export const BLOCKED_CLAIM_RE = /\b(cure[sd]?|guarantee[sd]?|best in malta|(?:best|finest|greatest)(?:[-_ ]+(?:ever|local|seasonal|fresh|homemade|traditional|house|daily|weekly|signature|wood[-_ ]fired|neapolitan|dental|aesthetic|skin|anti[-_ ]ageing|anti[-_ ]aging))*[-_ ]+(?:pizza|pizzas|breakfast|brunch|lunch|dinner|coffee|burger|burgers|sushi|steak|seafood|pasta|dish|dishes|dessert|desserts|cocktail|cocktails|wine|wines|menu|menus|restaurant|cafe|café|bakery|hotel|room|rooms|suite|suites|spa|salon|clinic|dentist|implant|implants|whitening|treatment|treatments|facial|facials|massage|massages|haircut|haircuts|balayage|yoga|pilates|gym|penthouse|apartment|villa|property|properties|service|services|quality|price|prices|value|result|results|experience|stay|holiday|seller|sellers|selling)|best[-_ ]?sell(?:er|ers|ing)|bestsell(?:er|ers|ing)|(?:best|finest|greatest)(?:pizza|breakfast|brunch|seller|sellers|selling)|number one|number 1|no\.?\s?1|(?:^|\s)#\s?1|miracle|permanent (?:results?|hair[- ]removal)|instant[- ](?:results?|transformation|relief|effect|effects|improvement|success)|immediate[- ](?:results?|transformation|relief|effect|effects|improvement|success)|results?(?:[- ]visible)?[- ]instantly|visible[- ]instantly|instantly[- ]visible|risk[- ]free|zero[- ]risk|no[- ]risk|award[- ]winning|100\s?%\s?(?:effective|success|guaranteed)|results?\s+in\s+(?:minutes|one\s+session)|visible\s+in\s+one\s+session|lose\s+\d+\s*(?:kg|kilos?|pounds?|lbs?)\s+in\s+(?:a\s+|one\s+)?(?:week|month)s?|no\s+pain\s+at\s+all|completely\s+safe|no\s+side[- ]effects?|side[- ]effect[- ]free|(?:eliminates?|erases?)\s+wrinkles?|reverse\s+(?:ageing|aging)|results?\s+last\s+forever|never\s+grows?\s+back|hair\s+never\s+returns?|one\s+session\s+is\s+all|fat\s+melts?|melt\s+fat|detoxif(?:y|ies)|boosts?\s+immunity|heals?\s+trauma|pain\s+disappears?|relief\s+in\s+minutes|works?\s+(?:instantly|immediately)|effective\s+(?:instantly|immediately)|overnight\s+results?|results?\s+overnight|glass\s+skin\s+in\s+a\s+day|painless|pain[- ]free|zero[- ]pain)\b/i;
/** One claim definition (QA B.5, fixloop3 parity): legit
 *  "cured salmon" / "Premier League" / "leading edge" copy
 *  passes; 1st/top-choice/star-glyph/Leader-in-Malta variants
 *  block — same gate as evaluateClaimText. BLOCKED_CLAIM_RE is
 *  a subset of hasBlockedClaimPhrase; its narrower cured-food
 *  strip re-blocked "cured wild salmon" here while claim
 *  admission admitted it, so it no longer runs as a second
 *  definition. OLD PATH DISABLED: dual claim definitions. */
export function isBlockedClaimCopy(value = ""): boolean {
  return hasBlockedClaimPhrase(value);
}

export interface ConfirmedOfferCopy { phrase: string; price: string; receipt: string; blocked?: string }
/** Confirmed identity.offers -> draft copy. Offer phrase enters
 *  headline/caption; price only with channel+date provenance
 *  (website tap or owner stamp); listing prices isolated, never
 *  offer copy; unprovenanced price stripped, phrase kept. */
export function confirmedOfferCopy(
  value = "", opts: {
    allowListing?: boolean; expectedCurrency?: string;
    pack?: string; brandName?: string;
  } = {},
): ConfirmedOfferCopy {
  // Generation-time suppression (fresh 1df7f11): a multi-currency
  // splice with a bound expected-currency price keeps that price
  // and loses the foreign fragment, instead of the whole phrase
  // being blocked in some drafts and composed in others.
  // OLD PATH DISABLED: any garble blocked the whole offer phrase.
  if (opts.expectedCurrency) value = suppressPriceFragments(value, opts.expectedCurrency);
  // Clause-level garble (extra batch): a garble clause inside an
  // otherwise clean confirmed offer drops / loses its price; the
  // clean remainder still enters copy. OLD PATH DISABLED:
  // whole-value garble check only, diluted clause passed.
  // Only when a clean clause survives: a single garble clause
  // stays blocked whole below, never price-stripped into copy.
  if (hasGarbleClause(value) && suppressGarbleClauses(value, opts.expectedCurrency)
    && value.split(/(?<=[.!?])\s+|;\s+/).length > 1)
    value = suppressGarbleClauses(value, opts.expectedCurrency);
  // Garbled priced splice never reaches copy even if companion-
  // confirmed before this gate existed (fresh 7ddd4ce fitness).
  // Clause-aware (recurrence 2026-12-23): whole-value isPriceGarble
  // re-blocked a clean remainder whose sentences each carry one
  // bound price (legit EUR 65 beside a foreign-suppressed clause),
  // losing the legit price. A remaining garble CLAUSE blocks; a
  // single-clause garble value blocks; clean clauses pass.
  // OLD PATH DISABLED: whole-value isPriceGarble after suppression.
  if (hasGarbleClause(value)
    || (value.split(/(?<=[.!?])\s+|\n+/).filter(Boolean).length <= 1
      && isPriceGarble(value)))
    return { phrase: "", price: "", receipt: "", blocked: "price-garble-suppressed" };
  /* Fragment edge never reaches copy (fix-loop12 A):
     "- spray tan" / "spray tan -" subject-stripping
     laundered the hyphen edge into clean copy. Judged on
     the raw value before any strip. */
  if (hasConjunctionFragmentEdge(stripPriceProvenance(value)))
    return { phrase: "", price: "", receipt: "", blocked: "fragment-residue" };
  // Nav/tagline junk never reaches copy even if previously
  // confirmed (fresh f069237 offer defect).
  if (isTaglineOrNavJunk(stripTestShaLabel(value))) return { phrase: "", price: "", receipt: "", blocked: "tagline-nav-suppressed" };
  const prov = parsePriceProvenance(value);
  // Suppress not-stated clauses from copy (receipt/Unknown stays in
  // Brand Brain, not in drafts). A provenanced price clause beside
  // one survives; without a price the whole phrase is suppressed
  // ("Paid consultation — price not stated" never reaches a caption).
  // OLD PATH DISABLED 2026-12-21: not-stated wording copied verbatim.
  let raw = value;
  if (isNotStatedPhrase(raw)) {
    const kept = raw.split(/\s*[—–;]\s*|\s+-\s+/).filter((clause) => !isNotStatedPhrase(clause));
    raw = prov && PRICE_RE.test(kept.join(" ")) ? kept.join(" — ") : "";
    if (!raw.trim()) return { phrase: "", price: "", receipt: "", blocked: "not-stated-suppressed" };
  }
  // Blocked-claim clauses never reach copy even if previously
  // confirmed; a clean priced clause beside one survives.
  // OLD PATH DISABLED: claim phrase copied verbatim, save blocked.
  if (isBlockedClaimCopy(raw)) {
    const kept = raw.split(/\s*[—–;]\s*|\s+-\s+|,\s+(?!\d)/).filter((clause) => !isBlockedClaimCopy(clause));
    raw = kept.join(" — ");
    if (!raw.trim()) return { phrase: "", price: "", receipt: "", blocked: "claim-suppressed" };
  }
  const clean = stripTestShaLabel(stripPriceProvenance(raw)).replace(/\s+/g, " ").trim()
    .replace(/^(?:paid|offer)\s*[—-]\s*/i, "");
  /* Generic-absence copy gate (fix-loop5 A.1): a confirmed
     offer phrase with no exact canonical service term for the
     pack ("oodles of choice €50") never enters draft/Hunter
     copy, brand prefix or not. An umbrella template label the
     owner tapped ("Hotel stays and rooms") is sector-level
     copy and stays; a priced listing phrase is isolated below. */
  const copySubject = clean.replace(PRICE_RE, "").replace(/[\s—,-]+$/, "").trim();
  // Listing isolation first: a priced listing phrase is
  // isolated as a listing, whatever residue its town/name
  // carries.
  const earlyPrice = clean.match(PRICE_RE)?.[0] ?? "";
  const earlyListing = /\b(?:penthouse|apartment|house|villa|maisonette|listing|for sale)\b/i.test(clean)
    && earlyPrice && Number(earlyPrice.replace(/[^\d.]/g, "")) >= 10000;
  if (earlyListing && !(opts.allowListing && prov))
    return { phrase: "", price: "", receipt: "", blocked: "listing-price-isolated" };
  // Residue parity (fix-loop8 A.2): a fragment offer phrase
  // (residue in any clause) never enters Hunter/draft copy.
  if (copySubject && !earlyListing && isFragmentServicePhrase(
    copySubject, opts.pack ?? "", opts.brandName ?? ""))
    return { phrase: "", price: "", receipt: "", blocked: "fragment-residue" };
  // A priced phrase carrying an exact canonical term from a
  // sibling cluster ("Set Menu — EUR 33" at a hotel) is specific
  // copy, not generic absence.
  if (copySubject && isGenericServiceValue(copySubject, opts.pack, opts.brandName)
    && !(PRICE_RE.test(clean) && hasCanonicalServiceTerm(copySubject, undefined, opts.brandName))
    && !isTemplateServicePhrase(copySubject, opts.brandName)
    /* Listing-word exemption is real-estate only
       (fix-loop12 A): "penthouse apartments" confirmed copy
       in a hotels pack is cross-sector contamination, never
       draft copy. OLD PATH DISABLED: listing words exempted
       every pack from the generic-absence gate. */
    && !((!opts.pack || opts.pack === "real-estate")
      && /\b(?:penthouse|apartment|house|villa|maisonette|listing)\b/i.test(copySubject)))
    return { phrase: "", price: "", receipt: "", blocked: "generic-no-canonical-service" };
  const price = clean.match(PRICE_RE)?.[0] ?? "";
  const listing = /\b(?:penthouse|apartment|house|villa|maisonette|listing|for sale)\b/i.test(clean)
    && price && Number(price.replace(/[^\d.]/g, "")) >= 10000;
  if (listing && !(opts.allowListing && prov)) return { phrase: "", price: "", receipt: "", blocked: "listing-price-isolated" };
  if (price && !prov) return {
    phrase: clean.replace(PRICE_RE, "").replace(/\s*[—,-]\s*$/, "").trim(),
    price: "", receipt: "", blocked: "price-no-provenance",
  };
  return { phrase: clean, price, receipt: prov ? `${prov.channel} · ${prov.date}` : "" };
}
/* Generic service labels never close the feature-first question
   (fix-loop4 QA f9db1f9 Slice A.3): admission inversion in
   straight-path isGenericServicePhrase — a value closes only
   with an exact canonical service term or a concrete service
   head noun; sector labels in any order/duplication, template
   labels/fragments and generic range/idiom wording ("array of
   options", "full works", "lots on offer", "one-stop shop")
   never close, however paraphrased.
   OLD PATH DISABLED: exact generic phrase + token lists in
   this file — fresh generic variants closed 25/30. */
export function isGenericServiceValue(
  value = "", pack?: string, brandName = "",
): boolean {
  return isGenericServicePhrase(value, pack, brandName);
}

/** Evidence text with the offer/products-services SUGGESTION itself
 *  excluded everywhere (gaps3 core bug: clinics fallback core
 *  included every field, so a "Dental treatments" suggestion
 *  evidenced itself for a physio clinic). Owner-confirmed offer
 *  values are facts and stay; identity fields lead so the primary
 *  cluster is the brand's identity, not incidental body copy. */
export function evidenceExcludingOfferSuggestion(
  fields: readonly WiringField[], identityPrefix = "", pack?: string,
  brandName = "",
): string {
  const usable = fields.filter((f) => f.state !== "stale"
    && f.fieldKey !== "identity.sector-pack-id"
    && f.fieldKey !== "identity.sector"
    && !(f.state !== "confirmed" && isClaimFieldKey(f.fieldKey)
      && evaluateClaimText(f.value, { fieldKey: f.fieldKey }).verdict === "reject")
    && !(f.state !== "confirmed" && /identity\.(products-services|offers)/.test(f.fieldKey)));
  /* Field-role admission (fix-loop4 A.3): name/category are
     identity evidence; description/subsector are descriptive
     only — a whole-field sector label (any order/duplication),
     template label/fragment or generic phrase there contributes
     nothing, and a <=2-token fragment contributes only an exact
     canonical multiword service term. Confirmed offer/audience
     facts stay; every other field (tone/objective/geography/
     contact/claims) is routing/inference, never service
     evidence. OLD PATH DISABLED: every field's stripped value
     evidenced offer templates, so a label/fragment duplicated
     into any field leaked a template tap. */
  const descriptiveEvidence = (value: string): string => {
    const stripped = stripSectorLabels(value);
    if (!stripped || isGenericServiceValue(stripped, pack)) return "";
    const tokens = offerTokens(stripped);
    /* Exact whole-value canonical multiword term via the
       indexed occurrence matcher (fix-loop18 Slice A):
       scanning/tokenising every expanded pack term per
       field was pure latency. Morphology alignment is
       the shared one used on every other surface. */
    if (tokens.length <= 2
      && !canonicalTermOccurrences(tokens, pack).some(
        (occ) => occ.start === 0 && occ.end === tokens.length
          && occ.end - occ.start >= 2))
      return "";
    return stripped;
  };
  /* Whole-value field-role residue (fix-loop8 A.1): an
     identity name/category VALUE or a confirmed service
     VALUE carrying residue in any clause contributes no
     evidence — a separate nonsense clause in the value never
     rides its clean clause into an offer option. Description
     prose stays clause-admitted downstream. Exact brand
     sequence is the only brand exemption; an identity-shaped
     name clause with no caller brand is exempt. */
  const identityValueEvidence = (f: WiringField): string => {
    const text = identityEvidenceText(f.value);
    if (!text) return "";
    if (pack && valueResidueTokens(pack, text, brandName).length
      && !(!brandName && isIdentityShapedClause(pack, text, brandName)))
      return "";
    return text;
  };
  const identity = usable.filter(
    (f) => /identity\.(name|category)$/.test(f.fieldKey));
  const descriptive = usable.filter(
    (f) => /identity\.(subsector|description)$/.test(f.fieldKey));
  const confirmedFacts = usable.filter((f) => f.state === "confirmed"
    && (/identity\.(products-services|offers)$/.test(f.fieldKey)
      || f.fieldKey === "audience.primary"
      || f.fieldKey === "identity.website")
    && !(/identity\.(products-services|offers)$/.test(f.fieldKey)
      && isFragmentServicePhrase(f.value, pack ?? "", brandName)));
  return [identityEvidenceText(identityPrefix),
    ...identity.map(identityValueEvidence),
    ...descriptive.map((f) => descriptiveEvidence(f.value)),
    ...confirmedFacts.map((f) => stripSectorLabels(f.value))]
    .filter(Boolean).join("\n");
}
/** Named services only: a generic confirmed hero ("Dental
 *  treatments") never fills the specialties/treatments slot. */
export function specificServiceNames(
  value = "", pack?: string, brandName = "",
): string[] {
  // Whole-value generic/label first: "Clinics, dental &
  // aesthetics" split by comma must not yield "Clinics".
  // Generic = absence of an exact canonical term for the pack,
  // brand-name prefix stripped (fix-loop5 A.1).
  const stripped = stripBrandNamePrefix(value, brandName);
  // Listing fragment (loop19 A, Zanzi class): bare
  // property + town + feature + region list never
  // specific-names its clean item.
  if (isListingFragmentValue(value, pack ?? "")) return [];
  if (isGenericServiceValue(stripped, pack)) return [];
  // Fragment+filler never closes the service question, however
  // exact its canonical term (fix-loop6 A.1); whole-value
  // residue (fix-loop8 A.1): a nonsense clause anywhere in
  // the value residuals the whole value.
  const items = stripped.split(/[,;]|(?<=[.!?])\s+/)
    .map((v) => v.trim()).filter(Boolean);
  const pureNonsenseItem = items.some((item) => {
    const itemTokens = offerTokens(item);
    return itemTokens.length > 0
      && clauseResidueTokens(pack ?? "", item, brandName).length
        === itemTokens.length;
  });
  if ((items.length <= 1 || pureNonsenseItem
      || hasBracketResidue(pack ?? "", value, brandName))
    && isFragmentServicePhrase(value, pack ?? "", brandName))
    return [];
  /* Conjunction specific names (fix-loop10 A.6): "X and Y"
     where each side is a specific canonical service splits
     into its named services — parity with concepts/options.
     A canonical term containing "and" ("rooms and suites")
     stays whole: parts merge until each group is specific,
     and any non-specific remainder keeps the item unsplit
     (the fragment/generic filter below then decides). */
  const isSpecific = (v: string): boolean => Boolean(v)
    && !isGenericServiceValue(v, pack)
    && hasCanonicalServiceTerm(v, pack, brandName)
    && !isFragmentServicePhrase(v, pack ?? "", brandName);
  const splitConjunction = (item: string): string[] => {
    /* Exact canonical term stays whole under shared
       morphology (fix-loop12 A, structural fix-loop13 A):
       "scale & polish", "lash & brow", "clean & polish",
       "bed & breakfast", "fish & chips" are the canonical
       and-form pack terms, never junk or a split into
       non-canonical fragments; hyphen/plural/glued forms
       ("wood-fired pizzas", "teethwhitening") likewise stay
       one named service. OLD PATH DISABLED: &-form tokens
       never equalled the and-form term, so scale & polish
       specific-named [] junk; then token-equality ignoring
       "and" only, so plural/glued canonical wholes split. */
    const itemTokens = offerTokens(item);
    if (itemTokens.length
      && canonicalTermOccurrences(itemTokens, pack ?? "")
        .some((occ) => occ.start === 0
          && occ.end === itemTokens.length))
      return [item];
    /* "+" splits specific names like "and" (fix-loop12 A),
       every sector: "root canal + dental hygiene" is two
       named services. OLD PATH DISABLED: + never split,
       the whole splice stayed one non-canonical name. */
    const parts = item.split(/\s+(?:and|&|\+)\s+|\s*\+\s*/i)
      .map((v) => v.trim()).filter(Boolean);
    if (parts.length < 2) return [item];
    const groups: string[] = [];
    let current = "";
    for (const part of parts) {
      current = current ? `${current} and ${part}` : part;
      if (isSpecific(current)) { groups.push(current); current = ""; }
    }
    return !current && groups.length >= 2 ? groups : [item];
  };
  return stripped.split(/[,;]/).map((v) => v.trim()).filter(Boolean)
    .flatMap(splitConjunction)
    .filter((v) => v && !isGenericServiceValue(v, pack)
      && !isFragmentServicePhrase(v, pack ?? "", brandName));
}

/** Sector Brand Brain evaluated from live fields: confirmed taps are
 *  Confirmed slots; suggested fields carry a suggested-field receipt
 *  (literal value, observed date) and stay Suggested until answered. */
export function brandBrainFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
): SectorBrandBrain {
  const confirmed: Record<string, string> = {};
  const suggested: Record<string, { value: string; receipt: { source: string; evidence: string; date: string }; channel?: string }> = {};
  const brandName = live(fields, "identity.name")?.value ?? "";
  for (const [slot, { fieldKey }] of Object.entries(SLOT_FIELD_MAP)) {
    const f = live(fields, fieldKey);
    if (!f) continue;
    if (f.state === "confirmed") {
      const isServiceSlot = Object.values(SERVICE_SLOT).includes(slot);
      if ((!isServiceSlot || specificServiceNames(f.value, pack, brandName).length)
        && !(f.fieldKey === "identity.offers"
          && isGenericServiceValue(f.value, pack, brandName)))
        confirmed[slot] ??= f.value;
      // else: generic hero confirmed, named-service slot stays Unknown -> residual asks.
    }
    else if (!suggested[slot]) {
      const channel = parsePriceProvenance(f.value)?.channel;
      suggested[slot] = {
        value: f.value,
        receipt: { source: `suggested-field:${fieldKey}`, evidence: f.value, date: observedDate },
        ...(channel ? { channel } : {}),
      };
    }
  }
  if (pack && !confirmed.sector) confirmed.sector = pack;
  return evaluateSectorBrandBrain({ sector: pack, confirmed, suggested });
}


/** Real-estate town gate (fresh 7ddd4ce Shortletsmalta): a property
 *  area mentioned in listings ("Sliema") is not the office town
 *  (Naxxar). Suggested town needs an address anchor (street/postcode/
 *  office/address wording) in its evidence; otherwise typed answer.
 *  OLD PATH DISABLED: any locality mention became the Yes town. */
export function isUnanchoredPropertyTown(pack: string, suggested: string, evidenceQuote = ""): boolean {
  if (pack !== "real-estate") return false;
  const town = suggested.replace(/,\s*Malta$/i, "").trim();
  if (!town || /^malta$/i.test(town)) return false;
  const ev = evidenceQuote;
  const anchored = /\b(?:street|road|triq|avenue|lane|square|office|address|head office|based in|located in)\b/i.test(ev)
    || /\b[A-Z]{3}\s?\d{4}\b/.test(ev) || /^\d+\s/.test(ev.trim());
  return !anchored;
}

export interface ResidualQuestion {
  slot: string; fieldKey: string; section: string; question: string; label: string;
  /** Tap option when evidence suggested a value; empty = typed answer. */
  options: string[]; optionLabels?: string[]; receipt?: string; version?: number;
  /** Slice 3: every unanswered slot is named with its skip state;
   *  nothing is silently Missing or silently capped away. */
  state: "open" | "skipped";
  /** Why this is residual (resolver/gate reason), when known. */
  reason?: string;
}
export interface ResidualQueue {
  /** All unanswered questions, open first in rank order. */
  all: ResidualQuestion[];
  open: ResidualQuestion[];
  skipped: ResidualQuestion[];
  openCount: number; skippedCount: number;
  /** Honest taps budget, e.g. "3 taps + 5 residual questions". */
  tapsLabel: string;
}
/** Honest taps copy (Slice 3): primary taps stay 3, residual
 *  count is the real queue length — never capped silently at 3. */
export function residualTapsLabel(openCount: number, skippedCount = 0): string {
  const base = `3 taps + ${openCount} residual question${openCount === 1 ? "" : "s"}`;
  return skippedCount ? `${base} (${skippedCount} skipped)` : base;
}

/** Named residual questions, max 3, ranked location -> price ->
 *  service. A Suggested geography/offers value is offered for owner
 *  confirmation (that tap is what lets it into drafts); Unknown
 *  slots ask the sector question for a typed answer. Confirmed
 *  slots are never re-asked. */
/** Persisted residual-skip state (fresh f069237): skipping was
 *  component-local state only, so reload/remount re-asked every
 *  skipped residual. Skips now persist as an owner field
 *  (content.residual-skipped, comma-separated slots) and are
 *  honoured on every read. OLD PATH DISABLED 2026-12-22:
 *  useState<Set> in the panel, lost on reload. */
export const RESIDUAL_SKIPPED_FIELD = "content.residual-skipped";
/** Canonical residual-skip alias groups (fresh 5abb322 night proof:
 *  clinic price question reappeared after skip/reload). Price slots
 *  are pack-specific names for ONE field (identity.offers) and
 *  service slots pack-specific names for identity.products-services,
 *  so a skip stored under one pack's name ("consultation") did not
 *  match the same question under another pack ("offerPrice") when
 *  the suggested/confirmed pack changed after the skip. Skipping
 *  any alias therefore skips the whole group, on read and on write,
 *  so legacy single-alias rows heal without a migration. Groups are
 *  derived from PRICE_SLOT/SERVICE_SLOT (+ the generic offerPrice
 *  fallback) so a new pack alias joins automatically. `ask:` slots
 *  are field-keyed, not pack aliases, and pass through untouched;
 *  expansion never confirms anything — Suggested stays Suggested.
 *  OLD PATH DISABLED 2026-12-22: skip stored/read as the literal
 *  pack-specific slot name only. */
export const RESIDUAL_PRICE_SLOTS: readonly string[] =
  [...new Set([...Object.values(PRICE_SLOT), "offerPrice"])];
export const RESIDUAL_SERVICE_SLOTS: readonly string[] =
  [...new Set(Object.values(SERVICE_SLOT))];
/** Slice 3 alias groups: residual slot <-> ask-later field skip.
 *  Audience/objective/tone live in both queues (residual +
 *  askLaterQuestions); skipping either surface must persist on
 *  the other after reload. Feature-first service slots share the
 *  ask-later offer skip; location/sector likewise. Enrichment is
 *  its own slot (skipping it never skips feature-first). */
export const RESIDUAL_SKIP_ALIAS_GROUPS: readonly (readonly string[])[] = [
  RESIDUAL_PRICE_SLOTS,
  // Enrichment merged into the service question (QA A.5 dedupe):
  // a legacy enrichment skip closes the merged question too.
  [...RESIDUAL_SERVICE_SLOTS, "ask:identity.products-services", "enrichment"],
  ["audience", "ask:audience.primary"],
  ["objective", "ask:goals.objectives"],
  ["tone", "ask:voice.tone"],
  ["location", "ask:identity.geography"],
  ["sector", "ask:identity.sector-pack-id"],
];
export function expandResidualSkipSlot(slot: string): string[] {
  const clean = slot.trim();
  if (!clean) return [];
  for (const group of RESIDUAL_SKIP_ALIAS_GROUPS)
    if (group.includes(clean)) return [...group];
  return [clean];
}
export function expandResidualSkipSlots(slots: Iterable<string>): Set<string> {
  const out = new Set<string>();
  // Entries may themselves be comma/space-joined stored values.
  for (const entry of slots)
    for (const slot of entry.split(/[,;\s]+/))
      for (const alias of expandResidualSkipSlot(slot)) out.add(alias);
  return out;
}
export function skippedResidualSlots(fields: readonly WiringField[]): Set<string> {
  // Union EVERY non-stale row, alias-expanded: duplicate rows must
  // not shadow each other. OLD PATH DISABLED 2026-12-22: first
  // non-stale row only, literal slot names only.
  return expandResidualSkipSlots(fields
    .filter((f) => f.fieldKey === RESIDUAL_SKIPPED_FIELD && f.state !== "stale")
    .map((f) => f.value ?? ""));
}
export function residualSkippedValue(
  fields: readonly WiringField[], slot: string,
  extraSlots: Iterable<string> = [],
): string {
  // Merge persisted + locally-skipped (this session) + new slot,
  // alias-expanded so the stored value is canonical for any pack.
  // OLD PATH DISABLED: persisted snapshot + new slot only — the
  // panel's fields prop never refreshes after a skip write, so a
  // second skip overwrote the first and it returned after reload.
  const slots = skippedResidualSlots(fields);
  for (const alias of expandResidualSkipSlots(extraSlots)) slots.add(alias);
  for (const alias of expandResidualSkipSlot(slot)) slots.add(alias);
  return [...slots].join(",");
}

/** Town-option provenance (fix-loop5 A.2, fix-loop6 A.3): an
 *  extracted geography value becomes a tap option ONLY with
 *  Places corroboration or explicit structured-address
 *  provenance. Structured provenance is granted ONLY by an
 *  explicit caller field: the field's townProvenance marker,
 *  an identity.address field, or a context structuredAddress
 *  passed by the caller (second argument) whose locality
 *  matches the geography value. An evidenceQuote — pure
 *  address shape, "structured address" label, addressLocality
 *  key, or injection text — NEVER grants it. Free-text
 *  geography is a typed residual with no candidate option.
 *  OLD PATH DISABLED: quote text matching /structured
 *  address|addressLocality|streetAddress/ or street+town
 *  shape granted structured provenance (injection 5/5). */
export function townOptionProvenance(
  field: WiringField | undefined,
  explicitStructuredAddress?: string,
  explicitPlacesTown?: string,
): "places" | "structured-address" | undefined {
  if (!field?.value.trim()) return undefined;
  if (field.townProvenance === "structured-address")
    return "structured-address";
  const fieldTowns = localitiesIn(field.value);
  if (explicitStructuredAddress?.trim()) {
    const explicitTowns = structuredAddressLocalities(
      explicitStructuredAddress, { structuredCaller: true })
      .flatMap((canonical) => localitiesIn(canonical));
    if (fieldTowns.length
      && fieldTowns.some((town) => explicitTowns.includes(town)))
      return "structured-address";
  }
  /* Places provenance (fix-loop8 A.4): ONLY a caller-structured
     Places town field matching the geography value grants it.
     An evidenceQuote receipt — "Powered by Google · town
     Mosta · match 95/100", however well-formed — is text and
     never grants. OLD PATH DISABLED: parsed receipt
     attribution/match in the quote granted Places provenance
     (forged receipt 3/12). */
  if (field.townProvenance === "places") return "places";
  if (explicitPlacesTown?.trim()) {
    const placesTowns = localitiesIn(explicitPlacesTown);
    if (fieldTowns.length
      && fieldTowns.some((town) => placesTowns.includes(town)))
      return "places";
  }
  return undefined;
}

/** Structured Places-fallback value validation (fix-loop9
 *  A.4): the persisted receipt value is a typed grammar —
 *  status|mode|attempted|town|match|entMonth/cap|entDay/cap|
 *  reason|name:<display name> — and every segment is
 *  validated for type, format and range before it grants
 *  anything. Status/mode are the producer enums and must
 *  agree (disabled/api-error never carry a town grant),
 *  attempted is the literal, town is an exact Malta town
 *  variant whole-segment (casing/diacritic canonicalised,
 *  street/prose/digit shapes rejected), match is an integer
 *  0-100, usage segments are count/cap with count<=cap,
 *  reason is the enterprise-reason enum, the name segment
 *  sits only in its slot, and no extra/whitespace-padded
 *  segments exist. Receipt integrity: an evidenceQuote beside
 *  the value must carry the Powered by Google attribution
 *  matching the mode (mock labelled, live unlabelled), a
 *  match/town agreeing with the value segments, and the
 *  placesReceipt slot — a malformed or disagreeing receipt
 *  grants nothing, however well-formed the value. Malformed
 *  structured values are residual/no-grant on every surface.
 *  OLD PATH DISABLED: segment[3]/segment[4] were read raw —
 *  match 999/abc/empty, any status/mode/attempted, any town
 *  text and any receipt granted the town tap (98 malformed
 *  grants, receipt 38/43). */
export interface PlacesFallbackParsed {
  status: string; mode: string;
  town?: string; matchScore?: number; placeName?: string;
  /** Town tap grant: suggested + exact town + match 80-100. */
  grantTown?: string;
}
const PLACES_STATUSES = new Set([
  "suggested", "branch-pick", "no-match", "cap-exceeded",
  "disabled", "api-error",
]);
const PLACES_MODES = new Set(["live", "mock-shadow", "disabled"]);
const PLACES_REASONS = new Set([
  "identify-verify", "contact-missing", "not-needed",
  "branch-pick-awaiting-owner", "no-candidate", "cap-exceeded",
  "error", "monthly-cap-exceeded", "daily-cap-exceeded",
  "counter-unavailable",
]);
const TOWN_VARIANT_CANONICAL = new Map<string, string>(
  Object.entries(MALTA_TOWNS).flatMap(([canonical, variants]) =>
    [canonical, ...variants].map((variant) =>
      [offerTokens(variant).join(" "), canonical] as const)));
/** Exact whole-segment Malta town, canonicalised; undefined
 *  for street/prose/digit/unknown shapes. Casing and
 *  diacritic variants canonicalise (Paola parity). */
export function canonicalPlacesTown(raw = ""): string | undefined {
  if (!raw || raw !== raw.trim() || /\d/.test(raw)) return undefined;
  const canonical = TOWN_VARIANT_CANONICAL.get(
    offerTokens(raw).join(" "));
  return canonical ? normalizeTownName(canonical) : undefined;
}

/* Places receipt strict allowlist (fix-loop10 A.4): a quote
   beside the structured value must EXACTLY match a producer
   receipt grammar, anchored start to end — typed shorthand
   (attribution [match] [town] slot placesReceipt
   [Suggested tail]), or a bootstrap receipt (fallback /
   contact-lookup status line, enterprise usage segment,
   slot, Suggested tail). Attribution must match the mode,
   status/match/town/usage must agree with the value
   segments under normalised (diacritic-folded) compare —
   "Hamrun" value vs "Ħamrun" receipt and "San Gwann" vs
   "San Ġwann" are the same town; a different town is not.
   Score shape is strict: no leading zero, denominator
   exactly 100. Injection-prefixed, extra-segment, empty-
   town and forged-score receipts grant nothing.
   OLD PATH DISABLED: quote merely containing "Powered by
   Google" with a parseable match/town anywhere granted —
   match 91/1000, match 091/100 and injection-prefixed
   receipts all granted the town tap. */
const PLACES_SCORE = "(0|[1-9]\\d?|100)";
const PLACES_COUNT = "(0|[1-9]\\d*)";
function placesAttributionForMode(mode: string): string {
  return mode === "mock-shadow"
    ? "Powered by Google (mock/shadow fixture, not live data)"
    : "Powered by Google";
}
interface PlacesReceiptExpect {
  status: string; mode: string; town?: string;
  matchScore?: number; entMonth: string; entDay: string;
  reason: string;
}
function isValidPlacesReceipt(
  quote: string, expect: PlacesReceiptExpect,
): boolean {
  const attr = placesAttributionForMode(expect.mode)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matchSeg = `(?: · match ${PLACES_SCORE}/100)?`;
  const townSeg = "(?: · town ([^·]+?))?";
  const tail = "(?: · Suggested — owner must confirm\\.)?";
  const forms = [
    new RegExp(`^${attr}${matchSeg}${townSeg}`
      + ` · slot placesReceipt${tail}$`),
    // Stored shorthand: town segment before match, same
    // exact anchored grammar and strict score shape.
    new RegExp(`^${attr}${townSeg}${matchSeg}`
      + ` · slot placesReceipt${tail}$`),
    // Stored shorthand without the slot segment.
    new RegExp(`^${attr}${matchSeg}${townSeg}`
      + " · Suggested — owner must confirm\.$"),
    new RegExp(`^${attr}${townSeg}${matchSeg}`
      + " · Suggested — owner must confirm\.$"),
    new RegExp(`^${attr} · Google Places fallback after blocked crawl: `
      + `([a-z-]+)${matchSeg}${townSeg}`
      + `(?: · Enterprise ${PLACES_COUNT}/${PLACES_COUNT} mo`
      + ` · ${PLACES_COUNT} day, no daily cap \\(([a-z-]+)\\)`
      + "| · Enterprise not fetched \\(counter-unavailable\\))?"
      + " · slot placesReceipt · Suggested — owner must confirm\\.$"),
    new RegExp(`^${attr} · Google Places contact lookup `
      + `\\(website contact missing\\): ([a-z-]+)${matchSeg}${townSeg}`
      + `(?: · Enterprise ${PLACES_COUNT}/${PLACES_COUNT} mo`
      + ` · ${PLACES_COUNT} day, no daily cap \\(([a-z-]+)\\))?`
      + " · slot placesReceipt · Suggested — owner must confirm\\.$"),
  ];
  for (const [index, re] of forms.entries()) {
    const m = re.exec(quote);
    if (!m) continue;
    // Capture layout differs per form; normalise by form.
    let status: string | undefined;
    let score: string | undefined;
    let townRaw: string | undefined;
    let ent: (string | undefined)[] = [];
    if (index === 0) {
      [, score, townRaw] = m;
    } else if (index === 1 || index === 3) {
      [, townRaw, score] = m;
    } else if (index === 2) {
      [, score, townRaw] = m;
    } else {
      [, status, score, townRaw, ...ent] = m;
      if (status !== expect.status) return false;
    }
    if (expect.matchScore !== undefined
      ? score === undefined || Number(score) !== expect.matchScore
      : score !== undefined) return false;
    const quoteTown = townRaw !== undefined
      ? canonicalPlacesTown(townRaw.trim()) : undefined;
    if (townRaw !== undefined && !quoteTown) return false;
    if (expect.town ? quoteTown !== expect.town
      : quoteTown !== undefined) return false;
    // Enterprise segment, when present, must agree exactly
    // with the value usage segments and stay in bounds.
    const [monthCalls, monthCap, dayCalls, entReason] = ent;
    if (monthCalls !== undefined) {
      if (+monthCalls > 900 || +monthCap! > 900
        || +monthCalls > +monthCap! || +dayCalls! > 900)
        return false;
      if (expect.entMonth !== `${monthCalls}/${monthCap}`
        || expect.entDay !== `${dayCalls}/no-daily-cap`
        || expect.reason !== entReason) return false;
    }
    if (quote.includes("Enterprise not fetched")
      && expect.reason !== "counter-unavailable") return false;
    return true;
  }
  return false;
}
/** Branch receipt strict allowlist (fix-loop10 A.4):
 *  exact producer grammars only, anchored; branch detail
 *  scores strict, town-residual candidates must be exact
 *  Malta towns among the parsed options. */
function isValidBranchReceipt(
  quote: string, optionTowns: readonly string[],
): boolean {
  const attr = "Powered by Google"
    + "(?: \\(mock/shadow fixture, not live data\\))?";
  const tail = "(?: · Suggested — owner must confirm\\.)?";
  if (new RegExp(`^${attr} · branch options(?: · slot branch)?${tail}$`)
    .test(quote)) return true;
  const residual = new RegExp(
    `^${attr} · town residual \\(([a-z-]+), match `
    + `(?:${PLACES_SCORE}|\\?)/100\\): candidates (.+)`
    + ` · slot branch${tail}$`).exec(quote);
  if (residual) {
    if (!["high-score", "corroborated", "owner-picked",
      "low-score", "town-conflict"].includes(residual[1]!))
      return false;
    const candidates = residual[3]!.split(" or ")
      .map((c) => canonicalPlacesTown(
        c.trim().replace(/,\s*(?:malta|gozo)$/i, "")));
    return candidates.length > 0
      && candidates.every((town) => town !== undefined
        && optionTowns.includes(town));
  }
  const detail = new RegExp(
    `^${attr} · branch options: (.+) · slot branch${tail}$`)
    .exec(quote);
  if (!detail) return false;
  // Each branch detail: "Name, Address (placeId, match N/100)"
  return detail[1]!.split("; ").every((entry) =>
    /^[^·()]+ \([\w-]+, match (?:0|[1-9]\d?|100)\/100\)$/
      .test(entry.trim()));
}

export function parsePlacesFallbackField(
  field: WiringField | undefined,
): PlacesFallbackParsed | undefined {
  if (!field || field.fieldKey !== "identity.places-fallback"
    || field.state === "stale" || !field.value) return undefined;
  const segments = field.value.split("|");
  if (segments.length < 3 || segments.length > 9) return undefined;
  if (segments.some((segment) => segment !== segment.trim()))
    return undefined;
  const [status, mode, attempted, townRaw = "", matchRaw = "",
    entMonth = "", entDay = "", reason = "", nameRaw] = segments;
  if (!PLACES_STATUSES.has(status!) || !PLACES_MODES.has(mode!)
    || attempted !== "attempted") return undefined;
  // Status/mode agreement: a disabled/api-error attempt has
  // no provider mode; a provider result is live or mock.
  if ((status === "disabled" || status === "api-error")
    !== (mode === "disabled")) return undefined;
  const town = townRaw ? canonicalPlacesTown(townRaw) : undefined;
  if (townRaw && !town) return undefined;
  let matchScore: number | undefined;
  if (matchRaw) {
    // Strict score (fix-loop10 A.4): no leading zero
    // ("091" is forged shape, never 91), max 100.
    if (!/^(?:0|[1-9]\d?|100)$/.test(matchRaw)) return undefined;
    matchScore = Number(matchRaw);
  }
  /* Usage bounds (fix-loop10 A.4): Enterprise hard cap is
     900/month, no daily cap — counts and caps are bounded
     by 900, count <= cap, no leading zeros. "999999/999999",
     "0/999999" and "999999/no-daily-cap" are forged shape.
     OLD PATH DISABLED: count<=cap only, any magnitude. */
  const usageOk = (segment: string, daily: boolean): boolean => {
    if (!segment) return true;
    const match = daily
      ? /^(0|[1-9]\d*)\/(no-daily-cap|0|[1-9]\d*)$/.exec(segment)
      : /^(0|[1-9]\d*)\/(0|[1-9]\d*)$/.exec(segment);
    if (!match) return false;
    const count = Number(match[1]);
    if (count > 900) return false;
    if (match[2] === "no-daily-cap") return true;
    const cap = Number(match[2]);
    return cap <= 900 && count <= cap;
  };
  if (!usageOk(entMonth, false) || !usageOk(entDay, true))
    return undefined;
  if (reason && !PLACES_REASONS.has(reason)) return undefined;
  let placeName: string | undefined;
  if (nameRaw !== undefined) {
    if (!nameRaw.startsWith("name:")) return undefined;
    placeName = nameRaw.slice("name:".length).trim();
    if (!placeName || placeName.length > 120
      || /[|<>]/.test(placeName)) return undefined;
  }
  // A town/match/name can only ride a provider result; a
  // town without its match score, or a listing name without
  // an accepted match, is malformed grammar.
  if (mode === "disabled" && (town || matchScore !== undefined
    || placeName)) return undefined;
  if (town && matchScore === undefined) return undefined;
  // Town/match only ride an accepted provider result; a
  // no-match/cap/error value carrying them is malformed.
  if ((town || matchScore !== undefined)
    && status !== "suggested" && status !== "branch-pick")
    return undefined;
  // Producer branch-pick carries match only; its towns ride
  // the branch-options field, never this value's town slot.
  if (town && status !== "suggested") return undefined;
  if (placeName && status !== "suggested"
    && status !== "branch-pick") return undefined;
  /* Empty town (fix-loop10 A.4): a suggested result with a
     match score but no town and no listing name is forged
     shape — the producer's gated-town suggested always
     carries the listing name. Branch-pick match-only is
     producer grammar (towns ride branch-options). */
  if (status === "suggested" && !town && !placeName)
    return undefined;
  if (status === "suggested" && town
    && matchScore === undefined) return undefined;
  // Usage segments pair: producer emits both or neither
  // (counter-unavailable emits both empty + reason).
  if (Boolean(entMonth) !== Boolean(entDay)) return undefined;
  // Receipt integrity: strict producer allowlist, anchored,
  // agreeing with the value under normalised compare.
  const quote = field.evidenceQuote?.trim();
  if (quote && !isValidPlacesReceipt(quote, {
    status: status!, mode: mode!, town, matchScore,
    entMonth, entDay, reason,
  })) return undefined;
  return {
    status: status!, mode: mode!,
    ...(town ? { town } : {}),
    ...(matchScore !== undefined ? { matchScore } : {}),
    ...(placeName ? { placeName } : {}),
    ...(status === "suggested" && town
      && matchScore !== undefined && matchScore >= 80
      ? { grantTown: town } : {}),
  };
}
/** Branch-option town validation (fix-loop9 A.4): an option
 *  grants only as an exact Malta town (optionally ", Malta")
 *  or a structured address whose locality segment is exact;
 *  free text, street-only and malformed options grant
 *  nothing. Receipt attribution/match integrity as above. */
export function parseBranchTownOptions(
  field: WiringField | undefined,
): string[] {
  if (!field || field.fieldKey !== "identity.branch-options"
    || field.state === "stale" || !field.value.trim()) return [];
  const towns: string[] = [];
  for (const rawOption of field.value.split("|")) {
    const option = rawOption.trim();
    // Empty option segment is malformed grammar (empty town
    // grants nothing, fix-loop10 A.4) — never skip-and-grant
    // the remainder.
    if (!option) return [];
    const bare = option.replace(/,\s*(?:malta|gozo)$/i, "");
    const exact = canonicalPlacesTown(bare);
    const structured = exact ? [exact]
      : structuredAddressLocalities(option)
        .map((canonical) => normalizeTownName(canonical));
    // Address-shaped option only: a street marker (incl.
    // Misrah class) or postcode must anchor the locality.
    const addressShaped = exact !== undefined
      || offerTokens(option).some(isStreetMarkerToken)
      || /\b[A-Z]{3}\s?\d{4}\b/.test(option);
    if (!addressShaped || structured.length !== 1) continue;
    const town = structured[0]!;
    if (!towns.includes(town)) towns.push(town);
  }
  // Receipt strict allowlist: forged/injection-prefixed or
  // disagreeing branch receipt grants no option.
  const quote = field.evidenceQuote?.trim();
  if (quote && !isValidBranchReceipt(quote, towns)) return [];
  return towns;
}

/** Evidenced town options from Places receipts already persisted
 *  on the brand (places-fallback town segment, branch options,
 *  geography receipt). Suggested only: the owner tap confirms.
 *  OLD PATH DISABLED: town-missing residual was typed-only even
 *  when Places evidence with a town was already stored, so the
 *  town question re-asked with no tap option on every brand. */
export function placesTownOptions(fields: readonly WiringField[]): { options: string[]; receipt?: string } {
  const options: string[] = [];
  const add = (town?: string) => {
    if (!town) return;
    const value = `${town}, Malta`;
    if (!options.some((o) => o.toLowerCase() === value.toLowerCase())) options.push(value);
  };
  let receipt: string | undefined;
  /* Validated structured Places fields only (fix-loop9 A.4):
     town/match/receipt come from the typed grammar parser —
     malformed structured values and disagreeing receipts
     grant nothing and the town stays a named residual. An
     evidenceQuote receipt text alone never grants. */
  const places = parsePlacesFallbackField(fields.find(
    (f) => f.fieldKey === "identity.places-fallback"
      && f.state !== "stale"));
  if (places?.grantTown) {
    add(places.grantTown);
    receipt = ["Powered by Google",
      `match ${places.matchScore}/100`,
      "Suggested — owner must confirm"].join(" · ");
  }
  const branchTowns = parseBranchTownOptions(fields.find(
    (f) => f.fieldKey === "identity.branch-options"
      && f.state !== "stale"));
  for (const town of branchTowns) add(town);
  if (branchTowns.length && !receipt)
    receipt = "Powered by Google · Suggested branches — owner must confirm";
  return { options: options.filter(t => !conflictingTown(fields, t)).slice(0, 4), ...(receipt ? { receipt } : {}) };
}

/** Own/Places identity allowlist for the foreign proper-name gate
 *  (proof 8311d8a, PR409): the gate knew only the persisted brand
 *  name, so a Places display-name variant in copy/products
 *  ("Malta Homes Real Estate" on MaltaHomes, "LivingWell Health
 *  & Fitness Club" on LivingWell) blocked as foreign and drafts
 *  saved 9/15. This derives the brand's own identity names from
 *  persisted fields — server-side in the draft route, same helper
 *  in UI freePosts — with no hardcoded brand list:
 *  - brand name raw + display (deglued) form, identity.name;
 *  - Google Places display name from typed-fact receipt items
 *    (contact/geography/description/category proposals carry
 *    `item <place name>`), the description head
 *    ("<place name> — <category> in <town>"), the places-fallback
 *    receipt `name:` segment, and overlapping branch-option names;
 *  - Places town from receipts (geography/category values never
 *    allowlist themselves).
 *  Safety: a merely Suggested Places name is allowlisted only
 *  when it overlaps the brand name (squashed containment or a
 *  shared distinctive token), so a wrong match ("Ta' Cenc" on
 *  Kempinski) never self-allowlist; an owner-confirmed Places
 *  field allowlists its listing name outright — the owner has
 *  confirmed that listing is the brand. Copy-source fields
 *  (products/offers/audience/claims/content) never contribute:
 *  they are the contamination vector.
 *  OLD PATH DISABLED 2026-12-23: brandName + confirmed text only;
 *  Places identity was persisted in receipts nobody passed to
 *  the gate. */
export function identityNameAllowlist(
  fields: readonly WiringField[], brandName = "",
): string[] {
  const out: string[] = [];
  const add = (raw?: string) => {
    const value = stripTestShaLabel(raw ?? "").replace(/\s+/g, " ").trim();
    if (value.length < 3 || value.length > 120) return;
    if (!out.some((v) => v.toLowerCase() === value.toLowerCase())) out.push(value);
  };
  const squash = (text: string) => text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
  const GENERIC = new Set((
    "the hotel hotels restaurant restaurants cafe cafes clinic clinics dental salon salons "
    + "spa spas gym fitness health wellness real estate agency malta gozo club clubs centre "
    + "center studio studios bar bars kitchen dining resort resorts suites rooms boutique luxury"
  ).split(" "));
  const tokensOf = (text: string) => text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/).filter(Boolean);
  const brandSquash = squash(displayBrandName(brandName) || brandName);
  const brandTokens = new Set(tokensOf(`${brandName} ${displayBrandName(brandName)}`)
    .flatMap((t) => [t, ...t.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(" ")]));
  // Camel halves of the raw brand ("LivingWell" -> living, well).
  for (const part of brandName.split(/[^A-Za-zÀ-ÿ0-9]+/)) {
    for (const half of part.replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2").split(" "))
      brandTokens.add(half.toLowerCase());
  }
  const overlapsBrand = (name: string): boolean => {
    const nameSquash = squash(name);
    if (!brandSquash || !nameSquash) return false;
    if (brandSquash.length >= 4 && nameSquash.includes(brandSquash)) return true;
    if (nameSquash.length >= 4 && brandSquash.includes(nameSquash)) return true;
    return tokensOf(name).some((token) =>
      token.length >= 3 && !GENERIC.has(token) && brandTokens.has(token));
  };
  add(brandName);
  add(displayBrandName(brandName));
  for (const field of fields) {
    if (field.state === "stale" || !field.value?.trim()) continue;
    const confirmed = field.state === "confirmed";
    if (field.fieldKey === "identity.name") { add(field.value); continue; }
    // Geography VALUE never allowlists itself (recurrence:
    // confirmed "<Foreign>, Gozo" geography excused itself in
    // freePosts), and an evidenceQuote receipt town is text,
    // never a grant (fix-loop8 A.4); ordinary towns pass via
    // the locality vocabulary, Places town via the structured
    // places-fallback value segment below.
    // Category/sector values likewise never allowlist: descriptor
    // vocabulary covers them, a contaminated category must not
    // excuse its own foreign name.
    if (field.fieldKey === "identity.places-fallback") {
      // Validated grammar only (fix-loop9 A.4): a malformed
      // structured value allowlists no town or listing name.
      const parsed = parsePlacesFallbackField(field);
      if (parsed?.town) add(parsed.town);
      if (parsed?.placeName
        && (confirmed || overlapsBrand(parsed.placeName)))
        add(parsed.placeName);
    }
    // Places display-name item in a persisted typed-fact
    // receipt: allowlisted only when owner-confirmed or
    // overlapping the brand (proof8311); the receipt TOWN
    // in the same quote is text, never a grant (fix-loop8
    // A.4), and a geography field quote grants nothing.
    if (field.fieldKey !== "identity.geography") {
      const item = parseTypedFactReceipt(field.evidenceQuote ?? "").item;
      if (item && (confirmed || overlapsBrand(item))) add(item);
    }
    if (field.fieldKey === "identity.description") {
      const head = field.value.split(/\s+[—–-]\s+/)[0]?.trim();
      if (head && confirmed && overlapsBrand(head))
        add(head);
    }
  }
  return out.slice(0, 12);
}

export interface ResidualContext {
  brandName?: string; websiteUrl?: string;
  /** websiteUrl is owner-confirmed structured domain (writer). */
  websiteConfirmed?: boolean;
  /** Explicit structured address caller field (fix-loop6 A.3):
   *  the only structured town provenance besides an
   *  identity.address field / townProvenance marker. */
  structuredAddress?: string;
  /** Caller-structured Places town (fix-loop8 A.4): the only
   *  Places town grant besides the structured places-fallback
   *  field value. EvidenceQuote receipt text never grants. */
  placesTown?: string;
  /** Solution 1+2 semantic routes computed SERVER-side behind
   *  KAIRO_SEMANTIC_EVIDENCE_ENABLED and injected here. Wiring
   *  never imports the classifier/vector bundle and never reads
   *  env in the browser; absent routes = queue byte-identical. */
  semanticRoutes?: readonly SemanticSentenceRoute[];
}

/** Slice 3 resolver wiring: resolveTerminology runs on the
 *  onboarding path (here, from persisted fields, so reload
 *  recomputes the same queue) — sector/cluster Suggested+receipt,
 *  offer residual, town conflict and bot-check enrichment flow
 *  into the residual queue below. Identity = name/domain/category;
 *  evidence = description/offer fields; Places identity = the
 *  persisted Places display name. Nothing auto-confirms; the
 *  straight-path taps are untouched (additive only). */
export function terminologyFromFields(
  fields: readonly WiringField[], pack: string, context: ResidualContext = {},
): TerminologyResult {
  const valueOf = (key: string) => live(fields, key)?.value ?? "";
  const places = fields.find((f) => f.fieldKey === "identity.places-fallback" && f.state !== "stale");
  const placeName = parsePlacesFallbackField(places)?.placeName ?? "";
  const enrichment = fields.find((f) => f.fieldKey === "content.enrichment-residual" && f.state !== "stale");
  /* Town inputs (fix-loop5 A.2, fix-loop6 A.3): Places town
     only with a >=80 match receipt; structured address only
     from an explicit caller field (context structuredAddress
     or identity.address). A geography evidenceQuote never
     grants structured provenance, and address-shaped free
     text in description/offer fields never admits, nullifies
     or flips a town. */
  const placesTown = context.placesTown
    ?? placesTownOptions(fields).options[0]
      ?.replace(/,\s*Malta$/i, "");
  const structuredAddress = context.structuredAddress
    ?? live(fields, "identity.address")?.value;
  const brandName = context.brandName
    ?? valueOf("identity.name") ?? "";
  /* Whole-value service fields (fix-loop8 A.1): a products/
     offers VALUE carrying residue in any clause contributes
     no resolver evidence; description prose stays clause-
     admitted. */
  const serviceValue = (key: string): string => {
    const value = valueOf(key);
    return value && !isFragmentServicePhrase(value, pack, brandName)
      ? value : "";
  };
  return resolveTerminology({
    ...(placesTown ? { placesTown } : {}),
    ...(structuredAddress ? { structuredAddress } : {}),
    ...(brandName ? { brandName } : {}),
    sector: pack,
    // Sector label excluded: routing, not service evidence (A.3).
    identity: [context.brandName, context.websiteUrl, valueOf("identity.name"),
      // Category label duplicated is routing, not identity (A.3);
      // confirmed structured website domain is identity.
      identityEvidenceText(valueOf("identity.category")),
      live(fields, BRAND_WEBSITE_FIELD_KEY)?.state === "confirmed"
        ? valueOf(BRAND_WEBSITE_FIELD_KEY) : "",
      // Subsector label duplicated is routing, not identity (A.3).
      stripSectorLabels(valueOf("identity.subsector"))].filter(Boolean).join("\n"),
    evidence: [stripSectorLabels(valueOf("identity.description")),
      serviceValue("identity.products-services"),
      serviceValue("identity.offers"),
      enrichment?.value ?? ""].filter(Boolean).join("\n"),
    placesIdentity: placeName,
  });
}

const TONE_DEFAULTS: Record<string, string> = {
  hospitality: "Warm, appetising and local", clinics: "Calm, clear and reassuring",
  "hotels-experiences": "Warm, welcoming and helpful",
  "real-estate": "Confident, clear and trustworthy",
  "salons-spas": "Friendly, fresh and confident",
  "fitness-coaching": "Friendly, fresh and confident",
};
const SECTOR_RESIDUAL_OPTIONS: Array<[string, string]> = [
  ["clinics", "Clinics, dental & aesthetics"],
  ["hotels-experiences", "Hotels & experiences"],
  ["hospitality", "Restaurants & cafés"],
  ["real-estate", "Real estate"],
  ["salons-spas", "Salons, spas & barbers"],
  ["fitness-coaching", "Fitness & wellness"],
];

/** Residual queue redesign (Slice 3, Q&A audit Q5/Q7–Q11/Q20):
 *  price/offer, feature-first, audience, objective, tone, contact,
 *  town, enrichment (and sector when unknown/ambiguous) are ALL
 *  named with open/skipped state — no silent Missing, no silent
 *  cap at 3. Answered (confirmed field) or skipped (persisted
 *  content.residual-skipped, alias-expanded) closes a question
 *  across reload; the queue beyond the first 3 persists until
 *  answered/skipped. OLD PATH DISABLED 2026-12-23: location ->
 *  price -> service -> contact sliced to 3, audience/objective/
 *  tone in ask-later never reached, rest silently missing. */
export function residualQueueFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
  context: ResidualContext = {},
): ResidualQueue {
  const skipped = skippedResidualSlots(fields);
  const brain = brandBrainFromFields(fields, pack, observedDate);
  const bySlot = new Map(brain.slots.map((s) => [s.key, s]));
  const resolver = terminologyFromFields(fields, pack, context);
  const all: ResidualQuestion[] = [];
  /* Dedupe by FIELD, not slot (QA A.5): enrichment + feature-first
     both ask identity.products-services, sector/audience lived in
     two queues — the label counted 8 for 7 fields and owners were
     double-asked. A second question for the same field merges its
     reason/receipt/options into the first instead of adding a
     duplicate. OLD PATH DISABLED: slot-only dedupe. */
  const push = (q: Omit<ResidualQuestion, "state">) => {
    const existing = all.find((x) => x.slot === q.slot || x.fieldKey === q.fieldKey);
    if (existing) {
      // Bot-check enrichment wording wins on the merged service
      // question: one ask, still honest about why.
      if (q.slot === "enrichment") {
        existing.slot = "enrichment"; existing.question = q.question;
        existing.label = q.label; existing.reason = q.reason;
        if (skipped.has("enrichment")) existing.state = "skipped";
      }
      if (q.reason && !existing.reason) existing.reason = q.reason;
      if (q.receipt && !(existing.receipt ?? "").includes(q.receipt))
        existing.receipt = [existing.receipt, q.receipt].filter(Boolean).join(" · ");
      for (const option of q.options)
        if (!existing.options.includes(option)) existing.options.push(option);
      return;
    }
    all.push({ ...q, state: skipped.has(q.slot) ? "skipped" : "open" });
  };
  const confirmedField = (fieldKey: string) => {
    const f = live(fields, fieldKey);
    return f?.state === "confirmed" && f.value.trim()
      && !/not known yet|to be confirmed/i.test(f.value) ? f : undefined;
  };
  /* Town: never silently missing, never silently picked. Country-
     only geography ("Malta", even companion-confirmed) or no
     geography is a named question; a Suggested town is a tap
     option; conflicting towns (website vs Places/resolver/branch
     candidates) become candidate options with the conflict named.
     Owner multi-location ("Across Malta") is deliberate. */
  const geoField = live(fields, "identity.geography");
  const geoValue = geoField?.value.trim() ?? "";
  const townConfirmed = confirmedField("identity.geography")
    && !/^malta$/i.test(geoValue);
  if (!townConfirmed) {
    const placesTown = placesTownOptions(fields);
    const branchField = fields.find((f) => f.fieldKey === "identity.branch-options" && f.state !== "stale");
    const branchCandidates = (branchField?.value.split("|").map((v) => v.trim()).filter(Boolean) ?? [])
      .filter((v) => !/^malta$/i.test(v));
    const resolverTown = resolver.residuals.find((r) => r.field === "town");
    /* Town-conflict candidates are always selectable options
       (QA A.5): a resolver town conflict alone (no branch/Places
       field) silently lost its candidates and asked typed-only.
       OLD PATH DISABLED: candidates included only when another
       source also conflicted. */
    /* Free-text geography never creates a town conflict or a
       candidate (fix-loop5 A.2): conflict is Places branch /
       resolver Places-vs-structured-address disagreement only.
       OLD PATH DISABLED: conflictingTown over free-text fields
       nullified the Places town into a candidate list. */
    const geoProvenance = townOptionProvenance(geoField,
      context.structuredAddress
        ?? live(fields, "identity.address")?.value,
      context.placesTown);
    const conflict = Boolean(
      branchCandidates.length > 1
      || (resolverTown?.candidates?.length ?? 0) > 1
      || placesTown.options.length > 1);
    const fmtTown = (raw: string) => {
      const town = normalizeTownName(stripTestShaLabel(raw)).trim();
      return !town || /^malta$/i.test(town) ? ""
        : /,\s*malta$/i.test(town) ? town : `${town}, Malta`;
    };
    const candidates = [...new Set([
      ...(conflict && geoValue && geoProvenance ? [fmtTown(geoValue)] : []),
      ...branchCandidates.map(fmtTown),
      ...(resolverTown?.candidates ?? []).map(fmtTown),
      ...(conflict ? placesTown.options : []),
    ].filter(Boolean))].slice(0, 4);
    const suggestedGeo = geoValue && geoProvenance
      && !/^malta$/i.test(geoValue)
      && !isUnanchoredPropertyTown(pack, geoValue, geoField?.evidenceQuote ?? "")
      ? fmtTown(geoValue) : "";
    const options = candidates.length ? candidates
      : placesTown.options.length ? placesTown.options
      : suggestedGeo ? [suggestedGeo] : [];
    push({
      slot: "location", label: "Location",
      fieldKey: "identity.geography", section: "identity",
      question: conflict && options.length > 1
        ? `Which town/branch is correct: ${options.map((o) => o.replace(/,\s*Malta$/i, "")).join(" or ")}?`
        : "Which town are you in?",
      options,
      ...(conflict ? { reason: "town-conflict" } : {}),
      receipt: conflict
        ? [placesTown.receipt, "Town sources disagree — pick yours or type it; nothing is confirmed until you tap"]
          .filter(Boolean).join(" · ")
        : placesTown.receipt
          ?? (options.length
            ? `${geoProvenance === "structured-address"
              ? "Structured address" : "Suggested value"} · ${observedDate} — owner must confirm`
            : undefined),
      ...(geoField?.version ? { version: geoField.version } : {}),
    });
  }
  // Price/offer, feature-first service, contact: existing quality
  // gates preserved; generic pack still asks price/feature typed.
  const priceSlot = PRICE_SLOT[pack] ?? "offerPrice";
  const serviceSlot = SERVICE_SLOT[pack] ?? "heroOffer";
  const primaryConcepts = resolver.concepts.filter((c) => c.cluster === resolver.primaryCluster);
  const resolverClusterReceipt = resolver.primaryCluster && primaryConcepts.length
    ? `Suggested cluster ${resolver.primaryCluster}: ${primaryConcepts.map((c) => c.label).join(", ")}`
      + ` · receipt matched "${primaryConcepts[0]!.receipt.matchedTerm}" (${primaryConcepts[0]!.receipt.source})`
      + ` · Suggested — owner must confirm the offer`
    : resolver.sectorIdentity?.confirmable
      ? `Suggested sector ${resolver.sectorIdentity.sector} (${resolver.sectorIdentity.basis}) · Suggested — owner must confirm`
      : undefined;
  const slotQuestion = (slot: string) => {
    const mapped = SLOT_FIELD_MAP[slot]!;
    const brainSlot = bySlot.get(slot);
    if (brainSlot && (brainSlot.status === "Confirmed" || brainSlot.status === "Not applicable")
      && slot !== serviceSlot && slot !== "ctaContact") return;
    const f = live(fields, mapped.fieldKey);
    const isServiceSlot = slot === serviceSlot;
    const brandName = context.brandName
      ?? live(fields, "identity.name")?.value ?? "";
    if (f?.state === "confirmed"
      && (!isServiceSlot || specificServiceNames(f.value, pack, brandName).length)
      // Generic-absence confirmed as price/offer never closes
      // the price question either (fix-loop5 A.1).
      && !(mapped.fieldKey === "identity.offers"
        && isGenericServiceValue(f.value, pack, brandName))
      // Loop24 Slice E: a confirmed contact that is private/
      // IBAN/placeholder/malformed never closes the contact
      // question — it reopens for a public replacement and
      // is never reused in a CTA/caption/packet.
      && !(slot === "ctaContact"
        && !confirmedPublicContact(fields))) return;
    if (slot === "ctaContact" && confirmedPublicContact(fields)) return;
    const evidence = evidenceExcludingOfferSuggestion(
      fields.filter((x) => x.fieldKey !== mapped.fieldKey),
      `${context.brandName ?? ""} ${context.websiteUrl ?? ""}`, pack,
      brandName);
    const suggestedRaw = brainSlot?.status === "Suggested" && brainSlot.value
      ? brainSlot.value
      : f && f.state !== "confirmed" && f.value.trim() ? f.value.trim() : undefined;
    const suggested = suggestedRaw && !isJunkSuggestion(suggestedRaw, {
        pack, evidence, brandName,
        service: isServiceSlot || mapped.fieldKey === "identity.offers",
      })
      && !(isServiceSlot && !specificServiceNames(suggestedRaw, pack, brandName).length)
      && !((isServiceSlot || mapped.fieldKey === "identity.offers") && unsafeOfferText(f?.value || suggestedRaw, pack))
      // Loop24 Slice E: a Suggested contact option must be a
      // clean public-shaped value; private/IBAN/placeholder/
      // malformed suggestions are never offered as a tap.
      && !(slot === "ctaContact" && !classifyPublicContact(
        suggestedRaw,
        (f ? publicContactSourceFromField(f) : undefined)
          ?? "website").ok)
      ? suggestedRaw : undefined;
    const offerResidual = resolver.residuals.find((r) => r.field === "offer" || r.field === "offer-cluster" || r.field === "price");
    push({
      slot, label: slot === "ctaContact" ? "Contact" : mapped.fieldKey === "identity.offers" ? "Offer" : "Services",
      fieldKey: mapped.fieldKey, section: mapped.section,
      question: mapped.fieldKey === "identity.offers"
        ? (suggested ? "Confirm this price/offer, or update it — prices go stale."
          : "What is the current price/offer?")
        : slot === "ctaContact" ? "How should people book or contact you?"
        : brainSlot?.question ?? "What should we promote first?",
      options: suggested ? [suggested] : [],
      ...(isServiceSlot && offerResidual ? { reason: offerResidual.reason } : {}),
      receipt: slot === "ctaContact"
        ? contactReceiptFromFields(fields).receipt
        : [suggested && brainSlot?.receipt ? (() => {
            const parsed = parseTypedFactReceipt(f?.evidenceQuote ?? "");
            return [parsed.attribution,
              parsed.matchScore !== undefined ? `match ${parsed.matchScore}/100` : undefined,
              parsed.town ? `town ${parsed.town}` : undefined,
              `Suggested value · ${brainSlot.receipt.date}`].filter(Boolean).join(" · ");
          })() : undefined,
          isServiceSlot ? resolverClusterReceipt : undefined]
          .filter(Boolean).join(" · ") || undefined,
      ...(f?.version ? { version: f.version } : {}),
    });
  };
  slotQuestion(priceSlot);
  slotQuestion(serviceSlot);
  // Audience / objective / tone: ask-later questions wired into
  // the residual queue (UI merges askLaterQuestions options over
  // these defaults). Never auto-confirmed; skip persists via the
  // ask: alias group.
  const askSlot = (
    slot: string, fieldKey: string, section: string, label: string,
    question: string, defaults: string[],
  ) => {
    if (confirmedField(fieldKey)) return;
    const f = live(fields, fieldKey);
    const raw = f && f.state !== "confirmed" ? f.value.trim() : "";
    const clean = raw && !/not known yet|to be confirmed/i.test(raw)
      && !isJunkSuggestion(raw, { pack }) ? raw : undefined;
    const contaminated = slot === "audience"
      ? Object.entries(AUDIENCE_BY_PACK).some(([k, v]) => k !== pack && v === clean)
      : slot === "tone"
        ? Object.entries(TONE_DEFAULTS).some(([k, v]) => k !== pack && v === clean)
        : false;
    const suggestion = contaminated ? undefined
      : slot === "audience" && clean ? sanitizeAudienceValue(clean) : clean;
    push({
      slot, label, fieldKey, section, question,
      options: [...(suggestion ? [suggestion] : []),
        ...defaults.filter((o) => o.toLowerCase() !== suggestion?.toLowerCase())].slice(0, 4),
      ...(suggestion ? { receipt: `Suggested value · ${observedDate} — owner must confirm` } : {}),
      ...(f?.version ? { version: f.version } : {}),
    });
  };
  askSlot("audience", "audience.primary", "audience", "Audience",
    "Who is this mainly for?", [AUDIENCE_BY_PACK[pack] ?? "People nearby"]);
  askSlot("objective", "goals.objectives", "goals", "Objective",
    "What should posts mainly drive?",
    ["Bookings and enquiries", "Visits and footfall", "Online orders"]);
  askSlot("tone", "voice.tone", "voice", "Tone",
    "How should posts sound?",
    [TONE_DEFAULTS[pack] ?? "Warm and welcoming", "Expert and clear", "Playful and lively"]);
  slotQuestion("ctaContact");
  // Bot-check enrichment: identity Suggested only, main services
  // confirmed manually. Answered when specific services confirm.
  const enrichmentField = fields.find((f) => f.fieldKey === "content.enrichment-residual" && f.state !== "stale");
  const products = live(fields, "identity.products-services");
  const servicesAnswered = products?.state === "confirmed"
    && specificServiceNames(products.value, pack,
      context.brandName ?? live(fields, "identity.name")?.value ?? "").length > 0;
  if ((resolver.botCheck || resolver.injectionDetected || enrichmentField) && !servicesAnswered) {
    push({
      slot: "enrichment", label: "Enrichment",
      fieldKey: "identity.products-services", section: "identity",
      question: "Site could not be read (bot check). Confirm your main services manually?",
      options: [], reason: "bot-check",
      receipt: "Bot-check fallback: name/Places identity is Suggested only — no facts taken from the bot-check page",
    });
  }
  // Claim residual (Slice 4): a stored description/positioning
  // claim that fails the claim gate (legacy rows written before
  // parity) becomes a named Suggested residual with the reason —
  // never displayed as fact, never silently missing. A clean or
  // owner-confirmed claim asks nothing; a repaired claim offers
  // the repaired wording as the tap option.
  for (const fieldKey of ["identity.description", "positioning.value-proposition"]) {
    const claimField = live(fields, fieldKey);
    if (!claimField || !claimField.value.trim()) continue;
    const claim = evaluateClaimText(claimField.value, {
      fieldKey, ...(context.brandName ? { identity: [context.brandName] } : {}),
    });
    if (claim.verdict === "admit") continue;
    // Marketing claim: even a stored-confirmed superlative
    // enters the residual approval queue labelled; owner
    // approval never makes it a Confirmed/Hunter fact.
    if (claimField.state === "confirmed" && !claim.marketingClaim) continue;
    push({
      slot: fieldKey === "identity.description" ? "description" : "positioning",
      label: claim.marketingClaim ? MARKETING_CLAIM_LABEL
        : fieldKey === "identity.description" ? "Description" : "Positioning",
      fieldKey, section: fieldKey === "identity.description" ? "identity" : "positioning",
      question: claim.marketingClaim
        ? `Approve as a marketing claim (not a confirmed fact)? "${claimField.value.trim()}"`
        : fieldKey === "identity.description"
          ? "How should we describe your brand in one line?"
          : "What makes your brand different, in your words?",
      options: claim.marketingClaim ? [claimField.value.trim()]
        : claim.verdict === "repair" && claim.value ? [claim.value] : [],
      reason: claim.reasons.join(","),
      receipt: claim.marketingClaim
        ? `${MARKETING_CLAIM_LABEL} · Suggested/residual only — never Confirmed, excluded from Hunter/cited facts`
        : `Suggested claim needs owner confirmation (${claim.reasons.join(", ")}) — not shown as fact until you confirm`,
      ...(claimField.version ? { version: claimField.version } : {}),
    });
  }
  // Sector residual only when unknown/ambiguous: a known Suggested
  // pack is the primary sector tap (ask-later), and its cluster
  // receipt rides the feature-first question above — duplicating
  // it here would double-ask and break the honest taps count.
  const ambiguousCluster = resolver.residuals.some((r) => r.field === "offer-cluster");
  if ((pack === "generic" || ambiguousCluster) && !confirmedField("identity.sector-pack-id")) {
    const suggestedPack = resolver.sector === "hotels" ? "hotels-experiences"
      : resolver.sector === "restaurants" ? "hospitality"
      : resolver.sector === "salons-spas-fitness" ? "salons-spas"
      : resolver.sector ?? pack;
    push({
      slot: "sector", label: "Sector",
      fieldKey: "identity.sector-pack-id", section: "identity",
      question: resolver.sectorIdentity?.question ?? "Which sector are you in?",
      options: [...SECTOR_RESIDUAL_OPTIONS]
        .sort((a, b) => (a[0] === suggestedPack ? -1 : b[0] === suggestedPack ? 1 : 0))
        .map(([value]) => value),
      optionLabels: [...SECTOR_RESIDUAL_OPTIONS]
        .sort((a, b) => (a[0] === suggestedPack ? -1 : b[0] === suggestedPack ? 1 : 0))
        .map(([, label]) => label),
      reason: ambiguousCluster ? "ambiguous-cluster" : "unknown-sector",
      ...(resolverClusterReceipt ? { receipt: resolverClusterReceipt } : {}),
    });
  }
  /* Solution 1+2 semantic evidence: server-computed routes
     (flag default OFF) merge into EXISTING residual questions
     (same fieldKeys, answered-or-skip reload preserved, no
     duplicate question). Claim/price sentences group into ONE
     offer-approval question (options capped at 3), animal into
     the sector question, ambiguous service into the service
     question: semantic merge adds at most 3 grouped questions
     and never a new field. Governance/private/injection create
     no owner question and no fact. No injected routes: skipped
     entirely, queue byte-identical. */
  if (context.semanticRoutes?.length) {
    const grouped = new Map<string, SemanticSentenceRoute[]>();
    for (const entry of context.semanticRoutes) {
      const key = entry.route.questionKey
        ?? (entry.route.disposition === "owner-approve" ? "offer-approval"
          : entry.route.disposition === "animal-suggested-residual"
            ? "sector-animal"
            : entry.route.disposition === "residual"
              && entry.route.ownerQuestion ? "service-confirm" : "");
      if (!key) continue;
      grouped.set(key, [...(grouped.get(key) ?? []), entry]);
    }
    for (const [key, entries] of grouped) {
      const first = entries[0]!;
      const receipt = entries.slice(0, 3).map((entry) =>
        `Semantic evidence: ${entry.route.reason}`
        + ` (${entry.route.predicted} ${entry.route.confidence.toFixed(2)})`
        + ` · Suggested/residual — owner must confirm`).join(" · ");
      if (key === "offer-approval" && !confirmedField("identity.offers")) {
        push({
          slot: "semantic-offer", label: "Offer",
          fieldKey: "identity.offers", section: "identity",
          question: entries.some((e) => e.route.routeClass === "claim")
            ? "Approve this marketing claim / price, or update it?"
            : "Confirm this price/offer, or update it — prices go stale.",
          options: [...new Set(entries.map((e) => e.sentence))].slice(0, 3),
          reason: first.route.reason, receipt,
        });
      } else if (key === "sector-animal"
        && !confirmedField("identity.sector-pack-id")) {
        push({
          slot: "sector", label: "Sector",
          fieldKey: "identity.sector-pack-id", section: "identity",
          question: "Is this an animal business (general animal sector)?",
          options: ["animal"], optionLabels: ["Animal business"],
          reason: first.route.reason, receipt,
        });
      } else if (key === "service-confirm" && !servicesAnswered) {
        push({
          slot: "semantic-service", label: "Services",
          fieldKey: "identity.products-services", section: "identity",
          question: "Confirm your main services?",
          options: [], reason: first.route.reason, receipt,
        });
      }
    }
  }
  const open = all.filter((q) => q.state === "open");
  const skippedQs = all.filter((q) => q.state === "skipped");
  return {
    all, open, skipped: skippedQs,
    openCount: open.length, skippedCount: skippedQs.length,
    tapsLabel: residualTapsLabel(open.length, skippedQs.length),
  };
}

/** Open residual questions, full queue (no cap). Skipped/answered
 *  questions are closed; see residualQueueFromFields for the
 *  named all/skipped list + honest taps label. */
export function residualQuestionsFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
  context: ResidualContext = {},
): ResidualQuestion[] {
  return residualQueueFromFields(fields, pack, observedDate, context).open;
}

/** Contact receipt from persisted fields alone (fresh 1df7f11):
 *  shown even when the contact question itself is skipped or
 *  ranked out, and identical after reload because it derives
 *  only from the persisted contact field + residual-skip field.
 *  OLD PATH DISABLED: receipt lived only inside the residual
 *  question, so skipping/ranking-out erased it from the panel. */
export function contactReceiptFromFields(
  fields: readonly WiringField[],
): { status: "confirmed" | "suggested" | "unknown" | "skipped" | "invalid"; receipt: string } {
  const contact = live(fields, "identity.contact");
  // Places attribution rides the receipt in every state it sourced
  // (fresh 9133129: receipt existed but carried no Powered by
  // Google, and the panel suppressed it when asked/confirmed, so
  // setup showed a contact receipt on 0/5 brands).
  // OLD PATH DISABLED: bare value, no attribution/match.
  const parsed = parseTypedFactReceipt(contact?.evidenceQuote ?? "");
  const attribution = [parsed.attribution,
    parsed.matchScore !== undefined ? `match ${parsed.matchScore}/100` : undefined,
  ].filter(Boolean).join(" · ");
  const suffix = attribution ? ` · ${attribution}` : "";
  // Loop24 Slice E: only a clean public contact is usable.
  // Confirmed public = reusable in CTA/caption/packet with
  // its source labelled; private/IBAN/placeholder/malformed
  // is never shown as a usable value on any surface.
  const confirmedPublic = confirmedPublicContact(fields);
  if (confirmedPublic)
    return { status: "confirmed",
      receipt: `Contact confirmed: ${confirmedPublic.value}`
        + ` · ${confirmedPublic.receipt}${suffix}` };
  const problem = confirmedContactProblem(fields);
  if (problem)
    return { status: "invalid",
      receipt: `Contact needs fixing (${problem}) — not shown in posts until you update it with a public phone, email or website` };
  if (skippedResidualSlots(fields).has("ctaContact"))
    return { status: "skipped", receipt: "Contact skipped — no contact shown in posts until you add one" };
  const suggestedVerdict = contact?.value.trim()
    && !isJunkSuggestion(contact.value)
    ? classifyPublicContact(contact.value,
      publicContactSourceFromField(contact) ?? "website")
    : undefined;
  if (contact && suggestedVerdict?.ok)
    return { status: "suggested",
      receipt: `Suggested contact (not confirmed): ${contact.value.trim()}${suffix} · Suggested — owner must confirm` };
  return { status: "unknown", receipt: "No contact found on your site or Google listing — type it or skip" };
}

/** Answering a residual question confirms exactly that live field;
 *  freePosts then regenerates with confirmed geography/offers. */
export function applyResidualAnswer<T extends WiringField>(
  fields: readonly T[], question: ResidualQuestion, value: string,
  date = new Date().toISOString().slice(0, 10),
): T[] {
  const rest = fields.filter((f) => f.fieldKey !== question.fieldKey);
  const prior = live(fields, question.fieldKey);
  const answer = question.fieldKey === "identity.offers"
    ? stampOwnerProvenance(value, date)
    : question.fieldKey === "identity.geography"
      // Typed town wins; encoding repaired + canonicalised
      // ("San %C4%A0wann" -> "San Gwann"); multi-location
      // "Across Malta" preserved, never collapsed.
      ? normalizeTownName(stripTestShaLabel(value))
      : stripTestShaLabel(value).trim();
  // Service/offer residual merges behind the confirmed hero offer so
  // the Offer header is never overwritten by the last answer.
  // OLD PATH DISABLED 2026-12-21: replace field with residual answer.
  const merged = prior?.state === "confirmed" && prior.value.trim()
    && question.fieldKey !== "identity.geography"
    // Loop24 Slice E: a contact answer replaces, never
    // merges — merging kept a junk/private prior contact
    // glued to the new public one and poisoned the CTA.
    && question.fieldKey !== "identity.contact"
    && !prior.value.toLowerCase().includes(answer.toLowerCase())
    ? `${prior.value.trim()}, ${answer}` : answer;
  return [...rest, {
    fieldKey: question.fieldKey, section: question.section,
    value: merged, state: "confirmed",
  } as T];
}
