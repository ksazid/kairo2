import { presentAiText, presentOpportunityCopy } from "./ai-presentation";
import { normalizeCreationFormat, type CreationFormat } from "./home";
import type { HomeOpportunity } from "./api";
import type { ConceptMockupView } from "./concept-mockup";

export type DiscoverFilter = "all" | "trending" | "great-fit" | "saved" | "developing";

export type DiscoverCard = HomeOpportunity & {
  conceptMockup?: ConceptMockupView;
  conceptMockupGeneratedAt?: string;
  /** True for preview-only sample ideas, which must never be usable/savable. */
  sample?: boolean;
  image: "/malta-car.webp" | "/malta-drive.webp" | "/car-keys.webp" | "/kairo-media-placeholder.svg";
  format: CreationFormat;
  formatLabel: string;
  channel: string;
  trend: "Trending" | "Rising";
  fit: "Great fit" | "Good fit";
  opportunity: "High fit" | "Medium fit";
  source: string;
  confidence: number;
};

type OpportunityWithConcept = HomeOpportunity & {
  conceptMockup?: ConceptMockupView;
  conceptMockupGeneratedAt?: string;
};

const media = ["/malta-car.webp", "/malta-drive.webp", "/car-keys.webp"] as const;

export const discoverFallback: HomeOpportunity[] = [
  { id: "one", title: "3 mistakes customers make when renting a car in Malta", rationale: "Practical local advice positions your Brand as the helpful expert.", whyNow: "Rental car searches are rising as travel season approaches.", developmentDirection: "Build a mistake-led guide with clear local advice.", status: "new", scores: { relevance: .94, audienceFit: .91, overall: .93 }, details: { recommendedFormat: "reel", recommendedChannel: "instagram", targetAudience: "Malta travellers", objective: "Educate" } },
  { id: "two", title: "Best hidden beaches to visit in Malta", rationale: "A local-first guide gives travellers something useful to save and share.", whyNow: "Hidden-gem travel content is accelerating before the summer peak.", status: "new", scores: { relevance: .9, audienceFit: .88, overall: .89 }, details: { recommendedFormat: "reel", recommendedChannel: "instagram", targetAudience: "Experience-led travellers", objective: "Inspire" } },
  { id: "three", title: "How to get the best car rental deals", rationale: "Clear buying advice builds trust before customers compare providers.", whyNow: "Price-sensitive searches are increasing across Malta travel planning.", status: "saved", scores: { relevance: .87, audienceFit: .86, overall: .86 }, details: { recommendedFormat: "image", recommendedChannel: "linkedin", targetAudience: "Value-conscious travellers", objective: "Educate" } },
  { id: "four", title: "24 hours in Valletta: the perfect itinerary", rationale: "An itinerary connects your service to a complete and memorable day.", whyNow: "Short itinerary formats are gaining saves across destination content.", status: "new", scores: { relevance: .84, audienceFit: .82, overall: .83 }, details: { recommendedFormat: "carousel", recommendedChannel: "instagram", targetAudience: "First-time visitors", objective: "Inspire" } },
  { id: "five", title: "The Malta road-trip checklist nobody gives you", rationale: "A practical checklist turns local experience into strong Brand authority.", whyNow: "Planning-led carousels are outperforming generic destination lists.", status: "developing", scores: { relevance: .82, audienceFit: .8, overall: .81 }, details: { recommendedFormat: "carousel", recommendedChannel: "facebook", targetAudience: "Independent travellers", objective: "Educate" } },
  { id: "six", title: "Airport pickup in Malta: what to know before landing", rationale: "Answering arrival questions removes uncertainty at a high-intent moment.", whyNow: "Airport-transfer questions are rising alongside seasonal arrivals.", status: "new", scores: { relevance: .78, audienceFit: .79, overall: .79 }, details: { recommendedFormat: "image", recommendedChannel: "linkedin", targetAudience: "Business and leisure arrivals", objective: "Convert" } },
];

export interface DiscoverSampleContext {
  sector?: string;
  category?: string;
  offerings?: string;
  topics?: string[];
  brandName?: string;
}

type SampleOpportunity = HomeOpportunity & { sample: true; sampleImage?: DiscoverCard["image"] };

const RENTAL_PATTERN = /\b(?:car|vehicle|van)\s+(?:hire|rentals?)\b|\brent(?:ing)?\s+(?:a\s+)?(?:car|vehicle|van)\b|\bself[- ]drive\b/i;

/**
 * Sample ideas are sector-aware: the Malta car-hire set is only shown when the
 * Brand context actually says car/vehicle rental. Every other Brand (including
 * unknown sector) gets neutral or sector-matched samples instead of irrelevant
 * car-rental ideas. Samples are examples only, never Brand evidence.
 */
