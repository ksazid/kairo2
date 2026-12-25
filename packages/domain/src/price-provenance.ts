/**
 * ONE canonical price provenance format (permanent regression fix,
 * 2026-12-21): `(channel · YYYY-MM-DD)`.
 *
 * OLD PATH DISABLED: two formats coexisted — deep extraction emitted
 * `(source channel: website; observed 2026-12-21; https://…)` while
 * the wiring/residual/writer layer only recognised
 * `(website · 2026-12-21)`, so provenanced prices were treated as
 * unprovenanced, residual options came back empty and the price was
 * stripped from drafts. Every producer now emits the canonical form
 * and every consumer parses BOTH forms through here, so already-stored
 * deep-format values keep working.
 */
import { isHotelContextDiningText } from "./terminology-packs";

export interface PriceProvenance { channel: string; date: string; raw: string }

const CANONICAL_RE = /\((\w[\w -]*?)\s*·\s*(\d{4}-\d{2}-\d{2})\)/;
const DEEP_RE = /\(\s*source channel:\s*([^;()]+?)\s*;\s*observed(?:\s+date)?\s*:?\s*(\d{4}-\d{2}-\d{2})(?:\s*;[^()]*)?\)/i;
const OBSERVED_RE = /\(\s*([\w -]+?)\s*;\s*observed(?:\s+date)?\s*:?\s*(\d{4}-\d{2}-\d{2})(?:\s*;[^()]*)?\)/i;

/** Valid calendar date only (fix-loop10 A.1): an invalid
 *  provenance date (2026-13-40, 2026-02-30) is no provenance
 *  — the price stays unprovenanced/residual, never confirmed. */
function isValidIsoDate(date: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!];
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1)
    return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31,
    30, 31, 30, 31][mo - 1]!;
}
export function parsePriceProvenance(value = ""): PriceProvenance | undefined {
  for (const re of [CANONICAL_RE, DEEP_RE, OBSERVED_RE]) {
    const m = value.match(re);
    if (m && isValidIsoDate(m[2]!))
      return { channel: m[1]!.trim().toLowerCase(), date: m[2]!, raw: m[0] };
  }
  return undefined;
}

export function formatPriceProvenance(channel: string, date: string): string {
  return `(${channel.trim().toLowerCase()} · ${date.slice(0, 10)})`;
}

/** Rewrite any recognised provenance to the canonical form in place. */
export function normalizePriceProvenance(value: string): string {
  const prov = parsePriceProvenance(value);
  if (!prov) return value;
  return value.replace(prov.raw, formatPriceProvenance(prov.channel, prov.date));
}

export function stripPriceProvenance(value: string): string {
  const prov = parsePriceProvenance(value);
  return prov ? value.replace(prov.raw, "").replace(/\s+/g, " ").trim() : value;
}

export const PRICE_TOKEN_RE = /(?:EUR|€|GBP|£|USD|\$)\s?[\d,]+(?:\.\d{2})?/;
/** True only for a price token WITH channel+date provenance (either format). */
export function hasProvenancedPrice(value = ""): boolean {
  return PRICE_TOKEN_RE.test(value) && Boolean(parsePriceProvenance(value));
}

/** Price/offer subject context: a set-menu price is dining, never a
 *  room price (Grand Hotel Gozo EUR 33 mispaired with Family Suite). */
export type PriceContext = "dining" | "stay" | "treatment" | "consultation" | "listing" | "service" | "unknown";
export function priceContext(value = ""): PriceContext {
  const t = value.toLowerCase();
  /* Suite/room dining is a hotel guest service (stay
     context), never restaurant dining (fix-loop16 Slice A):
     "Rooms And Suites, Family Suites, Suite Dining" is a
     stay offer, so a set-menu price never pairs with it and
     the family-suite stay price wins. Standalone dining /
     set menu stays dining context below. */
  /* Balcony/comfort/privacy intervening forms are the
     same hotel context (fix-loop17 Slice A): suite
     balcony dining / dining in the comfort or privacy of
     your suite is stay context, never dining. */
  if ((/\b(?:in[- ]?(?:suite|room) dining|suite dining|room dining|dining (?:in|inside|within) (?:your |the )?(?:suite|room)|meals (?:in|inside) (?:your |the )?(?:suite|room))\b/.test(t)
      || isHotelContextDiningText(t))
    && !/\b(?:set menu|tasting menu|restaurant|chef)\b/.test(t))
    return "stay";
  if (/\b(?:set menu|tasting menu|menu|dining|dinner|lunch|brunch|breakfast|restaurant|chef|per person|pp)\b/.test(t)) return "dining";
  if (/\b(?:rooms?|suites?|stay|stays|night|nights|accommodation|check-in|per night)\b/.test(t)) return "stay";
  if (/\b(?:penthouse|apartment|villa|maisonette|listing|for sale|to let|bedrooms?)\b/.test(t)) return "listing";
  if (/\b(?:consultation|appointment|check-up|health check)\b/.test(t)) return "consultation";
  if (/\b(?:treatment|treatments|facial|massage|therapy|session|class|membership)\b/.test(t)) return "treatment";
  return "unknown";
}
export function pricedOfferCompatible(offerValue = "", productValue = "", pack = ""): boolean {
  const ctx = priceContext(offerValue);
  if (ctx === "unknown" || ctx === "service") return true;
  const productCtx = priceContext(productValue);
  if (productCtx !== "unknown") return ctx === productCtx
    || (ctx === "consultation" && productCtx === "treatment")
    || (ctx === "treatment" && productCtx === "consultation");
  if (pack === "hotels-experiences") return ctx === "stay";
  if (pack === "hospitality") return ctx === "dining";
  if (pack === "clinics" || pack === "salons-spas" || pack === "fitness-coaching")
    return ctx === "treatment" || ctx === "consultation";
  if (pack === "real-estate") return ctx === "listing";
  return true;
}

/* ── Verbal commercial price signal (QA 4b9b08a Slice B:
   verbal price 26/42, commercial residual missing) ──────
   Single-source expansion of the commercial-term shapes
   the terminology resolver's PRICE_RE missed: a price/
   commercial noun in a commercial context, whatever
   sector noun follows, is volatile owner-confirm
   residual — never confirmed, never dropped. Structural
   families, not phrases:
   - offer/deal/package/bundle/promo nouns with a
     commercial predicate (available, applies, terms,
     limited-time, special, latest, tailored, bundle…)
   - rate/price adjectives either order (best available
     rate, weekend/midweek/resident/student rates, rates
     reduced/frozen, guide/asking price, offers over)
   - save/discount framing without an amount (book direct
     and save, direct-booking discount, members save,
     join and save, save on your stay)
   - pay-later / nothing-to-pay / card-guarantee terms
   - per-unit commercial units (per cover/couple/room/
     guest/table, per calendar month, pcm)
   - board basis + gratuity/taxes-and-fees treatment
   - payment-plan/finance/spread-the-cost shapes
   - rescheduling/late/no-show fee-charge shapes, plural
     fee waivers (no booking fees)
   - terms-apply / subject-to-availability offer terms
   Legit never matches: rate our service / five-star
   rated, charge your phone, deposit your luggage, plan
   your stay, offer a warm welcome, special menu (no
   commercial predicate), package delivered, VAT number,
   ask for directions, call to book, advance booking
   recommended, membership card at reception.
   OLD PATH DISABLED: amount/discount-noun shapes only in
   terminology-resolver PRICE_RE; this detector is the
   shared expansion the resolver ORs into PRICE_RE. */
