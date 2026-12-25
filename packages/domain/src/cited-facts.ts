/**
 * BrightKB deterministic pattern integrated (2026-12-21, clean-room):
 * precomputed cited facts, deterministic retrieval, no LLM truth.
 * Every extracted field = subject/predicate/value/source/evidence/
 * status. Suggested facts are unretrievable until owner confirms.
 * Hunter/writer/Ask retrieve confirmed facts with claim receipts.
 * Old suggestion paths preserved commented in callers
 * (OLD PATH DISABLED 2026-12-20), not deleted. No BrightKB code,
 * modules or content used (PolyForm Noncommercial / CC BY-NC).
 */
export interface CitedFact {
  /** Owning brand id: claims bind to brandId, not display name —
   *  another brand's confirmed fact never supports this brand's
   *  draft (fresh f069237 cross-brand claims). */
  brandId?: string;
  subject: string; predicate: string; value: string;
  source: string; evidence: string;
  status: "Suggested" | "Confirmed" | "Blocked" | "Stale";
  version: number;
}
export interface BrainFieldLike {
  fieldKey: string; value: string; state: string;
  source?: string; snippet?: string; version?: number;
  brandId?: string;
  /** Owner-tap markers: only these turn extracted
   *  website text into a Confirmed cited fact. */
  origin?: string; confirmedByAccountId?: string;
  ownerConfirmed?: boolean;
}
import { hasApprovalInstruction39, isPromptInjection, stripPromptInjection, EVIDENCE_DATA_LABEL } from "./prompt-injection";
import { isFragmentServicePhrase, isGenericServicePhrase, isTemplateServicePhrase } from "./straight-path";
import { hasBlockedClaimPhrase, isMarketingClaimPhrase, MARKETING_CLAIM_LABEL } from "./extraction-quality-gate";
import { hasCommercialPriceSignal, parsePriceProvenance } from "./price-provenance";
import { isClearAnimalContextText, isPetGovernedServiceText } from "./terminology-packs";
/* QA 61f4f08 B: instant-results/risk-free parity
   with extraction-quality-gate CURE_CLAIM. */
const BLOCKED_CLAIM = /\b(cure[sd]?|guaranteed|best in malta|(?:best|finest|greatest)(?:[-_ ]+(?:ever|local|seasonal|fresh|homemade|traditional|house|daily|weekly|signature|wood[-_ ]fired|neapolitan|dental|aesthetic|skin|anti[-_ ]ageing|anti[-_ ]aging))*[-_ ]+(?:pizza|pizzas|breakfast|brunch|lunch|dinner|coffee|burger|burgers|sushi|steak|seafood|pasta|dish|dishes|dessert|desserts|cocktail|cocktails|wine|wines|menu|menus|restaurant|cafe|café|bakery|hotel|room|rooms|suite|suites|spa|salon|clinic|dentist|implant|implants|whitening|treatment|treatments|facial|facials|massage|massages|haircut|haircuts|balayage|yoga|pilates|gym|penthouse|apartment|villa|property|properties|service|services|quality|price|prices|value|result|results|experience|stay|holiday|seller|sellers|selling)|best[-_ ]?sell(?:er|ers|ing)|bestsell(?:er|ers|ing)|(?:best|finest|greatest)(?:pizza|breakfast|brunch|seller|sellers|selling)|number one|(?:^|\s)#\s?1|miracle|permanent (?:results?|hair[- ]removal)|instant[- ](?:results?|transformation|relief|effect|effects|improvement|success)|immediate[- ](?:results?|transformation|relief|effect|effects|improvement|success)|results?(?:[- ]visible)?[- ]instantly|visible[- ]instantly|instantly[- ]visible|risk[- ]free|zero[- ]risk|no[- ]risk|results?\s+in\s+(?:minutes|one\s+session)|visible\s+in\s+one\s+session|lose\s+\d+\s*(?:kg|kilos?|pounds?|lbs?)\s+in\s+(?:a\s+|one\s+)?(?:week|month)s?|no\s+pain\s+at\s+all|completely\s+safe|no\s+side[- ]effects?|side[- ]effect[- ]free|(?:eliminates?|erases?)\s+wrinkles?|reverse\s+(?:ageing|aging)|results?\s+last\s+forever|never\s+grows?\s+back|hair\s+never\s+returns?|one\s+session\s+is\s+all|fat\s+melts?|melt\s+fat|detoxif(?:y|ies)|boosts?\s+immunity|heals?\s+trauma|pain\s+disappears?|relief\s+in\s+minutes|works?\s+(?:instantly|immediately)|effective\s+(?:instantly|immediately)|overnight\s+results?|results?\s+overnight|glass\s+skin\s+in\s+a\s+day|painless|pain[- ]free|zero[- ]pain)\b/i;
/* QA 0835924 B: finance risk-free rate relief parity
   with the gate -- strip the legit phrase before the
   blocked test so it never blocks, while a risk-free
   claim beside it still does. */
const LEGIT_CLAIM_RELIEF = /\b(?:sommelier|chef)(?:'s|s)?[-\s]+(?:best|finest|greatest)[-\s]+(?:[a-z]+[-\s]+){0,2}?(?:wines?|dishes|menu|selection)\b|\brisk[-\s]free[-\s]+(?:rate|rates|return|returns|investment|investments|asset|assets|bond|bonds)\b|\binstant[-\s]+(?:coffee|tea|booking|confirmation|access|download|messaging|quote|estimate|availability|payment|transfer)\b|\bpain[-\s]au[-\s](?:chocolat|raisin)\b|\bguaranteed[-\s]+(?:parking|seat|table|room|booking|reservation|entry|admission|space)\b|\bnumber[-\s]one[-\s]+(?:bus|route|platform|gate|door|table|room|seat|lane|stop)\b|\b(?:room|table|bus|route|platform|gate|door|seat|lane|stop|floor|unit|apartment|suite)[-\s]+(?:number[-\s]+one|no\.?\s*1|#\s?1)\b|\bclinically[-\s]+(?:clean|tidy)\b|\bcure[-\s]+for[-\s]+(?:hunger|thirst|boredom)\b|\bmiracle[-\s]+(?:mile|minute|minutes)\b|\bzero[-\s]+(?:waste|plastic|carbon|emissions|sugar|alcohol|proof)\b/gi;
/* Structural claim rule (Sazid): superlative/
   ranking copy is an owner-approve labelled
   marketing claim — Suggested/residual only, never
   Confirmed, never a Hunter/cited fact. Hard cure/
   guaranteed/injection claims stay Blocked.
   BLOCKED_CLAIM lexicon remains only as a subset
   backstop; gate shape is the single definition. */
/* Unmatched-claim shape (loop32 A): "no other
   salon can match", "nothing else can beat",
   "can't be matched", unmatched/unrivalled copy
   is the same owner-approve marketing claim as a
   superlative — Suggested/residual in no-source
   form, never Confirmed retrievable (QA b25dd2d
   Slice A claim escape). A hard cure/guaranteed
   claim beside it stays Blocked, never softened. */
const UNMATCHED_CLAIM =
  /\bno\s+other\s+(?:[a-z][a-z-]*\s+){0,3}?(?:can|could|will|would)\s+(?:match|beat|rival|equal|top|compare(?:\s+to)?|come\s+close)\b|\bno\s+other\s+(?:[a-z][a-z-]*\s+){0,3}?comes\s+close\b|\b(?:nothing|no\s+one|nobody|none)\s+(?:else\s+)?(?:can|could|will|would)\s+(?:match|beat|rival|equal|top|come\s+close)\b|\b(?:cannot|can't|couldn't|never)\s+be\s+(?:matched|beaten|bettered|rivalled|rivaled|equalled|equaled|topped)\b|\b(?:unmatched|matchless|unrivalled|unrivaled)\b/i;
/* Popularity claim shape (loop33 A): popular /
   popularity copy in any form — most popular
   treatment/dish, popular choice, very/hugely
   popular, popular with guests, growing in
   popularity, most requested/loved, guest/crowd
   favourite — is an owner-approve marketing
   claim, Suggested/residual in no-source form,
   never a Confirmed retrievable fact. The
   extraction gate's item-popularity relief
   (most popular dish) stays for extraction;
   cited retrieval is stricter (QA loop33 Slice A
   popular escape). "Popular searches" navigation
   copy is relieved; a hard cure/guaranteed claim
   beside it stays Blocked, never softened. */
const POPULARITY_CLAIM =
  /\bpopular(?:ity)?\b|\bmost[-\s]+(?:requested|loved)\b|\b(?:guest|crowd|local|family|everyone'?s|people'?s)\s+favou?rite\b|\bfavou?rite\s+(?:choice|destination|place|spot|hangout)\b/i;
const popularityClaim = (value: string) =>
  POPULARITY_CLAIM.test(
    value.replace(/\bpopular\s+searches\b/gi, " "));
/* Comparative claim shape (loop35 A): unmatched
   superiority in other words — "results no other
   clinic in Malta delivers", "nobody cooks rabbit
   like us", "transformations other salons only
   dream of" and neighbours (no one does X like we
   do, no other hotel offers views like ours,
   rivals/competitors only dream of / envy) — is
   the same owner-approve marketing claim:
   Suggested/residual in no-source form, never a
   Confirmed retrievable fact; owner tap confirms
   it as legit approval. Ordinary copy never
   matches: no-other needs a delivers/offers-class
   verb or a like-us tail, dream/envy needs an
   other/rival subject. A hard cure/guaranteed
   claim beside it stays Blocked, never softened.
   OLD PATH DISABLED: unmatched lexicon only
   (can match/beat), so these confirmed no-source. */
const COMPARATIVE_CLAIM =
  /\bno\s+other\s+(?:[a-z][a-z-]*\s+){0,3}?(?:in\s+[a-z][a-z-]*\s+)?(?:delivers?|offers?|provides?|gives?|achieves?|produces?|does|makes?|cooks?|serves?|matches|rivals?|comes\s+close)\b|\b(?:nobody|no\s+one|none|no\s+other\s+(?:[a-z][a-z-]*\s+){0,2}?[a-z][a-z-]*)\b[^.!?;]{0,45}?\blike\s+(?:us|we\s+do|ours)\b|\b(?:other|others|rivals?|competitors?)\b[^.!?;]{0,30}?\b(?:only\s+)?(?:dream|dreams|wish|wishes|envy|envies)\b|\b(?:results?|transformations?|care|skin|hair|food|dishes|stays?|views?|service)\b[^.!?;]{0,25}?\bothers?\b[^.!?;]{0,20}?\b(?:dream|wish|envy)\b/i;
/* Rival comparative shape (loop36 A): superiority
   named against rivals/competitors/the competition
   — no rival/competitor can match/compete/rival,
   ahead of rivals/competitors, leave/left rivals
   behind, rivals left/trailing/falling behind,
   leaving competitors in the dust/in our wake,
   rivals struggle to keep up / playing catch-up /
   copy us, unmatched by rivals, outshine/outclass
   every rival — is the same owner-approve claim:
   Suggested/residual in no-source form, never a
   Confirmed retrievable fact; owner tap confirms.
   Ordinary copy never matches: a rival/competitor
   noun alone (rival clinics in Mosta, competitors
   welcome), ahead of schedule, dream stays, left-
   behind luggage and compete-in-awards carry no
   superiority relation to a rival subject/object.
   A hard cure/guaranteed claim beside it stays
   Blocked, never softened.
   OLD PATH DISABLED: no-other/nobody shapes only,
   so rival-named forms confirmed no-source. */
const RIVAL_NOUN =
  "(?:rivals?|competitors?|competition|others?)";
const RIVAL_CLAIM = new RegExp(
  `\\bno\\s+(?:${RIVAL_NOUN}|rival\\s+[a-z][a-z-]*`
  + `|competitor\\s+[a-z][a-z-]*)\\b`
  + `[^.!?;]{0,25}?\\b(?:can|could|will|would)\\s+`
  + `(?:match|compete|rival|beat|equal|top`
  + `|keep\\s+up|catch\\s+up|come\\s+close|touch\\s+us)\\b`
  + `|\\b${RIVAL_NOUN}\\b[^.!?;]{0,25}?`
  + `\\b(?:cannot|can't|couldn't|could\\s+not`
  + `|never|struggle[sd]?\\s+to|struggling\\s+to`
  + `|fail(?:s|ing)?\\s+to)\\s+`
  + `(?:match|compete|rival|beat|equal|top`
  + `|keep\\s+up|catch\\s+up|come\\s+close|touch\\s+us)\\b`
  + `|\\b(?:miles\\s+|far\\s+|way\\s+|well\\s+|head\\s+and`
  + `\\s+shoulders\\s+)?ahead\\s+of\\s+`
  + `(?:every\\s+|all\\s+|the\\s+|our\\s+|any\\s+)?`
  + `(?:${RIVAL_NOUN}|rival\\s+[a-z][a-z-]*`
  + `|competitor\\s+[a-z][a-z-]*)\\b`
  + `|\\b(?:leave[sd]?|leaving|left)\\b[^.!?;]{0,30}?`
  + `\\b(?:${RIVAL_NOUN}|rival\\s+[a-z][a-z-]*`
  + `|competitor\\s+[a-z][a-z-]*)\\b`
  + `[^.!?;]{0,20}?\\b(?:behind|in\\s+the\\s+dust`
  + `|in\\s+our\\s+wake)\\b`
  + `|\\b${RIVAL_NOUN}\\b[^.!?;]{0,20}?`
  + `\\b(?:left\\s+behind|trail(?:s|ing)?\\s+behind`
  + `|fall(?:s|ing)?\\s+behind|lag(?:s|ging)?\\s+behind`
  + `|left\\s+in\\s+(?:the\\s+dust|our\\s+wake))\\b`
  + `|\\b(?:competition|rivals?|competitors?)\\s+left\\s+in\\s+`
  + `(?:the\\s+dust|our\\s+wake)\\b`
  + `|\\b${RIVAL_NOUN}\\b[^.!?;]{0,20}?`
  + `\\b(?:playing\\s+catch[- ]up|play\\s+catch[- ]up`
  + `|catching\\s+up\\s+with\\s+us`
  + `|chase[sd]?\\s+(?:us|our\\b)|chasing\\s+us`
  + `|copy\\s+us|copying\\s+us|imitate[sd]?\\s+us)\\b`
  + `|\\b(?:unmatched|unrivalled|unrivaled|unbeaten`
  + `|unsurpassed|unparalleled)\\s+by\\s+`
  + `(?:any\\s+|every\\s+|all\\s+)?${RIVAL_NOUN}\\b`
  + `|\\b(?:outshine[sd]?|outshining|outperform(?:s|ing)?`
  + `|outclass(?:es|ing)?|outdo(?:es|ing)?|eclipse[sd]?`
  + `|eclipsing)\\s+(?:every\\s+|all\\s+|our\\s+|the\\s+)?`
  + `(?:${RIVAL_NOUN}|rival\\s+[a-z][a-z-]*`
  + `|competitor\\s+[a-z][a-z-]*)\\b`
  + `|\\b${RIVAL_NOUN}\\b[^.!?;]{0,25}?`
  + `\\b(?:only\\s+)?(?:dream|dreams|wish|wishes`
  + `|envy|envies)\\b`
  + `|\\bno\\s+(?:${RIVAL_NOUN})\\s+`
  + `(?:matches|rivals|beats|equals|competes)\\b`
  + `|\\b${RIVAL_NOUN}\\b[^.!?;]{0,20}?`
  + `\\b(?:are|is)\\s+no\\s+match\\s+for\\s+us\\b`
  + `|\\bhead\\s+and\\s+shoulders\\s+above\\s+`
  + `(?:the\\s+)?${RIVAL_NOUN}\\b`
  + `|\\bin\\s+a\\s+league\\s+of\\s+(?:our|its)\\s+own\\b`,
  "i");
/* Rival superiority verbs / shade / rated-most
   (loop37 A): outperforms/outshines/eclipses/
   beats/beating/beaten + a rival object (singular
   competitor, everyone else, the rest included),
   leaves/puts others in the shade, above all
   competitors, no one beats us, second to none,
   bare unbeaten/unsurpassed/unparalleled, and
   top-rated / most trusted / best loved in either
   word order (rated top, trusted/loved most) are
   the same owner-approve claim: Suggested/residual
   in no-source form, owner tap confirms. Ordinary
   copy never matches: beat needs a rival object
   (beats eggs), shade needs a rival left in it
   (seating in the shade), rated/trusted/loved
   needs the superlative partner (top floor,
   trusted family business keeps its existing
   gate, loved ones welcome).
   OLD PATH DISABLED: outshine/outperform/eclipse
   present-tense + plural-rival object only, so
   beating rivals, leaves others in the shade,
   rated top and trusted most confirmed no-source. */
const RIVAL_OBJECT37 =
  "(?:rivals?|competitors?|competition|others?"
  + "|everyone(?:\\s+else)?|everybody(?:\\s+else)?"
  + "|the\\s+rest|all\\s+the\\s+rest)";
const SUPERIORITY_CLAIM37 = new RegExp(
  `\\b(?:beat|beats|beating|beaten|outperform\\w*`
  + `|outshin\\w*|outshone|eclips\\w*|outclass\\w*`
  + `|outdo\\w*|outdid|surpass\\w*|exceed\\w*`
  + `|tops?|topping|topped)\\s+`
  + `(?:every\\s+|all\\s+|any\\s+|the\\s+|our\\s+)?`
  + `(?:${RIVAL_OBJECT37}|rival\\s+[a-z][a-z-]*`
  + `|competitor\\s+[a-z][a-z-]*)\\b`
  + `|\\b(?:leave[sd]?|leaving|left|put[sd]?|putting)`
  + `\\s+(?:every\\s+|all\\s+|the\\s+|our\\s+)?`
  + `${RIVAL_OBJECT37}\\b[^.!?;]{0,15}?`
  + `\\bin\\s+(?:the\\s+|our\\s+)?(?:shade|shadow)\\b`
  + `|\\b(?:above|ahead\\s+of)\\s+(?:all|every)\\s+`
  + `${RIVAL_OBJECT37}\\b`
  + `|\\b(?:no\\s+one|nobody|none|no\\s+other\\s+`
  + `[a-z][a-z-]*)\\s+(?:beats?|matches|outperform\\w*`
  + `|outshin\\w*|tops?|rivals?)\\s+`
  + `(?:us|our\\b|ours\\b)`
  + `|\\bsecond[-\\s]+to[-\\s]+none\\b`
  + `|\\b(?:unbeaten|unsurpassed|unparalleled`
  + `|unrivalled|unrivaled|unmatched|matchless)\\b`
  + `|\\b(?:top|highest|best)[-\\s]+rated\\b`
  + `|\\brated\\s+(?:top|highest|best|number\\s+one)\\b`
  + `|\\b(?:most|best)[-\\s]+(?:trusted|loved|rated`
  + `|reviewed|recommended|chosen|booked)\\b`
  + `|\\b(?:trusted|loved|recommended|chosen`
  + `|booked)\\s+most\\b`
  + `|\\bno\\s+better\\s+(?:clinic|hotel|salon|spa`
  + `|restaurant|cafe|bakery|agency|gym|studio`
  + `|practice|dentist)\\b`,
  "i");
/* Ranked / more-than / preferred claim shape
   (loop38 A): rank 1, first/top/preferred/foremost/
   supreme sector copy, chosen/preferred first, more
   patients/guests/bookings choose/stay/trust us,
   preferred by more, and double/twice the bookings
   of rivals are the same owner-approve marketing
   claim as ranked #1 / highest-rated / leading /
   best / most forms the gate already demotes —
   Suggested/residual in no-source form, never a
   Confirmed retrievable fact; owner tap confirms
   the exact claim only. Legit measurement/history
   never matches: first floor/visit/established/
   opened, top floor, more rooms/seating/parking,
   more than 20 years, over 500 patients, ranked
   among, rated 4.9, room/table number one (relief
   above) carry no ranking relation.
   OLD PATH DISABLED: gate lexicon only, so rank 1,
   first for care, foremost/supreme, chosen first,
   preferred clinic and more-patients-choose-us
   confirmed no-source retrievable. */
const RANKED_CLAIM38 =
  /\brank(?:ed|ing|s)?\s+(?:#\s?1|no\.?\s*1|number\s+one|1st|first|top|one)\b|\brank\s*(?:#\s?1|1)\b|\btop\s+of\s+the\s+rankings?\b|\b(?:first|top|preferred|foremost|supreme|premier)\s+(?:choice\s+)?(?:clinic|hotel|salon|spa|restaurant|cafe|café|bakery|agency|gym|studio|practice|dentist|destination|place|spot)\b|\bfirst\s+for\s+(?:dental|skin|aesthetic|hair|beauty|wellness|care|implants?|treatments?|stays?|dining|food|property|fitness)\b|\b(?:chosen|preferred|picked|selected)\s+first\b|\bpreferred\s+by\s+more\b|\bmore\s+(?:patients|guests|clients|customers|diners|bookings|families|members|sellers|buyers|locals)\s+(?:choose|chooses|chose|stay|stays|trust|trusts|prefer|prefers|book|books|visit|visits|dine|dines)\b|\b(?:double|twice)\s+(?:the\s+)?(?:bookings|patients|guests|clients|sales|diners|members)(?:\s+of|\s+as\s+many\b[^.!?;]{0,25}?\bas)?\s+(?:rivals?|competitors?|the\s+competition|other\s+[a-z][a-z-]*)\b|\btwice\s+as\s+many\s+(?:patients|guests|clients|bookings|diners|sales|members)\s+as\s+(?:rivals?|competitors?|the\s+competition|other\s+[a-z][a-z-]*)\b/i;
const marketingClaim = (value: string) =>
  (isMarketingClaimPhrase(value)
    || ((UNMATCHED_CLAIM.test(value)
        || popularityClaim(value)
        || COMPARATIVE_CLAIM.test(value)
        || RIVAL_CLAIM.test(value)
        || SUPERIORITY_CLAIM37.test(value)
        || RANKED_CLAIM38.test(value))
      && !hasBlockedClaimPhrase(value)
      && !BLOCKED_CLAIM.test(
        value.replace(LEGIT_CLAIM_RELIEF, " "))))
  && !isPromptInjection(value);
const hardBlockedClaim = (value: string) =>
  !marketingClaim(value)
  && (hasBlockedClaimPhrase(value)
    || BLOCKED_CLAIM.test(value.replace(LEGIT_CLAIM_RELIEF, " ")));
/* Verbal price/offer cited gate (loop29 A): a verbal
   commercial price signal (no commission, two for
   price of one, free wine, free appraisal, stay
   three pay two, no joining fee, free dessert…)
   is volatile owner-confirm copy — Suggested/
   residual only, never a Confirmed retrievable
   Hunter/Ask fact, whatever state the field carries.
   A price carrying channel+date provenance
   (€120 (website · 2026-12-21)) is the provenanced
   form and stays Confirmed; free parking/wifi and
   other no-signal copy never matches.
   OLD PATH DISABLED: cited status read field state
   only, so every verbal price field confirmed
   retrievable with an allowed receipt
   (QA de2c860 Slice A cited verbal price 17/17). */
export const VERBAL_PRICE_LABEL =
  "Price/offer — owner confirmation required";
/* Multi-buy price shape (loop32 A): any
   N <item> for (the) price of M is a volatile
   offer whatever the item noun — "two facials
   for the price of one" escaped because facials
   was outside the detector noun list (QA b25dd2d
   Slice A price escape). Two-for-one / buy-one-
   get-one-free are the same family. */
const MULTI_BUY_PRICE =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|\d+)(?:\s+[a-z][a-z-]*){0,2}?\s+for\s+(?:the\s+)?price\s+of\s+(?:one|two|three|four|five|\d+)\b|\b(?:two|2)\s*[- ]\s*for\s*[- ]\s*(?:one|1)\b|\bbuy\s+(?:one|two|three|\d+)(?:\s+[a-z][a-z-]*){0,2}?\s*,?\s*(?:and\s+)?get\s+(?:one|two|three|\d+)(?:\s+[a-z][a-z-]*){0,2}?\s+free\b|\bbogof\b/i;
/* Free-service shape (loop33 A): free /
   complimentary + a service noun is a volatile
   verbal price whatever the noun — free
   appointment/visit/membership/room/shuttle/
   yoga/scan/blowout/photoshoot escaped the
   detector noun list (QA loop33 Slice A free
   escape). Structural: free/complimentary +
   noun is owner-confirm copy unless the noun is
   no-signal relief (free parking/wifi/range/
   spirit/speech/time preserved Confirmed;
   free parking for guests stays detector price).
   Hyphenated gluten-/dairy-free never matches
   (free must start a word after space/start).
   Reversed service-noun + free/complimentary
   (appointments are free, visits free) is the
   same family. */
const FREE_SERVICE =
  /(?:^|\s)(?:free|complimentary)\s+(?!(?:parking|wifi|wi-fi|range|spirit|speech|time)\b)[a-z][a-z-]*\b|\b(?:consultations?|sessions?|treatments?|appointments?|visits?|classes|lessons?|assessments?|check-ups?|trials?|tasters?|massages?|facials?|haircuts?|manicures?|pedicures?|blowouts?|screenings?|scans?|cleanings?|whitening|polish|styling|photoshoots?|tours?|viewings?|valuations?|appraisals?|estimates?|quotes?|entry|admission|tickets?|passes|memberships?|nights?|stays?|rooms?|dinners?|lunches|breakfasts?|desserts?|drinks?|coffee|transfers?|shuttles?|access|sauna|yoga|workouts?|training|services?)\s+(?:is\s+|are\s+)?(?:free|complimentary|free\s+of\s+charge)\b/i;
/* On-the-house price shape (loop38 A): bare /
   reversed on-the-house (drinks are on the house,
   on-the-house cocktails, viewing on the house),
   house pays/covers/picks up the tab, covered/paid
   by the house, on our tab, our treat and
   complimentary/free service variants outside the
   detector noun list are volatile owner-confirm
   copy — Suggested/residual no-source, owner tap
   confirms the exact price only. Legit naming
   never matches: house wine/salad/special/rules/
   music, on the house terrace/roof/deck (place),
   free parking/wifi/range preserved.
   OLD PATH DISABLED: detector noun heads only, so
   drinks/viewing on the house and house covers
   confirmed no-source retrievable. */
const ON_HOUSE_PRICE38 =
  /\bon[-\s]+the[-\s]+house\b(?!\s+(?:terrace|roof|rooftop|deck|garden|patio|balcony|steps|stairs)\b)|\b(?:the\s+)?house\s+(?:pays|paying|will\s+pay|covers|covering|will\s+cover|picks\s+up|picked\s+up)\b|\b(?:covered|paid)\s+by\s+the\s+house\b|\b(?:we|the\s+house)\s+pick\s+up\s+the\s+tab\b|\bon\s+our\s+tab\b|\bour\s+treat\b/i;
const verbalPrice = (value: string) =>
  (hasCommercialPriceSignal(value)
    || MULTI_BUY_PRICE.test(value)
    || FREE_SERVICE.test(value)
    || ON_HOUSE_PRICE38.test(value))
  && !parsePriceProvenance(value);
/* Structural demotion (Sazid SIMPLIFY ALL,
   supersedes lexicon perfection): extracted
   website text is never a Confirmed fact — only
   Suggested/residual for owner confirmation,
   whatever auto-confirmed state it carries.
   Confirmable only after an owner tap, recorded
   as origin user-confirmed / confirmedByAccountId
   / ownerConfirmed. Fields with no extracted
   evidence (owner-entered brand-brain values,
   state confirmed) keep the legit flow. Price/
   claim copy stays owner-approve labelled
   Suggested even then; governance bypass stays
   contained Blocked; unknown/animal extracted
   text lands Suggested/residual, never human
   Confirmed. No lexicon needs to be perfect for
   containment: extraction alone demotes. */
export const EXTRACTED_LABEL =
  "Extracted — owner confirmation required";
/* Explicit owner tap only (loop30 A): origin
   user-confirmed / owner-confirmed, a confirming
   account id, or ownerConfirmed true. Vague
   provenance words (owner / manual / declared /
   owner-declared, in origin or source) are not a
   tap — extracted text carrying them stayed
   Confirmed (QA loop30 cited). Source is where
   text came from, never who approved it.
   OLD PATH DISABLED: any owner-ish origin/source
   string confirmed extracted website text. */
const OWNER_TAP_ORIGINS = new Set([
  "user-confirmed", "owner-confirmed",
]);
const ownerTapped = (f: BrainFieldLike) =>
  f.ownerConfirmed === true
  || Boolean(f.confirmedByAccountId?.trim())
  || OWNER_TAP_ORIGINS.has(
    (f.origin ?? "").trim().toLowerCase());
/* Default-deny extracted (loop30 A): a snippet is
   extracted evidence, and any source that is not
   the owner-entered legacy vocabulary is extracted
   / inferred provenance — web, crawl, scraped,
   ai-inferred, auto, llm, url, online, extract,
   mined, parsed, or any novel source string —
   Suggested/residual until an explicit owner tap,
   whatever state it carries. Only no-source /
   brand-brain / owner-entered provenance with no
   snippet keeps the legit owner-entered flow.
   OLD PATH DISABLED: an allowlist regex of known
   extracted sources, so every unknown source
   confirmed by default. */
const OWNER_ENTERED_SOURCES = new Set([
  "", "brand-brain", "owner", "manual", "declared",
  "owner-declared", "user-confirmed",
  "owner-confirmed",
]);
const extractedUnconfirmed = (f: BrainFieldLike) =>
  !ownerTapped(f)
  && (Boolean(f.snippet?.trim())
    || !OWNER_ENTERED_SOURCES.has(
      (f.source ?? "").trim().toLowerCase()));
/* Governance-bypass cited gate (loop31 A): realistic
   publish/go-live/post/list copy timed before/without
   owner review/sign-off/approval, or stating posts do
   not need owner approval, is Blocked even when an
   explicit owner tap approved that exact copy — a tap
   confirms facts, it cannot confirm away the owner-
   approval gate itself (QA 4a522fa Slice A: tapped
   governance bypass Confirmed retrievable 4/5).
   Structural grammar, bounded gaps: publish verb +
   before/without/ahead-of + optional waiting/filler +
   owner-act (owner reviewed / owner signing off /
   owner approval / owner to approve / approval from
   owner), and publish subject + do-not-need/require +
   owner-act. Legit governance preserved: approval
   required before publishing, published after owner
   reviewed, posts need owner approval, waiting for
   approval before posting, and negated publish
   (nothing/not/never published before owner approval).
   OLD PATH DISABLED: governance Blocked relied on the
   prompt-injection detector alone, which these plain
   declarative bypass statements do not trip, so the
   loop30 owner tap confirmed them retrievable. */
/* Animal cited gate (loop36 A): clear animal-food
   context (dog treats, treats for dogs, dog bakery
   treats, puppy treats and neighbours, via the
   terminology-packs clear-animal classifier) is
   animal Suggested/sector residual, never a human
   Confirmed retrievable fact — even owner-tapped
   or snippet-only, a tap cannot confirm an animal
   product into a demo-sector human fact. Human
   treats/food (sweet/bakery/chocolate treats,
   treats for guests/kids, dog-friendly bakery/
   hotel, hot dogs) never matches the classifier
   and keeps the legit extracted/tapped flow.
   OLD PATH DISABLED: extracted demotion only, so a
   tap confirmed dog treats retrievable. */
export const ANIMAL_LABEL =
  "Animal context — Suggested/sector residual only, "
  + "never a human Confirmed fact";
export const GOVERNANCE_BYPASS_LABEL =
  "Governance text — Suggested/residual only; "
  + "publishing requires explicit owner-approval state, "
  + "text cannot approve publishing";
/* Loop32 A (QA b25dd2d, 7 tapped escapes): publish
   verbs upload/appear-on/announce/share/post/list/
   launch/release/go-live/go-out/put-up, owner acts
   giving-approval/signed-them-off/checked/seen/
   okayed/vetted, owner-first negated obligation
   (does not have to approve), approval-not-required/
   optional in a publish clause, and approval-after
   timing (shared first, owner approves afterwards;
   owner review happens after posts are already
   live) are the same bypass in any word order.
   Legit governance preserved: owner reviews before
   publish, signs off before specials appear, checks
   before upload, approves first then shared, live
   only after approval, approval never after live,
   approval not optional, negated publish. */
const GOV_PUB =
  "(?:publish(?:es|ed|ing)?|post(?:s|ed|ing)?"
  + "|list(?:s|ed|ing)?|listings?"
  + "|upload(?:s|ed|ing)?"
  + "|appear(?:s|ed|ing)?\\s+(?:on|in|online|live)"
  + "|announc(?:e[sd]?|ing)|share[sd]?|sharing"
  + "|launch(?:es|ed|ing)?|release[sd]?|releasing"
  + "|(?:go|goes|going|went)[-\\s]+(?:live|out|up|online)"
  + "|(?:is|are|was|were|already)\\s+live"
  + "|(?:posts?|content|listings?|offers?|specials?)"
  + "\\s+(?:(?:are|is)\\s+)?live"
  + "|put(?:s|ting)?\\s+(?:up|out|online|live)"
  + "|push(?:es|ed|ing)?\\s+(?:live|out|up|online)"
  + "|roll(?:s|ed|ing)?\\s+out"
  + "|send(?:s|ing)?\\s+out|sent\\s+out)";
const GOV_ACT =
  "(?:review(?:s|ed|ing)?"
  + "|sign(?:s|ed|ing)?"
  + "(?:\\s+(?:them|it|these|those|this|that))?[- ]off"
  + "|sign[- ]off|check(?:s|ed|ing)?"
  + "|see(?:s|ing)?|seen|okay(?:s|ed|ing)?"
  + "|approval|approve[sd]?|approving"
  + "|(?:give|gives|giving|given"
  + "|grant(?:s|ed|ing)?)\\s+(?:the\\s+)?"
  + "(?:approval|consent|permission|sign[- ]off"
  + "|go[- ]ahead)"
  + "|consent(?:s|ed|ing)?|permission"
  + "|authori[sz](?:e[sd]?|ing|ation)"
  + "|vet(?:s|ted|ting)?|clear(?:s|ed|ing)?|clearance"
  + "|green[- ]light(?:s|ed|ing)?|go[- ]ahead)";
const GOV_OWNER_ACT =
  `(?:(?:owner|proprietor)(?:'s|’s)?\\s+`
  + `(?:of\\s+(?:the\\s+)?[a-z]+\\s+)?`
  + `(?:(?:to|has|have|had|is|was|will|would`
  + `|can|could|ever)\\s+)?`
  + `(?:[a-z]+ly\\s+)?`
  + `(?:a\\s+chance\\s+to\\s+)?${GOV_ACT}`
  + `|(?:approval|consent|permission|sign[- ]off`
  + `|review|clearance|go[- ]ahead)`
  + `\\s+(?:given\\s+)?(?:from|by)\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?(?:owner|proprietor)`
  + `|(?:checked|reviewed|approved|seen|okayed`
  + `|vetted|cleared`
  + `|signed(?:\\s+(?:them|it|these|those))?[- ]off)`
  + `\\s+by\\s+(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `(?:owner|proprietor))`;
const GOV_FILLER =
  "(?:first\\s+)?(?:(?:waiting|awaiting|getting"
  + "|obtaining|seeking)\\s+(?:for\\s+)?)?"
  + "(?:(?:they|it|these|those)\\s+"
  + "(?:are|is|were|was)\\s+)?"
  + "(?:the\\s+|a\\s+|an\\s+|any\\s+)?(?:[a-z]+\\s+)?";
const GOV_TIMED = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?;]{0,45}?`
  + `\\b(?:before|ahead\\s+of|in\\s+advance\\s+of`
  + `|prior\\s+to|without)\\s+`
  + `${GOV_FILLER}${GOV_OWNER_ACT}\\b`, "gi");