export function discoverPreviewFallback(context: DiscoverSampleContext = {}): HomeOpportunity[] {
  const haystack = [context.sector, context.category, context.offerings, context.brandName, ...(context.topics ?? [])]
    .filter(Boolean).join(" · ");
  if (RENTAL_PATTERN.test(haystack)) {
    return discoverFallback.map((item): SampleOpportunity => ({
      ...item,
      sample: true,
      details: { ...item.details, source: "Sample idea preview", evidenceSource: "Sample idea preview" },
    }));
  }
  return sectorSampleIdeas(context, haystack).map((item): SampleOpportunity => ({
    ...item,
    sample: true,
    sampleImage: "/kairo-media-placeholder.svg",
    details: { ...item.details, source: "Sample idea preview", evidenceSource: "Sample idea preview" },
  }));
}

function sampleIdea(id: string, title: string, rationale: string, direction: string, format: string, audience: string): HomeOpportunity {
  return {
    id: `sample-${id}`,
    title,
    rationale,
    whyNow: "Sample preview — real ideas replace this once Kairo has searched with your Brand facts.",
    developmentDirection: direction,
    status: "new",
    scores: { relevance: .72, audienceFit: .7, overall: .71 },
    details: { recommendedFormat: format, recommendedChannel: "instagram", targetAudience: audience, objective: "Educate" },
  };
}