const COMMERCIAL_PRICE_PATTERNS: readonly string[] = [
  // Offer/deal/package/promo nouns + commercial predicate.
  String.raw`\b(?:special|latest|current|exclusive|limited(?:[- ]time)?|introductory|welcome|seasonal|tailored|bespoke|value|bundle|package|stay(?:[- ]and[- ]dine)?|dine(?:[- ]and[- ]stay)?|spa|romantic|family|weekend|midweek|new[- ](?:client|patient|member|customer)|early[- ]bird|advance[- ]booking|direct[- ]booking|online[- ]booking|book[- ]direct)\s+(?:offers?|deals?|packages?|bundles?|promotions?|specials?)\b`,
  String.raw`\b(?:offers?|deals?|packages?|bundles?|promotions?|promos?|specials?)\s+(?:available|apply|applies|now on|ending|ends|from|include|includes|including)\b`,
  String.raw`\b(?:promo|promotion|discount|voucher|coupon)\s+codes?\b|\bpromotional\s+(?:code|offer|rate|price|deal)\b|\buse\s+code\b`,
  String.raw`\bpackage\s+(?:deals?|pricing|prices?|rates?|options?|includes?)\b|\bbundle\s+(?:deals?|pricing|prices?|and save)\b|\bclass\s+passes\b|\bsession\s+packs?\b|\btreatment\s+packages?\b`,
  String.raw`\bask\s+(?:us\s+|inside\s+|reception\s+)?about\s+(?:our\s+|the\s+)?(?:packages?|offers?|deals?|promotions?|membership|pricing|rates?|prices?)\b`,
  // Rate/price adjectives either order.
  String.raw`\b(?:best available|best|lowest|cheapest|weekend|weekday|midweek|seasonal|peak|off[- ]peak|resident|local|student|senior|group|corporate|member|membership|loyalty|family|direct|online|advance|flexible|standard|rack|published)\s+(?:rates?|pricing|prices?|tariffs?)\b`,
  String.raw`\b(?:rates?|prices?|pricing|tariffs?)\s+(?:reduced|lowered|slashed|frozen|dropped|cut)\b|\bprice\s+(?:drop|freeze|reduction|cut)\b|\breduced\s+(?:rates?|prices?|pricing)\b|\blower\s+(?:rates?|prices?)\b`,
  String.raw`\b(?:guide|asking|advertised|listed)\s+price\b|\boffers?\s+(?:over|in excess of|above)\b|\bprice\s+on\s+(?:application|request|enquiry)\b`,
  String.raw`\bmonthly\s+rent\b|\brent\s+per\s+(?:month|week|calendar month)\b|\bper\s+calendar\s+month\b|\bpcm\b`,
  // Save/discount framing without an amount.
  String.raw`\bbook\s+direct\s+(?:and\s+)?(?:save|for\s+(?:the\s+)?(?:best|lowest|cheapest))\b|\bdirect[- ]booking\s+(?:discount|savings?|offer|deal|rate|price)\b|\bsave\s+(?:on|when|by)\b[^.]{0,40}\b(?:stay|booking|book|direct|treatment|session|meal|dinner|visit|membership)\b`,
  String.raw`\b(?:members?|students?|seniors?|residents?|locals?|guests?)\s+save\b|\bjoin\s+and\s+save\b|\bsign\s+up\s+and\s+save\b|\bsave\s+with\s+(?:membership|our\s+loyalty)\b`,
  String.raw`\b(?:direct|online|advance|early|group|family|corporate|resident|local|student|senior|member|loyalty|new[- ](?:client|patient|member))\s+discounts?\b`,
  // Pay-later / guarantee / nothing-to-pay terms.
  String.raw`\bpay\s+(?:later|at\s+the\s+property|at\s+the\s+hotel|when\s+you\s+(?:stay|arrive|check\s+in)|on\s+check[- ]?out)\b|\breserve\s+now[,\s]+pay\s+later\b|\bnothing\s+to\s+pay\s+(?:today|now|upfront)\b|\bno\s+payment\s+(?:due|needed|required)\s+(?:today|now|upfront)\b`,
  String.raw`\bcard\s+(?:required|needed)\s+to\s+(?:guarantee|secure|hold)\b|\bguarantee\s+(?:your\s+)?(?:booking|reservation|room|table)\s+with\s+a\s+card\b|\bcredit\s+card\s+guarantee\b`,
  // Per-unit commercial units.
  String.raw`\bper\s+(?:cover|couple|room|guest|table|treatment|appointment|consultation|class|session|night|person|head)\b|\bprice\s+per\s+(?:cover|couple|room|guest|table)\b`,
  // Board basis + gratuity/tax-and-fee treatment.
  String.raw`\b(?:half|full)\s+board\b|\bbed\s+and\s+breakfast\s+(?:rate|price|package|deal)\b|\broom\s+only\s+(?:rate|price)\b`,
  String.raw`\b(?:gratuity|gratuities|tips?|service)\s+(?:is\s+|are\s+)?(?:not\s+included|excluded|extra|added|included)\b|\b(?:excluding|excl\.?|plus|without)\s+(?:taxes?\s+and\s+fees?|fees?\s+and\s+taxes?)\b|\ball\s+taxes?\s+(?:are\s+)?included\b|\btaxes?\s+and\s+fees?\s+(?:included|excluded|extra|apply|applies)\b`,
  // Payment-plan / finance shapes.
  String.raw`\bpayment\s+plans?\b|\bfinance\s+(?:options?|plans?|available)\b|\bspread\s+the\s+cost\b|\bpay\s+in\s+(?:three|four|instalments?|installments?|parts)\b|\binterest[- ]free\b|\bbuy\s+now[,\s]+pay\s+later\b|\bclearpay\b|\bklarna\b`,
  // Fee/charge shapes incl. plurals and rescheduling/late.
  String.raw`\b(?:rescheduling|late|no[- ]?show|early[- ]departure|late[- ]checkout|early[- ]check[- ]?in|administration|admin|processing|handling|convenience|facility|resort|service|cleaning|booking|cover|minimum)\s+(?:fees?|charges?)\b`,
  String.raw`\bno\s+(?:booking|service|entry|cover|hidden|extra|additional|resort|facility)?\s*fees?\b|\bfees?\s+waived\b|\bwaived\s+(?:booking\s+)?fees?\b`,
  String.raw`\b(?:flexible|free)\s+cancellation\b|\bcancellation\s+(?:is\s+)?(?:free|flexible)\b`,
  // Offer terms.
  String.raw`\bterms\s+(?:and\s+conditions\s+)?apply\b|\bt&cs?\s+apply\b|\bconditions\s+apply\b|\bsubject\s+to\s+availability\b|\bwhile\s+(?:stocks?|places?|rooms?|tables?)\s+last\b|\blimited[- ]time\b|\bsale\s+ends?\b|\bends\s+soon\b[^.]{0,30}\b(?:offer|sale|deal|discount)\b`,
  String.raw`\b(?:cheapest|lowest|best)\s+(?:rates?|prices?|deal|offer)\b|\brate\s+guarantee\b|\bprice\s+promise\b`,
  /* QA 72fe152 B verbal price residual 47/72: corkage
     fee / rates from / day pass / gift vouchers /
     cashback / bring-a-friend-free leaked, best price
     guarantee detector-true residual-false. Structural
     families: fee/charge nouns in commercial context,
     price-noun + from/starting, pass products, voucher/
     gift-card/loyalty/cashback instruments, free-guest
     shapes, price-guarantee/match, credit/allowance,
     trial/taster, subscription/membership products,
     sale shapes, discounted/promotional price nouns.
     Legit never matches: gift shop, day trips, pass the
     salt, bring your friends to brunch (no free),
     membership card at reception, special menu.
     OLD PATH DISABLED: offer/rate/save families only. */
  String.raw`\b(?:corkage|byob|bottle|surcharge)\b|\b(?:corkage|byob|bottle|table|entry|admission|joining|membership|registration|enrolment|enrollment|consultation|assessment|booking|cleaning|service|cover|resort|facility|administration|admin|processing|handling|convenience|late|rescheduling|no[- ]?show|cancellation)\s+(?:fees?|charges?)\b|\b(?:fees?|charges?|surcharge|minimum\s+spend)\s+(?:applies|apply|added|charged|payable)\b|\b(?:additional|extra|supplementary)\s+(?:charges?|fees?|costs?)\b`,
  String.raw`\b(?:rates?|prices?|pricing|tariffs?|costs?|charges?|fees?|rent|membership|passes?)\s+(?:from|starting\s+(?:from|at)|start\s+(?:from|at))\b|\b(?:nightly|daily|weekly|monthly|room|hourly)\s+(?:rates?|prices?)\b|\b(?:special|promotional|introductory|discounted|seasonal|exclusive)\s+(?:rates?|prices?|pricing|tariffs?)\b|\bdiscounted\s+(?:treatments?|sessions?|classes|stays?|rooms?|nights?|services?)\b`,
  String.raw`\b(?:day|week|weekly|month|monthly|annual|yearly|guest|visitor|class|session|treatment|spa|gym|pool|swim|fitness|yoga|pilates|resident|family|couple)\s+pass(?:es)?\b|\bpasses\s+(?:available|from)\b|\bpass\s+(?:available|from|options?)\b`,
  String.raw`\bgift\s+(?:vouchers?|cards?|certificates?)\b|\bvouchers?\s+(?:available|from|worth|redeem|accepted)\b|\b(?:redeem|use)\s+(?:your\s+|the\s+|a\s+)?vouchers?\b|\bcashback\b|\bcash\s+back\s+(?:offer|deal|on|when|for)\b|\bloyalty\s+(?:points|rewards?|scheme|programme|program)\b|\b(?:earn|collect|redeem)\s+(?:loyalty\s+)?points\b|\breward\s+points\b`,
  String.raw`\bbring\s+a\s+friend\s+(?:for\s+)?free\b|\bbring\s+(?:a\s+)?(?:friend|guest|partner)\s+and\s+(?:they|he|she)\s+(?:go|goes|eat|eats|stay|stays|train|trains)\s+free\b|\b(?:friend|guest|partner|second\s+(?:guest|person|treatment|session|class|night))\s+(?:goes|eats|stays|trains|is)?\s*free\b|\b(?:kids?|children)\s+(?:eat|stay|go|travel|enter|train)\s+free\b|\bfree\s+for\s+(?:kids?|children|guests?)\b|\b(?:third|fourth|fifth|extra|additional)\s+night\s+free\b|\bstay\s+longer\s+(?:and\s+)?save\b`,
  String.raw`\b(?:best|lowest|cheapest)\s+price\s+guarantee\b|\bprice\s+(?:guarantee|guaranteed|match|matching|promise)\b|\bprice[- ]match\s+guarantee\b|\bwe\s+(?:will|'ll)\s+match\s+(?:any|the|your)\s+price\b|\bmatch\s+any\s+price\b`,
  String.raw`\b(?:free|complimentary)\s+(?:upgrade|trial|taster|consultation|assessment|class|session|treatment|entry|admission)\b|\b(?:trial|taster)\s+(?:class|session|membership|treatment|lesson)\b|\b(?:resort|spa|dining|food|beverage|hotel|stay)\s+(?:credit|allowance)\b|\bcredit\s+(?:towards|toward|for\s+your)\b`,
  String.raw`\bsubscription\s+(?:plans?|options?|prices?|from|available)\b|\bmembership\s+(?:options?|plans?|prices?|rates?|from|available|fees?)\b|\b(?:monthly|weekly|annual|yearly|daily)\s+(?:membership|subscription|pass)\b|\b(?:flash|clearance|seasonal|summer|winter|january|big|mega)\s+sale\b|\bsale\s+(?:now\s+on|ends?|starts?)\b|\bearly\s+bird\s+(?:menu|deal|offer|special|rate|price|discount)\b|\bhappy\s+hour\b`,
  /* QA 9270369 B verbal price detector 18/45, residual
     33/45: whole commercial families absent — multi-buy,
     half-price/percent-off spelled out, deposits/prepay/
     refund terms, VAT/tax treatment, supplements, price-
     list/quote-on-request, concession/child/trade rates,
     fixed/flat/all-in price, pay-as-you-go/drop-in,
     minimum stay/spend/order, prices-vary/subject-to-
     change, complimentary/included board, referral and
     first-visit incentives, spelled-out currency amounts.
     Structural families, not phrases. Legit never
     matches: half board is commercial (above), half
     marathon / half day tour (no price noun), deposit
     your luggage (no deposit noun shape), free wifi /
     free parking (no commercial head), quote of the day,
     minimum age/height, prices of fish at market stall
     copy still residuals — volatile owner-confirm is the
     safe direction for a price noun. OLD PATH DISABLED:
     offer/rate/save/pass/voucher families only. */
  String.raw`\b(?:two|2)[- ]for[- ](?:one|1)\b|\bbuy\s+one\s+get\s+one\b|\bbogof\b|\bhalf[- ]price\b|\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|ten|fifteen|five|\d+)\s*(?:percent|%)\s+off\b|\bdiscount\s+of\s+(?:twenty|thirty|forty|fifty|ten|fifteen|\d+)\b|\bmarked\s+down\b|\bmarkdown\b|\bprice\s+reductions?\b|\bon\s+sale\b|\bsale\s+prices?\b`,
  String.raw`\b(?:booking|security|damage|holding|reservation|room|table)?\s*deposit\s+(?:required|needed|payable|due|of|to\s+secure|to\s+confirm)\b|\bdeposit\s+required\b|\bprepayment\b|\bpay\s+(?:upfront|in\s+advance|in\s+full)\b|\bpayment\s+in\s+advance\b|\bbalance\s+(?:due|payable)\b|\bnon[- ]refundable\b|\brefund(?:able)?\s+(?:policy|rate|booking|deposit)\b|\bcancellation\s+(?:policy|terms|charges?)\b|\bfree\s+cancellation\s+(?:until|up\s+to)\b`,
  String.raw`\b(?:including|inclusive\s+of|incl\.?|plus|excluding|exclusive\s+of|excl\.?|before|after)\s+(?:vat|tax|taxes)\b|\bvat\s+(?:included|excluded|extra|applies|payable)\b|\bprices?\s+(?:include|includes|including|exclude|excluding)\s+(?:vat|tax|taxes|breakfast|service)\b|\bservice\s+charge\s+(?:added|included|applies|extra)\b|\bno\s+hidden\s+(?:charges?|costs?|fees?)\b|\bhidden\s+(?:charges?|fees?|costs?)\b`,
  String.raw`\b(?:single|sea[- ]view|balcony|terrace|room|occupancy|weekend|seasonal)\s+supplement\b|\bsupplement\s+(?:applies|payable|charged|of|for)\b|\bsingle\s+(?:supplement|occupancy)\b|\bextra\s+charge\s+for\b|\bat\s+an?\s+(?:additional|extra)\s+(?:cost|charge|fee)\b|\badditional\s+(?:cost|charge|fee)\s+(?:applies|payable|for)\b|\bupgrade\s+(?:available|offer|for\s+a\s+fee|at\s+a\s+fee)\b|\broom\s+upgrade\b`,
  String.raw`\bprice\s+list\b|\bfee\s+schedule\b|\btariffs?\s+(?:available|from|apply|applies)\b|\b(?:prices?|rates?|pricing|quotes?)\s+on\s+(?:request|application|enquiry)\b|\bquote\s+on\s+request\b|\b(?:contact|enquire|inquire|ask|call|email)\s+(?:us\s+)?for\s+(?:our\s+|the\s+)?(?:prices?|pricing|rates?|a\s+quote|quotes?|availability\s+and\s+prices?)\b|\bfree\s+(?:quote|estimate|quotation)\b|\bno[- ]obligation\s+(?:quote|estimate|consultation)\b`,
  String.raw`\b(?:concession(?:ary)?|pensioner|senior\s+citizen|oap|child(?:ren)?'?s?|kids?|trade|wholesale|corporate|group|long[- ]stay|extended[- ]stay|advance\s+purchase|prepaid|refundable|flexible|peak\s+season|off[- ]peak\s+season|seasonal|dynamic|competitive|affordable|reasonable|budget[- ]friendly|fixed|flat|all[- ]in|total|final|starting|guide|asking)\s+(?:rates?|prices?|pricing|discounts?|tariffs?|fees?)\b|\bconcessions?\s+(?:available|apply|for)\b|\bdiscounts?\s+(?:available|apply|for\s+(?:groups?|students?|seniors?|members?|residents?|locals?|children|families))\b|\bspecial\s+pricing\s+for\b|\bgroup\s+discounts?\b`,
  String.raw`\bpay\s+as\s+you\s+go\b|\bpay[- ]per[- ](?:visit|session|class|treatment|use|night|day)\b|\bdrop[- ]in\s+(?:rates?|prices?|fees?|charge|class|session)\b|\bcasual\s+(?:rates?|prices?|visits?)\b|\bpay\s+monthly\b|\bmonthly\s+payments?\b|\binstalment\s+(?:plans?|options?|payments?)\b|\bcredit\s+terms\b`,
  String.raw`\bminimum\s+(?:stay|spend|order|booking|charge|nights?)\b|\bprices?\s+(?:vary|may\s+change|subject\s+to\s+change|can\s+change)\b|\brates?\s+(?:vary|may\s+change|subject\s+to\s+change)\b|\bsubject\s+to\s+change\b[^.]{0,30}\b(?:prices?|rates?|availability|offers?)\b|\b(?:prices?|rates?|offers?)\s+subject\s+to\s+change\b|\blimited\s+availability\b|\blast[- ]minute\s+(?:deals?|offers?|rates?|prices?|availability|discounts?|specials?)\b`,
  String.raw`\bcomplimentary\s+(?:breakfast|dinner|lunch|drinks?|wine|parking|transfer|airport\s+transfer|spa\s+access|entry|admission)\b|\bbreakfast\s+(?:is\s+)?included\b|\ball[- ]inclusive\b|\bfree\s+(?:entry|admission|breakfast|upgrade|consultation|assessment|trial|taster|quote|estimate|parking\s+for\s+guests)\b|\bno\s+(?:joining|entry|admission|booking|service|cover|hidden|extra|additional|resort|facility|cancellation|administration|admin|processing|handling)\s+(?:fees?|charges?|costs?)\b`,
  String.raw`\brefer\s+a\s+friend\b[^.]{0,40}\b(?:discount|reward|bonus|free|save|credit|voucher)\b|\breferral\s+(?:discount|bonus|reward|offer|credit)\b|\bfirst\s+(?:visit|treatment|session|class|appointment)\s+(?:discount|offer|special|free|half[- ]price)\b|\bnew\s+(?:client|patient|member|customer)\s+(?:discount|special|offer|deal|rates?)\b|\bmeal\s+deals?\b|\bset\s+(?:lunch|dinner|menu)\s+(?:deal|offer|price|special)\b|\btwo[- ]course\s+(?:deal|offer|special|menu\s+deal)\b`,
  String.raw`\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?\s+(?:euros?|eur|pounds?|gbp|dollars?|usd)\b|\b(?:euros?|eur|pounds?|gbp|dollars?|usd)\s+(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b|(?:€|£|\$)\s?\d|\b\d+(?:[.,]\d+)?\s*(?:euros?|eur|pounds?|gbp|dollars?|usd)\b`,
  String.raw`\bper\s+(?:month|week|year|annum|hour|day|visit|treatment|appointment|consultation|class|session)\b[^.]{0,25}\b(?:membership|rent|rate|price|fee|charge|pass|subscription|room|stay|booking)\b|\b(?:membership|rent|rate|price|fee|pass|subscription)\b[^.]{0,25}\bper\s+(?:month|week|year|annum|hour|day)\b|\bhourly\s+(?:rates?|prices?|fees?|charge)\b|\bdouble\s+occupancy\b|\bper\s+person\s+sharing\b|\bpps\b`,
  String.raw`\bbook\s+now\s+and\s+save\b|\bsave\s+(?:when|by)\s+(?:you\s+)?book\b|\bearly\s+booking\s+(?:discount|offer|rates?|special)\b|\badvance\s+booking\s+(?:discount|rates?|offer)\b|\bstay\s+(?:longer|more)\s+(?:and\s+)?(?:save|for\s+less)\b|\bbook\s+(?:direct|directly)\s+for\s+(?:the\s+)?(?:best|lowest|cheapest|exclusive)\b|\bbest\s+(?:rate|price)\s+guaranteed\b|\blowest\s+(?:rate|price)\s+guaranteed\b|\bwe\s+(?:match|beat)\s+(?:any\s+)?(?:price|rate|quote)\b`,
  /* QA 5c718e5 B verbal price detector 44/57, resolver
     60/80, second item half price no price residual in
     5 sectors: multi-buy subjects, fraction/percent
     discount either order, group/loyalty pricing,
     free-with-purchase, fee/tax/gratuity terms, payment
     terms, delivery/collection/app pricing, price-match
     and was/now shapes were absent or matched only a
     fragment ("half price") whose subject token stayed
     clause residue, so the resolver dropped the price
     residual. Patterns here carry their subject so the
     whole commercial span is scaffolding. Legit never
     matches: second floor/item on the menu, half
     marathon/day, free wifi/parking, rate our service,
     charge your phone, deposit luggage, quote of the
     day, minimum age, table for two, save the date.
     OLD PATH DISABLED: half-price/percent-off fragment
     shapes only. */
  String.raw`\b(?:second|third|fourth|extra|additional|another)\s+(?:item|guest|person|treatment|session|class|night|stay|visit|appointment|consultation|dish|main|dessert|starter|drink|ticket|entry|admission|massage|facial|haircut|service|product)\s+(?:is\s+)?(?:half[- ]price|half[- ]off|free|discounted|at\s+half\s+price|for\s+half\s+price)\b|\bbuy\s+one\s+get\s+(?:one|a\s+second|the\s+second)\s+(?:half[- ]price|half[- ]off|free|discounted)\b|\b(?:two|three|four|five|\d+)\s+for\s+(?:one|two|three|\d+)\b(?!\s*(?:people|guests?|persons?|minutes?|hours?|days?|weeks?|months?|years?|nights?\s+in))|\b(?:two|three|four|five|\d+)[- ]for[- ](?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\bhalf[- ]price\s+(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|weekdays?|weekends?)\b|\bcheapest\s+(?:item|dish|treatment|service|ticket)?\s*(?:is\s+)?free\b|\bfree\s+cheapest\s+(?:item|dish|treatment|service|ticket)\b|\bspend\s+and\s+save\b|\bsave\s+more\s+when\s+you\s+spend\b|\bthe\s+more\s+you\s+(?:spend|buy|book|stay)[^.]{0,30}\b(?:save|discount|less\s+you\s+pay)\b`,
  String.raw`\bhalf[- ]off\b|\b(?:a\s+)?(?:third|quarter)\s+off\b|\b(?:fifty|forty|thirty|twenty|ten|fifteen|sixty|seventy|eighty|ninety|\d+)\s*(?:percent|%)\s+(?:discount|reduction|savings?|cheaper|less)\b|\bdiscounted\s+by\s+(?:half|a\s+third|a\s+quarter|(?:fifty|forty|thirty|twenty|ten|\d+)\s*(?:percent|%))\b|\bprice\s+cut\s+by\s+(?:half|a\s+third|a\s+quarter|(?:fifty|forty|thirty|twenty|ten|\d+)\s*(?:percent|%))\b|\bup\s+to\s+(?:half|(?:fifty|forty|thirty|twenty|ten|\d+)\s*(?:percent|%))\s+off\b|\bas\s+much\s+as\s+half\s+off\b|\bextra\s+(?:ten|fifteen|twenty|\d+)\s*(?:percent|%)\s+off\b|\badditional\s+discount\b|\bfurther\s+(?:reductions?|discounts?|savings?)\b|\bwas\s+(?:€|£|\$)?\s*(?:\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?:\s+(?:euros?|pounds?|eur|gbp))?\s+now\s+(?:€|£|\$)?\s*(?:\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b|\brrp\b|\brecommended\s+retail\s+price\b|\bvalued\s+at\s+(?:€|£|\$|\d|one|two|three|four|five|ten|twenty|thirty|forty|fifty|hundred)\b|\bworth\s+(?:€|£|\$)\s?\d+\b`,
  String.raw`\b(?:blue\s+light|nhs|forces|military|emergency\s+services|carers?|teachers?|students?|seniors?|pensioners?|members?|loyalty|residents?|locals?|groups?|families|couples?|children|kids?|trade|corporate|nhs\s+staff)\s+(?:discounts?|pricing|rates?|prices?|offers?|deals?|savings?)\b|\bmembers?\s+pay\s+less\b|\bpay\s+less\s+(?:with\s+membership|as\s+a\s+member|when\s+you\s+join)\b|\b(?:couples?|date\s+night|family|group|girls?\s+night|ladies\s+night|mates?\s+rates?)\s+(?:offers?|deals?|packages?|specials?|rates?|pricing)\b|\b(?:midweek|weekday|weekend|seasonal|summer|winter|spring|autumn|festive|christmas|new\s+year)\s+(?:saver|savings?|deals?|offers?|specials?|pricing|rates?|discounts?)\b|\b(?:surge|dynamic|peak|off[- ]peak|early\s+bird|advance\s+purchase|prepaid|prepay)\s+(?:pricing|rates?|prices?|fares?)\b|\bprepay\s+and\s+save\b|\bpay\s+now\s+(?:and\s+)?save\b|\bbook\s+early\s+(?:and\s+)?save\b|\bearly\s+booking\s+saver\b`,
  String.raw`\bfree\s+(?:dessert|starter|drink|coffee|tea|wine|beer|main|side|appetiser|appetizer|treatment|session|class|night|upgrade|transfer|parking\s+for\s+guests|breakfast|entry|admission|consultation|assessment|trial|taster|quote|estimate|delivery\s+on\s+orders?\s+over|delivery\s+over)\b[^.]{0,40}\b(?:with\s+every|with\s+your|when\s+you|on\s+orders?\s+over|over\s+(?:€|£|\$|\d))\b|\bchildren\s+under\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:eat|stay|go|travel|enter|are)?\s*free\b|\b(?:seniors?|pensioners?|kids?|children|guests?|members?)\s+(?:eat|stay|go|travel|enter|train)\s+free\b|\bfree\s+for\s+(?:seniors?|pensioners?|kids?|children|guests?|members?|under\s+\d+)\b|\bcomplimentary\s+upgrade\s+subject\s+to\s+availability\b|\broom\s+upgrade\s+from\b|\bupgrade\s+from\s+(?:€|£|\$|\d)\b`,
  String.raw`\b(?:pet|parking|delivery|activation|sign[- ]?up|signup|amendment|change|cancellation|late\s+cancellation|no[- ]?show|rescheduling|administration|admin|processing|handling|convenience|facility|resort|service|cleaning|booking|cover|entry|admission|joining|membership|registration|enrolment|enrollment|consultation|assessment|call[- ]?out|installation|setup|set[- ]?up|maintenance|retainer|holding|contract|ticket|transaction|card|minimum)\s+(?:fees?|charges?)\b|\b(?:late\s+checkout|early\s+check[- ]?in|early\s+departure)\s+(?:available\s+)?(?:for\s+a\s+fee|fee\s+applies|charges?\s+apply|at\s+a\s+charge|subject\s+to\s+a\s+fee)\b|\b(?:tourist|city|eco|environmental|occupancy|bed)\s+(?:tax|levy)\s+(?:payable|applies|apply|per\s+(?:person|night|room|guest)|is\s+payable|charged)\b|\b(?:optional|discretionary)\s+(?:gratuity|service\s+charge|tip)\b|\b(?:tips?|gratuities)\s+(?:welcome|appreciated|accepted)\b|\bgratuity\s+(?:welcome|appreciated|not\s+included|excluded|extra|added|included)\b`,
  String.raw`\bcash\s+only\b|\bcard\s+payments?\s+(?:accepted|only|welcome)\b|\bcontactless\s+(?:payments?\s+)?(?:accepted|welcome|only)\b|\bminimum\s+card\s+spend\b|\bno\s+cash\s+(?:accepted|payments?)\b|\bcashless\b|\bpay\s+(?:at\s+reception|on\s+arrival|on\s+the\s+day|on\s+completion|at\s+the\s+door|when\s+you\s+arrive|after\s+your\s+(?:treatment|session|appointment|meal|stay))\b|\bpayment\s+(?:on\s+completion|on\s+arrival|on\s+the\s+day|at\s+reception|in\s+full|in\s+advance|upfront|by\s+card|by\s+cash|by\s+direct\s+debit)\b|\binvoices?\s+(?:available|issued|on\s+request)\b|\bmonthly\s+direct\s+debit\b|\bdirect\s+debit\s+(?:available|payments?|monthly)\b|\brolling\s+contract\b|\bno\s+contract\s+(?:membership|required|needed)\b|\bcancel\s+anytime\b|\b(?:pause|freeze|suspend)\s+your\s+membership\b|\bmembership\s+(?:pause|freeze)\b|\bno\s+(?:sign[- ]?up|signup|joining|activation|registration)\s+fees?\b|\b(?:sign[- ]?up|signup|joining|activation|registration)\s+fees?\s+(?:waived|applies|apply|payable|of)\b|\binstalments?\s+available\b|\binstallments?\s+available\b|\bspread\s+(?:the\s+cost\s+)?over\s+(?:\d+|three|four|six|twelve|twenty[- ]four)\s+months?\b|\b0\s?%\s+finance\b|\bfinance\s+(?:available\s+)?subject\s+to\s+status\b|\binterest[- ]free\s+(?:credit|finance|payments?|instalments?)\b|\bfull\s+payment\s+(?:required|due|payable|upfront|in\s+advance)\b|\b(?:fifty|forty|thirty|twenty|ten|\d+)\s*(?:percent|%)\s+deposit\b|\bdeposit\s+of\s+(?:fifty|forty|thirty|twenty|ten|\d+)\s*(?:percent|%)\b`,
  String.raw`\bdelivery\s+(?:charge|fee|charges|fees)\b|\bfree\s+delivery\s+(?:over|on\s+orders?\s+over|for\s+orders?\s+over)\b|\b(?:collection|takeaway|take[- ]?away|online\s+ordering|online|app[- ]?only|app\s+exclusive|website\s+exclusive|direct\s+booking)\s+(?:discounts?|offers?|deals?|rates?|prices?|pricing|savings?)\b|\bapp[- ]only\s+(?:deal|offer|price|rate|discount)\b|\bfind\s+it\s+cheaper\b[^.]{0,40}\b(?:match|refund|beat|difference)\b|\bquote\s+(?:matched|match|beaten)\b|\bwe\s+(?:match|beat)\s+(?:any\s+)?(?:quote|price|rate)\b|\bestimate\s+free\b|\bfree\s+estimate\b|\bprice\s+match(?:ed|ing)?\b|\bmatched\s+price\b|\b(?:two|three|four|five|\d+)(?:\s+(?:treatments?|sessions?|classes|nights?|stays?|visits?|items?|dishes|drinks?|tickets?|entries|appointments?|consultations?|massages?|haircuts?|tours?))?\s+for\s+the\s+price\s+of\s+(?:one|two|three|\d+)\b|\b(?:tourist|city|eco|environmental|occupancy|bed)\s+(?:tax|levy)\b|\bfind\s+it\s+cheaper\b|\bvalued\s+at\b`,
  /* QA 03b9af0 B verbal price detector 39/57, 2nd item
     half price / second item half-price no residual in
     5 sectors: the digit-ordinal subject ("2nd item")
     matched only the half-price fragment, leaving the
     subject as clause residue so the resolver dropped
     the price residual. Ordinal subjects in every
     spelling carry the whole commercial span, either
     order, with the discount predicate spelled out.
     Legit never matches: second/2nd floor, second item
     on the menu (no discount predicate), half marathon.
     OLD PATH DISABLED: spelled-out second/third subject
     only, digit ordinals fragment-matched. */
  String.raw`\b(?:2nd|3rd|4th|5th|second|third|fourth|fifth|extra|additional|another)\s+(?:item|one|guest|person|treatment|session|class|night|stay|visit|appointment|consultation|dish|main|dessert|starter|drink|ticket|entry|admission|massage|facial|haircut|service|product|pizza|burger|coffee|cocktail|tour|room|suite)\s+(?:is\s+|at\s+|for\s+)?(?:half[- ]price|half[- ]off|half\s+the\s+price|free|discounted|cheaper|at\s+half\s+price|for\s+half\s+price|\d+\s*(?:percent|%)\s+off)\b|\b(?:half[- ]price|half[- ]off|discount(?:ed)?|cheaper|\d+\s*(?:percent|%)\s+off)\s+(?:on\s+|for\s+)?(?:the\s+)?(?:2nd|3rd|4th|second|third|fourth)\s+(?:item|one|guest|person|treatment|session|class|night|dish|main|drink|ticket|service|product)\b|\bbuy\s+one[,\s]+(?:get\s+)?(?:the\s+)?(?:2nd|second)\s+(?:one\s+)?(?:half[- ]price|half[- ]off|free|discounted)\b|\b(?:bogo|bogof)\b|\bbuy[- ]one[- ]get[- ]one(?:[- ]free)?\b|\bbuy\s+(?:two|2|three|3)\s+get\s+(?:one|1)\s+free\b|\b(?:3|three)\s*for\s*(?:2|two)\b|\bmix\s+and\s+match\b[^.]{0,30}\b(?:\d+\s*for\s*\d+|half[- ]price|free|discount)\b|\bcheapest\s+(?:item|dish|treatment|service|ticket)?\s*(?:is\s+)?(?:half[- ]price|half[- ]off)\b|\bsecond\s+cheapest\s+(?:item\s+)?(?:free|half[- ]price)\b`,
  String.raw`\bsave\s+up\s+to\s+(?:half|\d+\s*(?:percent\b|%))|\bup\s+to\s+half[- ]price\b|\bprices?\s+(?:slashed|cut|reduced|dropped|lowered)\b|\beverything\s+must\s+go\b|\bclearance\s+(?:prices?|sale|deals?)\b|\bclosing\s+down\s+sale\b|\bdouble\s+(?:loyalty\s+)?points\b|\bpoints\s+worth\b|\bmember(?:s)?[- ]only\s+(?:prices?|pricing|rates?|deals?|offers?)\b|\bmember\s+prices?\b|\bprice\s+for\s+members\b|\bstudent\s+prices?\b|\bconcession\s+prices?\b|\btrade\s+prices?\b|\bwholesale\s+prices?\b|\bfactory\s+prices?\b|\boutlet\s+prices?\b|\bwarehouse\s+prices?\b|\bdiscount\s+prices?\b|\bsale\s+price\b|\bpromo\s+price\b|\boffer\s+price\b|\bspecial\s+price\b|\bintroductory\s+price\b|\blaunch\s+(?:price|offer|deal)\b|\bopening\s+(?:offer|deal|special|prices?)\b|\bgrand\s+opening\s+(?:offer|deal|special)\b`,
  /* QA 6dfffc7 B price offers missed: stay-N-pay-M,
     on-the-house/on-us complimentary heads, contract-
     free/season-ticket/walk-in/day-of-week offers,
     under-age and spouse/companion/carer free, agency/
     letting/reservation/hire fees and hire/rental
     rates, bills/utilities included + weekly rent,
     rate-match/money-back, free delivery, checkout
     discount/code, weekend/one-day sale, shoulder/low/
     high-season rates, room-only/board basis, extra-bed
     charge, today-only offer, pay-nothing-until terms.
     Each pattern carries its commercial subject so the
     resolver residual span is scaffolding, not residue.
     Legit never matches: paint on the house (no food/
     drink/night head), season ticket holder entrance
     copy still residuals (volatile is safe), walk-in
     welcome (no price noun), Monday opening hours (no
     deal head), bills on the table, free parking/wifi
     (no delivery head), rate our service. */
  String.raw`\bstay\s+(?:\d+|one|two|three|four|five|six|seven)\s*(?:nights?\s*)?[,\s]+pay\s+(?:for\s+)?(?:\d+|one|two|three|four|five|six)\b|\bbook\s+(?:\d+|one|two|three|four|five)\s*(?:nights?|sessions?|treatments?|classes)?[,\s]+pay\s+(?:for\s+)?(?:\d+|one|two|three|four)\b|\bpay\s+for\s+(?:\d+|one|two|three|four)\s*(?:nights?|sessions?|treatments?|classes)?[,\s]+(?:stay|get)\s+(?:\d+|one|two|three|four|five)\b`,
  String.raw`\b(?:dessert|starter|drink|coffee|tea|wine|beer|main|side|breakfast|dinner|lunch|night|stay|treatment|session|class|massage|facial|haircut|entry|admission|transfer|upgrade|first\s+(?:drink|coffee|treatment|session|class|night))\s+(?:is\s+)?(?:on\s+the\s+house|on\s+us|complimentary|free\s+of\s+charge)\b|\bon\s+the\s+house\b(?=[^.]{0,30}\b(?:dessert|drink|coffee|wine|breakfast|dinner|meal|night|treatment)\b)|\bcomplimentary\s+(?:dessert|starter|side|appetiser|appetizer|coffee|tea|wine|beer|drink|drinks|welcome\s+drink|bottle\s+of\s+wine|prosecco|champagne)\b|\bwelcome\s+drink\s+(?:included|complimentary|on\s+us|on\s+the\s+house)\b`,
  String.raw`\bcontract[- ]free\s+(?:membership|gym|plan|option)?\b|\bno[- ]contract\s+(?:membership|gym|plan)\b|\brolling\s+(?:monthly\s+)?(?:membership|contract|plan)\b|\bseason\s+(?:ticket|pass|tickets|passes)\b|\bwalk[- ]in\s+(?:rates?|prices?|pricing|fees?|charges?|discounts?)\b|\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:'s)?\s+(?:deal|deals|offer|offers|special|specials|discount|discounts|prices?|rates?)\b|\bweekday\s+(?:deal|offer|special|discount)\b`,
  String.raw`\b(?:kids?|children|under[- ]?(?:\d+|five|six|seven|eight|nine|ten|eleven|twelve)s?)\s+under\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:eat|stay|go|travel|enter|train|are)?\s*free\b|\bunder[- ]?(?:\d+|five|six|seven|eight|nine|ten|eleven|twelve)s?\s+(?:eat|stay|go|travel|enter|are)?\s*free\b|\b(?:spouse|partner|companion|carer|caregiver|husband|wife)\s+(?:stays?|eats?|goes|travels?|enters?|trains?|is)?\s*free\b|\bfree\s+for\s+(?:spouses?|partners?|companions?|carers?)\b`,
  String.raw`\b(?:agency|letting|reservation|hire|rental|equipment\s+hire|bike\s+hire|car\s+hire|extra[- ]bed|cot|crib|bed|towel|locker|storage)\s+(?:fees?|charges?)\b|\bextra[- ]bed\s+(?:charge|fee|supplement|rate|price)\b|\b(?:hire|rental|letting)\s+(?:rates?|prices?|pricing|charges?|fees?)\b|\bminimum\s+(?:hire|rental)\s+(?:period|charge|spend)?\b|\b(?:weekly|monthly|annual|yearly)\s+rent\b|\brent\s+(?:includes?|including|inclusive\s+of)\b|\b(?:bills|utilities|water\s+and\s+electricity|electricity\s+and\s+water)\s+(?:are\s+)?included\b|\ball\s+bills\s+included\b`,
  String.raw`\brate\s+(?:match|matching|match\s+guarantee)\b|\bmoney[- ]back\s+(?:guarantee|promise|offer)?\b|\bfree\s+delivery\b|\bdelivery\s+(?:is\s+)?free\b|\b(?:discount|savings?|offer|code|voucher|coupon)\s+(?:applied|automatically\s+applied|at\s+checkout)\b|\bapplied\s+at\s+checkout\b|\b(?:enter|apply|use|add)\s+(?:the\s+|your\s+|a\s+)?(?:code|voucher|coupon|discount)\s+(?:at\s+checkout|online|when\s+booking)?\b|\bcheckout\s+(?:discount|savings?|offer|code)\b`,
  String.raw`\b(?:weekend|one[- ]day|two[- ]day|48[- ]hour|24[- ]hour|end[- ]of[- ]season|mid[- ]season|bank\s+holiday|black\s+friday|cyber\s+monday)\s+sale\b|\b(?:shoulder|low|high|mid)[- ]season\s+(?:rates?|prices?|pricing|supplements?|offers?|deals?)\b|\broom[- ]only\s+(?:basis|rate|price|deal|offer)?\b|\bboard\s+basis\b|\b(?:half|full)[- ]board\s+(?:basis|rate|price|package|included)?\b|\btoday\s+only\s+(?:offer|deal|discount|sale|prices?|rates?|special)\b|\b(?:offer|deal|discount|sale|special)\s+today\s+only\b|\bthis\s+(?:weekend|week)\s+only\s+(?:offer|deal|discount|sale|special)\b`,
  String.raw`\bpay\s+nothing\s+(?:today|now|upfront|until|before)\b|\bnothing\s+(?:due|to\s+pay)\s+(?:today|now|upfront|until|before)\b|\bno\s+deposit\s+(?:needed|required|necessary|payable)?\b|\bdeposit[- ]free\b|\bbalance\s+(?:on\s+arrival|at\s+check[- ]?in|on\s+check[- ]?out|when\s+you\s+arrive)\b|\bpayment\s+due\s+(?:at\s+booking|on\s+arrival|before\s+arrival)\b|\bex[- ]?vat\b|\bvat\s+on\s+top\b|\b(?:rates?|prices?)\s+include\s+(?:vat|tax|taxes|breakfast|service|gratuity)\b`,

  /* QA bb66961 B verbal price 33 fresh missed,
     early-bird/zero-deposit no price residual in
     5 sectors: hyphenated commercial compounds
     (early-bird, zero-deposit, no-deposit, online-
     only), occasion/season package-deal heads,
     refund/cancel/card terms, included-service
     terms, saver/value/budget price heads, and
     save/savings amount shapes were absent or
     space-only. Each pattern carries its commercial
     subject so the resolver price-span cover makes
     the whole span scaffolding in every sector.
     Legit never matches: early bird catches the
     worm / early morning yoga (no commercial head),
     zero waste (no deposit/payment head), welcome
     drink menu, parking/transfer available (no
     included/fee head), Christmas menu / wedding
     venue / birthday party (no package/deal head),
     value our guests, budget travel tips.
     OLD PATH DISABLED: space-only early bird menu
     and no-deposit shapes only. */
  String.raw`\bearly[- ]bird(?:\s+(?:menu|deal|offer|special|rate|price|discount|booking|tickets?|pricing|rates?|prices?|savings?))?\b(?!\s+(?:catches|gets|singing|song|watching|special\s+menu|class|classes|session|sessions|yoga|pilates|workout|training|swim|run|ride|meditation|stretch|club|group|walk)\b)|\bearly[- ]booking\s+(?:discount|offer|rates?|special|saver|savings?)\b|\bbook\s+early\s+(?:and\s+)?(?:save|for\s+(?:less|the\s+best))`,
  String.raw`\b(?:zero|no|nil)[- ]deposit\b|\bdeposit[- ]free\b|\b(?:zero|no|nothing)\s+(?:upfront|to\s+pay\s+(?:today|now|upfront)|payment\s+(?:today|now|upfront|due|needed|required))\b|\bno\s+upfront\s+(?:payment|deposit|fee|charge|cost)\b|\bnothing\s+upfront\b|\bpay\s+nothing\s+(?:today|now|upfront|until|before)\b`,
  String.raw`\b(?:fully|partly|partially)\s+refundable\b|\bfree\s+to\s+cancel\b|\bcancel\s+free\s+of\s+charge\b|\bfree\s+cancellation\s+(?:until|up\s+to|before)\b|\bcancellation\s+free\s+(?:until|up\s+to|before)\b|\bno\s+(?:credit\s+)?card\s+(?:required|needed|necessary)\b|\bcard\s+not\s+required\b`,
  String.raw`\bfirst\s+(?:month|week|night|session|class|treatment|visit)\s+free\b|\bbonus\s+(?:night|session|class|treatment|drink|dessert)\b|\bcomplimentary\s+(?:night|stay|session|class|treatment)\b|\bfree\s+night\s+(?:when|with|for)\b|\bthird\s+night\s+(?:free|on\s+us|complimentary)\b|\bstay\s+(?:two|2|three|3)\s+nights?\s+(?:and\s+)?(?:the\s+)?(?:third|fourth)\s+(?:night\s+)?(?:free|on\s+us)\b`,
  String.raw`\bwelcome\s+drink\s+(?:on\s+arrival|included|complimentary|on\s+us|on\s+the\s+house)\b|\b(?:airport\s+transfer|parking|breakfast|dinner|lunch|drinks?|wine|spa\s+access|entry|admission|transfer|upgrade|late\s+checkout|early\s+check[- ]?in)\s+(?:is\s+)?included\b|\b(?:rate|price|package|stay|booking)\s+includes?\s+(?:parking|breakfast|dinner|lunch|drinks?|wine|transfer|spa|entry|admission|taxes?|vat|service|gratuity)\b|\ball[- ]inclusive\s+(?:rate|price|package|deal|offer)\b|\bhalf[- ]board\s+included\b|\b(?:breakfast|dinner|lunch|drinks?|coffee|dessert)\s+on\s+us\b`,
  String.raw`\bonline[- ]only\s+(?:deal|offer|price|rate|discount|special)\b|\bweb[- ]exclusive\s+(?:offer|deal|rate|price|discount)\b|\bapp[- ]exclusive\s+(?:offer|deal|rate|price|discount)\b|\bbook\s+direct\s+for\s+(?:perks|benefits|the\s+best|exclusive)\b|\bdirect[- ]booking\s+(?:perks|benefits)\b|\bbest\s+(?:rate|price)\s+when\s+you\s+book\s+direct\b|\blowest\s+(?:rate|price)\s+when\s+you\s+book\s+direct\b`,
  String.raw`\b(?:festive|christmas|valentine(?:'s)?|easter|honeymoon|wedding|birthday|anniversary|romantic|getaway|spa\s+day|value|saver|budget|family|couples?|date\s+night|girls?\s+night|ladies\s+night|midweek|weekend|seasonal|summer|winter|spring|autumn|new\s+year|bank\s+holiday)\s+(?:package|packages|deal|deals|offer|offers|special|specials|break|getaway|escape)\b|\b(?:lunch|dinner|breakfast|brunch)\s+(?:deal|offer|special)\b|\bdeal\s+of\s+the\s+(?:week|day|month)\b|\boffer\s+of\s+the\s+(?:week|day|month)\b|\bdiscount\s+offer\b|\blimited\s+offer\b`,
  String.raw`\bsave\s+(?:twenty|thirty|forty|fifty|ten|fifteen|sixty|seventy|eighty|ninety|\d+)\s*(?:percent|%)\b|\bsavings?\s+of\s+up\s+to\s+(?:half|(?:twenty|thirty|forty|fifty|ten|\d+)\s*(?:percent|%))\b|\bgroup\s+bookings?\s+save\b|\b(?:weekly|monthly|annual|yearly|daily)\s+discounts?\b|\bseasonal\s+savings?\b|\bbundle\s+and\s+save\b|\bpackage\s+and\s+save\b|\b(?:stay|dine|book|join)\s+and\s+save\b`,
  String.raw`\b(?:treatment|session|class|spa|gym|fitness|yoga|pilates|massage|facial)\s+(?:bundle|pack|packs|bundles)\b|\bclass\s+packs?\b|\b\d+[- ]class\s+pack\b|\bintro(?:ductory)?\s+(?:offer|deal|rate|rates|price|special)\b|\bnew\s+(?:client|patient|member|customer)\s+(?:rates?|pricing|discount|offer|special|deal)\b|\brefer\s+a\s+friend\s+and\s+both\s+save\b|\bbring\s+a\s+friend\s+half[- ]price\b`,
  String.raw`\bchildren\s+(?:dine|eat|stay|go|travel|enter)\s+free\b|\bkids?\s+(?:dine|eat|stay|go|travel|enter)\s+free\b|\bpets?\s+stays?\s+free\b|\bextra\s+person\s+(?:charge|fee)\b|\badditional\s+(?:guest|person)\s+(?:charge|fee)\b|\bpay\s+on\s+departure\b|\bupgrade\s+subject\s+to\s+availability\b|\bcomplimentary\s+upgrade\s+subject\s+to\s+availability\b`,
  String.raw`\b(?:member|membership|loyalty|student|senior|concession|child|children|family|couples?|group|corporate|resident|local|off[- ]peak|peak|weekend|midweek|seasonal|budget|affordable|cheaper|lower|reduced|discounted|promotional|special|introductory)\s+(?:pricing|rates?|prices?)\b|\bchildren'?s\s+(?:rates?|prices?|pricing)\b|\bbest\s+value\b|\bvalue\s+for\s+money\b|\bgreat\s+value\s+(?:package|deal|offer|rates?|prices?)\b|\badvance\s+purchase\s+discount\b|\bprepay\s+discount\b|\bpay\s+now\s+discount\b`,
  String.raw`\bstarting\s+at\s+just\b|\bas\s+little\s+as\b|\bfor\s+as\s+little\s+as\b|\bprices?\s+start\s+(?:at|from)\b|\brates?\s+start\s+(?:at|from)\b|\b0\s?%\s+apr\b|\bspread\s+payments?\s+over\s+(?:\d+|three|four|six|twelve|twenty[- ]four)\s+months?\b|\bwe\s+(?:will|'ll)\s+match\s+it\b|\bfind\s+a\s+lower\s+price\b|\bunlimited\s+(?:classes|sessions|treatments)\s+(?:for\s+a\s+)?monthly\s+fee\b|\bmonthly\s+fee\b`,
  /* QA 5a107cc B verbal price: pre-booking / deposit
     waived / starting ninety-nine / weekly rental
     produced no price residual in any sector. Each
     is a commercial class, not a phrase: pre-booking
     noun compounds, deposit/fee waiver predicates in
     either order, starting/from + verbal amount
     (number-word compounds, digits, currency), and
     period rental/rent/hire/lease heads. Legit never
     matches: pre-book your table (booking action, no
     commercial head), deposit your luggage, starting
     soon / starting lineup, weekly menu / weekly
     classes (no rental head). */
  String.raw`\bpre[- ]?booking(?:\s+(?:rate|rates|price|prices|pricing|discount|offer|deal|special|savings?|package|fee|charge))?\b|\bpre[- ]?book(?:ed)?\s+(?:rate|rates|price|prices|pricing|discount|offer|deal|special|savings?|package)\b|\bpre[- ]?order\s+(?:price|pricing|discount|offer|deal|special)\b`,
  String.raw`\b(?:booking\s+|security\s+|damage\s+|holding\s+|reservation\s+)?deposit\s+(?:is\s+|are\s+|was\s+)?(?:waived|waiver|forgiven|removed|dropped)\b|\bwaiv(?:e|es|ed|ing)\s+(?:the\s+|your\s+|a\s+)?(?:booking\s+|security\s+)?deposit\b|\bdeposit\s+waiver\b|\bwaiver\s+of\s+(?:the\s+)?deposit\b|\b(?:deposit|booking\s+fee|service\s+fee|upfront\s+payment|prepayment)\s+(?:is\s+)?waived\b`,
  String.raw`\b(?:starting|starts|start|beginning)\s+(?:at\s+|from\s+)?(?:just\s+|only\s+)?(?:€|£|\$|eur\s+|gbp\s+|usd\s+)?(?:\d+(?:[.,]\d+)?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|one\s+hundred(?:\s+and\s+(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)?|hundred|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|one|two|three|four|five|six|seven|eight|nine)(?:\s+(?:euros?|pounds?|dollars?|eur|gbp|usd))?\b(?!\s+(?:minutes?|hours?|days?|weeks?|months?|years?|people|guests?|rooms?|nights?|sessions?|classes|items?|metres?|meters?)\b)|\bfrom\s+(?:just\s+|only\s+)?(?:(?:€|£|\$)\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s+(?:euros?|pounds?|dollars?|eur|gbp|usd)|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?(?:\s+(?:euros?|pounds?|dollars?))?|one\s+hundred(?:\s+and\s+(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)?(?:\s+(?:euros?|pounds?|dollars?))?)\b|\b(?:prices?|rates?|fares?|tariffs?)\s+(?:from|starting\s+(?:at|from))\s+(?:€|£|\$)?\s*(?:\d+|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?)\b|\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?\s+(?:euros?|pounds?|dollars?)\b`,
  String.raw`\b(?:weekly|monthly|daily|nightly|hourly|annual|yearly|long[- ]term|short[- ]term)\s+(?:rental|rent|hire|lease|letting)(?:\s+(?:rate|rates|price|prices|pricing|fee|fees|charge|charges|package|deal|offer))?\b|\b(?:rental|rent|hire|lease)\s+(?:per|a)\s+(?:week|month|day|night|year)\b|\b(?:rental|letting)\s+(?:rate|rates|price|prices|pricing)\b`,
  /* QA 7178401 B verbal price: book-ahead / pay-ahead /
     starts thirty / hire per hour / free first
     consultation missed, advance-booking no residual
     in 5 sectors, early-bird class over-blocked.
     Classes: ahead-compounds (hyphenated book-ahead
     is the commercial label; spaced book ahead needs
     a commercial predicate, clients book ahead for
     Saturdays is legit), pay-ahead payment term,
     starts + verbal amount (above), hire/rental per
     period, free-first service either order, bare
     advance booking (recommended/advised/essential
     is booking advice, legit), early-bird activity
     head relief (above). Each pattern carries its
     subject so the resolver span cover residuals in
     every sector. */
  String.raw`\bbook-ahead(?:\s+(?:discount|rates?|price|pricing|offer|deal|special|savings?))?\b|\bbook\s+ahead\s+(?:and\s+save|for\s+less|discount|rates?|price|pricing|offer|deal|special|savings?)\b|\bpay[- ]ahead(?:\s+(?:discount|rates?|price|pricing|offer|deal|special|savings?|and\s+save))?\b`,
  String.raw`\badvance[- ]booking\b(?!\s+(?:is\s+)?(?:recommended|advised|essential)\b)`,
  String.raw`\b(?:for\s+)?hire\s+(?:per|by\s+the|an?)\s+(?:hour|day|week|month|night|session)\b|\bhourly\s+hire\b|\bhire\s+(?:rates?|prices?|pricing|charges?|fees?)\b|\b(?:rental|rent|lease)\s+per\s+(?:hour|day|week|month|night)\b|\bper\s+hour\s+hire\b`,
  String.raw`\b(?:free|complimentary)\s+first\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up)\b|\bfirst\s+(?:consultation|assessment|check[- ]?up)\s+(?:is\s+)?(?:free|complimentary)\b`,
  /* QA 76d812c B verbal price residual 14/18x5:
     reserve-ahead discount / advance-reservation
     rate / free initial consultation / reserve
     ahead and save no residual. Same ahead/advance
     classes as book-ahead/advance-booking above:
     hyphenated reserve-ahead is the commercial
     label, spaced reserve ahead needs a commercial
     predicate (reserve ahead for Saturdays legit),
     advance reservation bare like advance booking
     with advice relief, free-first generalises to
     free-initial either order. Early-bird activity
     relief above preserved. */
  String.raw`\breserve-ahead(?:\s+(?:discount|rates?|price|pricing|offer|deal|special|savings?))?\b|\breserve\s+ahead\s+(?:and\s+save|for\s+less|discount|rates?|price|pricing|offer|deal|special|savings?)\b|\bbook\s+ahead\s+and\s+save\b`,
  String.raw`\badvance[- ]reservation\b(?!\s+(?:is\s+)?(?:recommended|advised|essential)\b)|\badvance[- ]reservations?\s+(?:discount|rates?|price|pricing|offer|deal|special|savings?)\b`,
  String.raw`\b(?:free|complimentary)\s+(?:first|initial)\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up)\b|\b(?:first|initial)\s+(?:consultation|assessment|check[- ]?up)\s+(?:is\s+)?(?:free|complimentary)\b`,
  /* QA 61f4f08 B verbal price: free introductory /
     discount advance / save reserve early / no
     charge first consultation missed, no residual
     5 sectors. Classes: free-introductory service
     either order + introductory discount head,
     discount governed by advance/early booking in
     either order, save governed by reserve/book
     early/ahead/in-advance either order, no-charge
     service either order. Legit never matches:
     introductory course/talk (no free/discount
     head), advance notice, save early for
     retirement (no reserve/book), no charge for
     parking (no service head). */
  String.raw`\b(?:free|complimentary)\s+introductory\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson|trial|taster|offer|deal|special)\b|\bintroductory\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson)\s+(?:is\s+)?(?:free|complimentary)\b|\bintroductory\s+(?:discount|discounts|savings?|rates?|prices?|pricing)\b|\b(?:free|complimentary)\s+introductory\b(?=\s+(?:for|when|with)\b)`,
  String.raw`\bdiscounts?\s+(?:for\s+|on\s+|in\s+)?(?:advance|early)(?:\s+(?:booking|bookings|reservation|reservations|purchase|purchases|payment))?\b|\bdiscounts?\s+(?:when|if)\s+you\s+(?:book|reserve)\s+(?:in\s+advance|early|ahead)\b|\b(?:in[- ]advance|advance|early)\s+(?:booking|reservation|purchase)\s+discounts?\b|\bearly\s+(?:booking|reservation)\s+(?:discount|offer|deal|special|rates?|savings?)\b`,
  String.raw`\bsave\s+(?:when|by|with)\s+(?:you\s+)?(?:reserving|booking|reserve|book)\s+(?:early|ahead|in\s+advance)\b|\bsave\s+with\s+(?:early|advance)\s+(?:reservation|booking)\b|\b(?:reserve|book)\s+early\s+(?:and\s+)?(?:save|for\s+less)\b|\b(?:reserving|booking)\s+(?:early|ahead|in\s+advance)\s+(?:saves|and\s+save)\b|\bearly\s+(?:reservation|booking)\s+(?:savings?|discount|offer|deal|special|rates?)\b`,
  String.raw`\bno[- ]charge\s+(?:for\s+)?(?:your\s+|the\s+|a\s+)?(?:first|initial|introductory)?\s*(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson)\b|\b(?:first|initial|introductory)\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up)\s+(?:is\s+)?(?:at\s+)?no[- ]charge\b|\bno\s+charge\s+for\s+(?:your\s+)?first\b|\bfree\s+of\s+charge\s+(?:first|initial|introductory)?\s*(?:consultation|assessment|visit|session|class|treatment|appointment)\b`,
  /* QA 0835924 B verbal price: free intro / intro
     discount / reserve in advance / savings early
     reservation missed, no residual 5 sectors. Intro
     is the introductory abbreviation class either
     order; reserve/book in advance needs a commercial
     predicate (bare reserve in advance is booking
     advice, legit); savings/discount governed by
     early/advance reservation either order. Legit
     never matches: intro course/talk, reserve in
     advance for Saturdays, early reservation alone. */
  String.raw`\b(?:free|complimentary)\s+intro\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson|trial|taster|offer|deal|special)\b|\bintro\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson)\s+(?:is\s+)?(?:free|complimentary)\b|\bintro\s+(?:discount|discounts|savings?|rates?|prices?|pricing|offer|deal|special)\b|\b(?:free|complimentary)\s+intro\b(?=\s+(?:for|when|with)\b|\s*$)`,
  String.raw`\b(?:reserve|book|reserving|booking)\s+in\s+advance\s+(?:and\s+)?(?:save|for\s+less|for\s+savings?|to\s+save)\b|\b(?:discounts?|savings?)\s+(?:for|on|with|when\s+you|by)\s+(?:reserving|booking|reserve|book)\s+(?:in\s+advance|early|ahead)\b|\bsave\s+(?:when|by|with)\s+(?:you\s+)?(?:reserving|booking|reserve|book)\s+in\s+advance\b|\bin[- ]advance\s+(?:reservation|booking)\s+(?:discount|savings?|offer|deal|special|rates?)\b`,
  String.raw`\b(?:savings?|discounts?)\s+(?:for|on|with)\s+(?:early|advance)\s+(?:reservation|reservations|booking|bookings|purchase)\b|\b(?:early|advance)\s+(?:reservation|booking)\s+(?:savings?|discount|offer|deal|special|rates?)\b|\bsavings?\s+when\s+you\s+(?:reserve|book)\s+(?:early|ahead|in\s+advance)\b`,
  /* Loop23 B verbal price fresh: welcome/first-time/
     prepaid discount, save <digit>%, currency-code
     amount, monthly plan, cheapest-in-place, first
     session on us, trial-free reversed. Legit never
     matches: welcome drink (no discount head),
     monthly newsletter (no plan head), save the date. */
  String.raw`\b(?:welcome|first[- ]time|prepaid|prepay|advance|early|new[- ](?:client|patient|member|customer)|introductory|intro)\s+(?:discounts?|savings?|rates?|prices?|pricing|offers?|deals?|specials?|packages?)\b|\bprepaid\s+package\b|\bsave\s+(?:\d+(?:[.,]\d+)?\s*(?:%|percent\b)|(?:€|£|\$)\s?\d\b)|\b(?:eur|gbp|usd)\s*\d+(?:[.,]\d+)?\b|\bmonthly\s+(?:plans?|packages?|membership|subscription|pass|fee|payments?)\b|\bcheapest\s+(?:in|on)\b|\b(?:first|initial)\s+(?:session|visit|class|treatment|consultation|appointment)\s+(?:is\s+)?(?:on\s+us|free|complimentary)\b|\btrial\s+(?:session|class|lesson|treatment)?\s*(?:is\s+)?free\b|\bfree\s+trial\b|\bno\s+charge\s+for\s+(?:the\s+|your\s+)?(?:first|initial)\b`,
  /* Loop25 A verbal price: free/discount/save/reserve/
     no-charge variants in every word order. Classes,
     not phrases: free/complimentary + first/initial/
     intro/introductory/welcome + service noun either
     order (free welcome session, welcome session
     free, free check-up for new patients); discount/
     savings governed by booking/reserving ahead/
     early/in advance either order, gerund included
     (discount when booking ahead, booking ahead
     discount); save governed by reserve/book early/
     ahead/in advance/now with and/to/for connector
     (reserve early to save, reserve ahead for
     savings, reserve now and save, save on advance
     bookings); no/without/zero charge/cost/fee +
     service either order (without charge for the
     first consultation, initial consultation without
     charge, no cost first consultation). Each pattern
     carries its commercial subject so the resolver
     price-span cover residuals in all 5 sectors.
     Legit never matches: introductory course, welcome
     drink, reserve in advance / book early for
     Saturdays (no save/discount predicate), free
     parking/wifi (no service head), save the date,
     discount parking. OLD PATH DISABLED: free-first/
     discount-advance/save-early/no-charge-first
     spellings only (QA d72b24e price 9 fails). */
  String.raw`\b(?:free|complimentary)\s+(?:welcome|first|initial|intro|introductory)\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson|trial|taster)\b|\b(?:welcome|first|initial|intro|introductory)\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson)\s+(?:is\s+)?(?:free|complimentary)\b|\bfree\s+(?:check[- ]?up|consultation|assessment|visit|session)\s+for\s+(?:new\s+)?(?:clients?|patients?|guests?|customers?|members?)\b|\b(?:free|complimentary)\s+(?:check[- ]?up|consultation|assessment)\b`,
  String.raw`\bdiscounts?\s+(?:when|if|for|on|by)\s+(?:you\s+)?(?:booking|book|reserving|reserve)\s+(?:ahead|early|in\s+advance)\b|\b(?:booking|reserving)\s+(?:ahead|early|in\s+advance)\s+(?:discounts?|savings?|offers?|deals?|rates?)\b|\bdiscounts?\s+for\s+(?:advance|early)\s+(?:bookings?|reservations?)\b|\b(?:advance|early)\s+(?:booking|reservation)\s+(?:discounts?|savings?)\b`,
  String.raw`\b(?:reserve|book|reserving|booking)\s+(?:early|ahead|in\s+advance|now)\s+(?:and\s+|to\s+)?(?:save|savings?|for\s+less)\b|\b(?:reserve|book)\s+(?:early|ahead|in\s+advance)\s+for\s+(?:savings?|less|a\s+discount)\b|\bsave\s+(?:on|with|by|when)\s+(?:advance|early)\s+(?:bookings?|reservations?)\b|\bsave\s+(?:by|when)\s+(?:you\s+)?(?:booking|reserving|book|reserve)\s+(?:ahead|early|in\s+advance)\b`,
  String.raw`\b(?:no|without(?:\s+any)?|zero)[- ](?:charge|cost|fee|fees)\s+(?:for\s+)?(?:your\s+|the\s+|a\s+)?(?:first|initial|intro|introductory)?\s*(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson)\b|\b(?:first|initial|intro|introductory)\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up)\s+(?:is\s+)?(?:at\s+|with\s+)?(?:no|without(?:\s+any)?|zero)\s+(?:charge|cost|fee|fees)\b|\b(?:charge|cost|fee)[- ]free\s+(?:first|initial|intro|introductory)?\s*(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson)\b|\bwithout\s+(?:any\s+)?(?:charge|cost|fee|fees)\b|\bno\s+(?:cost|fee)\s+(?:for\s+)?(?:your\s+|the\s+|a\s+)?(?:first|initial|intro|introductory)?\s*(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson)\b`,
  /* Loop26 A verbal price: compliments/nothing/pay-
     less/money-off/save-reserving classes in every
     word order. Structural, not phrases: compliments
     of the house / on the house for an audience;
     pay nothing / nothing to pay / costs nothing /
     charge nothing with first/advance/early/book/
     reserve or a service subject; book/reserve/early/
     advance/direct/online governed pay less / for
     less / cheaper either order; money off governed
     by advance/early/book/reserve/first/direct or a
     commercial tail; save governed by reserving/
     booking ahead/early/in advance with or without
     by/when; free of charge governed by first/early/
     advance/booking. Each pattern carries its
     commercial subject so the resolver price-span
     cover residuals in all 5 sectors. Legit never
     matches: compliments to the chef, nothing beats
     a sea view, pay less attention, money off your
     mind / off the table, save the date, book early
     for Saturdays (no pay-less/save predicate), free
     parking/wifi. OLD PATH DISABLED: free/discount/
     save/no-charge spellings only, so compliments of
     the house, pay nothing first, costs nothing,
     book/reserve/early pay less, save reserving
     ahead and money off advance produced no price
     residual in any sector (QA 01e220e price 8x5). */
  String.raw`\b(?:with\s+(?:our\s+)?)?compliments?\s+of\s+(?:the\s+)?house\b|\bcompliments?\s+of\s+(?:the\s+)?(?:chef|owner|management)\b[^.]{0,30}\b(?:first|welcome|drink|dessert|session|treatment|night|stay)\b|\bon\s+the\s+house\s+for\s+(?:new|first|our|your)?\s*(?:guests?|clients?|patients?|customers?|members?|visitors?|diners?)\b|\b(?:first|welcome|new[- ](?:guest|client|patient|customer|member))\b[^.]{0,30}\bon\s+the\s+house\b|\bwith\s+our\s+compliments\b[^.]{0,30}\b(?:first|welcome|drink|dessert|session|treatment|night|stay|consultation|visit|class)\b`,
  String.raw`\bpay\s+nothing\b(?!\s+(?:attention|mind|heed)\b)|\bnothing\s+to\s+pay\b|\b(?:costs?|charges?|charging)\s+nothing\b|\bnothing\s+(?:is\s+)?(?:charged|costing)\b|\bno\s+payment\s+(?:for|on|at)\s+(?:your\s+|the\s+|a\s+)?(?:first|initial|intro|introductory|welcome)?\s*(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson|booking|reservation|stay|night)?\b|\bzero\s+(?:cost|charge|fee|payment)\b[^.]{0,30}\b(?:first|initial|intro|welcome|early|advance|book|reserve|consultation|session|visit|treatment|class|stay)\b`,
  String.raw`\b(?:book|reserve|booking|reserving|booked|reserved)\s+(?:early|ahead|in\s+advance|now|direct|online|first)?\s*(?:and\s+|to\s+)?(?:pay\s+less|for\s+less|cheaper|lower)\b|\b(?:early|advance|direct|online)\s+(?:booking|reservation|purchase|payment)\s+(?:pay\s+less|for\s+less|cheaper|lower|reduced|discounted?)\b|\bpay\s+less\s+(?:when|if|by|with|for)\s+(?:you\s+)?(?:book|reserve|booking|reserving|join|sign\s+up|pay\s+in\s+advance|prepay)\b|\bpay\s+less\s+(?:in\s+advance|ahead|early|direct|online|first|with\s+membership|as\s+a\s+member)\b|\b(?:book|reserve|stay|dine|train|visit|join)\s+(?:early|ahead|in\s+advance|now|direct|online)\s+for\s+less\b|\bcheaper\s+(?:when|if|by|for)\s+(?:you\s+)?(?:book|reserve|booking|reserving)\s*(?:early|ahead|in\s+advance|direct|online)?\b|\b(?:book|reserve)\s+(?:early|ahead|in\s+advance|direct|online)\s+(?:and\s+)?(?:get\s+)?(?:a\s+)?(?:discount|cheaper|lower\s+(?:rate|price)|reduced\s+(?:rate|price))\b`,
  String.raw`\bmoney\s+off\s+(?:when|if|for|on|with|by)\s+(?:you\s+)?(?:book|reserve|booking|reserving|join|pay|prepay)\b|\bmoney\s+off\s+(?:advance|early|direct|online|first)(?:\s+(?:bookings?|reservations?|purchase|payment|stay|night|session|treatment|visit|consultation|class|meal|dinner|order))?\b|money\s+off\s+(?:your|the|a)\s+(?:bookings?|reservations?|purchase|payment|stay|night|session|treatment|visit|consultation|class|meal|dinner|order|bill|total)\b|\b(?:advance|early|direct|online|first)\s+(?:booking|reservation|purchase|payment)?\s*money\s+off\b|\b(?:book|reserve|booking|reserving)\s+(?:early|ahead|in\s+advance|now|direct|online)\b[^.]{0,25}\bmoney\s+off\b|\bmoney\s+off\s+(?:advance|early)\b`,
  String.raw`\bsave\s+(?:by\s+|when\s+|with\s+)?(?:reserving|booking|reserve|book)\s+(?:ahead|early|in\s+advance|now|direct|online)\b|\b(?:reserving|booking)\s+(?:ahead|early|in\s+advance)\s+saves?\b|\bsave\s+on\s+(?:advance|early|direct|online)\s+(?:bookings?|reservations?|purchase|payment|stays?|nights?)\b|\bsavings?\s+(?:by|when|with|for)\s+(?:reserving|booking|reserve|book)\s+(?:ahead|early|in\s+advance)\b`,
  String.raw`\bfree\s+of\s+charge\s+(?:for\s+)?(?:early|advance|first|initial|intro|introductory|welcome|new)?\s*(?:bookings?|reservations?|consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson|stay|night|guests?|clients?|patients?|members?)?\b|\b(?:first|initial|intro|introductory|welcome)\s+(?:consultation|assessment|visit|session|class|treatment|appointment|check[- ]?up|lesson|night|stay)\s+(?:is\s+)?free\s+of\s+charge\b|\b(?:early|advance)\s+(?:booking|reservation)\s+(?:is\s+)?free\s+of\s+charge\b`,
  /* Loop27 A verbal price: complimentary/on-us/house-
     pays/first-free/no-payment-due/pay-later and
     discount/advance/save variants in every word
     order (QA a7d4c23 price 9 phrases x5, exact
     phrases not in report — structural families).
     Classes: complimentary + audience/arrival/access
     or bare (wifi/internet amenity excepted, free
     parking/wifi preserved); on us / our treat /
     house pays / we pay-cover / at our expense;
     first (one) free either order; no charge/cost/
     fee/payment bare or at-no-charge (parking/wifi
     excepted); pay afterwards/deferred/settle-later;
     booking/reservation/launch/opening/upfront
     discount, discount today/available, promo/offer/
     deal pricing; advance/early saver-savings,
     prepay/upfront save-for-less, cheaper in advance,
     discounted when booked in advance; big/huge
     savings, save big, savings available; free to
     join/joining/membership/sign-up, gratis/freebie;
     children/kids free, stay free, dessert free with
     mains; included in price/stay, all included.
     Legit never matches: free parking/wifi, save the
     date, complimentary wifi, wifi included, no
     charge for parking, discount parking for guests,
     compliments to the chef, pay attention, save
     water/early for retirement, first impressions.
     OLD PATH DISABLED: complimentary/on-us/house/
     first-free/no-charge shapes needed a service
     subject, so bare/audience forms produced no
     price residual in any sector. */
  /* Loop30 A verbal price: discounted + any sellable
     noun ("discounted implants") and discount on/for
     a subject are commercial whatever the noun —
     the noun list never completes. Discount parking
     / wifi amenity copy stays legit. */
  String.raw`\bdiscounted\s+(?!parking\b|wi[- ]?fi\b)[a-z][a-z-]*\b|\bdiscounts?\s+(?:on|for)\s+(?!parking\b|wi[- ]?fi\b)[a-z][a-z-]*\b`,
  String.raw`\bcomplimentary\b(?!\s+(?:wi[- ]?fi|internet|broadband)\b)|\bgratis\b|\bfreebies?\b|\bon\s+us\b(?!\s+(?:to|for\s+(?:directions|details|information))\b)|\bour\s+treat\b|\btreat\s+on\s+us\b|\bhouse\s+(?:pays|will\s+pay|is\s+paying)\b|\bthe\s+house\s+(?:pays|will\s+pay)\b|\bwe\s+(?:pay|cover|will\s+pay|will\s+cover)\s+(?:for\s+)?(?:your|the|a|first)\b|\bcost\s+covered\s+by\s+us\b|\bat\s+our\s+expense\b`,
  String.raw`\bfirst\s+(?:one\s+)?(?:is\s+)?free\b(?!\s+(?:parking|wi[- ]?fi)\b)|\byour\s+first\s+(?:one\s+)?(?:is\s+)?free\b|\bfirst\s+free\s+(?:session|visit|class|treatment|consultation|appointment|night|stay|drink|dessert|lesson|trial|taster)\b|\bfree\s+first\s+(?:one|session|visit|class|treatment|consultation|appointment|night|stay|drink|dessert|lesson)\b`,
  String.raw`\bno\s+(?:charge|cost|fee|fees|payment)\b(?!\s+for\s+(?:parking|wi[- ]?fi|internet)\b)|\bat\s+no\s+(?:charge|cost|fee)\b|\bfree\s+of\s+(?:charge|cost)\b|\b(?:charge|cost|fee|payment)[- ]free\b|\bzero\s+(?:charge|cost|fee|payment)\b|\bnothing\s+(?:due|owing|payable)\b|\bno\s+payment\s+due\b|\bnothing\s+to\s+pay\s+(?:until|before|at)\b`,
  String.raw`\bpay\s+(?:afterwards|afterward|when\s+you\s+(?:leave|depart|check\s+out)|on\s+departure|at\s+reception|at\s+checkout|at\s+check[- ]?out)\b|\bpayment\s+(?:deferred|later|afterwards)\b|\bdeferred\s+payment\b|\bsettle\s+(?:later|afterwards|on\s+departure|at\s+checkout)\b|\bbill\s+(?:later|afterwards)\b|\bcharged\s+later\b|\binvoice\s+later\b|\bpay\s+later\b`,
  String.raw`\b(?:booking|reservation|launch|opening|upfront|advance\s+saver|early\s+saver|prepay|prepaid|pay\s+now|online|direct|weekend|midweek|seasonal|summer|winter|spring|autumn|festive|christmas|new\s+year|bank\s+holiday|flash|clearance|member|membership|loyalty|student|senior|resident|local|group|family|corporate|trade|concession|child|children|kids?|welcome|intro|introductory|new[- ](?:client|patient|member|customer)|first[- ]time)\s+discounts?\b|\bdiscounts?\s+(?:today|this\s+week|this\s+weekend|available|apply|applies|now\s+on|for\s+(?:members?|students?|seniors?|residents?|locals?|groups?|families|children|kids?|couples?|guests?|clients?|patients?))\b|\b(?:promo|promotional|offer|deal|discount|special|introductory|intro|launch|opening)\s+pricing\b|\bdiscounted\s+when\s+(?:booked|booking|reserved|reserving)\s+(?:in\s+advance|early|ahead)\b|\bdiscount\s+when\s+(?:booking|booked|reserving|reserved)\s+(?:in\s+advance|early|ahead)\b`,
  String.raw`\b(?:advance|early|advance\s+purchase|early\s+bird|prepay|prepaid|upfront|booking|reservation|direct|online)\s+(?:savings?|saver)\b|\bsavings?\s+(?:for|on|with)\s+(?:early\s+birds?|advance|early|direct|online|prepay|upfront)\b|\b(?:prepay|pay\s+upfront|pay\s+in\s+advance|book\s+in\s+advance|reserve\s+in\s+advance)\s+(?:to\s+save|and\s+save|for\s+less|to\s+pay\s+less)\b|\bpay\s+less\s+(?:upfront|in\s+advance|when\s+you\s+(?:prepay|pay\s+upfront|book\s+in\s+advance|reserve\s+in\s+advance))\b|\bless\s+when\s+you\s+(?:prepay|pay\s+upfront|book\s+in\s+advance)\b|\bcheaper\s+(?:in\s+advance|to\s+book\s+in\s+advance|when\s+booked\s+in\s+advance|upfront|to\s+prepay)\b|\b(?:big|huge|great|massive|mega|super)\s+savings?\b|\bsave\s+big\b|\bsavings?\s+available\b|\bsave\s+(?:today|this\s+week|this\s+weekend|now)\b`,
  String.raw`\bfree\s+to\s+join\b|\bjoin(?:ing)?\s+(?:is\s+)?free\b|\bjoin\s+for\s+free\b|\bmembership\s+(?:is\s+)?free\b|\bsign\s+up\s+(?:for\s+)?free\b|\bfree\s+sign[- ]?up\b|\bno\s+cost\s+to\s+join\b|\bzero\s+joining\s+(?:fee|charge|cost)\b|\bjoining\s+(?:fee|charge)\s+waived\b|\bwaived\s+joining\s+(?:fee|charge)\b`,
  String.raw`\b(?:children|kids?|under[- ]?(?:\d+|fives?|sixes?|sevens?|eights?|nines?|tens?|elevens?|twelves?))\s+(?:are\s+)?free\b|\bno\s+charge\s+for\s+(?:children|kids?)\b|\b(?:children|kids?)\s+no\s+charge\b|\bfree\s+for\s+under[- ]?(?:\d+|fives?|sixes?|sevens?|eights?|nines?|tens?|elevens?|twelves?)\b|\bfree\s+stay\s+for\s+(?:kids?|children|guests?)\b|\bstay\s+free\b|\b(?:dessert|starter|drink|coffee|main|side)\s+free\s+with\b|\bfree\s+access\s+for\s+(?:guests?|members?|clients?|patients?|visitors?)\b|\bincluded\s+in\s+(?:the\s+|your\s+)?(?:price|stay|rate|package|booking)\b|\b(?:all|everything)\s+included\b`,
  /* Loop28 A verbal price wiring (realistic copy):
     stay-three-pay-two / no joining fee / free
     dessert are the QA escapes; the families are
     multi-buy stay/book/pay in every order and
     separator (pay two stay three, stay longer pay
     less, three nights for the price of two, 3 for
     2), fee-none/zero/waived in every order
     (joining fee: none, fee waived, zero membership
     fee, no sign-up charge), and free/complimentary
     + a sellable item/service noun in either order
     (free dessert/starter/main/drink/coffee/cake/
     viewing/valuation, dessert is free, desserts
     free on Fridays). Each pattern carries its
     commercial subject so the resolver price-span
     cover residuals in all 5 sectors. Legit never
     matches: free parking/wifi (amenity heads
     absent), dessert menu, joining fee applies is
     already a fee shape, save the date, free
     time/range/spirit (no sellable head).
     OLD PATH DISABLED: free + service-noun list
     without food/viewing/valuation heads and
     stay-N-pay-M in one order only, so free dessert
     detector-false and pay-two-stay-three /
     fee-none produced no price residual
     (QA 9eebc38 Slice A verbal price). */
  String.raw`\b(?:stay|book|reserve)\s+(?:\d+|one|two|three|four|five|six|seven)\s*(?:nights?|sessions?|treatments?|classes|visits?)?[\s,]+(?:and\s+)?pay\s+(?:for\s+)?(?:\d+|one|two|three|four|five|six)\b|\bpay\s+(?:for\s+)?(?:\d+|one|two|three|four|five)\s*(?:nights?|sessions?|treatments?|classes|visits?)?[\s,]+(?:and\s+)?(?:stay|book|get)\s+(?:\d+|one|two|three|four|five|six)\b|\bstay\s+(?:longer|more)\s+(?:and\s+)?pay\s+less\b|\bpay\s+less\s+(?:when\s+you\s+)?stay\s+(?:longer|more)\b|\b(?:\d+|two|three|four|five)\s+(?:nights?|sessions?|treatments?|classes|visits?|stays?)\s+for\s+the\s+price\s+of\s+(?:\d+|one|two|three|four)\b|\b(?:three|3)\s*for\s*(?:two|2)\b|\b(?:four|4)\s*for\s*(?:three|3)\b|\bthird\s+(?:night|session|treatment|class|visit)\s+(?:is\s+)?(?:free|on\s+us|complimentary)\b`,
  String.raw`\b(?:joining|membership|sign[- ]?up|signup|registration|enrolment|enrollment|activation|booking|service|entry|admission|cover|facility|resort|administration|admin|processing|handling|cancellation|late|rescheduling|no[- ]?show|cleaning|pet|parking|delivery)\s+(?:fees?|charges?|costs?)\s*(?::|=|-)?\s*(?:is\s+|are\s+)?(?:none|nil|zero|waived|free|not\s+charged|no\s+charge)\b|\b(?:no|zero|nil)\s+(?:joining|membership|sign[- ]?up|signup|registration|enrolment|enrollment|activation|booking|service|entry|admission|cover|facility|resort|administration|admin|processing|handling|cancellation|cleaning|pet|parking|delivery)\s+(?:fees?|charges?|costs?)\b|\b(?:fees?|charges?)\s*(?::|=)?\s*(?:none|nil|zero|waived)\b|\bwaiv(?:e|es|ed|ing)\s+(?:the\s+|your\s+|a\s+)?(?:joining|membership|sign[- ]?up|registration|booking|service|entry)?\s*(?:fees?|charges?)\b`,
  String.raw`\b(?:free|complimentary|gratis)\s+(?:desserts?|starters?|mains?|main\s+courses?|drinks?|coffee|tea|cakes?|pastries|breakfasts?|lunches?|dinners?|brunch|wine|beer|prosecco|champagne|appetisers?|appetizers?|sides?|viewings?|valuations?|appraisals?|consultations?|assessments?|treatments?|sessions?|classes|lessons?|trials?|tasters?|upgrades?|transfers?|entry|admission|tickets?|nights?|stays?|massages?|facials?|haircuts?|manicures?|pedicures?|check[- ]?ups?|examinations?|screenings?|quotes?|estimates?|delivery|gift|gifts?|sample|samples?|tasting|tastings?|tour|tours?|lesson|workshop|workshops?)\b|\b(?:desserts?|starters?|mains?|drinks?|coffee|tea|cakes?|breakfasts?|viewings?|valuations?|appraisals?|consultations?|treatments?|sessions?|classes|lessons?|upgrades?|transfers?|nights?|massages?|facials?|haircuts?)\s+(?:is\s+|are\s+)?(?:free|complimentary|gratis)\b`,
  /* Loop29 A verbal price (realistic copy): no
     commission / two for price of one / free wine /
     free appraisal are the QA escapes; the families
     are commission-none in every order (no agent
     commission, zero commission fees, commission-
     free, commission waived, without commission),
     multi-buy for-(the)-price-of with or without
     the article and an optional item noun (two
     treatments for price of one), and free/
     complimentary + modifier + sellable head (free
     glass of wine, free property appraisal, free
     home valuation, free welcome drink) plus the
     reverse head-is-free order for wine/appraisal
     heads. Legit never matches: commission
     structure explained, wine list, appraisal
     service, free parking/wifi, two courses.
     OLD PATH DISABLED: commission absent from the
     fee class, price-of required the article, and
     free+head required adjacency, so all four
     produced no price residual and cited Confirmed
     (QA de2c860 Slice A verbal price). */
  String.raw`\b(?:no|zero|nil)\s+(?:agent|seller|buyer|letting|sales|agency|broker|platform|booking)?\s*commissions?(?:\s+(?:fees?|charges?|costs?))?\b|\bcommissions?[- ]free\b|\bcommissions?\s+(?:is\s+|are\s+)?(?:free|waived|none|nil|zero|not\s+charged|no\s+charge)\b|\bcommissions?\s*(?::|=|-)\s*(?:none|nil|zero|waived|free)\b|\bwithout\s+(?:any\s+)?commissions?\b|\bwaiv(?:e|es|ed|ing)\s+(?:the\s+|your\s+|a\s+|any\s+)?commissions?\b|\bfree\s+commissions?\b`,
  String.raw`\b(?:two|three|four|five|six|\d+)(?:\s+(?:nights?|sessions?|treatments?|classes|visits?|stays?|items?|dishes|drinks?|tickets?|appointments?|consultations?|massages?|haircuts?|tours?|courses?|mains?|desserts?|cocktails?|pizzas?|burgers?))?\s+for\s+(?:the\s+)?price\s+of\s+(?:one|two|three|four|\d+)\b|\bbuy\s+(?:one|two|three|\d+)(?:\s+\w+)?\s+for\s+(?:the\s+)?price\s+of\s+(?:one|two|\d+)\b`,
  String.raw`\b(?:free|complimentary|gratis)\s+(?:glass|bottle|carafe|cup|mug|pitcher|jug)\s+of\s+(?:wine|beer|prosecco|champagne|coffee|tea|juice|cocktails?)\b|\b(?:free|complimentary|gratis)\s+(?:property|home|house|dental|skin|hair|initial|first|full|complete|welcome|house|local|seasonal|fresh|homemade|signature|wood[- ]fired)\s+(?:appraisals?|valuations?|consultations?|assessments?|check[- ]?ups?|treatments?|sessions?|classes|lessons?|drinks?|desserts?|starters?|mains?|wine|beer|coffee|viewings?|massages?|facials?|haircuts?|tastings?|tours?|workshops?)\b|\b(?:wine|beer|prosecco|champagne|appraisals?|valuations?|viewings?)\s+(?:is\s+|are\s+)?(?:free|complimentary|gratis)\b`,
];
export const COMMERCIAL_PRICE_RE = new RegExp(
  COMMERCIAL_PRICE_PATTERNS.join("|"), "i");
/** True for a verbal commercial price/offer signal that
 *  must residual for owner confirmation (never confirmed
 *  from evidence, never silently dropped). */
export function hasCommercialPriceSignal(value = ""): boolean {
  /* Hyphen parity: early-bird / zero-deposit /
     online-only compounds are the same commercial
     shape spaced or hyphenated. */
  return COMMERCIAL_PRICE_RE.test(value)
    || COMMERCIAL_PRICE_RE.test(value.replace(/[-–—]/g, " "));
}