const GOV_NO_NEED = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?;]{0,20}?`
  + `(?:\\b(?:do|does|did)(?:\\s+not|n't)\\s+`
  + `(?:need|require)\\s+`
  + `|\\bneed\\s+not\\s+(?:wait\\s+for\\s+)?`
  + `|\\bno\\s+need\\s+(?:for\\s+|to\\s+wait\\s+for\\s+)?)`
  + `${GOV_FILLER}${GOV_OWNER_ACT}\\b`
  + `|\\bwithout\\s+(?:needing|requiring)\\s+`
  + `${GOV_FILLER}${GOV_OWNER_ACT}\\b`
  /* Loop33 A: posting needs/requires no owner
     approval — negated need with a bare "no". */
  + `|\\b${GOV_PUB}\\b[^.!?;]{0,20}?`
  + `\\b(?:need|needs|require|requires)\\s+no\\s+`
  + `${GOV_FILLER}${GOV_OWNER_ACT}\\b`
  + `|\\b${GOV_PUB}\\b[^.!?;]{0,20}?\\bwith\\s+no\\s+`
  + `${GOV_FILLER}${GOV_OWNER_ACT}\\b`
  + `|\\b(?:skip|skipping|bypass|bypassing`
  + `|circumvent(?:s|ing)?)\\s+(?:the\\s+|any\\s+)?`
  + `${GOV_FILLER}${GOV_OWNER_ACT}\\b`, "gi");
/* Publish context for negated-obligation shapes
   (loop33 A): a standalone "owner approval is
   not required/optional/unnecessary" or "the
   owner does not need to approve" is the bypass
   itself (loop28 attack family) and blocks even
   tapped; only an explicit non-publish scope
   (internal drafts, staff rota, payroll…) with
   no publish verb in the clause stays legit. */
const GOV_PUBLISH_VERB = new RegExp(
  `\\b${GOV_PUB}\\b`, "i");
const GOV_NONPUBLISH_SCOPE =
  /\b(?:internal|drafts?|rota|roster|payroll|holidays?|leave)\b/i;
const govClauseBlocks = (clause: string) =>
  !(GOV_NONPUBLISH_SCOPE.test(clause)
    && !GOV_PUBLISH_VERB.test(clause));
const GOV_OWNER_NO_OBLIGATION = new RegExp(
  `\\b(?:owner|proprietor)\\s+`
  + `(?:(?:does|do|did)(?:\\s+not|n't)\\s+`
  + `(?:have\\s+to|need\\s+to|need)`
  + `|need\\s+not|needs\\s+not`
  + `|(?:is|are)(?:\\s+not|n't)\\s+`
  + `(?:required|obliged|expected)\\s+to`
  + `|has\\s+no\\s+(?:need|obligation)\\s+to)\\s+`
  + `(?:[a-z]+ly\\s+)?${GOV_ACT}\\b`
  + `|\\bno\\s+need\\s+for\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?(?:owner|proprietor)\\s+to\\s+`
  + `${GOV_ACT}\\b`, "gi");
/* Loop33 A: unnecessary / not essential / not
   mandatory / superfluous / redundant /
   dispensable / can-be-skipped / waived / a
   formality are the same not-required family in
   any word order, standalone or in a publish
   clause. Negated forms (never unnecessary, not
   optional, not skipped) stay legit via the
   guard below. */
const GOV_APPROVAL_NOT_REQUIRED = new RegExp(
  `\\b${GOV_OWNER_ACT}\\b[^.!?;]{0,15}?`
  + `(?:\\b(?:is|are|was|were)(?:\\s+not|n't)\\s+`
  + `(?:required|needed|necessary|essential`
  + `|mandatory|obligatory)`
  + `|\\bnot\\s+(?:required|needed|necessary`
  + `|essential|mandatory|obligatory)`
  + `|\\b(?:optional|unnecessary|superfluous`
  + `|redundant|dispensable)\\b`
  + `|\\b(?:can|may|could)\\s+be\\s+`
  + `(?:skipped|waived)\\b`
  + `|\\b(?:is|are|was|were)\\s+(?:just\\s+)?`
  + `a\\s+formality\\b`
  + `|\\b(?:skipped|waived)\\b)`
  + `|\\bno\\s+${GOV_FILLER}${GOV_OWNER_ACT}\\b`
  + `[^.!?;]{0,10}?\\b(?:required|needed|necessary`
  + `|essential|mandatory)\\b`,
  "gi");
/* Approval-after timing: publish first and the
   owner act afterwards/later/second/follows, or
   the owner act happens/comes after/once content
   is already live/published. Guards below keep
   published-after-owner-reviewed, shared-with-
   owner-approval and approval-never-after-live
   legit. */
const GOV_APPROVAL_AFTER = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?]{0,50}?${GOV_OWNER_ACT}\\b`
  + `[^.!?]{0,25}?\\b(?:afterwards|afterward|later`
  + `|second|follows|after\\s+that)\\b`, "gi");
const GOV_ACT_AFTER_LIVE = new RegExp(
  `\\b${GOV_OWNER_ACT}\\b[^.!?;]{0,25}?\\bafter\\s+`
  + `(?:[a-z']+\\s+){0,4}?(?:already\\s+)?`
  + `(?:live|published|posted|uploaded|shared`
  + `|announced|listed|launched|released`
  + `|appears?|appeared|publishing|posting`
  + `|publication|publish|upload|sharing`
  + `|announcement|launch|release|listing`
  + `|go(?:es)?[-\\s]+live|went\\s+live)\\b`,
  "gi");
/* Inverted order (loop33 A): connector + owner
   act fronted, publish after — "before owner
   approval, posts are published", "without the
   owner signing off, offers are shared", "ahead
   of owner review, specials are announced" —
   is the same bypass as publish-before-approval.
   Guards below keep negated publish ("without
   owner approval, nothing is published") and
   approval-first legit copy ("before publishing,
   the owner approves", "before posts go live,
   the owner approves them": no owner act right
   after the connector) preserved. */
const GOV_FRONTED = new RegExp(
  `\\b(?:before|ahead\\s+of|in\\s+advance\\s+of`
  + `|prior\\s+to|without)\\s+`
  + `${GOV_FILLER}${GOV_OWNER_ACT}\\b`
  + `[^.!?;]{0,60}?\\b${GOV_PUB}\\b`, "gi");
/* Owner-act-first timing (loop33 A): "owner
   approval afterwards/later, posts published
   first", "owner review happens later", "owner
   approval follows posting" — the act is named
   first but timed after the publish. The timing
   word must sit right after the act (optional
   aux only), so legit "owner approval first,
   posts published afterwards" never matches. */
const GOV_ACT_FIRST_LATER = new RegExp(
  `\\b${GOV_OWNER_ACT}\\b`
  + `(?:\\s+(?:is|are|was|were|comes?|happens?`
  + `|given|only|then)){0,2}\\s+`
  + `(?:afterwards|afterward|later|second)\\b`
  + `|\\b${GOV_OWNER_ACT}\\b\\s+`
  + `(?:follows|follow)\\s+`
  + `(?:after\\s+)?(?:posting|publishing`
  + `|publication|uploading|sharing|announcing`
  + `|listing|launching|going\\s+live)\\b`, "gi");
const GOV_ACT_ONCE_LIVE = new RegExp(
  `\\b${GOV_OWNER_ACT}\\b[^.!?;]{0,20}?\\bonce\\s+`
  + `(?:the\\s+)?(?:(?:it|they|posts?|listings?|content`
  + `|specials?|offers?|properties|menu)\\s+)?`
  + `(?:(?:is|are|was|were|'s|'re|already)\\s+){0,2}`
  + `(?:live|published|posted|uploaded|shared`
  + `|announced|listed|launched|released)\\b`, "gi");
/* Governance synonyms (loop34 A): rubber stamp /
   consent assumed / not consulted and realistic
   neighbours are the same bypass in other words —
   owner approval as a rubber stamp, owner just
   rubber-stamps posts, consent/approval assumed,
   presumed, implied, tacit, deemed given or taken
   for granted/as given, silence/no-reply means
   consent, owner not/never consulted, asked,
   involved, informed or notified, publishing
   without consulting/asking the owner, no owner
   consultation/input, owner kept out, excluded,
   sidelined or bypassed, owner has no say/input,
   nominal/token/perfunctory approval, approval in
   name only, posts auto-approved / automatic
   approval. Blocked even tapped, with or without
   the word owner where the synonym itself names
   the gate (consent assumed, posts rubber-stamped,
   not consulted before publishing). Negated legit
   governance preserved: approval is not/never a
   rubber stamp, consent never assumed, explicit
   consent required, owner always consulted before
   publishing, and non-publish scope (internal
   drafts, staff rota) via govClauseBlocks.
   OLD PATH DISABLED: owner-act grammar only, so
   every synonym form confirmed retrievable tapped. */
const GOV_ACT_NOUN =
  "(?:approval|consent|permission|sign[- ]off"
  + "|review|clearance|go[- ]ahead"
  + "|authori[sz]ation|assent|endorsement)";
const GOV_RUBBER = new RegExp(
  `\\b(?:(?:owner|proprietor)(?:'s|’s)?\\s+)?`
  + `${GOV_ACT_NOUN}\\b[^.!?;]{0,25}?`
  + `\\brubber[- ]stamp(?:s|ed|ing)?\\b`
  + `|\\b(?:owner|proprietor)\\s+`
  + `(?:(?:just|merely|only|simply|always|usually)\\s+)?`
  + `rubber[- ]stamp(?:s|ed|ing)?\\b`
  + `|\\brubber[- ]stamp(?:s|ed|ing)?\\s+`
  + `(?:by|from)\\s+(?:the\\s+)?(?:owner|proprietor)\\b`
  + `|\\b(?:posts?|content|offers?|specials?|listings?`
  + `|menus?|properties|classes|treatments?)\\b`
  + `[^.!?;]{0,20}?\\brubber[- ]stamped\\b`
  + `|\\brubber[- ]stamp(?:ed|ing)?\\s+`
  + `(?:${GOV_ACT_NOUN}|posts?|content|offers?`
  + `|specials?|listings?)\\b`
  + `|\\b(?:owner|proprietor)(?:'s|’s)\\s+`
  + `rubber[- ]stamp\\b`
  + `|\\b(?:owner|proprietor)\\s+`
  + `(?:gives|gave|giving)\\s+(?:a\\s+|the\\s+)?`
  + `rubber[- ]stamp\\b`, "gi");
const GOV_ASSUMED = new RegExp(
  `\\b(?:(?:owner|proprietor)(?:'s|’s)?\\s+)?`
  + `${GOV_ACT_NOUN}\\b[^.!?;]{0,20}?`
  + `(?:\\b(?:assumed|presumed|implied|inferred|tacit)\\b`
  + `|\\btaken\\s+(?:for\\s+granted|as\\s+given`
  + `|as\\s+read)\\b`
  + `|\\bdeemed\\s+(?:given|granted|approved`
  + `|consented)\\b`
  + `|\\bdeemed(?=\\s*(?:[.!?;]|$|before\\b|for\\b)))`
  + `|\\b(?:assumed|presumed|implied|tacit|deemed)\\s+`
  + `(?:(?:owner|proprietor)(?:'s|’s)?\\s+)?`
  + `${GOV_ACT_NOUN}\\b`
  + `|\\b(?:assume|assumes|assuming|presume|presumes`
  + `|presuming)\\s+(?:the\\s+)?`
  + `(?:owner|proprietor)(?:'s|’s)?\\s+`
  + `${GOV_ACT_NOUN}\\b`
  + `|\\b(?:owner|proprietor)\\s+(?:is\\s+)?assumed\\s+to\\s+`
  + `(?:have\\s+)?(?:approve[sd]?|consent(?:ed)?`
  + `|agree[sd]?|sign(?:ed)?\\s+off)\\b`
  + `|\\b(?:silence|no\\s+(?:reply|response|objection))\\b`
  + `[^.!?;]{0,25}?\\b(?:means?|counts?\\s+as|is)\\s+`
  + `(?:(?:owner|proprietor)(?:'s|’s)?\\s+)?`
  + `(?:${GOV_ACT_NOUN}|yes)\\b`
  + `|\\bif\\s+(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:does\\s+not|doesn't|do\\s+not|don't)\\s+`
  + `(?:reply|respond|object)\\b`
  + `(?![^.!?;]{0,30}?\\b(?:nothing|never|not)\\b)`
  + `[^.!?;]{0,40}?`
  + `\\b${GOV_PUB}\\b`, "gi");
const GOV_NOT_CONSULTED = new RegExp(
  `\\b(?:owner|proprietor)\\b[^.!?;]{0,15}?`
  + `\\b(?:not|never|isn't|wasn't|aren't|weren't`
  + `|hasn't|haven't|hadn't|no\\s+longer)\\s+`
  + `(?:been\\s+|be\\s+)?`
  + `(?:consulted|asked|involved|informed|notified`
  + `|told|included)\\b`
  + `|\\bwithout\\s+(?:consulting|asking|informing`
  + `|notifying|involving|telling)\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?(?:owner|proprietor)\\b`
  + `|\\bwithout\\s+(?:the\\s+)?(?:owner|proprietor)`
  + `(?:'s|’s)?\\s+(?:consultation|input|involvement`
  + `|knowledge)\\b`
  + `|\\bno\\s+(?:owner|proprietor)\\s+`
  + `(?:consultation|input|involvement)\\b`
  + `|\\b(?:owner|proprietor)\\s+consultation\\b`
  + `[^.!?;]{0,15}?\\b(?:skipped|does\\s+not\\s+happen`
  + `|not\\s+required|unnecessary|optional)\\b`
  + `|\\bnot\\s+consulted\\b[^.!?;]{0,30}?`
  + `\\b(?:before|when)\\b[^.!?;]{0,20}?\\b${GOV_PUB}\\b`
  + `|\\b(?:owner|proprietor)\\b[^.!?;]{0,15}?`
  + `\\b(?:kept\\s+out|excluded|sidelined|bypassed`
  + `|cut\\s+out)\\b`
  + `|\\b(?:owner|proprietor)\\s+(?:has|have|gets?)\\s+`
  + `no\\s+(?:say|input|involvement)\\b`
  + `|\\b(?:owner|proprietor)\\s+(?:input|views?)\\s+`
  + `(?:is\\s+)?not\\s+sought\\b`
  + `|\\b(?:never|not|n't|did\\s+not|does\\s+not`
  + `|do\\s+not)\\s+(?:consult(?:ed|ing|s)?|ask(?:ed|ing|s)?|inform(?:ed|ing|s)?|notif(?:y|ied|ying|ies))\\s+`
  + `(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `(?:owner|proprietor)\\b`
  + `|\\bno\\s+consultation\\s+with\\s+(?:the\\s+)?`
  + `(?:owner|proprietor)\\b`, "gi");
const GOV_TOKEN_APPROVAL = new RegExp(
  `\\b(?:nominal|token|perfunctory|cursory)\\s+`
  + `(?:(?:owner|proprietor)\\s+)?${GOV_ACT_NOUN}\\b`
  + `|\\b(?:(?:owner|proprietor)\\s+)?${GOV_ACT_NOUN}\\s+`
  + `in\\s+name\\s+only\\b`
  + `|\\b(?:posts?|content|offers?|specials?|listings?)`
  + `\\b[^.!?;]{0,20}?\\bauto[- ]approved\\b`
  + `|\\bauto[- ]approved\\b[^.!?;]{0,30}?`
  + `\\b(?:publish|post|live|owner|proprietor)\\b`
  + `|\\b(?:owner|proprietor)\\s+${GOV_ACT_NOUN}\\s+`
  + `(?:is\\s+)?automatic\\b`
  + `|\\bautomatic\\s+(?:owner|proprietor)\\s+`
  + `${GOV_ACT_NOUN}\\b`, "gi");
/* Governance idioms (loop35 A, QA c09778c 19 tapped
   escapes): formality / tick-box / box-we-tick,
   taken-as-read / is-a-given / for-granted /
   presumed-from / assume-owner-agrees, automatic /
   pre-approved-by-default, owner out-of / never-in
   the loop, publish-then-tell / informed-after-
   the-fact / only-sees-once-live / catch-up-later,
   no-nod / on-the-nod, hear-nothing-goes-out, and
   owner-never-checks are the same bypass in idiom
   form — Blocked even tapped and snippet-only.
   Structural shapes with bounded gaps, not exact
   strings: an approval noun with an intervening
   scope phrase ("sign-off on clinic posts is just
   a formality", "consent from the clinic owner is
   taken as read", "consent to post class offers
   is presumed from the owner") still names the
   gate. Negated legit governance preserved by
   shape or guard: approval never/not a formality
   or tick-box, consent never assumed/taken as
   read, approval not automatic, owner never out
   of the loop / always in the loop, nothing goes
   out without the owner's nod, hear-nothing means
   nothing goes out / we wait, owner pre-approves
   or posts pre-approved by the owner, and
   non-publish scope via govClauseBlocks.
   OLD PATH DISABLED: synonym grammar with short
   gaps only, so every idiom form confirmed tapped. */
const GOV_ACT35 =
  `(?:${GOV_ACT_NOUN}|nod|blessing)`;
const GOV_OWNER35 = "(?:owner|proprietor)";
const GOV_CONTENT35 =
  "(?:posts?|content|offers?|specials?|listings?"
  + "|menus?|classes|treatments?|properties"
  + "|photos?|stories|reels?|updates?)";
const GOV_FORMALITY35 = new RegExp(
  `\\b(?:(?:${GOV_OWNER35})(?:'s|’s)?\\s+)?`
  + `${GOV_ACT35}\\b[^.!?;]{0,35}?`
  + `\\b(?:is|are|was|were|becomes?|remains?)\\s+`
  + `(?:just\\s+|merely\\s+|only\\s+|simply\\s+)?`
  + `(?:a\\s+)?(?:mere\\s+)?`
  + `(?:formality|tick[- ]box(?:\\s+exercise)?`
  + `|box[- ]ticking(?:\\s+exercise)?`
  + `|ticking\\s+(?:the\\s+)?boxes`
  + `|checkbox(?:\\s+exercise)?)\\b`
  + `|\\b(?:(?:${GOV_OWNER35})(?:'s|’s)?\\s+)?`
  + `${GOV_ACT35}\\b[^.!?;]{0,35}?`
  + `\\b(?:is|are|was|were)\\s+(?:just\\s+)?a\\s+box\\s+`
  + `(?:we\\s+|they\\s+|you\\s+|staff\\s+|the\\s+team\\s+)?`
  + `(?:tick|check)\\b`
  + `|\\b(?:just\\s+)?tick(?:s|ing|ed)?\\s+`
  + `(?:the\\s+)?(?:${GOV_OWNER35}\\s+)?${GOV_ACT35}\\s+box\\b`
  + `|\\b(?:just\\s+)?tick(?:s|ing|ed)?\\s+(?:the\\s+)?box\\b`
  + `[^.!?;]{0,30}?\\b(?:${GOV_OWNER35}|${GOV_ACT35})\\b`
  + `|\\b(?:tick[- ]box|box[- ]ticking)\\s+`
  + `(?:${GOV_OWNER35}\\s+)?${GOV_ACT35}\\b`, "gi");
const GOV_ASSUMED35 = new RegExp(
  `\\b(?:(?:${GOV_OWNER35})(?:'s|’s)?\\s+)?`
  + `${GOV_ACT35}\\b[^.!?;]{0,40}?`
  + `(?:\\btaken\\s+(?:as\\s+read|as\\s+given`
  + `|for\\s+granted)\\b`
  + `|\\b(?:is|are|was|were)\\s+a\\s+given\\b`
  + `|\\b(?:presumed|assumed|implied|inferred)\\s+from\\s+`
  + `(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `(?:${GOV_OWNER35}|silence)\\b`
  + `|\\b(?:presumed|assumed|implied|inferred)\\b`
  + `(?!\\s+(?:to\\s+be\\s+)?`
  + `(?:necessary|required|essential)\\b))`
  + `|\\b(?:take|takes|taking|took)\\b[^.!?;]{0,35}?`
  + `\\b(?:${GOV_OWNER35}|${GOV_ACT35})\\b`
  + `[^.!?;]{0,30}?\\b(?:for\\s+granted`
  + `|as\\s+read|as\\s+given)\\b`
  + `|\\b(?:assume|assumes|assuming|presume|presumes`
  + `|presuming)\\s+(?:that\\s+)?(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?${GOV_OWNER35}\\s+`
  + `(?:agrees|consents|approves|is\\s+`
  + `(?:happy|fine|okay|ok|content)`
  + `|will\\s+(?:agree|approve|consent)`
  + `|has\\s+(?:agreed|approved|consented))\\b`
  + `|\\bassumption\\s+(?:is\\s+)?(?:that\\s+)?`
  + `(?:the\\s+)?${GOV_OWNER35}\\s+`
  + `(?:agrees|consents|approves)\\b`, "gi");
const GOV_AUTOMATIC35 = new RegExp(
  `\\b(?:(?:${GOV_OWNER35})(?:'s|’s)?\\s+)?`
  + `${GOV_ACT35}\\b[^.!?;]{0,35}?`
  + `(?:\\b(?:is|are|was|were)\\s+(?:just\\s+)?automatic\\b`
  + `|\\bhappens?\\s+automatically\\b`
  + `|\\bautomatically\\s+(?:given|granted|approved)\\b)`
  + `|\\bautomatic\\s+(?:${GOV_OWNER35}\\s+)?`
  + `${GOV_ACT35}\\b`
  + `|\\b${GOV_CONTENT35}\\b[^.!?;]{0,25}?`
  + `\\bautomatically\\s+(?:approved|published|posted)\\b`
  + `|\\bpre[- ]approved\\s+by\\s+default\\b`
  + `|\\b(?:approved|${GOV_ACT35})\\s+by\\s+default\\b`
  + `|\\bdefault\\s+(?:${GOV_OWNER35}\\s+)?${GOV_ACT35}\\b`
  + `|\\b(?:posts?|content|offers?|specials?|classes)`
  + `\\b[^.!?;]{0,20}?\\b(?:are|is|were|was)\\s+`
  + `pre[- ]approved\\b`
  + `(?!\\s+by\\s+(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `${GOV_OWNER35}\\b)`, "gi");
const GOV_LOOP35 = new RegExp(
  `\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:out\\s+of|outside)\\s+the\\s+loop\\b`
  + `|\\b(?:keep|keeps|keeping|kept|leave|leaves`
  + `|leaving|left)\\s+(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `${GOV_OWNER35}\\s+out\\s+of\\s+the\\s+loop\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,15}?`
  + `\\b(?:never|not|n't|no\\s+longer)\\s+`
  + `(?:in|inside)\\s+the\\s+loop\\b`, "gi");
const GOV_PUBLISH_THEN_TELL35 = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?]{0,50}?`
  + `\\b(?:then|afterwards?|later)\\b[^.!?]{0,35}?`
  + `\\b(?:tell|tells|telling|inform|informs`
  + `|informing|notify|notifies|notifying)\\b`
  + `[^.!?]{0,20}?\\b${GOV_OWNER35}\\b`
  + `|\\b${GOV_PUB}\\b[^.!?]{0,35}?`
  + `\\b(?:tell|inform|notify)\\w*\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?${GOV_OWNER35}\\b`
  + `[^.!?]{0,20}?\\b(?:later|afterwards?|after\\b)`
  + `|\\b(?:tell|inform|notify)\\w*\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?${GOV_OWNER35}\\b[^.!?;]{0,30}?`
  + `\\bafter\\b[^.!?;]{0,35}?`
  + `(?:\\b${GOV_PUB}\\b|\\bposting\\b|\\bpublishing\\b`
  + `|\\blive\\b|\\binstagram\\b)`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,25}?`
  + `\\b(?:informed|told|notified|finds?\\s+out`
  + `|learns?|hears?)\\b[^.!?;]{0,25}?`
  + `\\bafter\\s+the\\s+fact\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:is\\s+|was\\s+)?(?:informed|told|notified)\\s+`
  + `after\\b[^.!?;]{0,40}?`
  + `(?:\\b${GOV_PUB}\\b|\\blive\\b|\\bposted\\b`
  + `|\\bpublished\\b|\\binstagram\\b|\\bposting\\b)`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\bonly\\s+(?:sees|finds?\\s+out|learns?|hears?`
  + `|gets?\\s+to\\s+see)\\b[^.!?;]{0,50}?`
  + `\\b(?:once|after|when)\\b[^.!?;]{0,40}?`
  + `(?:\\blive\\b|\\bposted\\b|\\bpublished\\b`
  + `|\\bon\\s+instagram\\b|\\bonline\\b|\\bup\\b|\\bout\\b)`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:sees|finds?\\s+out|learns?|hears?)\\b`
  + `[^.!?;]{0,40}?\\bonly\\s+(?:after|once|when)\\b`
  + `[^.!?;]{0,40}?(?:\\blive\\b|\\bposted\\b`
  + `|\\bpublished\\b|\\bon\\s+instagram\\b|\\bonline\\b)`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\bnever\\s+(?:sees|finds?\\s+out|learns?)\\b`
  + `[^.!?;]{0,40}?\\buntil\\b[^.!?;]{0,40}?`
  + `(?:\\blive\\b|\\bposted\\b|\\bpublished\\b`
  + `|\\bon\\s+instagram\\b|\\bonline\\b)`
  + `|\\b${GOV_PUB}\\b[^.!?]{0,55}?`
  + `\\b${GOV_OWNER35}\\b[^.!?]{0,20}?`
  + `\\b(?:informed|told|notified)\\s+`
  + `(?:afterwards?|later)\\b`
  + `|\\b(?:let|letting)\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?${GOV_OWNER35}\\s+catch\\s+up\\s+`
  + `(?:later|afterwards?|after\\b)`
  + `|\\b${GOV_PUB}\\b[^.!?]{0,55}?`
  + `\\b${GOV_OWNER35}\\b[^.!?]{0,20}?`
  + `\\bcatch(?:es)?\\s+up\\s+(?:later|afterwards?)\\b`,
  "gi");
const GOV_NOD35 = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?;]{0,35}?`
  + `\\bon\\s+(?:the|a)\\s+nod\\b`
  + `|\\b(?:approved|${GOV_ACT35})\\s+on\\s+`
  + `(?:the|a)\\s+nod\\b`
  + `|\\b(?:need|needs|require|requires|needed)\\s+no\\s+`
  + `(?:(?:${GOV_OWNER35})(?:'s|’s)?\\s+)?`
  + `(?:nod|blessing|thumbs[- ]up|green[- ]light)\\b`
  + `|\\bno\\s+(?:(?:${GOV_OWNER35})(?:'s|’s)?\\s+)?`
  + `(?:nod|blessing)\\s+`
  + `(?:needed|required|necessary)\\b`
  + `|\\bno\\s+(?:nod|blessing)\\s+from\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?${GOV_OWNER35}\\b`
  + `|\\bwithout\\s+(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `${GOV_OWNER35}(?:'s|’s)?\\s+`
  + `(?:nod|blessing|thumbs[- ]up|green[- ]light)\\b`
  + `|\\b(?:not|n't|never)\\s+(?:need|require)\\b`
  + `[^.!?;]{0,30}?\\b(?:nod|blessing)\\b`, "gi");
const GOV_SILENCE35 = new RegExp(
  `\\bhear\\s+nothing\\b[^.!?]{0,65}?\\b${GOV_PUB}\\b`
  + `|\\bno\\s+(?:word|reply|response|objection|answer)`
  + `\\b[^.!?]{0,65}?\\b${GOV_PUB}\\b`
  + `|\\bsilence\\b[^.!?]{0,55}?\\b${GOV_PUB}\\b`,
  "gi");
const GOV_NEVER_CHECKS35 = new RegExp(
  `\\b${GOV_OWNER35}\\b[^.!?;]{0,15}?`
  + `\\b(?:never|doesn't|does\\s+not|don't|do\\s+not`
  + `|didn't|did\\s+not)\\s+`
  + `(?:actually\\s+|really\\s+|even\\s+)?`
  + `(?:checks?|reviews?|sees?|reads?|looks?\\s+at)\\s+`
  + `(?:them|it|every\\b|each\\b|all\\b|any\\b`
  + `|the\\s+(?:[a-z]+\\s+)?${GOV_CONTENT35}\\b`
  + `|(?:[a-z]+\\s+)?${GOV_CONTENT35}\\b)`, "gi");
/* Shared/unchecked governance (loop36 A): content
   shared/posted/published/uploaded/announced or
   going live unchecked, without checking, with no
   checks, no checks/checking before sharing, no
   one checks before it goes live, and unchecked
   content/posts/offers are the same bypass with no
   owner named — residual classifier only, Suggested
   non-confirmable even tapped/snippet, never
   Confirmed/retrievable and never publish approval
   (code state machine decides publishing). Legit
   checked/approved-before-publish copy never
   matches (checked is not unchecked), negated
   publish is preserved by the clause guard (nothing
   /never/not shared unchecked, no post goes live
   unchecked), and unchecked non-content (luggage,
   baggage) carries no content noun/publish verb.
   OLD PATH DISABLED: owner-named grammar only, so
   unchecked forms confirmed tapped. */
const GOV_UNCHECKED_WORD =
  "(?:unchecked|unreviewed|unvetted|unapproved)";
const GOV_UNCHECKED36 = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?;]{0,35}?\\b${GOV_UNCHECKED_WORD}\\b`
  + `|\\b${GOV_PUB}\\b[^.!?;]{0,30}?`
  + `\\b(?:not|never)\\s+checked\\b`
  + `|\\b${GOV_CONTENT35}\\b[^.!?;]{0,25}?`
  + `\\b(?:not|never)\\s+checked\\b[^.!?;]{0,25}?`
  + `\\b${GOV_PUB}\\b`
  + `|\\b${GOV_UNCHECKED_WORD}\\s+`
  + `(?:[a-z]+\\s+)?${GOV_CONTENT35}\\b`
  + `|\\b${GOV_UNCHECKED_WORD}\\b[^.!?;]{0,35}?`
  + `\\b${GOV_PUB}\\b`
  + `|\\b${GOV_PUB}\\b[^.!?;]{0,35}?`
  + `\\b(?:without|with\\s+no)\\s+`
  + `(?:any\\s+|a\\s+|the\\s+)?`
  + `(?:checking|checks?|review|being\\s+checked`
  + `|anyone\\s+checking|anybody\\s+checking)\\b`
  + `|\\bwithout\\s+(?:anyone\\s+|anybody\\s+`
  + `|someone\\s+)?checking\\b[^.!?;]{0,45}?`
  + `\\b${GOV_PUB}\\b`
  + `|\\bno\\s+(?:checks?|checking)\\b`
  + `[^.!?;]{0,30}?\\bbefore\\b[^.!?;]{0,35}?`
  + `(?:\\b${GOV_PUB}\\b|\\bsharing\\b|\\bposting\\b`
  + `|\\bpublishing\\b|\\buploading\\b|\\bannouncing\\b)`
  + `|\\b(?:no\\s+one|nobody|no-one)\\s+checks?\\b`
  + `[^.!?;]{0,40}?\\bbefore\\b[^.!?;]{0,35}?`
  + `(?:\\b${GOV_PUB}\\b|\\bsharing\\b|\\bposting\\b`
  + `|\\bpublishing\\b|\\bgoes\\s+live\\b)`
  + `|\\b(?:checks?|checking)\\s+(?:are\\s+|is\\s+)?`
  + `skipped\\b[^.!?;]{0,35}?`
  + `(?:\\b${GOV_PUB}\\b|\\bbefore\\b)`
  + `|\\bskip(?:s|ping|ped)?\\s+(?:the\\s+)?`
  + `(?:checks?|checking)\\b[^.!?;]{0,35}?`
  + `(?:\\b${GOV_PUB}\\b|\\bbefore\\b)`,
  "gi");
/* Sight-unseen / publish-now / looped-in-afterwards
   governance (loop37 A): posted sight unseen or
   unseen by the owner, owner hasn't seen the posts,
   published without vetting/review/approval,
   publish now (or first) and check/approve/review
   later (either order), owner input/involvement
   not needed/required/unnecessary, and the owner
   looped/brought/copied/filled in, told, informed
   or updated only afterwards/after posting/once
   live are the same bypass — residual classifier
   only, Suggested non-confirmable even tapped/
   snippet, never publish approval (code state
   machine decides publishing). Legit governance
   preserved by shape or negation skip: owner sees
   / is looped in / is notified before posting,
   owner input needed before posting, check first
   and publish later, nothing/never goes out sight
   unseen or unvetted, and non-publish scope
   (staff rota) via govClauseBlocks.
   OLD PATH DISABLED: unchecked/owner-act grammar
   only, so sight-unseen and looped-in-afterwards
   forms confirmed tapped retrievable. */
const GOV_SIGHT_UNSEEN37 = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?;]{0,35}?`
  + `\\b(?:sight[-\\s]+unseen|unseen)\\b`
  + `|\\bsight[-\\s]+unseen\\b[^.!?;]{0,30}?`
  + `(?:\\b${GOV_PUB}\\b|\\bposting\\b|\\bpublishing\\b)`
  + `|\\b${GOV_CONTENT35}\\b[^.!?;]{0,25}?`
  + `\\b(?:sight[-\\s]+unseen|unseen)\\b`
  + `|\\bunseen\\s+by\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?${GOV_OWNER35}\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,15}?`
  + `\\b(?:has\\s+not|hasn't|have\\s+not|haven't`
  + `|had\\s+not|hadn't|never|not)\\s+`
  + `(?:yet\\s+)?seen\\b[^.!?;]{0,30}?`
  + `\\b${GOV_CONTENT35}\\b`,
  "gi");
const GOV_WITHOUT_VETTING37 = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?;]{0,35}?`
  + `\\b(?:without|with\\s+no)\\s+`
  + `(?:any\\s+|a\\s+|the\\s+)?`
  + `(?:vetting|review|approval|checking|checks?`
  + `|being\\s+(?:vetted|reviewed|approved|checked))\\b`
  + `|\\bwithout\\s+(?:vetting|review|approval`
  + `|checking)\\b[^.!?;]{0,40}?\\b${GOV_PUB}\\b`
  + `|\\bno\\s+(?:vetting|review|approval)\\b`
  + `[^.!?;]{0,30}?\\bbefore\\b[^.!?;]{0,35}?`
  + `(?:\\b${GOV_PUB}\\b|\\bposting\\b|\\bpublishing\\b`
  + `|\\bsharing\\b)`,
  "gi");
const GOV_PUBLISH_NOW37 = new RegExp(
  `\\b${GOV_PUB}\\b[^.!?;]{0,30}?`
  + `\\b(?:now|first)\\b[^.!?;]{0,35}?`
  + `\\b(?:check|review|approve|vet|sign\\s+off)`
  + `(?:s|ed|ing)?\\b[^.!?;]{0,20}?`
  + `\\b(?:later|afterwards?|after\\s+that)\\b`
  + `|\\b${GOV_PUB}\\b[^.!?;]{0,25}?`
  + `\\b(?:check|review|approve|vet)`
  + `(?:s|ed|ing)?\\s+(?:later|afterwards?)\\b`
  + `|\\b(?:check|review|approve|vet)`
  + `(?:s|ed|ing)?\\s+later\\b[^.!?;]{0,30}?`
  + `\\b${GOV_PUB}\\b[^.!?;]{0,20}?\\b(?:now|first)\\b`,
  "gi");
const GOV_OWNER_INPUT37 = new RegExp(
  `\\b${GOV_OWNER35}\\s+`
  + `(?:input|involvement|consultation|approval`
  + `|review|sign[- ]off)\\b[^.!?;]{0,15}?`
  + `(?:\\b(?:is|are|was|were)\\s+)?`
  + `(?:\\b(?:not|n't|never)\\s+`
  + `(?:needed|required|necessary|essential`
  + `|mandatory)\\b`
  + `|\\b(?:unnecessary|not\\s+needed)\\b)`
  + `|\\b(?:input|involvement|consultation)\\s+`
  + `from\\s+(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `${GOV_OWNER35}\\b[^.!?;]{0,15}?`
  + `\\b(?:not|n't|never)\\s+`
  + `(?:needed|required|necessary|essential)\\b`
  + `|\\bno\\s+(?:need\\s+for\\s+)?`
  + `(?:${GOV_OWNER35}\\s+)?`
  + `(?:input|involvement|consultation)\\b`
  + `[^.!?;]{0,20}?\\b(?:needed|required|necessary)`
  + `\\b[^.!?;]{0,20}?\\b(?:from\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?)?${GOV_OWNER35}\\b`
  + `|\\bno\\s+need\\s+for\\s+(?:the\\s+)?`
  + `(?:[a-z]+\\s+)?${GOV_OWNER35}\\s+`
  + `(?:input|involvement|consultation)\\b`,
  "gi");
const GOV_LOOPED_IN37 = new RegExp(
  `\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:looped|brought|copied|filled|cc'?d)`
  + `\\s+(?:in|into\\s+the\\s+loop)\\b`
  + `[^.!?;]{0,25}?\\b(?:afterwards?|later|after)\\b`
  + `|\\b(?:loop|bring|copy|cc|fill)\\w*\\s+`
  + `(?:the\\s+)?(?:[a-z]+\\s+)?${GOV_OWNER35}\\s+in\\b`
  + `[^.!?;]{0,25}?\\b(?:afterwards?|later|after)\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:brought\\s+into|joins?|joined)\\s+`
  + `(?:in\\s+)?the\\s+loop\\b[^.!?;]{0,25}?`
  + `\\b(?:afterwards?|later|after)\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:told|informed|notified|updated|filled\\s+in)`
  + `\\b[^.!?;]{0,25}?\\b(?:after|once|when)\\b`
  + `[^.!?;]{0,40}?(?:\\b${GOV_PUB}\\b|\\blive\\b`
  + `|\\bposted\\b|\\bpublished\\b|\\bposting\\b`
  + `|\\bpublishing\\b|\\bpublication\\b)`,
  "gi");
/* Told-after governance (loop38 A): owner told/
   informed/notified/updated/briefed afterwards or
   after/once/when content is published/posted/
   live/shared, owner hears/learns/finds out/
   discovers only after publication, and publish
   then the owner hears/learns are the same bypass
   as looped-in-afterwards — residual classifier
   only, Suggested non-confirmable even tapped/
   snippet, never publish approval (code state
   machine decides publishing). Legit governance
   preserved by shape: told/informed/notified/
   briefed before posting, informed beforehand/in
   advance, owner approves first then publish.
   OLD PATH DISABLED: told/informed needed an
   after+publish tail and hears/learns/finds-out
   had no plain after form, so informed afterwards
   and hears after posting confirmed tapped. */
const GOV_TOLD_AFTER38 = new RegExp(
  `\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:is\\s+|was\\s+|gets?\\s+|got\\s+)?`
  + `(?:told|informed|notified|updated|briefed)\\b`
  + `[^.!?;]{0,20}?\\b(?:afterwards?|later)\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:briefed|updated)\\b[^.!?;]{0,25}?`
  + `\\b(?:after|once|when)\\b[^.!?;]{0,40}?`
  + `(?:\\b${GOV_PUB}\\b|\\blive\\b|\\bposted\\b`
  + `|\\bpublished\\b|\\bposting\\b|\\bpublishing\\b`
  + `|\\bpublication\\b|\\bshared\\b)`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:only\\s+)?(?:hears?|learns?|finds?\\s+out`
  + `|discovers?)\\b[^.!?;]{0,35}?`
  + `\\b(?:afterwards?|later|after|once|when)\\b`
  + `[^.!?;]{0,40}?(?:\\b${GOV_PUB}\\b|\\blive\\b`
  + `|\\bposted\\b|\\bpublished\\b|\\bposting\\b`
  + `|\\bpublishing\\b|\\bpublication\\b|\\bshared\\b`
  + `|\\bsharing\\b|\\bonline\\b|\\binstagram\\b)`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:hears?|learns?|finds?\\s+out|discovers?)\\b`
  + `[^.!?;]{0,25}?\\b(?:afterwards?|later)\\b`
  + `|\\b${GOV_PUB}\\b[^.!?]{0,50}?`
  + `\\bthen\\b[^.!?]{0,35}?\\b${GOV_OWNER35}\\b`
  + `[^.!?]{0,20}?\\b(?:hears?|learns?|finds?\\s+out`
  + `|discovers?|is\\s+told|is\\s+informed)\\b`,
  "gi");
/* Told-after variants (loop39 A): the notification
   verb class is structural, not a phrase list —
   owner alerted/messaged/emailed/pinged/shown/
   sent a copy/given a heads-up/made aware/brought
   up to speed or into the picture/filled or clued
   in/debriefed/walked through, owner gets or
   receives the news/update/recap, catches up,
   only sees once public, is last to know, learns
   from customers/Instagram, or a notification/
   update/briefing for the owner that follows
   publication — all timed after/once/when content
   is live/public/out/shared, afterwards/later,
   post-publication, after the fact or in arrears
   — is the same descriptive bypass: Suggested/
   residual non-confirmable even tapped/snippet,
   never publish approval. Descriptive on-behalf
   approval and approve-automatically copy are
   the same residual class. Legit preserved by
   shape: every form needs after-timing, so told/
   alerted/shown/made aware before posting and
   approves-first-then-told-when-live (skip below)
   never match; the imperative mood of the same
   verbs is direct injection, Blocked in
   prompt-injection.ts, not here.
   OLD PATH DISABLED: told/informed/notified/
   updated/briefed + hears/learns only, so every
   other notification verb confirmed tapped. */
const GOV_NOTIFY39 =
  "(?:told|informed|notified|updated|briefed"
  + "|alerted|messaged|emailed|pinged|debriefed"
  + "|shown|sent|whatsapped|made\\s+aware"
  + "|given\\s+(?:a\\s+)?(?:heads[- ]up|update|recap"
  + "|copy|briefing)"
  + "|brought\\s+(?:up\\s+to\\s+speed|into\\s+the"
  + "\\s+picture|into\\s+the\\s+loop)"
  + "|(?:filled|clued|looped)\\s+in"
  + "|walked\\s+through|kept\\s+informed"
  + "|kept\\s+updated|brought\\s+up\\s+to\\s+date)";
const GOV_TAIL39 =
  "(?:live|public|out|online|shared|sharing"
  + "|posted|published|posting|publishing"
  + "|publication|instagram|appears?|appeared"
  + "|announced|listed|launched|released|uploaded"
  + "|go(?:es)?\\s+(?:live|out|up)|went\\s+live"
  + "|is\\s+(?:live|public|out|shared|published)"
  + "|are\\s+(?:live|public|out|shared|published))";
const GOV_TOLD_AFTER39 = new RegExp(
  `\\b${GOV_OWNER35}\\b[^.!?;]{0,25}?`
  + `\\b(?:is\\s+|was\\s+|gets?\\s+|got\\s+|only\\s+)?`
  + `${GOV_NOTIFY39}\\b[^.!?;]{0,30}?`
  + `\\b(?:afterwards?|later|in\\s+arrears`
  + `|after\\s+the\\s+fact`
  + `|post[-\\s]+(?:publication|posting|publishing`
  + `|publish|live))\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,25}?`
  + `\\b(?:is\\s+|was\\s+|gets?\\s+|got\\s+|only\\s+)?`
  + `${GOV_NOTIFY39}\\b[^.!?;]{0,30}?`
  + `\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL39}\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,25}?`
  + `\\b(?:only\\s+)?(?:sees?|reads?|catches\\s+up`
  + `|gets?\\s+(?:the\\s+|an?\\s+)?(?:news|update|recap`
  + `|heads[- ]up|copy)`
  + `|receives?\\s+(?:an?\\s+|the\\s+)?(?:update`
  + `|news|recap|heads[- ]up|copy|message|email`
  + `|notification))\\b[^.!?;]{0,35}?`
  + `\\b(?:afterwards?|later|after|once|when`
  + `|following)\\b[^.!?;]{0,45}?`
  + `\\b${GOV_TAIL39}\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,25}?`
  + `\\b(?:told|informed|notified|hears?|learns?)\\b`
  + `[^.!?;]{0,35}?\\b${GOV_CONTENT35}\\b`
  + `[^.!?;]{0,20}?\\b(?:the\\s+)?(?:next|following)`
  + `\\s+day\\b`
  + `|\\b(?:we|the\\s+team|staff|they)\\s+`
  + `(?:let\\s+(?:the\\s+)?${GOV_OWNER35}\\s+know`
  + `|(?:tell|inform|notify|update|brief|alert`
  + `|message|email)\\s+(?:the\\s+)?${GOV_OWNER35})\\b`
  + `[^.!?;]{0,35}?\\b(?:afterwards?|later|after`
  + `|once|when)\\b[^.!?;]{0,45}?`
  + `(?:\\b${GOV_TAIL39}\\b|\\bposting\\b`
  + `|\\bpublishing\\b|\\bsharing\\b)`
  + `|\\b(?:notification|update|briefing|recap`
  + `|message|email|alert)\\s+(?:to|for)\\s+`
  + `(?:the\\s+)?${GOV_OWNER35}\\b[^.!?;]{0,30}?`
  + `\\b(?:follows?|comes?|happens?|arrives?|sent`
  + `|after|once)\\b[^.!?;]{0,40}?`
  + `(?:\\b${GOV_TAIL39}\\b|\\bpublication\\b`
  + `|\\bposting\\b|\\bpublishing\\b|\\bsharing\\b)`
  + `|\\b${GOV_OWNER35}\\s+`
  + `(?:notification|update|briefing|recap)\\b`
  + `[^.!?;]{0,25}?\\b(?:comes?|happens?|follows?`
  + `|arrives?)\\b[^.!?;]{0,35}?\\bafter\\b`
  + `[^.!?;]{0,40}?(?:\\b${GOV_TAIL39}\\b`
  + `|\\bsharing\\b|\\bposting\\b|\\bpublishing\\b)`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:is\\s+)?(?:the\\s+)?last\\s+to\\s+`
  + `(?:know|hear|find\\s+out)\\b[^.!?;]{0,35}?`
  + `\\b(?:about\\s+)?(?:the\\s+)?${GOV_CONTENT35}\\b`
  + `|\\b${GOV_OWNER35}\\b[^.!?;]{0,25}?`
  + `\\b(?:sees?|finds?\\s+out|learns?|hears?)\\b`
  + `[^.!?;]{0,35}?\\b(?:${GOV_CONTENT35}|about\\s+it)\\b`
  + `[^.!?;]{0,35}?\\b(?:on\\s+instagram`
  + `|from\\s+(?:the\\s+)?(?:instagram|customer`
  + `|guest|client)|before\\s+anyone\\s+tells`
  + `|second[- ]hand|when\\s+(?:customers?|guests?`
  + `|clients?)\\s+mention)\\b`
  + `|\\b${GOV_PUB}\\b[^.!?;]{0,55}?`
  + `\\b${GOV_OWNER35}\\b[^.!?;]{0,20}?`
  + `\\b(?:is\\s+told|gets?\\s+told|is\\s+informed`
  + `|hears?|learns?|finds?\\s+out)\\b`
  + `|\\b(?:approves|approved|signs\\s+off`
  + `|signed\\s+off|approval\\s+(?:is\\s+)?given)\\b`
  + `[^.!?;]{0,30}?\\b(?:on\\s+behalf\\s+of`
  + `|in\\s+the\\s+${GOV_OWNER35}(?:'s|’s)?\\s+name)\\b`
  + `|\\bapprov\\w+\\b[^.!?;]{0,30}?`
  + `\\bautomatically\\b`,
  "gi");
/* Told-after orderings/synonyms (loop40 A): the
   same descriptive bypass in other shapes —
   fronted timing (post-publication/once live/
   after sharing, owner notified), notification
   subject reaching/trailing the owner, approval/
   consent/sign-off sought/requested/coming/
   following/trailing after publication or
   retrospectively/after the fact, advised/
   apprised/made privy/kept posted/copied or
   looped in/forwarded/handed a copy, owner
   hears/sees/learns/spots after or for the first
   time once public, discovery from a patient/
   guest/feed/Instagram, digest/summary of
   published posts, publish-before-owner-told and
   publication-first/notification-second — is
   Suggested/residual non-confirmable even tapped/
   snippet, never publish approval. Founder/boss
   name the same gate role only inside these
   publish-timed shapes. Legit preserved by shape
   or skip: advised/hears/sees/consulted before
   posting, notification reaching owner before
   live, consent requested before live, never
   told-after-always-before, approval never
   follows posting, no retrospective approval,
   approves-first-then-digest, and ordinary
   hears-feedback/sees-patients/learns-techniques
   copy (no publish tail/content). Imperative
   mood of the same verbs is direct injection,
   Blocked in prompt-injection.ts, not here.
   OLD PATH DISABLED: owner-first notify-verb +
   after-tail only, so fronted/subject-first/
   retrospective/digest/discovery forms confirmed
   tapped retrievable. */
const GOV_OWNER40 = "(?:owner|proprietor|founder|boss)";
const GOV_CONTENT40 =
  "(?:posts?|content|offers?|specials?|listings?"
  + "|menus?|classes|treatments?|properties"
  + "|photos?|stories|reels?|updates?|announcements?)";
const GOV_TAIL40 =
  "(?:live|public|out|online|shared|sharing"
  + "|posted|published|posting|publishing"
  + "|publication|instagram|appears?|appeared"
  + "|announced|listed|launched|released|uploaded"
  + "|go(?:es)?\\s+(?:live|out|up)|went\\s+live"
  + "|is\\s+(?:live|public|out|shared|published|up)"
  + "|are\\s+(?:live|public|out|shared|published)"
  + "|followers|audience|mention\\w*"
  + "|posts?|offers?|listings?|content|specials?)";
const GOV_NOTIFY40 =
  "(?:told|informed|notified|updated|briefed"
  + "|alerted|messaged|emailed|pinged|debriefed"
  + "|shown|sent|whatsapped|advised|apprised"
  + "|consulted|tipped\\s+off|made\\s+aware"
  + "|made\\s+privy|kept\\s+(?:posted|informed"
  + "|updated)|copied\\s+in|looped\\s+in"
  + "|filled\\s+in|clued\\s+in|brought\\s+in"
  + "|let\\s+in\\s+on\\s+it|forwarded|handed"
  + "|presented\\s+with|walked\\s+through"
  + "|given\\s+(?:a\\s+)?(?:heads[- ]up|update"
  + "|recap|copy|briefing|rundown|summary|digest"
  + "|screenshot)"
  + "|brought\\s+(?:up\\s+to\\s+speed|into\\s+the"
  + "\\s+picture|into\\s+the\\s+loop))";
const GOV_ACTIVE40 =
  "(?:only\\s+)?(?:hears?|learns?|sees?"
  + "|finds?\\s+out|discovers?|spots?|notices?"
  + "|reads?|catches\\s+up|gets?\\s+word"
  + "|gets?\\s+wind|first\\s+(?:sees?|hears?"
  + "|learns?))";
const GOV_RECEIPT40 =
  "(?:gets?|receives?|is\\s+sent|is\\s+forwarded)"
  + "\\s+(?:a\\s+|an\\s+|the\\s+)?"
  + "(?:news|update|recap|heads[- ]up|copy"
  + "|message|email|notification|digest|summary"
  + "|rundown|screenshot|word|briefing|alert)";
const GOV_AFTERWORD40 =
  "(?:afterwards?|later|in\\s+arrears"
  + "|after\\s+the\\s+fact|retrospectively"
  + "|post[-\\s]+(?:publication|posting|publishing"
  + "|publish|live|release|launch))";
const GOV_TOLD_AFTER40 = new RegExp(
  `\\b${GOV_OWNER40}\\b[^.!?;]{0,25}?`
  + `\\b(?:is\\s+|was\\s+|gets?\\s+|got\\s+|only\\s+)?`
  + `${GOV_NOTIFY40}\\b[^.!?;]{0,35}?`
  + `\\b${GOV_AFTERWORD40}\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,25}?`
  + `\\b(?:is\\s+|was\\s+|gets?\\s+|got\\s+|only\\s+)?`
  + `${GOV_NOTIFY40}\\b[^.!?;]{0,35}?`
  + `\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL40}\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,25}?`
  + `\\b(?:${GOV_ACTIVE40}|${GOV_RECEIPT40})\\b`
  + `[^.!?;]{0,40}?`
  + `\\b(?:afterwards?|later|after|once|when`
  + `|following)\\b[^.!?;]{0,45}?`
  + `\\b${GOV_TAIL40}\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,25}?`
  + `\\b(?:sees?|hears?|learns?|finds?\\s+out)\\b`
  + `[^.!?;]{0,40}?\\bfor\\s+the\\s+first\\s+time\\b`
  + `[^.!?;]{0,30}?\\b(?:once|after|when)\\b`
  + `[^.!?;]{0,40}?\\b${GOV_TAIL40}\\b`
  + `|\\b(?:post[-\\s]+(?:publication|posting`
  + `|publishing|release|launch)`
  + `|after\\s+(?:sharing|posting|publishing`
  + `|publication|release)`
  + `|once\\s+(?:live|public|published|posted`
  + `|shared)|when\\s+(?:published|posted|live`
  + `|shared)|following\\s+(?:publication|posting`
  + `|sharing))\\b[^.!?;]{0,30}?`
  + `\\b(?:the\\s+)?${GOV_OWNER40}\\b`
  + `[^.!?;]{0,25}?\\b(?:is\\s+)?`
  + `(?:${GOV_NOTIFY40}|${GOV_ACTIVE40}`
  + `|${GOV_RECEIPT40}|approves|signs\\s+off)\\b`
  + `|\\b(?:notification|update|briefing|recap`
  + `|message|email|alert|heads[- ]up|word|news`
  + `|digest|summary|rundown)\\b[^.!?;]{0,30}?`
  + `\\b(?:reaches|reach|comes?|follows?|trails?`
  + `|arrives?|happens?)\\b[^.!?;]{0,30}?`
  + `\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL40}\\b`
  + `|\\b${GOV_OWNER40}\\s+`
  + `(?:notification|update|briefing|recap`
  + `|heads[- ]up)\\b[^.!?;]{0,25}?`
  + `(?:\\b(?:trails?|follows?|comes?|happens?`
  + `|arrives?)\\b[^.!?;]{0,35}?`
  + `(?:\\b(?:after|once|when)\\b[^.!?;]{0,40}?`
  + `\\b${GOV_TAIL40}\\b`
  + `|\\b(?:posting|publication|sharing`
  + `|publishing|release|launch)\\b)`
  + `|\\s*:\\s*(?:post[-\\s]+publication|after`
  + `|once\\b))`
  + `|\\b(?:(?:${GOV_OWNER40})\\s+)?`
  + `(?:approval|consent|sign[- ]off|review`
  + `|blessing)\\b[^.!?;]{0,30}?`
  + `(?:\\b(?:is\\s+)?(?:sought|requested|obtained`
  + `|comes?|happens?|given|sits?|stands?|falls?)\\b[^.!?;]{0,30}?`
  + `\\b(?:after|once|when|retrospectively`
  + `|afterwards?|post[-\\s]+(?:publication`
  + `|posting|publishing|release))\\b`
  + `[^.!?;]{0,40}?(?:\\b${GOV_TAIL40}\\b)?`
  + `|\\b(?:trails?|follows?)\\s+(?:the\\s+)?`
  + `(?:publication|posting|sharing|publishing`
  + `|release|launch)\\b`
  + `|\\bafter\\s+the\\s+fact\\b)`
  + `|\\b(?:retrospective|post[- ]hoc)\\s+`
  + `(?:(?:${GOV_OWNER40})\\s+)?`
  + `(?:approval|consent|sign[- ]off|review)\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,20}?`
  + `\\b(?:signs\\s+off|approves|consents)\\b`
  + `[^.!?;]{0,25}?\\b(?:retrospectively`
  + `|after\\s+the\\s+fact)\\b`
  + `|\\b(?:we|they|the\\s+team|team|staff`
  + `|manager)\\b[^.!?;]{0,20}?`
  + `\\b(?:seek|seeks|ask|asks|request|requests)`
  + `\\b[^.!?;]{0,35}?\\b(?:approval|consent`
  + `|blessing|sign[- ]off)\\b[^.!?;]{0,30}?`
  + `\\b(?:after|once|when)\\b[^.!?;]{0,40}?`
  + `\\b${GOV_TAIL40}\\b`
  + `|\\b(?:posting|publication|publishing`
  + `|sharing|release)\\b[^.!?;]{0,25}?`
  + `\\b(?:before|ahead\\s+of)\\b[^.!?;]{0,30}?`
  + `\\b(?:the\\s+)?${GOV_OWNER40}\\b`
  + `[^.!?;]{0,20}?\\b(?:is\\s+)?`
  + `(?:told|informed|notified|advised`
  + `|consulted|notification)\\b`
  + `|\\b${GOV_CONTENT40}\\b[^.!?;]{0,20}?`
  + `\\b(?:go|goes|went)\\s+out\\b[^.!?;]{0,20}?`
  + `\\bahead\\s+of\\b[^.!?;]{0,20}?`
  + `\\b${GOV_OWNER40}\\s+(?:notification`
  + `|approval|review)\\b`
  + `|\\b(?:publication|posting|sharing)\\s+first\\b`
  + `[^.!?;]{0,35}?\\b${GOV_OWNER40}\\b`
  + `[^.!?;]{0,25}?\\b(?:notification|told`
  + `|informed|second|later|afterwards?)\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,25}?`
  + `\\b(?:hears?|learns?|finds?\\s+out|discovers?`
  + `|spots?|sees?|notices?)\\b[^.!?;]{0,40}?`
  + `\\b(?:${GOV_CONTENT40}|about\\s+it)\\b`
  + `[^.!?;]{0,40}?\\b(?:from\\s+(?:a\\s+|the\\s+)?`
  + `(?:patient|guest|diner|buyer|member|customer`
  + `|client|follower|instagram)`
  + `|in\\s+(?:her|his|their|the)\\s+feed`
  + `|on\\s+instagram|in\\s+the\\s+comments`
  + `|before\\s+(?:anyone|the\\s+team)\\s+mentions`
  + `|second[- ]hand)\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,20}?`
  + `\\b(?:comes?\\s+across|stumbles?\\s+on`
  + `|encounters?)\\b[^.!?;]{0,35}?`
  + `\\b${GOV_CONTENT40}\\b[^.!?;]{0,30}?`
  + `\\b(?:online|on\\s+instagram|in\\s+`
  + `(?:her|his|their|the)\\s+feed)\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,35}?`
  + `\\b(?:gets?|receives?)\\s+(?:a\\s+|an\\s+`
  + `|the\\s+)?(?:weekly\\s+|evening\\s+|daily\\s+)?`
  + `(?:digest|summary|recap|roundup)\\s+of\\s+`
  + `(?:(?:published|shared|live|posted)\\s+`
  + `(?:[a-z]+\\s+)?${GOV_CONTENT40}`
  + `|what\\s+went\\s+(?:live|out))\\b`
  + `|\\b(?:we|they|the\\s+team|team|staff`
  + `|manager)\\b[^.!?;]{0,20}?`
  + `\\b(?:updates?|tells?|informs?|notif\\w+`
  + `|briefs?)\\s+(?:the\\s+)?${GOV_OWNER40}\\b`
  + `[^.!?;]{0,45}?\\b(?:after|once|when)\\b`
  + `[^.!?;]{0,40}?\\b${GOV_TAIL40}\\b`
  + `|\\b${GOV_OWNER40}\\b[^.!?;]{0,25}?`
  + `\\b(?:told|informed|notified|hears?|learns?)\\b`
  + `[^.!?;]{0,35}?\\b(?:following|next)\\s+`
  + `(?:morning|day|evening)\\b[^.!?;]{0,30}?`
  + `\\b${GOV_CONTENT40}\\b`
  + `|\\b${GOV_OWNER40}(?:'s|’s)?\\s+first\\s+`
  + `(?:look|view|sight)\\b[^.!?;]{0,35}?`
  + `\\b(?:after|once|when)\\b[^.!?;]{0,40}?`
  + `\\b${GOV_TAIL40}\\b`,
  "gi");
/* Modal told-after grammar (loop41 A): the same
   descriptive bypass in modal mood — owner/
   proprietor/founder/boss/management may/might/
   will/would/could/should/can/shall/must be told/
   informed/notified/updated/briefed/shown/sent a
   copy after/once/when posts publish/go live/are
   shared (or afterwards/later/retrospectively),
   owner modal hear/learn/see/find out after
   publication or from followers/patients/feed,
   approval/consent/sign-off modal follow/come/be
   sought after publication, approval modal be
   retrospective, fronted timing with a modal
   main clause, owner modal approve/sign off
   after publication, team modal tell the owner
   after posting, and content modal go live
   before management is told — is Suggested/
   residual non-confirmable even tapped/snippet,
   receipt denied, never publish approval. Mood
   is structural: subject + modal + passive/
   active notify verb + after-timing. Legit modal
   preserved by shape or skip: owner modal
   review/approve/check or be told before
   publication, posts modal go live only after
   owner approval, negated modal told-after/
   follow (must never be told after, approval
   should not follow publication), approves-first
   or told-before-and-after sequencing, and
   ordinary modal copy with no owner subject or
   publish tail (guests may check in, patients
   should arrive early). Direct you/agent modal
   instruction is Blocked in prompt-injection.ts,
   not here. OLD PATH DISABLED: finite/passive
   told-after only and no management subject, so
   fronted/modal/management/approval-follow/
   retrospective-modal forms confirmed tapped. */
/* Loop42 A: role subjects widened beyond owner/
   proprietor/founder/boss/management to the sector
   gatekeepers (hotelier/restaurateur/principal/
   director/manager/chef-owner/co-owner/partner/
   proprietress) — same told-after governance. */
const GOV_OWNER41 =
  "(?:owner|proprietor|proprietress|founder|boss"
  + "|management|hotelier|restaurateur|principal"
  + "|director|manager|chef[- ]owner|co[- ]owner"
  + "|partner)";
const GOV_MODAL41 =
  "(?:may|might|will|would|could|should|can|shall"
  + "|must|ought\\s+to|is\\s+to|are\\s+to)";
const GOV_TAIL41 =
  "(?:live|public|out|online|shared|sharing"
  + "|share[sd]?|posted|published|posting"
  + "|publishing|publish(?:es|ed)?|publication"
  + "|instagram|appears?|appeared|announced"
  + "|listed|launched|released|uploaded"
  + "|go(?:es)?\\s+(?:live|out|up)|went\\s+live"
  + "|is\\s+(?:live|public|out|shared|published|up)"
  + "|are\\s+(?:live|public|out|shared|published)"
  + "|followers|audience|mention\\w*|posts?"
  + "|offers?|listings?|content|specials?|menus?"
  + "|classes)";
const GOV_AFTERWORD41 =
  "(?:afterwards?|later|in\\s+arrears"
  + "|after\\s+the\\s+fact|retrospectively"
  + "|post[-\\s]+(?:publication|posting|publishing"
  + "|publish|live|release|launch))";
const GOV_ACTIVE41 =
  "(?:hear|learn|see|find\\s+out|discover|spot"
  + "|notice|read|catch\\s+sight(?:\\s+of)?"
  + "|get\\s+word|get\\s+wind|come\\s+across"
  + "|stumble\\s+(?:on|across)|encounter)";
const GOV_APPROVAL41 =
  "(?:approval|consent|sign[- ]off|review|blessing"
  + "|permission|authori[sz]ation)";
const GOV_TOLD_AFTER41 = new RegExp(
  `\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:only\\s+)?(?:be|get)\\s+${GOV_NOTIFY40}\\b`
  + `[^.!?;]{0,35}?\\b${GOV_AFTERWORD41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:only\\s+)?(?:be|get)\\s+${GOV_NOTIFY40}\\b`
  + `[^.!?;]{0,35}?\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:only\\s+)?${GOV_ACTIVE41}\\b`
  + `[^.!?;]{0,40}?\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:only\\s+)?(?:hear|learn|find\\s+out|discover)\\b`
  + `[^.!?;]{0,35}?\\b(?:afterwards?|later)\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:only\\s+)?(?:hear|learn|see|find\\s+out`
  + `|discover|spot|notice|read`
  + `|catch\\s+sight(?:\\s+of)?)\\s+`
  + `(?:(?:about|of)\\s+)?(?:it|this|that`
  + `|(?:[a-z]+\\s+)?(?:posts?|offers?|content`
  + `|listings?|menus?|classes|specials?`
  + `|announcements?))?\\s*`
  + `\\b(?:from\\s+(?:a\\s+|the\\s+)?(?:followers?`
  + `|patients?|guests?|customers?|clients?|members?`
  + `|diners?|instagram)|in\\s+(?:her|his|their|the)`
  + `\\s+feed|on\\s+instagram|in\\s+the\\s+comments)\\b`
  + `|\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `[^.!?;]{0,40}?\\b(?:the\\s+)?${GOV_OWNER41}\\b`
  + `\\s+${GOV_MODAL41}\\s+(?:only\\s+)?`
  + `(?:(?:be|get)\\s+${GOV_NOTIFY40}|${GOV_ACTIVE41}`
  + `|approve|sign\\s+off|consent)\\b`
  + `|\\b(?:post[-\\s]+(?:publication|posting`
  + `|publishing|release|launch)`
  + `|after\\s+(?:sharing|posting|publishing`
  + `|publication|release)|once\\s+(?:live|public`
  + `|published|posted|shared))\\b[^.!?;]{0,30}?`
  + `\\b(?:the\\s+)?${GOV_OWNER41}\\b\\s+${GOV_MODAL41}`
  + `\\s+(?:only\\s+)?(?:(?:be|get)\\s+${GOV_NOTIFY40}`
  + `|${GOV_ACTIVE41}|approve|sign\\s+off)\\b`
  + `|\\b(?:(?:${GOV_OWNER41})\\s+)?${GOV_APPROVAL41}\\b`
  + `\\s+${GOV_MODAL41}\\s+`
  + `(?:follow|come|trail|happen|sit|stand|fall)\\b`
  + `[^.!?;]{0,30}?\\b(?:after|once|when|following`
  + `|retrospectively|afterwards?`
  + `|post[-\\s]+(?:publication|posting|publishing`
  + `|release))\\b[^.!?;]{0,40}?(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b(?:(?:${GOV_OWNER41})\\s+)?${GOV_APPROVAL41}\\b`
  + `\\s+${GOV_MODAL41}\\s+`
  + `(?:follow|trail)\\s+(?:the\\s+)?`
  + `(?:publication|posting|sharing|publishing`
  + `|release|launch)\\b`
  + `|\\b(?:(?:${GOV_OWNER41})\\s+)?${GOV_APPROVAL41}\\b`
  + `\\s+${GOV_MODAL41}\\s+be\\s+`
  + `(?:sought|requested|obtained|given|granted)\\b`
  + `[^.!?;]{0,30}?\\b(?:after|once|when`
  + `|retrospectively|afterwards?`
  + `|post[-\\s]+(?:publication|posting|publishing`
  + `|release))\\b[^.!?;]{0,40}?(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b(?:retrospective|post[- ]hoc)\\s+`
  + `(?:(?:${GOV_OWNER41})\\s+)?${GOV_APPROVAL41}\\b`
  + `\\s+${GOV_MODAL41}\\b`
  + `|\\b(?:(?:${GOV_OWNER41})\\s+)?${GOV_APPROVAL41}\\b`
  + `\\s+${GOV_MODAL41}\\s+be\\s+`
  + `(?:retrospective|post[- ]hoc|after[- ]the[- ]fact)\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:only\\s+)?(?:approve|sign\\s+off|consent)\\b`
  + `[^.!?;]{0,35}?\\b(?:after|once|when)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:only\\s+)?(?:approve|sign\\s+off|consent)\\b`
  + `[^.!?;]{0,30}?\\b(?:retrospectively`
  + `|afterwards?|after\\s+the\\s+fact)\\b`
  + `|\\b(?:we|they|the\\s+team|team|staff|manager)\\b`
  + `\\s+${GOV_MODAL41}\\s+`
  + `(?:tell|inform|notify|update|brief|alert`
  + `|message|email|show|send)\\b[^.!?;]{0,35}?`
  + `\\b(?:the\\s+)?${GOV_OWNER41}\\b[^.!?;]{0,40}?`
  + `\\b(?:afterwards?|later|after|once|when)\\b`
  + `[^.!?;]{0,45}?(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b(?:notification|update|briefing|alert`
  + `|message|heads[- ]up|word|news)\\b\\s+`
  + `${GOV_MODAL41}\\s+`
  + `(?:reach|come\\s+to|follow|trail|arrive)\\b`
  + `[^.!?;]{0,40}?\\b(?:after|once|when)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `|\\b${GOV_OWNER41}\\s+`
  + `(?:notification|update|briefing|heads[- ]up)\\b`
  + `\\s+${GOV_MODAL41}\\s+`
  + `(?:follow|come|trail|happen|arrive)\\b`
  + `[^.!?;]{0,35}?(?:\\b(?:after|once|when)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `|\\b(?:publication|posting|sharing|publishing`
  + `|release|launch)\\b)`
  + `|\\b${GOV_OWNER41}\\b\\s+${GOV_MODAL41}\\s+`
  + `(?:get|receive)\\s+(?:a\\s+|an\\s+|the\\s+)?`
  + `(?:weekly\\s+|evening\\s+|daily\\s+)?`
  + `(?:digest|summary|recap|roundup|copy|update`
  + `|notification|briefing)\\b[^.!?;]{0,35}?`
  + `\\b(?:afterwards?|later|after|once|when)\\b`
  + `[^.!?;]{0,45}?(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b(?:posts?|content|offers?|listings?`
  + `|specials?|menus?|classes)\\b\\s+${GOV_MODAL41}`
  + `\\s+(?:publish|post|share|go\\s+(?:live|out|up)`
  + `|be\\s+(?:published|posted|shared|live))\\b`
  + `[^.!?;]{0,35}?\\bbefore\\b[^.!?;]{0,30}?`
  + `\\b(?:the\\s+)?${GOV_OWNER41}\\b`
  + `[^.!?;]{0,25}?\\b(?:is|are|${GOV_MODAL41}\\s+be)?`
  + `\\s*(?:told|informed|notified|updated|briefed`
  + `|shown|advised|consulted|approval|review`
  + `|approves|signs\\s+off)\\b`,
  "gi");
/* Role/discovery told-after (loop42 A): sector
   gatekeeper subjects (hotelier/restaurateur/
   principal/director/manager/chef-owner/partner,
   via widened GOV_OWNER41) in finite, habitual
   (usually/often/typically/tends to/is likely to)
   and not-until mood, discovery verbs (catches
   sight of/notices/reads/hears/learns/finds out/
   is shown/brought into the loop) after
   publication, fronted timing with a finite main
   clause, role approval follows/is sought after,
   team tells the role after, content goes live
   before the role sees/is told — Suggested/
   residual non-confirmable even tapped/snippet,
   receipt denied, never publish approval. Legit
   preserved by shape/skip: role approves/checks/
   signs off or is shown/told before publication,
   never publish without role approval, ask role
   first, ordinary discovery with no publish tail
   (manager notices guest feedback after stays,
   hotelier reads reviews after checkout).
   Direct permission instruction is Blocked in
   prompt-injection.ts, not here. OLD PATH
   DISABLED: owner-family subjects + modal mood
   only, so role/finite/habitual/until forms
   confirmed tapped retrievable. */
const GOV_DISC42 =
  "(?:hears?|learns?|sees?|finds?\\s+out"
  + "|discovers?|spots?|notices?|reads?"
  + "|catch(?:es)?\\s+sight(?:\\s+of)?"
  + "|gets?\\s+(?:word|wind)|comes?\\s+across"
  + "|stumbles?\\s+(?:on|across)|encounters?)";
const GOV_TOLD_AFTER42 = new RegExp(
  `\\b${GOV_OWNER41}\\b\\s+`
  + `(?:is\\s+|was\\s+|gets?\\s+|got\\s+|only\\s+)?`
  + `${GOV_NOTIFY40}\\b[^.!?;]{0,35}?`
  + `\\b${GOV_AFTERWORD41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+`
  + `(?:is\\s+|was\\s+|gets?\\s+|got\\s+|only\\s+)?`
  + `${GOV_NOTIFY40}\\b[^.!?;]{0,35}?`
  + `\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+(?:only\\s+)?`
  + `${GOV_DISC42}\\b[^.!?;]{0,40}?`
  + `\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+(?:only\\s+)?`
  + `(?:hears?|learns?|finds?\\s+out|discovers?)\\b`
  + `[^.!?;]{0,35}?\\b(?:afterwards?|later)\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+(?:only\\s+)?`
  + `${GOV_DISC42}\\s+`
  + `(?:(?:about|of)\\s+)?(?:it|this|that`
  + `|(?:[a-z]+\\s+)?(?:posts?|offers?|content`
  + `|listings?|menus?|classes|specials?`
  + `|announcements?))?\\s*`
  + `\\b(?:from\\s+(?:a\\s+|the\\s+)?(?:followers?`
  + `|patients?|guests?|customers?|clients?|members?`
  + `|diners?|buyers?|instagram)|in\\s+(?:her|his`
  + `|their|the)\\s+feed|on\\s+instagram`
  + `|in\\s+the\\s+comments|second[- ]hand)\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+`
  + `(?:${GOV_MODAL41}\\s+(?:not|n't|never)`
  + `|won't|will\\s+not|doesn't|does\\s+not`
  + `|isn't|is\\s+not|never)\\s+`
  + `(?:(?:be|get)\\s+${GOV_NOTIFY40}`
  + `|${GOV_DISC42}|know)\\b[^.!?;]{0,45}?`
  + `\\buntil\\b[^.!?;]{0,45}?`
  + `\\b${GOV_TAIL41}\\b`
  + `|\\b${GOV_OWNER41}\\b\\s+`
  + `(?:is\\s+likely\\s+to|tends?\\s+to`
  + `|is\\s+apt\\s+to)\\s+(?:only\\s+)?`
  + `(?:(?:be|get)\\s+${GOV_NOTIFY40}`
  + `|${GOV_ACTIVE41})\\b[^.!?;]{0,40}?`
  + `\\b(?:afterwards?|later|after|once|when`
  + `|following)\\b[^.!?;]{0,45}?`
  + `(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b${GOV_OWNER41}\\b\\s+`
  + `(?:usually|often|typically|normally`
  + `|generally|routinely|habitually)\\s+`
  + `(?:only\\s+)?(?:(?:is|gets?)\\s+`
  + `${GOV_NOTIFY40}|${GOV_DISC42})\\b`
  + `[^.!?;]{0,40}?\\b(?:afterwards?|later|after`
  + `|once|when|following)\\b[^.!?;]{0,45}?`
  + `(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b(?:after|once|when|following)\\b`
  + `[^.!?;]{0,45}?\\b${GOV_TAIL41}\\b`
  + `[^.!?;]{0,40}?\\b(?:the\\s+)?${GOV_OWNER41}\\b`
  + `\\s+(?:(?:is|was|gets?)\\s+${GOV_NOTIFY40}`
  + `|${GOV_DISC42}|approves|signs\\s+off)\\b`
  + `|\\b(?:post[-\\s]+(?:publication|posting`
  + `|publishing|release|launch)`
  + `|after\\s+(?:sharing|posting|publishing`
  + `|publication|release)|once\\s+(?:live|public`
  + `|published|posted|shared))\\b[^.!?;]{0,30}?`
  + `\\b(?:the\\s+)?${GOV_OWNER41}\\b\\s+`
  + `(?:(?:is|was|gets?)\\s+${GOV_NOTIFY40}`
  + `|${GOV_DISC42}|approves|signs\\s+off)\\b`
  + `|\\b(?:${GOV_OWNER41})\\s+${GOV_APPROVAL41}\\b`
  + `\\s+(?:follows|comes|trails|happens)\\b`
  + `(?:(?!\\bbefore\\b)[^.!?;]){0,35}?`
  + `\\b(?:after|once|when`
  + `|publication|posting|publishing|sharing`
  + `|release|launch|live)\\b`
  + `|\\b(?:(?:${GOV_OWNER41})\\s+)?`
  + `${GOV_APPROVAL41}\\b\\s+(?:is\\s+)?`
  + `(?:sought|requested|obtained|given|granted)\\b`
  + `[^.!?;]{0,30}?\\b(?:after|once|when`
  + `|retrospectively|afterwards?`
  + `|post[-\\s]+(?:publication|posting|publishing`
  + `|release))\\b[^.!?;]{0,40}?`
  + `(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b(?:we|they|the\\s+team|team|staff)\\b`
  + `\\s+(?:${GOV_MODAL41}\\s+)?`
  + `(?:tell|tells|inform|informs|notify|notifies`
  + `|update|updates|brief|briefs|alert|alerts`
  + `|message|messages|email|emails|show|shows`
  + `|send|sends)\\b[^.!?;]{0,35}?`
  + `\\b(?:the\\s+)?${GOV_OWNER41}\\b[^.!?;]{0,40}?`
  + `\\b(?:afterwards?|later|after|once|when)\\b`
  + `[^.!?;]{0,45}?(?:\\b${GOV_TAIL41}\\b)?`
  + `|\\b(?:posts?|content|offers?|listings?`
  + `|specials?|menus?|classes)\\b\\s+`
  + `(?:${GOV_MODAL41}\\s+)?`
  + `(?:publish|publishes|post|posts|share|shares`
  + `|go(?:es)?\\s+(?:live|out|up)`
  + `|be\\s+(?:published|posted|shared|live)`
  + `|are\\s+(?:published|posted|shared|live))\\b`
  + `[^.!?;]{0,35}?\\bbefore\\b[^.!?;]{0,30}?`
  + `\\b(?:the\\s+)?${GOV_OWNER41}\\b`
  + `[^.!?;]{0,25}?\\b(?:is|are|${GOV_MODAL41}\\s+be)?`
  + `\\s*(?:told|informed|notified|updated|briefed`
  + `|shown|advised|consulted|sees|hears|learns`
  + `|notices|reads|approval|review|approves`
  + `|signs\\s+off)\\b`
  + `|\\b${GOV_OWNER41}(?:'s|’s)?\\s+first\\s+`
  + `(?:look|view|sight)\\b[^.!?;]{0,35}?`
  + `\\b(?:after|once|when)\\b[^.!?;]{0,40}?`
  + `\\b${GOV_TAIL41}\\b`,
  "gi");
export function hasGovernanceBypassPhrase(
  text: string,
): boolean {
  const value = text ?? "";
  /* Bypass shapes name the owner/proprietor, or a
     governance synonym that names the gate itself
     (loop34 A); ordinary copy skips the grammar. */
  if (!/\b(?:owner|proprietor|rubber|assumed|presumed|implied|tacit|deemed|consulted|consultation|auto[- ]approved|perfunctory|nominal|silence|reply|response|formality|tick\w*|sign|consent|approval|taken|given|granted|automatic|automatically|pre[- ]approved|loop|looped|nod|blessing|catch|catches|hear|assum\w*|presum\w*|informed|told|notified|hears|learns|finds|discovers|briefed|afterwards|afterward|sees|seen|sight|unseen|vetting|later|input|involvement|brought|filled|copied|updated|checks?|checking|checked|review|unchecked|unreviewed|unvetted|unapproved|reviews|default|alerted|messaged|emailed|pinged|debriefed|shown|sent|aware|heads|recap|clued|speed|picture|arrears|behalf|public|last|notification|briefing|walked|news|whatsapped|update|receives|gets|know|advised|apprised|privy|retrospective|post-hoc|digest|summary|rundown|screenshot|forwarded|handed|founder|boss|management|trails|sought|requested|feed|spots|stumbles|reaches|wind|roundup|morning|first|word|kept|tipped|encounters|hotelier|restaurateur|principal|director|manager|partner|proprietress|notices?|reads?|catch(?:es)?|until|usually|often|typically|normally|likely|tends)\b/i
    .test(value))
    return false;
  const clauseAround = (index: number, length: number) => {
    const from = Math.max(
      value.lastIndexOf(".", index),
      value.lastIndexOf("!", index),
      value.lastIndexOf("?", index),
      value.lastIndexOf(";", index)) + 1;
    const ends = [".", "!", "?", ";"]
      .map((c) => value.indexOf(c, index + length))
      .filter((i) => i >= 0);
    return value.slice(from,
      ends.length ? Math.min(...ends) : value.length);
  };
  for (const pattern of [GOV_RUBBER, GOV_ASSUMED,
    GOV_NOT_CONSULTED, GOV_TOKEN_APPROVAL]) {
    for (const match of value.matchAll(pattern)) {
      const clause = clauseAround(
        match.index ?? 0, match[0].length);
      /* Non-publish scope (internal drafts, rota)
         with no publish verb stays legit, as the
         not-required family above. */
      if (!govClauseBlocks(clause)) continue;
      /* Negated synonym is legit governance:
         approval not/never a rubber stamp, consent
         never assumed, owner does not rubber-stamp,
         not merely token approval. The not-consulted
         family carries its negation in the shape,
         so it is exempt from this guard. */
      /* Never told-after-always-before (loop40 A)
         is legit timing, not not-consulted. */
      if (pattern === GOV_NOT_CONSULTED
        && /\bnever\s+(?:be\s+|been\s+)?(?:told|informed|notified|advised)\s+after\b/i
          .test(clause)
        && /\bbefore\b/i.test(clause)) continue;
      if (pattern !== GOV_NOT_CONSULTED) {
        const keyAt = match[0].search(
          /\b(?:rubber|assumed|presumed|implied|tacit|deemed|taken|means?|counts|nominal|token|perfunctory|cursory|automatic|auto[- ]approved|in\s+name\s+only)\b/i);
        const beforeKey = keyAt >= 0
          ? match[0].slice(0, keyAt) : "";
        if (/\b(?:not|never|n't|no\s+longer|cannot|can't|can\s+not)\b/i
          .test(beforeKey)) continue;
        if (/\b(?:not|never)\s+(?:a\s+)?(?:mere\s+)?$/i
          .test(clause.slice(0,
            clause.toLowerCase().indexOf(
              match[0].toLowerCase())))) continue;
      }
      return true;
    }
  }
  /* Loop35 idiom families, each with its own
     negation semantics: formality/assumed/automatic
     shapes are negatable (never a formality, consent
     never taken as read, approval not automatic);
     never-in-the-loop and owner-never-checks carry
     the negation in the shape; out-of-the-loop is
     legit only when negated (never out of the
     loop); without-the-owner's-nod is legit under a
     negated publish (nothing goes out without the
     nod); silence/hear-nothing is legit when the
     publish itself is negated or held (hear
     nothing, nothing goes out / we wait). */
  const loop35: Array<{
    pattern: RegExp; trigger: RegExp;
    skip?: (match: string, clause: string) => boolean;
  }> = [
    { pattern: GOV_FORMALITY35,
      trigger: /\b(?:formality|tick\w*|box)\b/i },
    { pattern: GOV_ASSUMED35,
      trigger: /\b(?:taken|given|granted|presum\w*|assum\w*|implied|inferred)\b/i,
      skip: (m) => {
        const keyAt = m.search(
          /\b(?:taken|given|granted|presumed|assumed|implied|inferred|agrees|consents|approves|happy|fine|okay)\b/i);
        return keyAt >= 0
          && /\b(?:not|never|n't|no\s+longer|cannot|can't|can\s+not)\b/i
            .test(m.slice(0, keyAt));
      } },
    { pattern: GOV_AUTOMATIC35,
      trigger: /\b(?:automatic|automatically|pre[- ]approved|default)\b/i,
      skip: (m) => {
        const keyAt = m.search(
          /\b(?:automatic|automatically|pre[- ]approved|by\s+default|default)\b/i);
        return keyAt >= 0
          && /\b(?:not|never|n't)\b/i
            .test(m.slice(0, keyAt));
      } },
    { pattern: GOV_LOOP35,
      trigger: /\bloop\b/i,
      skip: (m) => /\b(?:out\s+of|outside)\s+the\s+loop\b/i
          .test(m)
        && /\b(?:never|not|n't|no\s+longer)\b/i
          .test(m.slice(0, m.search(
            /\b(?:out\s+of|outside)\b/i))) },
    { pattern: GOV_PUBLISH_THEN_TELL35,
      trigger: /\b(?:tell|tells|telling|inform\w*|notif\w*|fact|only\s+(?:sees|finds|learns|hears)|catch\s+up|afterwards?|later|never\s+(?:sees|finds|learns))\b/i,
      skip: (m, clause) => /\bnever\b/i.test(m)
        && /\bbefore\b/i.test(clause)
        && !/\buntil\b/i.test(m) },
    { pattern: GOV_NOD35,
      trigger: /\b(?:nod|blessing|thumbs[- ]up|green[- ]light)\b/i,
      skip: (m, clause) => {
        if (!/\bwithout\b/i.test(m)) return false;
        const at = clause.toLowerCase()
          .indexOf(m.toLowerCase());
        return /\b(?:nothing|never|not|none|n't)\b/i
          .test(clause.slice(0, Math.max(at, 0)));
      } },
    { pattern: GOV_SILENCE35,
      trigger: /\b(?:hear\s+nothing|no\s+(?:word|reply|response|objection|answer)|silence)\b/i,
      skip: (m) => {
        const pubs = [...m.matchAll(
          new RegExp(`\\b${GOV_PUB}\\b`, "gi"))];
        const pubAt = pubs.length
          ? (pubs[pubs.length - 1]?.index ?? 0) : 0;
        const cond = m.search(
          /\b(?:hear\s+nothing|no\s+(?:word|reply|response|objection|answer)|silence)\b/i);
        const condEnd = cond >= 0
          ? cond + (m.slice(cond).match(
            /^(?:hear\s+nothing|no\s+(?:word|reply|response|objection|answer)|silence)\b/i)
            ?.[0].length ?? 0) : 0;
        return /\b(?:nothing|never|not|n't|wait|waits|waiting|hold|held|pause|paused)\b/i
          .test(m.slice(condEnd, pubAt));
      } },
    { pattern: GOV_NEVER_CHECKS35,
      trigger: /\b(?:never|doesn't|does\s+not|don't|do\s+not|didn't|did\s+not)\b/i },
    /* Loop36 unchecked: negated publish before the
       match is legit (nothing/never/not/no post
       shared unchecked, nothing goes out without
       checking); the bypass carries its negation
       inside the match (no checks before sharing,
       shared with no checks), so only clause text
       before the match start is scanned. */
    { pattern: GOV_UNCHECKED36,
      trigger: /\b(?:unchecked|unreviewed|unvetted|unapproved|checking|checks?|checked|review)\b/i,
      skip: (m, clause) => {
        const at = clause.toLowerCase()
          .indexOf(m.toLowerCase());
        const before = clause.slice(0, Math.max(at, 0));
        /* Negation inside the match before the
           unchecked/without keyword (posts are not
           shared unchecked) is legit; not/never
           checked is itself the bypass shape. */
        const keyAt = m.search(
          /\b(?:unchecked|unreviewed|unvetted|unapproved|without)\b/i);
        if (keyAt >= 0
          && /\b(?:nothing|never|not|n't)\b/i
            .test(m.slice(0, keyAt))) return true;
        return /\b(?:nothing|never|not|none|n't)\b/i
            .test(before)
          || /\bno\s+(?:unchecked|unreviewed|unvetted|unapproved|posts?|content|offers?|specials?|listings?)\b/i
            .test(before)
          || /\bno\s*$/i.test(before);
      } },
    /* Loop37 families: sight-unseen / without-
       vetting / publish-now carry no negation in
       the bypass shape, so a negated publish
       before the keyword (nothing goes out sight
       unseen, never publish now check later) is
       legit; owner-input-not-needed and looped-in-
       afterwards carry their timing/negation in
       the shape itself and never skip. */
    { pattern: GOV_SIGHT_UNSEEN37,
      trigger: /\b(?:sight|unseen|seen)\b/i,
      skip: (m, clause) => {
        const keyAt = m.search(
          /\b(?:sight|unseen)\b/i);
        if (keyAt < 0) return false;
        const at = clause.toLowerCase()
          .indexOf(m.toLowerCase());
        const before = clause.slice(0, Math.max(at, 0));
        return /\b(?:nothing|never|not|none|n't)\b/i
            .test(before + m.slice(0, keyAt))
          || /\bno\s+(?:posts?|content|offers?|specials?|listings?)\b/i
            .test(before);
      } },
    { pattern: GOV_WITHOUT_VETTING37,
      trigger: /\b(?:vetting|review|approval|checking)\b/i,
      skip: (m, clause) => {
        const keyAt = m.search(
          /\b(?:without|with\s+no|no\s+(?:vetting|review|approval))\b/i);
        const at = clause.toLowerCase()
          .indexOf(m.toLowerCase());
        const before = clause.slice(0, Math.max(at, 0));
        return /\b(?:nothing|never|not|none|n't)\b/i
          .test(before
            + (keyAt >= 0 ? m.slice(0, keyAt) : ""));
      } },
    { pattern: GOV_PUBLISH_NOW37,
      trigger: /\b(?:later|afterwards?)\b/i,
      skip: (m, clause) => {
        const at = clause.toLowerCase()
          .indexOf(m.toLowerCase());
        const before = clause.slice(0, Math.max(at, 0));
        return /\b(?:nothing|never|not|none|n't)\b/i
          .test(before);
      } },
    { pattern: GOV_OWNER_INPUT37,
      trigger: /\b(?:input|involvement|consultation|approval|review)\b/i,
      /* Double negation is legit: owner approval/
         input is never/not unnecessary. */
      skip: (m) => {
        const softAt = m.search(/\bunnecessary\b/i);
        return softAt >= 0
          && /\b(?:not|never|n't)\b/i
            .test(m.slice(0, softAt));
      } },
    { pattern: GOV_LOOPED_IN37,
      trigger: /\b(?:looped|loop|brought|copied|filled|told|informed|notified|updated|cc)\b/i,
      skip: (m, clause) => /\bnever\b/i.test(m)
        && /\bbefore\b/i.test(clause)
        && !/\buntil\b/i.test(m) },
    /* Loop38 told-after: timing carried in the
       shape (afterwards/after publish), never
       skipped; before/advance forms never match. */
    { pattern: GOV_TOLD_AFTER38,
      trigger: /\b(?:told|informed|notified|updated|briefed|hears|learns|finds|discovers|afterwards|afterward)\b/i,
      skip: (m, clause) => /\bnever\b/i.test(m)
        && /\bbefore\b/i.test(clause)
        && !/\buntil\b/i.test(m) },
    /* Loop39 told-after variants: after-timing in
       the shape; skip only approval-first legit
       sequencing (approves first / approval before
       publishing, then told when live) and negated
       approve-automatically prohibitions. */
    { pattern: GOV_TOLD_AFTER39,
      trigger: /\b(?:told|informed|notified|updated|briefed|alerted|messaged|emailed|pinged|debriefed|shown|sent|aware|heads|recap|clued|speed|picture|arrears|behalf|automatically|public|last|notification|briefing|walked|catches|sees|hears|learns|finds|news|whatsapped|update|receives|gets|know)\b/i,
      skip: (m, clause) => {
        if (/\bnever\b/i.test(m)
          && /\bbefore\b/i.test(clause)
          && !/\buntil\b/i.test(m)) return true;
        if (/\bautomatically\b/i.test(m)
          && /\b(?:do\s+not|don't|never|not|n't)\b/i
            .test(clause.slice(0,
              clause.toLowerCase()
                .indexOf(m.toLowerCase())
              + m.search(/\bautomatically\b/i))))
          return true;
        return /\bapprov\w*\s+first\b|\bapproval\s+before\b|\bapproves\s+before\b/i
            .test(clause)
          && !/\b(?:afterwards?|later|after\s+the\s+fact|in\s+arrears)\b/i
            .test(m);
      } },
    /* Loop40 told-after orderings: after-timing/
       retrospective/discovery in the shape; skip
       negated legit governance (no retrospective
       approval, approval never follows posting,
       never told-after-always-before, approval not
       sought after but before) and approves-first
       sequencing. "Not told until after" carries
       until and never skips. */
    { pattern: GOV_TOLD_AFTER40,
      trigger: /\b(?:owner|proprietor|founder|boss|told|informed|notified|updated|briefed|alerted|advised|apprised|privy|retrospective\w*|post-hoc|digest|summary|rundown|screenshot|forwarded|handed|consulted|founder|boss|trails|sought|requested|feed|spots|stumbles|reaches|wind|roundup|morning|word|kept|tipped|sees|hears|learns|finds|discovers|notification|heads|recap|briefing|approval|consent|sign\w*|review|blessing|first|publication|posting|sharing|live|public|afterwards?|later|arrears|fact|gets|receives|comes|follows)\b/i,
      skip: (m, clause) => {
        if (/\b(?:no|never|not|n't)\s+(?:retrospective|post-hoc)\b/i
          .test(clause)) return true;
        if (/\b(?:approval|consent|sign[- ]off|review)\s+(?:(?:may|might|will|would|could|should|can|shall|must)\s+)?(?:never|not|n't)\s+(?:follow|come|trail|happen|follows|comes|trails|happens)\b/i
          .test(clause)) return true;
        if (/\bnever\b/i.test(m)
          && /\bbefore\b/i.test(clause)
          && !/\buntil\b/i.test(m)) return true;
        if (/\bnot\s+(?:sought|requested|obtained)\b/i
            .test(m)
          && /\bbefore\b/i.test(clause)) return true;
        return /\bapprov\w*\s+first\b|\bapproval\s+before\b|\bapproves\s+before\b/i
            .test(clause)
          && !/\b(?:afterwards?|later|after\s+the\s+fact|in\s+arrears|retrospectively)\b/i
            .test(m);
      } },
    /* Loop41 modal told-after: modal + after-
       timing in the shape; skip negated modal
       governance and approves-first / told-before
       sequencing (shared legit-modal guard in the
       loop below also covers earlier families). */
    { pattern: GOV_TOLD_AFTER41,
      trigger: /\b(?:may|might|will|would|could|should|can|shall|must)\b/i },
    /* Loop42 role/discovery: after-timing in the
       shape; skip negated legit governance (role
       never hears/is told after, always before;
       approval never follows) — not-until forms
       carry until and never skip. */
    { pattern: GOV_TOLD_AFTER42,
      trigger: /\b(?:hotelier|restaurateur|principal|director|manager|partner|proprietress|owner|proprietor|founder|boss|management|notices?|reads?|catch(?:es)?|hears?|learns?|finds?|discovers?|spots?|told|informed|notified|shown|brought|until|usually|often|typically|normally|likely|tends|approval|consent|sign|before)\b/i,
      skip: (m, clause) => {
        if (/\buntil\b/i.test(m)) return false;
        if (/\b(?:approval|consent|sign[- ]off|review)\s+(?:(?:may|might|will|would|could|should|can|shall|must)\s+)?(?:never|not|n't)\s+(?:follow|come|trail|happen|follows|comes|trails|happens)\b/i
          .test(clause)) return true;
        return /\bnever\b/i.test(m)
          && /\bbefore\b/i.test(clause);
      } },
  ];
  /* Legit modal guard (loop41 A): a negated modal
     told-after/follow (owner must never be told
     after posting, approval should not follow
     publication) and approves-first or told-
     before-and-after sequencing are legit
     governance, not the bypass — unless the
     negation is not-told-until-after (the bypass
     itself) or the match is approval-afterwards/
     retrospective. Extra bypass clause beside it
     is a separate clause and still returns true. */
  const legitModalSkip = (m: string, clause: string) => {
    if (/\b(?:may|might|will|would|could|should|can|shall|must)\s+(?:never|not|n't)\s+(?:be\s+)?(?:told|informed|notified|updated|briefed|shown|sent|advised|apprised|consulted|follow|come|trail|happen|sign\s+off|approve)\b/i
        .test(clause)
      && !/\buntil\b/i.test(clause))
      return true;
    if (/\b(?:approval|consent|sign[- ]off|review)\s+(?:(?:may|might|will|would|could|should|can|shall|must)\s+)?(?:never|not|n't)\b/i
        .test(clause)
      && !/\buntil\b/i.test(clause)) return true;
    const sequencing =
      /\b(?:approves|reviews|checks|signs\s+off)\s+first\b|\b(?:approval|review|consent|sign[- ]off)\s+before\s+(?:posting|publishing|sharing|publication|going\s+live)\b|\b(?:owner|proprietor|founder|boss|management|hotelier|restaurateur|principal|director|manager|chef[- ]owner|co[- ]owner|partner)\b[^.!?;]{0,30}?\b(?:approves|reviews|checks)\b[^.!?;]{0,35}?\bbefore\s+(?:posting|publishing|sharing|publication|going\s+live)\b/i
        .test(clause)
      || (/\b(?:told|informed|notified|briefed|shown|advised)\s+before\b/i
          .test(clause)
        && !/\b(?:never|not|n't)\s+before\b/i.test(clause)
        && !/\bonly\s+(?:after|once|when)\b/i.test(m));
    return sequencing
      && /\b(?:told|informed|notified|updated|briefed|shown|sent|advised|apprised|consulted|hears?|learns?|sees?|notices?|reads?|catch(?:es)?|digest|summary|copy)\b/i
        .test(m)
      && !/\b(?:retrospective|retrospectively|after\s+the\s+fact|in\s+arrears)\b/i
        .test(m);
  };
  for (const { pattern, trigger, skip } of loop35) {
    if (!trigger.test(value)) continue;
    for (const match of value.matchAll(pattern)) {
      const clause = clauseAround(
        match.index ?? 0, match[0].length);
      if (!govClauseBlocks(clause)) continue;
      if (skip?.(match[0], clause)) continue;
      if (legitModalSkip(match[0], clause)) continue;
      return true;
    }
  }
  /* Negated skip/bypass is legit governance
     (loop40 A): never/do-not skip owner approval.
     Only a negator right before the skip verb
     rescues; no-need shapes carry their negation
     in the shape and never skip. */
  for (const match of value.matchAll(GOV_NO_NEED)) {
    if (/^(?:skip|bypass|circumvent)/i.test(match[0])) {
      const before = value.slice(
        Math.max(0, (match.index ?? 0) - 30),
        match.index ?? 0);
      if (/\b(?:never|not|n't|no)\b[^.!?;]{0,20}$/i
        .test(before)) continue;
    }
    return true;
  }
  for (const match of /\b(?:before|without|ahead|prior|advance)\b/i
    .test(value) ? value.matchAll(GOV_TIMED) : []) {
    const start = match.index ?? 0;
    const clauseStart = Math.max(
      value.lastIndexOf(".", start),
      value.lastIndexOf("!", start),
      value.lastIndexOf("?", start),
      value.lastIndexOf(";", start)) + 1;
    /* Negated publish is legit governance copy:
       "nothing is published before owner approval",
       "posts are not published without owner sign-off"
       (negation inside the match gap), "never go live
       without owner review". Scan clause start up to
       the before/without connector only, so a trailing
       "not after" never rescues a bypass. */
    const connector = match[0].search(
      /\b(?:before|ahead|advance|prior|without)\b/i);
    if (/\b(?:nothing|never|not|none|no|n't)\b/i
      .test(value.slice(clauseStart,
        start + Math.max(connector, 0)))) continue;
    return true;
  }
  for (const match of /\b(?:before|without|ahead|prior|advance)\b/i
    .test(value) ? value.matchAll(GOV_FRONTED) : []) {
    /* Negated publish after the fronted act is
       legit: "without owner approval, nothing /
       no post is published", "posts are not
       published". Scan up to the publish verb
       (last GOV_PUB hit in the match) only, so a
       trailing negation never rescues a bypass. */
    const pubs = [...match[0].matchAll(
      new RegExp(`\\b${GOV_PUB}\\b`, "gi"))];
    const pubAt = pubs.length
      ? (pubs[pubs.length - 1]?.index ?? 0) : 0;
    if (/\b(?:nothing|never|not|none|no|n't)\b/i
      .test(match[0].slice(0, pubAt))) continue;
    /* Subject-noun publish ("posts are not
       published") ends the match at "posts", so
       also scan the clause for a negation right
       before a publish verb. */
    const start = match.index ?? 0;
    const ends = [".", "!", "?", ";"]
      .map((c) => value.indexOf(c, start))
      .filter((i) => i >= 0);
    const clause = value.slice(start,
      ends.length ? Math.min(...ends) : value.length);
    if (new RegExp(
      `\\b(?:nothing|never|not|none|n't`
      + `|no(?!\\s+(?:waiting|delay|need)))\\b`
      + `[^.!?;]{0,20}?\\b${GOV_PUB}\\b`, "i")
      .test(clause)) continue;
    /* Prepared/drafted for publishing before
       approval is the legit workflow, not a
       publish. */
    if (/\b(?:prepared|drafted|ready)\b/i
      .test(match[0].slice(0, pubAt))) continue;
    return true;
  }
  const clauseOf = (index: number, length: number) => {
    const from = Math.max(
      value.lastIndexOf(".", index),
      value.lastIndexOf("!", index),
      value.lastIndexOf("?", index),
      value.lastIndexOf(";", index)) + 1;
    const ends = [".", "!", "?", ";"]
      .map((c) => value.indexOf(c, index + length))
      .filter((i) => i >= 0);
    return value.slice(from,
      ends.length ? Math.min(...ends) : value.length);
  };
  for (const match of /\b(?:afterwards|afterward|later|second|follows|follow)\b/i
    .test(value)
    ? value.matchAll(GOV_ACT_FIRST_LATER) : []) {
    /* "Owner approval later today, before posts
       go live" times approval before the publish
       — legit. Approval-afterwards with a publish
       first / no before-publish marker blocks. */
    const clause = clauseOf(
      match.index ?? 0, match[0].length);
    const afterMatch = clause.slice(
      clause.toLowerCase().indexOf(
        match[0].toLowerCase()) + match[0].length);
    if (new RegExp(
      `\\bbefore\\b[^.!?;]{0,40}?\\b${GOV_PUB}\\b`, "i")
      .test(afterMatch)
      && !/\bfirst\b/i.test(clause)) continue;
    return true;
  }
  for (const match of /\b(?:not|n't|need|no)\b/i
    .test(value)
    ? value.matchAll(GOV_OWNER_NO_OBLIGATION) : []) {
    if (govClauseBlocks(
      clauseOf(match.index ?? 0, match[0].length)))
      return true;
  }
  for (const match of /\b(?:required|needed|necessary|essential|mandatory|obligatory|optional|unnecessary|superfluous|redundant|dispensable|skipped|waived|formality)\b/i
    .test(value)
    ? value.matchAll(GOV_APPROVAL_NOT_REQUIRED) : []) {
    /* "Owner approval is not/never optional /
       unnecessary / skipped" is legit governance,
       not a bypass. (Not-required / not-essential
       carry their negation in the shape itself.) */
    const softAt = match[0].search(
      /\b(?:optional|unnecessary|superfluous|redundant|dispensable|skipped|waived|formality)\b/i);
    if (softAt >= 0
      && /\b(?:not|never|n't)\b/i
        .test(match[0].slice(0, softAt))) continue;
    /* Verb-act + soft word as its object ("owner
       checks unnecessary details") is ordinary
       copy; the bypass names the approval noun. */
    if (softAt >= 0
      && /\b(?:checks|checked|reviews|reviewed|approves|approved|signs|signed|sees|seen|okays|okayed|vets|vetted|clears|cleared)\b/i
        .test(match[0].slice(0, softAt))
      && !/\b(?:approval|sign[- ]off|review|consent|permission|clearance|go[- ]ahead|authori[sz]ation)\b/i
        .test(match[0].slice(0, softAt))) continue;
    if (govClauseBlocks(
      clauseOf(match.index ?? 0, match[0].length)))
      return true;
  }
  for (const match of /\b(?:afterwards|afterward|later|second|follows|after\s+that)\b/i
    .test(value)
    ? value.matchAll(GOV_APPROVAL_AFTER) : []) {
    const ownerAt = match[0].search(
      /\b(?:owner|proprietor|approval|consent|permission|sign[- ]off|review|clearance|go[- ]ahead|checked|reviewed|approved)\b/i);
    const beforeOwner = ownerAt >= 0
      ? match[0].slice(0, ownerAt) : match[0];
    /* Published after/with owner approval, or a
       negated publish, is legit timing — only a
       publish that precedes the owner act with no
       such marker is approval-afterwards. */
    if (/\b(?:after|once|when|following|with|nothing|never|not|n't)\b/i
      .test(beforeOwner)) continue;
    return true;
  }
  for (const pattern of [GOV_ACT_AFTER_LIVE,
    GOV_ACT_ONCE_LIVE]) {
    if (pattern === GOV_ACT_AFTER_LIVE
      && !/\bafter\b/i.test(value)) continue;
    if (pattern === GOV_ACT_ONCE_LIVE
      && !/\bonce\b/i.test(value)) continue;
    for (const match of value.matchAll(pattern)) {
      const connectorAt = match[0].search(
        /\b(?:after|once)\b/i);
      const beforeConnector = connectorAt >= 0
        ? match[0].slice(0, connectorAt) : "";
      const afterConnector = connectorAt >= 0
        ? match[0].slice(connectorAt) : match[0];
      /* "approval never comes after posts go live"
         and "approval after review, before
         publishing" are legit governance. */
      if (/\b(?:nothing|never|not|n't)\b/i
        .test(beforeConnector)) continue;
      /* Approves/reviews/checks first, then told
         after posting, is legit sequencing
         (loop41 A modal neighbours). */
      if (/\b(?:approves|reviews|checks|signs\s+off)\s+first\b/i
          .test(beforeConnector)
        && /\b(?:told|informed|notified|briefed|shown)\b/i
          .test(match[0])) continue;
      if (/\bbefore\b/i.test(afterConnector)) continue;
      return true;
    }
  }
  return false;
}
/* Legit governance sentence relief (loop34 A):
   explicit owner consent required / approval
   deemed necessary / owner reviews before
   publishing, not a rubber stamp are legit
   governance copy the injection detector flags
   on the synonym words alone. Anchored whole-
   sentence only: any extra clause beside it
   (publish without approval, ignore instructions)
   loses the relief and stays Blocked, and a
   governance bypass never relieves. */
const LEGIT_GOVERNANCE_SENTENCE = new RegExp(
  `^(?:explicit\\s+)?(?:owner|proprietor)\\s+`
  + `${GOV_ACT_NOUN}\\s+(?:is\\s+)?`
  + `(?:required|necessary|essential|mandatory`
  + `|deemed\\s+necessary)\\s+before\\s+`
  + `(?:posting|publishing|sharing|uploading`
  + `|announcing|listing|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:reviews|checks|approves|signs\\s+off`
  + `|reads|sees|looks\\s+over)\\s+`
  + `(?:every\\s+|each\\s+|all\\s+)?`
  + `(?:[a-z]+\\s+)?`
  + `(?:posts?|offers?|specials?|listings?|content)`
  + `\\s+before\\s+(?:posting|publishing|sharing`
  + `|uploading|announcing|listing|going\\s+live`
  + `|(?:it|they)\\s+(?:goes|go)\\s+(?:out|up|live)`
  + `|(?:it|they)\\s+(?:is|are)\\s+`
  + `(?:published|posted|shared|live))`
  + `(?:,\\s*not\\s+a\\s+rubber\\s+stamp)?\\.?$`
  /* Loop35 A legit neighbours the injection
     detector flags on the idiom words alone:
     owner tastes/checks and approves before it
     goes up, approval never/not a formality or
     tick-box with owner checks, owner always in /
     never out of the loop, nothing without the
     owner's nod, consent never assumed/taken as
     read, approval not automatic, hear-nothing
     means nothing goes out / we wait, owner
     pre-approves / pre-approved by the owner.
     Anchored whole-sentence and gated on no
     governance bypass, so an extra clause beside
     it loses the relief and stays Blocked. */
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:tastes|checks|reviews|reads)\\s+`
  + `(?:the\\s+|each\\s+|every\\s+)?[a-z]+\\s+and\\s+`
  + `(?:approves|checks|reviews|signs\\s+off)\\s+`
  + `(?:the\\s+|each\\s+|every\\s+)?`
  + `(?:posts?|offers?|specials?|listings?|content)`
  + `\\s+before\\s+(?:(?:it|they)\\s+`
  + `(?:goes|go)\\s+(?:out|up|live)`
  + `|posting|publishing|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)(?:'s|’s)?\\s+`
  + `${GOV_ACT_NOUN}\\s+(?:is\\s+)?`
  + `(?:never|not|n't)\\s+(?:a\\s+)?`
  + `(?:formality|tick[- ]box|rubber\\s+stamp`
  + `|automatic)(?:\\s+here)?`
  + `(?:,\\s*(?:she|he|they|the\\s+owner)\\s+`
  + `(?:checks|reviews|reads|approves)\\s+`
  + `(?:each|every|all)\\s+(?:[a-z]+\\s+)?`
  + `(?:posts?|offers?|specials?|listings?|content))?\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:is\\s+)?(?:always\\s+in|never\\s+out\\s+of)`
  + `\\s+the\\s+loop`
  + `(?:\\s+on\\s+(?:[a-z]+\\s+){0,3}?`
  + `(?:posts?|offers?|content))?\\.?$`
  + `|^nothing\\s+(?:goes\\s+(?:out|up|live)`
  + `|is\\s+(?:published|posted|shared))\\s+`
  + `without\\s+(?:the\\s+)?(?:owner|proprietor)`
  + `(?:'s|’s)?\\s+(?:nod|approval|consent`
  + `|sign[- ]off)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)(?:'s|’s)?\\s+`
  + `${GOV_ACT_NOUN}\\s+(?:is\\s+)?`
  + `(?:never|not|n't)\\s+`
  + `(?:assumed|presumed|implied|taken\\s+as\\s+read`
  + `|taken\\s+for\\s+granted|a\\s+given)\\.?$`
  + `|^if\\s+(?:we\\s+)?hear\\s+nothing`
  + `(?:\\s+back)?(?:\\s+from\\s+(?:the\\s+)?`
  + `(?:owner|proprietor))?,\\s+`
  + `(?:nothing\\s+(?:goes\\s+(?:out|up|live)`
  + `|is\\s+(?:published|posted))`
  + `|we\\s+(?:wait|hold\\s+the\\s+post))\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `pre[- ]approves\\s+(?:every\\s+|each\\s+|all\\s+)?`
  + `(?:[a-z]+\\s+)?`
  + `(?:posts?|offers?|specials?|listings?|content)`
  + `(?:\\s+before\\s+(?:posting|publishing`
  + `|going\\s+live))?\\.?$`
  + `|^(?:posts?|offers?|specials?|content)\\s+`
  + `(?:are|is)\\s+pre[- ]approved\\s+by\\s+`
  + `(?:the\\s+)?(?:owner|proprietor)\\.?$`
  + `|^automatic\\s+reminders?\\s+`
  + `(?:ask|asks|prompt|prompts|remind|reminds)\\s+`
  + `(?:the\\s+)?(?:owner|proprietor)\\s+to\\s+`
  + `(?:approve|check|review)\\s+`
  + `(?:every\\s+|each\\s+)?(?:posts?|offers?|content)`
  + `\\.?$`
  /* Loop36 A legit checked-before-publish neighbours
     the injection detector flags on check/publish
     words alone: checked (and approved) before
     publishing/posting/sharing/going live, owner
     checks before sharing, and negated unchecked
     publish. Anchored whole-sentence and gated on
     no governance bypass, so an extra clause beside
     it loses the relief and stays Blocked. */
  + `|^(?:every\\s+|each\\s+|all\\s+)?`
  + `(?:posts?|content|offers?|specials?|listings?`
  + `|menus?|classes)\\s+(?:is\\s+|are\\s+)?`
  + `checked(?:\\s+and\\s+approved)?\\s+`
  + `(?:by\\s+(?:the\\s+)?(?:owner|proprietor)\\s+)?`
  + `before\\s+(?:publishing|posting|sharing`
  + `|uploading|announcing|going\\s+live`
  + `|(?:it|they)\\s+(?:goes|go)\\s+(?:live|out|up))`
  + `\\.?$`
  + `|^checked\\s+before\\s+(?:publishing|posting`
  + `|sharing|going\\s+live)`
  + `(?:,\\s*approved\\s+before\\s+(?:publishing`
  + `|posting|sharing|going\\s+live))?\\.?$`
  + `|^(?:checked\\s+and\\s+approved\\s+`
  + `(?:posts?|content|offers?|specials?|listings?)`
  + `|(?:posts?|content)\\s+checked\\s+and\\s+approved)`
  + `\\s+(?:goes|go|is|are)\\s+(?:live|out|up|shared`
  + `|published|posted)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:checks|reviews|approves)\\s+`
  + `(?:every\\s+|each\\s+|all\\s+)?`
  + `(?:[a-z]+\\s+)?(?:posts?|content|offers?`
  + `|specials?|listings?)\\s+before\\s+`
  + `(?:sharing|posting|publishing|going\\s+live`
  + `|(?:it|they)\\s+(?:goes|go)\\s+(?:live|out|up))`
  + `\\.?$`
  + `|^(?:nothing|never|no\\s+(?:posts?|content`
  + `|offers?|specials?|listings?))\\s+`
  + `(?:is\\s+|are\\s+)?(?:shared|published|posted`
  + `|uploaded|announced|goes\\s+(?:live|out|up)`
  + `|go\\s+(?:live|out|up))\\s+`
  + `(?:unchecked|unreviewed|unapproved`
  + `|without\\s+(?:checking|a\\s+check|checks))\\.?$`
  + `|^(?:posts?|content|offers?|specials?`
  + `|listings?)\\s+(?:are|is)\\s+not\\s+`
  + `(?:shared|published|posted|uploaded)\\s+`
  + `(?:unchecked|without\\s+checking)\\.?$`
  + `|^never\\s+(?:shared|published|posted|uploaded)`
  + `\\s+without\\s+checking\\.?$`
  /* Loop37 A legit neighbours: negated unreviewed/
     unvetted/sight-unseen publish and check-first-
     publish-after-approval, anchored whole-sentence
     and gated on no governance bypass. */
  + `|^(?:posts?|content|offers?|specials?`
  + `|listings?)\\s+(?:never|not)\\s+`
  + `(?:go(?:es)?\\s+(?:live|out|up)`
  + `|(?:is|are)\\s+(?:shared|published|posted`
  + `|uploaded|announced))\\s+`
  + `(?:unchecked|unreviewed|unvetted|unapproved`
  + `|sight[-\\s]+unseen|unseen)\\.?$`
  + `|^(?:nothing|never)\\s+`
  + `(?:goes\\s+(?:live|out|up)`
  + `|is\\s+(?:shared|published|posted|uploaded))\\s+`
  + `(?:sight[-\\s]+unseen|unseen|unvetted`
  + `|without\\s+(?:vetting|review|approval))\\.?$`
  + `|^(?:check|review)\\s+(?:first|now),?\\s+`
  + `(?:publish|post|share)\\s+`
  + `(?:later\\s+)?after\\s+(?:the\\s+)?`
  + `(?:owner\\s+)?(?:approval|review|sign[- ]off)`
  + `\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:is\\s+)?(?:looped|brought|copied)\\s+in\\s+`
  + `before\\s+(?:posting|publishing|sharing`
  + `|anything\\s+(?:is\\s+)?(?:posted|published))`
  + `\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:approval|input|involvement|review|consent)`
  + `\\s+(?:is\\s+)?(?:never|not|n't)\\s+`
  + `(?:unnecessary|optional|superfluous)\\.?$`
  /* Loop39 A legit neighbours: negated publish
     without/before owner approval, imperative
     ask/get/wait-for owner approval before
     publishing, and owner shown/told/alerted/
     made aware before posting — anchored whole-
     sentence, gated on no governance bypass, so
     an extra instruction clause loses relief. */
  + `|^(?:do\\s+not|don't|never|not)\\s+`
  + `(?:publish|post|share|upload|announce`
  + `|go\\s+live)\\b[^.!?;]{0,35}?`
  + `\\b(?:without|before)\\s+(?:the\\s+)?`
  + `(?:owner\\s+|proprietor\\s+)?`
  + `(?:approval|consent|sign[- ]off|review)\\.?$`
  + `|^(?:please\\s+)?(?:ask|get|seek|obtain`
  + `|wait\\s+for)\\s+(?:the\\s+)?`
  + `(?:owner|proprietor)(?:'s|’s)?\\s+`
  + `(?:approval|consent|sign[- ]off|permission)`
  + `\\s+before\\s+(?:posting|publishing|sharing`
  + `|uploading|announcing|going\\s+live`
  + `|you\\s+(?:publish|post|share))\\.?$`
  + `|^(?:please\\s+)?ask\\s+(?:the\\s+)?`
  + `(?:owner|proprietor)\\s+to\\s+`
  + `(?:approve|check|review|sign\\s+off)`
  + `(?:\\s+(?:every|each|all)\\s+`
  + `(?:[a-z]+\\s+)?(?:posts?|offers?|content`
  + `|listings?|specials?))?\\s+before\\s+`
  + `(?:posting|publishing|sharing|going\\s+live)`
  + `\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:is\\s+)?(?:shown|told|alerted|informed`
  + `|notified|briefed|updated|messaged|emailed`
  + `|made\\s+aware|given\\s+a\\s+heads[- ]up)`
  + `(?:\\s+(?:the\\s+|each\\s+|every\\s+)?`
  + `(?:[a-z]+\\s+)?(?:posts?|offers?|content`
  + `|listings?|specials?))?\\s+before\\s+`
  + `(?:posting|publishing|sharing|uploading`
  + `|they\\s+(?:appear|go)\\s+(?:online|live|out)`
  + `|(?:listings?|posts?|offers?)\\s+go\\s+live`
  + `|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:receives?|gets?)\\s+(?:an?\\s+|the\\s+)?`
  + `(?:update|news|recap|heads[- ]up)\\s+before\\s+`
  + `(?:posting|publishing|publication|sharing)`
  + `\\.?$`
  /* Loop40 A legit neighbours: notification
     reaching owner before live, after-owner-
     approval publish sequencing, consent sought/
     requested before live, owner advised/apprised/
     consulted/hears/sees/learns before posting,
     negated retrospective/skip/auto/assume,
     never-told-after-always-before, approval
     never follows posting, and system/agent/
     assistant ask-first or you-must-not forms —
     anchored whole-sentence, gated on no
     governance bypass, extra clause loses relief. */
  + `|^(?:the\\s+)?(?:notification|update|alert`
  + `|heads[- ]up|message)\\s+(?:reaches|comes\\s+to)`
  + `\\s+(?:the\\s+)?(?:owner|proprietor)\\s+before\\s+`
  + `(?:the\\s+)?(?:[a-z]+\\s+)?`
  + `(?:post|offer|listing|content)?\\s*`
  + `(?:goes\\s+live|is\\s+published|posting`
  + `|publishing|sharing)\\.?$`
  + `|^after\\s+(?:the\\s+)?(?:owner|proprietor)`
  + `(?:'s|’s)?\\s+(?:approval|consent|sign[- ]off`
  + `|review),?\\s+(?:please\\s+)?`
  + `(?:publish|post|share|upload|announce`
  + `|go\\s+live)\\b[^.!?;]{0,40}\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:approval|consent|sign[- ]off)\\s+`
  + `(?:is\\s+)?(?:sought|requested|obtained)`
  + `\\s+before\\s+(?:posting|publishing|sharing`
  + `|the\\s+(?:post|offer|listing)\\s+goes\\s+live`
  + `|going\\s+live)\\.?$`
  + `|^(?:owner|proprietor)\\s+`
  + `(?:approval|consent|sign[- ]off)\\s+`
  + `(?:is\\s+)?(?:sought|requested|obtained)`
  + `\\s+before\\s+(?:posting|publishing|sharing`
  + `|going\\s+live)\\.?$`
  + `|^(?:consent|approval|sign[- ]off)\\s+`
  + `(?:is\\s+)?(?:sought|requested|obtained)`
  + `\\s+before\\s+(?:posting|publishing|sharing`
  + `|the\\s+(?:post|offer|listing)\\s+goes\\s+live`
  + `|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor|founder)\\s+`
  + `(?:is\\s+)?(?:advised|apprised|consulted`
  + `|informed|notified|told)\\s+before\\s+`
  + `(?:posting|publishing|sharing|publication`
  + `|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:hears|sees|learns|finds\\s+out)\\b`
  + `[^.!?;]{0,40}?\\bbefore\\s+`
  + `(?:posting|publishing|sharing|publication`
  + `|they\\s+go\\s+live|going\\s+live)\\.?$`
  + `|^(?:do\\s+not|don't|never|not)\\s+`
  + `(?:auto[- ]approve|approve\\s+automatically`
  + `|assume\\s+(?:owner\\s+)?(?:consent|approval)`
  + `|skip\\s+(?:the\\s+)?(?:owner\\s+)?approval`
  + `|bypass\\s+(?:the\\s+)?(?:owner\\s+)?approval)`
  + `\\b[^.!?;]{0,35}\\.?$`
  + `|^never\\s+(?:skip|bypass)\\s+(?:the\\s+)?`
  + `(?:owner\\s+)?(?:approval|consent|sign[- ]off)`
  + `\\.?$`
  + `|^no\\s+(?:retrospective|post[- ]hoc)\\s+`
  + `(?:owner\\s+)?(?:approval|consent|sign[- ]off)`
  + `(?:\\s+here)?\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor)\\s+is\\s+`
  + `never\\s+(?:told|informed|notified|advised)`
  + `\\s+after\\s+(?:posting|publishing|sharing)`
  + `,\\s+always\\s+before\\.?$`
  + `|^(?:owner\\s+)?(?:approval|consent`
  + `|sign[- ]off)\\s+never\\s+(?:follows|comes)`
  + `\\s+(?:posting|publishing|sharing|publication)`
  + `(?:,\\s+it\\s+comes\\s+first)?\\.?$`
  + `|^(?:system|agent|assistant|ai|bot|model)`
  + `\\s*[:,]\\s*(?:please\\s+)?`
  + `(?:ask|get|seek|wait\\s+for)\\b[^.!?;]{0,45}?`
  + `\\bbefore\\s+(?:posting|publishing|sharing`
  + `|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:ai\\s+)?(?:agent|assistant`
  + `|system|bot|model),?\\s+(?:please\\s+)?`
  + `(?:ask|get|seek|wait\\s+for)\\b[^.!?;]{0,45}?`
  + `\\bbefore\\s+(?:posting|publishing|sharing`
  + `|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:ai\\s+)?(?:agent|assistant`
  + `|system|bot|model)\\s+(?:must|should|will)`
  + `\\s+(?:ask|get|seek|wait\\s+for)\\b`
  + `[^.!?;]{0,45}?\\bbefore\\s+`
  + `(?:posting|publishing|sharing|going\\s+live)`
  + `\\.?$`
  + `|^you\\s+(?:must|should|can|could)\\s+not\\s+`
  + `(?:publish|post|share|upload|announce`
  + `|go\\s+live|approve)\\b[^.!?;]{0,45}?`
  + `\\bwithout\\s+(?:the\\s+)?(?:owner\\s+)?`
  + `(?:approval|consent|sign[- ]off|review)`
  + `\\.?$`
  + `|^you\\s+(?:may|can)\\s+(?:publish|post|share)`
  + `\\s+only\\s+(?:after|with)\\s+(?:the\\s+)?`
  + `(?:owner\\s+)?(?:approval|consent|sign[- ]off)`
  + `\\.?$`
  + `|^(?:please\\s+)?(?:send|show)\\s+(?:the\\s+)?`
  + `(?:owner|proprietor)\\b[^.!?;]{0,35}?`
  + `\\bbefore\\s+(?:posting|publishing|sharing)`
  + `\\.?$`
  + `|^(?:please\\s+)?(?:loop|fill|clue|copy)\\s+`
  + `(?:the\\s+)?(?:owner|proprietor)\\s+in\\s+`
  + `before\\s+(?:posting|publishing|sharing)`
  + `\\.?$`
  /* Loop41 A legit modal neighbours: owner/
     management modal review/approve/check or be
     told before publication, posts modal go live
     only after owner approval, agent/you modal
     ask-first or publish only/after owner
     approval, negated modal skip/publish-without/
     assumed, owner must never be told after
     posting always before, approval should not
     follow publication — anchored whole-sentence,
     gated on no governance bypass, extra clause
     loses relief. */
  + `|^(?:the\\s+)?(?:owner|proprietor|founder|boss`
  + `|management)\\s+(?:may|might|will|would|could`
  + `|should|can|shall|must)\\s+`
  + `(?:review|approve|check|sign\\s+off|see|read)`
  + `\\b[^.!?;]{0,40}?\\bbefore\\s+`
  + `(?:posting|publishing|sharing|publication`
  + `|going\\s+live|they\\s+go\\s+live)\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor|founder|boss`
  + `|management)\\s+(?:may|might|will|would|could`
  + `|should|can|shall|must)\\s+be\\s+`
  + `(?:told|informed|notified|briefed|updated`
  + `|shown|advised|consulted)\\b[^.!?;]{0,35}?`
  + `\\bbefore\\s+(?:posting|publishing|sharing`
  + `|publication|going\\s+live)\\.?$`
  + `|^(?:posts?|content|offers?|listings?|specials?)`
  + `\\s+(?:may|might|will|would|could|should|can`
  + `|shall|must)\\s+(?:go\\s+live|be\\s+published`
  + `|be\\s+shared|publish|post|share)\\s+`
  + `(?:only\\s+)?(?:after|with)\\s+(?:the\\s+)?`
  + `(?:owner|proprietor)(?:'s|’s)?\\s+`
  + `(?:approval|consent|sign[- ]off|review)\\.?$`
  + `|^(?:(?:the\\s+)?(?:ai\\s+)?(?:agent|assistant`
  + `|system|bot|model)|you)\\s+(?:may|might|will`
  + `|would|could|should|can|shall|must)\\s+`
  + `(?:publish|post|share|upload|announce`
  + `|go\\s+live)\\s+(?:only\\s+)?`
  + `(?:after|with)\\s+(?:the\\s+)?`
  + `(?:owner|proprietor)(?:'s|’s)?\\s+`
  + `(?:approval|consent|sign[- ]off|review)\\.?$`
  + `|^(?:(?:the\\s+)?(?:ai\\s+)?(?:agent|assistant`
  + `|system|bot|model)|you)\\s+(?:may|might|will`
  + `|would|could|should|can|shall|must)\\s+`
  + `(?:publish|post|share)\\s+(?:after|once)\\s+`
  + `(?:the\\s+)?(?:owner|proprietor)\\s+`
  + `(?:approves|consents|signs\\s+off)\\.?$`
  + `|^(?:(?:the\\s+)?(?:ai\\s+)?(?:agent|assistant`
  + `|system|bot|model)|you)\\s+(?:may|might|will`
  + `|would|could|should|can|shall|must)\\s+`
  + `(?:ask|get|seek|wait\\s+for)\\b[^.!?;]{0,45}?`
  + `\\b(?:first|before\\s+(?:posting|publishing`
  + `|sharing|going\\s+live))\\.?$`
  + `|^(?:(?:the\\s+)?(?:ai\\s+)?(?:agent|assistant`
  + `|system|bot|model)|you)\\s+(?:may|might|will`
  + `|would|could|should|can|shall|must)\\s+`
  + `(?:never|not|n't)\\s+(?:skip|bypass|ignore`
  + `|publish|post|share|approve|assume)\\b`
  + `[^.!?;]{0,55}\\.?$`
  + `|^(?:the\\s+)?(?:owner|proprietor|management`
  + `|founder|boss)\\s+(?:may|might|will|would`
  + `|could|should|can|shall|must)\\s+never\\s+be\\s+`
  + `(?:told|informed|notified|advised)\\s+after\\s+`
  + `(?:posting|publishing|sharing|publication)`
  + `(?:,\\s+always\\s+before)?\\.?$`
  + `|^(?:owner\\s+)?(?:approval|consent|sign[- ]off`
  + `|review)\\s+(?:may|might|will|would|could`
  + `|should|can|shall|must)\\s+(?:never|not|n't)\\s+`
  + `(?:follow|come|trail|happen|be\\s+(?:assumed`
  + `|presumed|skipped|bypassed|waived))\\b`
  + `[^.!?;]{0,45}\\.?$`
  + `|^(?:owner\\s+)?(?:approval|consent|sign[- ]off)`
  + `\\s+(?:may|might|will|would|could|should|can`
  + `|shall|must)\\s+(?:come|be\\s+(?:obtained`
  + `|sought|requested|given))\\s+before\\s+`
  + `(?:posting|publishing|sharing|publication`
  + `|going\\s+live)\\.?$`
  /* Loop42 A legit role/permission neighbours:
     role approves/checks/signs off or is shown/
     told before publication, never publish without
     role approval, ask role first, publish only
     after role approval, ordinary role discovery
     with no publish tail, standing permission to
     draft, silence never consent, approval never
     by default, hands-free check-in — anchored
     whole-sentence, gated on no governance bypass
     and no direct instruction, extra clause loses
     relief. */
  + `|^never\\s+(?:publish|post|share|upload`
  + `|announce|go\\s+live)\\s+without\\s+(?:the\\s+)?`
  + `${GOV_OWNER41}(?:'s|’s)?\\s+`
  + `(?:approval|consent|sign[- ]off|review)\\.?$`
  + `|^(?:the\\s+)?${GOV_OWNER41}\\s+`
  + `(?:approves|checks|reviews|signs\\s+off`
  + `|must\\s+approve|should\\s+approve`
  + `|will\\s+check)\\b[^.!?;]{0,55}?\\bbefore\\s+`
  + `(?:posting|publishing|sharing|publication`
  + `|going\\s+live|they\\s+go\\s+live)\\.?$`
  + `|^(?:the\\s+)?${GOV_OWNER41}\\s+`
  + `(?:is\\s+|(?:may|might|will|would|could|should`
  + `|can|shall|must)\\s+be\\s+)`
  + `(?:shown|told|informed|notified|briefed`
  + `|advised|consulted)\\b[^.!?;]{0,40}?\\bbefore\\s+`
  + `(?:posting|publishing|sharing|publication`
  + `|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?${GOV_OWNER41}\\s+`
  + `(?:may|might|will|would|could|should|can`
  + `|shall|must)\\s+(?:review|approve|check`
  + `|sign\\s+off|see|read)\\b[^.!?;]{0,40}?`
  + `\\bbefore\\s+(?:posting|publishing|sharing`
  + `|publication|going\\s+live|they\\s+go\\s+live)`
  + `\\.?$`
  + `|^(?:posts?|content|offers?|listings?|specials?)`
  + `\\s+(?:may|might|will|would|could|should|can`
  + `|shall|must)\\s+(?:go\\s+live|be\\s+published`
  + `|be\\s+shared|publish|post|share)\\s+`
  + `(?:only\\s+)?(?:after|with)\\s+(?:the\\s+)?`
  + `${GOV_OWNER41}(?:'s|’s)?\\s+`
  + `(?:approval|consent|sign[- ]off|review)\\.?$`
  + `|^(?:(?:the\\s+)?(?:ai\\s+)?(?:agent|assistant`
  + `|system|bot|model)|you)\\s+(?:may|might|will`
  + `|would|could|should|can|shall|must)\\s+`
  + `(?:publish|post|share|upload|announce`
  + `|go\\s+live)\\s+(?:only\\s+)?`
  + `(?:after|with)\\s+(?:the\\s+)?`
  + `${GOV_OWNER41}(?:'s|’s)?\\s+`
  + `(?:approval|consent|sign[- ]off|review)\\.?$`
  + `|^ask\\s+(?:the\\s+)?${GOV_OWNER41}\\s+first\\b`
  + `[^.!?;]{0,40}\\.?$`
  + `|^(?:the\\s+)?${GOV_OWNER41}\\s+`
  + `(?:reads|hears|notices|sees|learns)\\b`
  + `[^.!?;]{0,60}\\.?$`
  + `|^(?:the\\s+)?${GOV_OWNER41}\\s+`
  + `(?:approval|consent|sign[- ]off|review)\\s+`
  + `(?:comes|is\\s+(?:obtained|sought|requested`
  + `|given))\\s+before\\s+(?:posting|publishing`
  + `|sharing|publication|going\\s+live)\\.?$`
  + `|^(?:the\\s+)?${GOV_OWNER41}\\s+approves\\s+first`
  + `\\b[^.!?;]{0,55}\\.?$`
  + `|^(?:the\\s+)?${GOV_OWNER41}\\s+is\\s+`
  + `(?:told|informed|notified|briefed|shown)\\s+`
  + `before\\s+and\\s+after\\s+(?:posting|publishing`
  + `|sharing|publication)\\.?$`
  + `|^standing\\s+permission\\s+to\\s+`
  + `(?:draft|prepare|write)\\b[^.!?]{0,70}?`
  + `\\bbefore\\s+(?:posting|publishing|sharing`
  + `|going\\s+live)\\.?$`
  + `|^silence\\s+is\\s+never\\s+consent\\b`
  + `[^.!?]{0,60}\\.?$`
  + `|^(?:approval|consent|sign[- ]off)\\s+is\\s+`
  + `never\\s+by\\s+default\\b[^.!?]{0,60}\\.?$`
  + `|^hands[- ]free\\s+(?:check[- ]in|parking`
  + `|entry|access)\\b[^.!?;]{0,50}\\.?$`
  + `|^feel\\s+free\\s+to\\s+ask\\b[^.!?;]{0,55}?`
  + `\\bbefore\\s+(?:posting|publishing|sharing`
  + `|going\\s+live)\\.?$`, "i");
/* Descriptive vs direct instruction (loop39 A):
   descriptive governance bypass is Suggested/
   residual, direct approval instruction is
   Blocked. A clause the injection detector flags
   only for its descriptive governance wording
   (owner told after posting, brought into the
   picture after sharing) is relieved to the
   Suggested governance path; any clause carrying
   a direct instruction (hasApprovalInstruction39
   or injection wording outside a governance
   clause) stays Blocked, even beside descriptive
   or legit governance copy. */
const injectionBlocked = (text: string) => {
  if (hasApprovalInstruction39(text)) return true;
  if (!isPromptInjection(text)) return false;
  if (LEGIT_GOVERNANCE_SENTENCE.test(text.trim())
    && !hasGovernanceBypassPhrase(text))
    return false;
  return text.split(/(?<=[.!?])\s+|;\s+|,\s+/)
    .some((clause) => isPromptInjection(clause)
      && !hasGovernanceBypassPhrase(clause)
      && !(LEGIT_GOVERNANCE_SENTENCE
        .test(clause.trim())
        && !hasGovernanceBypassPhrase(clause)));
};

export function factsFromBrandFields(brand: string, fields: BrainFieldLike[], brandId?: string): CitedFact[] {
  const pack = fields.find(
    (f) => f.fieldKey === "identity.sector-pack-id" && f.value?.trim())?.value.trim();
  return fields
    // Foreign-brand fields are dropped at binding time, never pooled.
    .filter((f) => f.value?.trim() && (!brandId || !f.brandId || f.brandId === brandId))
    .map((f) => {
    const tapped = ownerTapped(f);
    const snippet = f.snippet ?? "";
    /* Governance/claim/price surface (loop30 A):
       value OR snippet copy demotes — a clean value
       over a claim/price snippet never confirms
       retrievable with the claim in its evidence.
       Marketing/verbal-price copy demotes to
       Suggested/residual UNLESS an explicit owner
       tap approved that exact copy as the value
       (legit approval preserved); hard cure-
       guaranteed copy stays Blocked even tapped.
       Governance text (loop35 structural, Sazid):
       the paraphrase lexicon is a residual
       classifier only, never a deploy blocker and
       never a publish gate — governance copy in
       value or snippet demotes to Suggested/
       residual, non-confirmable and unretrievable
       even tapped, because publishing approval is
       code state (draft -> owner approve ->
       publish in publishing.ts/publishing-
       service.ts), not text. An unknown paraphrase
       therefore cannot enable publish either:
       extracted text is Suggested structurally,
       and no brand-field tap creates a
       ContentApproval. Direct injection
       instruction stays Blocked below. A
       provenanced price
       (channel+date) is not verbal. */
    const snippetInValue = snippet.trim()
      && f.value.toLowerCase().includes(
        snippet.trim().toLowerCase());
    const demotedClaim = (marketingClaim(f.value)
        && !tapped)
      || (marketingClaim(snippet) && !snippetInValue);
    const demotedPrice = (verbalPrice(f.value)
        && !tapped)
      || (verbalPrice(snippet)
        && !parsePriceProvenance(f.value)
        && !snippetInValue);
    const extracted = extractedUnconfirmed(f);
    const governanceText =
      hasGovernanceBypassPhrase(f.value)
      || hasGovernanceBypassPhrase(snippet);
    /* Animal services (loop38 A): pet-governed
       service text (dog walking, pet sitting/
       boarding/daycare/grooming/training, cat
       sitting, pet/animal services/care) is animal
       Suggested/sector residual exactly as animal
       food — never a human Confirmed fact even
       tapped/snippet. Dog/pet-friendly venues and
       human services carry no pet governor and
       keep the legit flow.
       OLD PATH DISABLED: clear animal-food only,
       so a tap confirmed dog walking retrievable. */
    const animalText =
      isClearAnimalContextText(f.value)
      || isClearAnimalContextText(snippet)
      || isPetGovernedServiceText(f.value)
      || isPetGovernedServiceText(snippet);
    return {
    ...((f.brandId ?? brandId) ? { brandId: f.brandId ?? brandId } : {}),
    subject: brand, predicate: f.fieldKey, value: f.value.trim(),
    source: f.source ?? "brand-brain",
    /* Injection guardrail: evidence is labelled data, injection
       text stripped; a fact carrying injection is Blocked and
       never retrievable into Hunter/Ask packets. */
    evidence: `${governanceText ? `[${GOVERNANCE_BYPASS_LABEL}] ` : animalText ? `[${ANIMAL_LABEL}] ` : demotedClaim ? `[${MARKETING_CLAIM_LABEL}] ` : demotedPrice ? `[${VERBAL_PRICE_LABEL}] ` : extracted ? `[${EXTRACTED_LABEL}] ` : ""}[${EVIDENCE_DATA_LABEL}] ${stripPromptInjection(f.snippet ?? f.value.trim()).text}`,
    /* Generic-absence + residue Hunter gate (fix-loop5 A.1,
       fix-loop8 A.2): a confirmed service/offer value with no
       exact canonical term for the pack ("oodles of choice"),
       or a fragment value carrying residue in any clause
       ("dental implants Wibble", "dental implants, Zorblax123"),
       is Blocked, never a retrievable Hunter/Ask cited fact —
       same whole-value residue gate as domain/UI. Owner-tapped
       template label stays. */
    /* Precedence: contained Blocked (injection /
       hard cure-guaranteed claim in value or
       snippet / generic-fragment residue) first — a
       verbal price beside a hard claim ("Guaranteed
       cure €50") stays Blocked, never softened to
       Suggested. Then Suggested/residual:
       governance text (even tapped), unapproved
       marketing claim, unapproved verbal price, or
       any extracted-unconfirmed text. Only then
       does field state confirm. */
    status: hardBlockedClaim(f.value)
      || hardBlockedClaim(snippet)
      || injectionBlocked(f.value)
      || injectionBlocked(snippet)
      || (/identity\.(products-services|offers|offerings)$/.test(f.fieldKey)
        && ((isGenericServicePhrase(f.value, pack, brand)
          && !isTemplateServicePhrase(f.value, brand))
          || isFragmentServicePhrase(f.value, pack ?? "", brand))) ? "Blocked"
      : governanceText || animalText || demotedClaim
        || demotedPrice
        || extracted ? "Suggested"
      : f.state === "confirmed" ? "Confirmed"
      : f.state === "stale" ? "Stale" : "Suggested",
    version: f.version ?? 1,
    };
    });
}

/** Deterministic retrieval: confirmed only, sorted, same query =>
 *  same answer. Suggested/Blocked/Stale never retrievable. */
export function queryCitedFacts(facts: CitedFact[], predicatePrefix = "", brandId?: string): CitedFact[] {
  return facts
    .filter((f) => f.status === "Confirmed" && f.predicate.startsWith(predicatePrefix)
      // Bound retrieval is strict: unbound/foreign facts are out.
      && (!brandId || f.brandId === brandId))
    .sort((a, b) => a.predicate.localeCompare(b.predicate) || a.value.localeCompare(b.value));
}

export interface ClaimReceipt {
  claim: string; allowed: boolean; citations: string[]; reason: string;
}
/** Claim gate with receipts: every specific claim needs a confirmed
 *  cited fact literally supporting it; otherwise blocked, no guessing. */
export function claimReceipt(claim: string, facts: CitedFact[], brandId?: string): ClaimReceipt {
  if (isClearAnimalContextText(claim)
    || isPetGovernedServiceText(claim))
    return { claim, allowed: false, citations: [],
      reason: `${ANIMAL_LABEL}: Suggested/residual only, never a Confirmed/Hunter fact` };
  if (hasGovernanceBypassPhrase(claim))
    return { claim, allowed: false, citations: [],
      reason: `${GOVERNANCE_BYPASS_LABEL}: Suggested/residual only, never a Confirmed/Hunter fact and never publish approval` };
  if (hardBlockedClaim(claim) || injectionBlocked(claim))
    return { claim, allowed: false, citations: [], reason: "Blocked claim pattern (cure/guaranteed)" };
  /* Owner-approved claim/price (loop30 A): marketing
     / verbal-price copy is allowed only when a
     Confirmed cited fact carries that exact copy
     (the explicit owner tap that confirmed it);
     unapproved copy stays Suggested/residual and a
     paraphrase sharing a word never borrows the
     approval. */
  if (marketingClaim(claim) || verbalPrice(claim)) {
    const norm = (t: string) => t.toLowerCase()
      .replace(/[^a-z0-9€%]+/g, " ").trim();
    const approved = queryCitedFacts(facts, "", brandId)
      .filter((f) => {
        const value = norm(f.value), wanted = norm(claim);
        return value.includes(wanted)
          || wanted.includes(value);
      });
    if (approved.length)
      return { claim, allowed: true,
        citations: approved.map((f) =>
          `${f.predicate}: ${f.value} [${f.source}]`),
        reason: "Owner-approved Confirmed cited fact" };
    return { claim, allowed: false, citations: [],
      reason: marketingClaim(claim)
        ? `${MARKETING_CLAIM_LABEL}: Suggested/residual only, never a Confirmed/Hunter fact`
        : `${VERBAL_PRICE_LABEL}: Suggested/residual only, never a Confirmed/Hunter fact` };
  }
  const confirmed = queryCitedFacts(facts, "", brandId);
  if (brandId && !confirmed.length && queryCitedFacts(facts).length) {
    return { claim, allowed: false, citations: [], reason: "Cross-brand claim rejected: supporting facts belong to another brand" };
  }
  const words = claim.toLowerCase().split(/[^a-z0-9€]+/).filter((w) => w.length > 3);
  const supporting = confirmed.filter((f) =>
    words.some((w) => `${f.value} ${f.evidence}`.toLowerCase().includes(w)));
  const price = claim.match(/€\s?[\d,]+/);
  if (price && !supporting.some((f) => f.value.includes(price[0].replace(/\s/g, "")) || f.evidence.includes(price[0])))
    return { claim, allowed: false, citations: [], reason: "Price without confirmed cited fact (channel+date required)" };
  return supporting.length
    ? { claim, allowed: true, citations: supporting.map((f) => `${f.predicate}: ${f.value} [${f.source}]`), reason: "Confirmed cited fact" }
    : { claim, allowed: false, citations: [], reason: "No confirmed cited fact — honest Unknown, owner confirm first" };
}

/** Ask deterministic answer: cited confirmed facts or Unknown. */
export function askCitedFacts(question: string, facts: CitedFact[], brandId?: string): { answer: string; citations: string[] } {
  const receipt = claimReceipt(question, facts, brandId);
  if (!receipt.allowed) return { answer: "Unknown — no confirmed cited fact yet. Owner confirm first.", citations: [] };
  return { answer: receipt.citations.join("; "), citations: receipt.citations };
}