function sectorSampleIdeas(context: DiscoverSampleContext, haystack: string): HomeOpportunity[] {
  const sector = (context.sector ?? "").toLowerCase();
  const matches = (pack: string, pattern: RegExp) => sector === pack || pattern.test(haystack);
  if (matches("fashion-retail", /\b(?:fashion|clothing|boutique|retail|satchel|leather goods|apparel|jewellery|jewelry)\b/i)) return [
    sampleIdea("fashion-1", "3 ways to style one piece, three different days", "Styling repeats show versatility without inventing a new product claim.", "Film one piece styled three ways with a clear save-worthy ending.", "reel", "Shoppers comparing styles"),
    sampleIdea("fashion-2", "How to care for it so it lasts for years", "Care guidance builds trust and answers a real post-purchase question.", "Show the care steps up close, in the order customers would do them.", "carousel", "Owners and gift buyers"),
    sampleIdea("fashion-3", "The detail most people miss at first glance", "A close-up craft detail gives the Brand a recognisable signature.", "Zoom into one real detail and explain why it is made that way.", "image", "Quality-conscious shoppers"),
    sampleIdea("fashion-4", "Choosing the right size: a 30-second guide", "Sizing help removes the most common reason shoppers hesitate.", "Walk through measurements with a simple on-screen checklist.", "reel", "First-time buyers"),
  ];
  if (matches("hospitality", /\b(?:restaurant|cafe|café|bakery|bistro|kitchen|menu|dining)\b/i)) return [
    sampleIdea("food-1", "From prep to plate in 20 seconds", "Process footage makes quality visible without price or offer claims.", "Cut the real preparation steps into a fast, satisfying sequence.", "reel", "Local diners"),
    sampleIdea("food-2", "What regulars order, and why", "Social proof in customers' own terms is more believable than adjectives.", "Feature real regulars' favourites with their permission.", "carousel", "First-time visitors"),
    sampleIdea("food-3", "One ingredient, three ways we use it", "Ingredient stories show craft and help guests choose.", "Show the ingredient in three real dishes from your menu.", "carousel", "Food-led diners"),
    sampleIdea("food-4", "Planning a group meal: what to book first", "Practical booking guidance answers a high-intent question.", "List the decisions in order, with real booking details only.", "image", "Group organisers"),
  ];
  if (matches("professional-services", /\b(?:professional services|audit,? tax|tax and advisory|audit and advisory|accounting firm|law firm|legal services|audit services|tax services|advisory services)\b/i)) return [
    sampleIdea("professional-1", "One regulatory change, explained plainly", "Clear expert explanation is the sample of the service itself.", "Explain one real change, who it affects and what to do next, with dates shown.", "carousel", "Businesses and finance leaders"),
    sampleIdea("professional-2", "The deadline checklist finance teams actually need", "Checklists earn saves and position the firm as the careful expert.", "List the real deadlines in order, with the source for each date.", "carousel", "Finance leaders"),
    sampleIdea("professional-3", "A common mistake we see, and how to avoid it", "Mistake-led guidance builds authority without inventing proof.", "Name the mistake plainly and the safer approach, no client details.", "image", "Business owners"),
    sampleIdea("professional-4", "Questions clients ask us first", "Real questions answer objections before an enquiry.", "Answer three genuine questions in the words clients use.", "reel", "Prospective clients"),
  ];
  if (matches("clinics", /\b(?:clinic|dental|dentist|healthcare|physio|therapy|medical)\b/i)) return [
    sampleIdea("clinic-1", "What to expect at your first visit", "Removing uncertainty is the strongest reason to book.", "Walk through arrival, assessment and next steps in plain language.", "carousel", "New patients"),
    sampleIdea("clinic-2", "3 questions to ask before any treatment", "Good questions position the clinic as careful, not sales-led.", "Answer each question honestly, with no outcome promises.", "reel", "Patients comparing clinics"),
    sampleIdea("clinic-3", "Myth vs fact: a common worry, explained", "Correcting one myth builds authority without medical claims.", "State the myth, then the evidence-based explanation.", "image", "Concerned patients"),
    sampleIdea("clinic-4", "Meet the team behind your care", "Faces and credentials build trust before a first appointment.", "Introduce one clinician and what they actually do.", "reel", "Local patients"),
  ];
  if (matches("real-estate", /\b(?:real estate|estate agent|property|lettings?|homes for sale)\b/i)) return [
    sampleIdea("property-1", "5 checks before you make an offer", "A buyer checklist is save-worthy and shows local expertise.", "List the checks in the order a buyer should do them.", "carousel", "Home buyers"),
    sampleIdea("property-2", "A street-by-street look at one neighbourhood", "Local knowledge is the differentiator portals cannot copy.", "Walk one street and name what living there is really like.", "reel", "Relocating buyers"),
    sampleIdea("property-3", "What staging actually changes in photos", "Before-and-after proof explains the service without hype.", "Show the same room before and after, honestly lit.", "carousel", "Home sellers"),
    sampleIdea("property-4", "Renting vs buying: the monthly maths", "Clear numbers help renters decide, using only verified figures.", "Compare real local costs side by side with dates shown.", "image", "Renters considering buying"),
  ];
  if (matches("salons-spas", /\b(?:salon|barber|spa|beauty|hairdresser|nails)\b/i)) return [
    sampleIdea("salon-1", "The consultation questions we always ask first", "Showing the process reassures clients before they book.", "Film the real consultation steps, with permission.", "reel", "New clients"),
    sampleIdea("salon-2", "Keep the result looking fresh at home", "Aftercare advice extends the result and the relationship.", "Show the home routine in the order clients should follow.", "carousel", "Existing clients"),
    sampleIdea("salon-3", "Before, during, after: one real transformation", "Honest transformations are the strongest proof in this sector.", "Use the same angle and light for every stage.", "reel", "Clients comparing salons"),
    sampleIdea("salon-4", "Which service fits your hair type?", "A simple guide stops clients booking the wrong service.", "Match hair types to services with real examples.", "carousel", "First-time clients"),
  ];
  if (matches("hotels-experiences", /\b(?:hotel|guesthouse|tour|experience|retreat|staycation)\b/i)) return [
    sampleIdea("stay-1", "24 hours here: a guest's-eye itinerary", "Itineraries help guests picture the stay and save the post.", "Sequence real places and times a guest could actually follow.", "carousel", "Weekend visitors"),
    sampleIdea("stay-2", "The room detail guests photograph most", "One signature detail makes the property recognisable.", "Show the detail, then the view it creates.", "image", "Guests comparing stays"),
    sampleIdea("stay-3", "What check-in day really looks like", "Arrival clarity removes the biggest pre-stay anxiety.", "Film arrival, welcome and first hour in order.", "reel", "Booked guests"),
    sampleIdea("stay-4", "A local's three favourite nearby spots", "Local curation is value a booking site cannot offer.", "Recommend real nearby places with walking times.", "carousel", "First-time visitors"),
  ];
  if (matches("fitness-coaching", /\b(?:fitness|gym|coach|training|yoga|pilates)\b/i)) return [
    sampleIdea("fitness-1", "Fix your form: one common mistake", "A single correction is useful, shareable and safe to copy.", "Show the mistake, then the corrected movement slowly.", "reel", "Beginners"),
    sampleIdea("fitness-2", "A realistic first week, day by day", "Realistic plans beat extreme promises for trust.", "Lay out seven achievable days with rest included.", "carousel", "New members"),
    sampleIdea("fitness-3", "What progress looks like after month one", "Honest timelines set expectations and reduce drop-off.", "Describe measurable markers, never guaranteed results.", "image", "People starting out"),
    sampleIdea("fitness-4", "3 questions to ask any coach", "Good questions show confidence in your own standards.", "Answer each question the way you would want it answered.", "reel", "Clients comparing coaches"),
  ];
  if (matches("home-services", /\b(?:plumber|electrician|contractor|renovation|home services|cleaning|landscap)/i)) return [
    sampleIdea("home-1", "Before you call: 3 checks that save a visit", "Helpful triage builds trust before any quote.", "Show each check safely, and when to stop and call.", "carousel", "Homeowners"),
    sampleIdea("home-2", "One job, start to finish, no shortcuts hidden", "Process transparency is the proof in this sector.", "Film the real stages, including the tidy-up.", "reel", "Homeowners comparing quotes"),
    sampleIdea("home-3", "What a fair quote should always itemise", "Quote literacy positions the Brand as the honest option.", "List the line items with a real anonymised example.", "image", "Homeowners planning work"),
    sampleIdea("home-4", "Seasonal maintenance most homes skip", "Timely reminders create repeat work without discount claims.", "Show the task, the tools and how long it takes.", "carousel", "Existing customers"),
  ];
  if (matches("education", /\b(?:education|course|tutor|school|training academy|classes)\b/i) || sector === "ias-upsc-education") return [
    sampleIdea("education-1", "One concept, explained in 60 seconds", "Clear teaching is the sample of the product itself.", "Teach one real concept with a worked example.", "reel", "Prospective students"),
    sampleIdea("education-2", "A study plan that survives a busy week", "Realistic plans are saved and shared by learners.", "Show the week hour by hour, with recovery time.", "carousel", "Working learners"),
    sampleIdea("education-3", "The mistake that costs the most marks", "Naming a costly mistake proves examiner-level insight.", "Show the mistake, then the corrected approach.", "carousel", "Exam candidates"),
    sampleIdea("education-4", "What our students ask in week one", "Real questions answer objections before enrolment.", "Answer three genuine questions plainly.", "image", "New students"),
  ];
  if (matches("ai-technology", /\b(?:saas|software|developer|ai tool|automation platform)\b/i)) return [
    sampleIdea("tech-1", "Watch one manual task disappear", "A before-and-after workflow is the clearest product proof.", "Screen-record the real task, timed, start to finish.", "reel", "Operators and founders"),
    sampleIdea("tech-2", "3 settings most users never switch on", "Hidden-value tips drive saves from existing users too.", "Show each setting and the result it changes.", "carousel", "Current users"),
    sampleIdea("tech-3", "How a customer uses it on a normal Tuesday", "A real workflow beats a feature list for belief.", "Follow one customer's actual routine with permission.", "carousel", "Teams evaluating tools"),
    sampleIdea("tech-4", "What we shipped this month, and why", "Changelog posts build trust with technical buyers.", "Name the change, the problem and who it helps.", "image", "Technical buyers"),
  ];
  if (matches("motorcycles", /\b(?:motorcycle|motorbike|biker|riding gear)\b/i)) return [
    sampleIdea("moto-1", "Pre-ride checks in under two minutes", "Safety routines are saved by riders and shared in groups.", "Film each check in riding order, close up.", "reel", "Everyday riders"),
    sampleIdea("moto-2", "Gear mistakes new riders make first", "Mistake-led advice positions the Brand as the experienced voice.", "Show each mistake, then the safer alternative.", "carousel", "New riders"),
    sampleIdea("moto-3", "One route, three stops worth making", "Route content travels beyond your existing audience.", "Map real stops with distances and timing.", "carousel", "Weekend riders"),
    sampleIdea("moto-4", "What to carry on every ride", "A kit list is practical, save-worthy and product-adjacent.", "Lay out the kit and explain each item's job.", "image", "Touring riders"),
  ];
  if (matches("umrah-religious-travel", /\b(?:umrah|hajj|pilgrimage|ziyarat)\b/i)) return [
    sampleIdea("umrah-1", "Preparing documents: a calm checklist", "Document clarity removes the biggest pre-trip anxiety.", "List each document and when it is needed.", "carousel", "First-time pilgrims"),
    sampleIdea("umrah-2", "What to pack for the journey, and what to leave", "Packing guidance is saved and shared within families.", "Show the essentials grouped by stage of the trip.", "carousel", "Pilgrims and families"),
    sampleIdea("umrah-3", "A day in the itinerary, hour by hour", "A realistic day helps pilgrims picture the journey.", "Sequence real timings without inventing inclusions.", "reel", "Pilgrims comparing packages"),
    sampleIdea("umrah-4", "Questions families ask before booking", "Answering real questions builds trust before enquiry.", "Answer three genuine questions plainly.", "image", "Families planning together"),
  ];
  // Unknown/generic sector: neutral samples only — never another sector's ideas.
  return [
    sampleIdea("generic-1", "Answer the question customers ask most", "A real customer question is the safest useful first post.", "Answer it plainly, in the words customers use.", "carousel", "Your customers"),
    sampleIdea("generic-2", "Behind the scenes: how the work gets done", "Process footage builds trust without any claim to prove.", "Film the real steps in the order they happen.", "reel", "New followers"),
    sampleIdea("generic-3", "3 mistakes to avoid before you buy", "Mistake-led advice positions the Brand as the helpful expert.", "Name each mistake and the safer alternative.", "carousel", "Customers comparing options"),
    sampleIdea("generic-4", "A simple checklist worth saving", "Checklists earn saves and shares in almost every sector.", "Keep it to steps a customer can actually follow.", "image", "Your customers"),
  ];
}

export function toDiscoverCards(opportunities: HomeOpportunity[]): DiscoverCard[] {
  return opportunities.filter((item) => item.status !== "ignored").map((item, index) => {
    const opportunity = item as OpportunityWithConcept;
    const score = item.scores?.overall ?? item.scores?.audienceFit ?? item.scores?.relevance ?? .75;
    // Kairo's current creation pipeline models a text-only social concept as a Post.
    // This keeps Discover aligned with the persisted concept without expanding the
    // downstream generation contract in this slice.
    const format = opportunity.conceptMockup?.format === "text"
      ? "image"
      : normalizeCreationFormat(item.details?.recommendedFormat);
    const copy = presentOpportunityCopy({
      title: item.title,
      rationale: item.rationale,
      whyNow: item.whyNow,
      developmentDirection: item.developmentDirection,
      audience: item.details?.targetAudience,
    });
    return {
      ...item,
      title: copy.title,
      rationale: copy.fit,
      whyNow: copy.timing,
      developmentDirection: copy.action,
      ...(item.details ? {
        details: {
          ...item.details,
          ...(item.details.targetAudience ? { targetAudience: copy.audience } : {}),
          ...(item.details.proposedAngle ? { proposedAngle: presentAiText(item.details.proposedAngle, "action") } : {}),
        },
      } : {}),
      ...(opportunity.conceptMockup ? { conceptMockup: opportunity.conceptMockup } : {}),
      ...(opportunity.conceptMockupGeneratedAt ? { conceptMockupGeneratedAt: opportunity.conceptMockupGeneratedAt } : {}),
      ...((item as SampleOpportunity).sample ? { sample: true } : {}),
      image: (item as SampleOpportunity).sampleImage ?? media[index % media.length]!,
      format,
      formatLabel: format === "image" ? "Post" : format === "carousel" ? "Carousel" : format === "campaign" ? "Campaign" : "Reel",
      channel: channelLabel(item.details?.recommendedChannel),
      trend: index % 4 === 3 ? "Rising" : "Trending",
      fit: score >= .8 ? "Great fit" : "Good fit",
      opportunity: score >= .8 ? "High fit" : "Medium fit",
      source: presentAiText(opportunity.details?.source?.trim() || opportunity.details?.evidenceSource?.trim() || "Evidence", "label"),
      confidence: Math.round(score * 100),
    };
  });
}

export function filterDiscoverCards(cards: DiscoverCard[], input: { query: string; filter: DiscoverFilter; format: string; channel: string; source?: string }): DiscoverCard[] {
  const query = input.query.trim().toLowerCase();
  return cards.filter((card) => {
    if (query && ![card.title, card.rationale, card.whyNow, card.channel, card.formatLabel].filter(Boolean).some((value) => value!.toLowerCase().includes(query))) return false;
    if (input.filter === "trending" && card.trend !== "Trending") return false;
    if (input.filter === "great-fit" && card.fit !== "Great fit") return false;
    if (input.filter === "saved" && card.status !== "saved") return false;
    if (input.filter === "developing" && card.status !== "developing") return false;
    if (input.format !== "all" && card.format !== input.format) return false;
    if (input.channel !== "all" && card.channel.toLowerCase() !== input.channel) return false;
    if (input.source && input.source !== "all" && card.source.toLowerCase().replaceAll(" ", "-") !== input.source) return false;
    return true;
  });
}

export function discoverPreviewHref(id: string, brandId?: string) {
  return `/discover/${encodeURIComponent(id)}${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}`;
}

function channelLabel(value?: string) {
  const channel = value?.trim().toLowerCase();
  if (channel === "linkedin") return "LinkedIn";
  if (channel === "facebook") return "Facebook";
  if (channel === "youtube") return "YouTube";
  return "Instagram";
}
