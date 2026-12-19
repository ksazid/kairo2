import type { BrandIntelligenceProfile, SectorIntelligencePack } from "./source-policy";
import { DomainValidationError } from "./index";

export const SECTOR_INTELLIGENCE_PACKS = {
  generic: {
    id: "generic", version: "2", sector: "General", subsectors: [], topics: ["industry developments", "audience needs"],
    sourceWeights: { "agent-reach": 0.7, rss: 0.8, youtube: 0.55, "hacker-news": 0, bluesky: 0.55, github: 0, openalex: 0.1, crossref: 0.1 },
    queryTemplates: ["latest {topic}", "{topic} {geography}", "{topic} {audience}"],
  },
  "ai-technology": {
    id: "ai-technology",
    version: "1",
    sector: "AI / SaaS / Developer Technology",
    subsectors: ["Artificial Intelligence", "SaaS", "Developer Technology"],
    topics: ["AI agents", "software architecture", "developer tools", "AI product development"],
    sourceWeights: {
      "agent-reach": 0.6,
      rss: 0.95,
      youtube: 0.9,
      "hacker-news": 0.95,
      bluesky: 0.7,
      openalex: 0.5,
      crossref: 0.4,
      github: 1,
    },
    queryTemplates: [
      "latest {topic}",
      "{topic} {geography}",
      "{sector} {topic}",
    ],
  },
  "umrah-religious-travel": {
    id: "umrah-religious-travel",
    version: "1",
    sector: "Umrah / Religious Travel",
    subsectors: ["Umrah", "Pilgrimage", "Religious Travel"],
    topics: ["Umrah visa", "pilgrimage guidance", "Makkah travel", "Madinah travel"],
    sourceWeights: {
      "agent-reach": 0.55,
      rss: 1,
      youtube: 0.9,
      "hacker-news": 0,
      bluesky: 0.25,
      openalex: 0.1,
      crossref: 0.1,
    },
    queryTemplates: [
      "official {topic} {geography}",
      "Umrah {topic}",
      "religious travel {topic}",
    ],
  },
  motorcycles: {
    id: "motorcycles",
    version: "2",
    sector: "Motorcycles / Bikes",
    subsectors: ["Motorcycles", "Bikes", "Electric Motorcycles"],
    topics: ["motorcycle launches", "EV motorcycles", "motorcycle safety", "transport regulation"],
    sourceWeights: {
      "agent-reach": 0.65,
      rss: 0.95,
      youtube: 0.95,
      "hacker-news": 0,
      bluesky: 0.5,
      openalex: 0.1,
      crossref: 0.1,
    },
    queryTemplates: [
      "motorcycle {topic}",
      "automotive {topic} {geography}",
      "transport regulation {topic}",
    ],
  },
  "ias-upsc-education": {
    id: "ias-upsc-education",
    version: "2",
    sector: "IAS / UPSC Education",
    subsectors: ["UPSC", "IAS", "Civil Services Education"],
    topics: ["UPSC current affairs", "public policy", "Indian government", "civil services preparation"],
    sourceWeights: {
      "agent-reach": 0.6,
      rss: 1,
      youtube: 0.85,
      "hacker-news": 0,
      bluesky: 0.25,
      openalex: 0.2,
      crossref: 0.2,
    },
    queryTemplates: [
      "official India {topic}",
      "UPSC IAS {topic}",
      "government {topic} {geography}",
    ],
  },
  hospitality: {
    id: "hospitality",
    version: "1",
    sector: "Restaurants / Hospitality",
    subsectors: ["Restaurant", "Restaurants", "Hospitality", "Cafe", "Café", "Bakery", "Bistro", "Brasserie", "Patisserie", "Dining", "Food Service"],
    topics: ["local dining trends", "seasonal menus", "restaurant experiences", "hospitality trends"],
    sourceWeights: {
      "agent-reach": 0.9,
      rss: 0.95,
      youtube: 0.85,
      "hacker-news": 0,
      bluesky: 0.7,
      github: 0,
      openalex: 0.05,
      crossref: 0.05,
    },
    queryTemplates: [
      "local {topic} {geography}",
      "restaurant {topic} {geography}",
      "hospitality {topic} {audience}",
    ],
  },
  "fashion-retail": {
    id: "fashion-retail",
    version: "1",
    sector: "Fashion / Retail",
    subsectors: ["Fashion", "Fashion Retail", "Retail", "Clothing", "Apparel", "Fashion Boutique", "Handbags", "Satchels", "Leather Bags", "Leather Goods", "Womenswear", "Menswear"],
    topics: ["seasonal collections", "fashion trends", "styling guidance", "retail shopping occasions"],
    sourceWeights: {
      "agent-reach": 0.9, rss: 0.85, youtube: 0.85, "hacker-news": 0, bluesky: 0.65, github: 0, openalex: 0.05, crossref: 0.05,
    },
    queryTemplates: [
      "fashion {topic} {geography}",
      "retail {topic} {audience}",
      "latest {topic}",
    ],
  },
  clinics: {
    id: "clinics",
    version: "1",
    sector: "Clinics / Healthcare",
    subsectors: ["Clinic", "Clinics", "Healthcare", "Dental Clinic", "Medical Clinic", "Physiotherapy", "Aesthetic Clinic"],
    topics: ["preventive care", "treatment guidance", "patient questions", "health screening"],
    sourceWeights: {
      "agent-reach": 0.8, rss: 0.95, youtube: 0.8, "hacker-news": 0, bluesky: 0.45, github: 0, openalex: 0.45, crossref: 0.4,
    },
    queryTemplates: [
      "official {topic} {geography}",
      "clinic {topic} {audience}",
      "healthcare {topic}",
    ],
  },
  "real-estate": {
    id: "real-estate",
    version: "1",
    sector: "Real Estate / Property",
    subsectors: ["Real Estate", "Estate Agency", "Property Sales", "Property Lettings", "Property Management", "Realtor"],
    topics: ["local property market", "buying guidance", "renting guidance", "neighbourhood living"],
    sourceWeights: {
      "agent-reach": 0.9, rss: 0.95, youtube: 0.8, "hacker-news": 0, bluesky: 0.5, github: 0, openalex: 0.1, crossref: 0.1,
    },
    queryTemplates: [
      "property {topic} {geography}",
      "real estate {topic} {audience}",
      "latest {topic} {geography}",
    ],
  },
  "salons-spas": {
    id: "salons-spas",
    version: "1",
    sector: "Salons / Spas / Beauty",
    subsectors: ["Salon", "Hair Salon", "Beauty Salon", "Nail Salon", "Spa", "Barbershop", "Beauty"],
    topics: ["hair and beauty trends", "treatment guidance", "self-care rituals", "seasonal beauty occasions"],
    sourceWeights: {
      "agent-reach": 0.9, rss: 0.85, youtube: 0.9, "hacker-news": 0, bluesky: 0.6, github: 0, openalex: 0.05, crossref: 0.05,
    },
    queryTemplates: [
      "salon {topic} {geography}",
      "beauty {topic} {audience}",
      "latest {topic}",
    ],
  },
  "hotels-experiences": {
    id: "hotels-experiences",
    version: "1",
    sector: "Hotels / Experiences",
    subsectors: ["Hotel", "Hotels", "Resort", "Guesthouse", "Accommodation", "Tour Operator", "Visitor Attraction", "Experiences"],
    topics: ["local visitor experiences", "seasonal travel occasions", "destination guidance", "guest experiences"],
    sourceWeights: {
      "agent-reach": 0.9, rss: 0.95, youtube: 0.9, "hacker-news": 0, bluesky: 0.65, github: 0, openalex: 0.05, crossref: 0.05,
    },
    queryTemplates: [
      "hotel {topic} {geography}",
      "visitor {topic} {audience}",
      "travel {topic} {geography}",
    ],
  },
  "fitness-coaching": {
    id: "fitness-coaching",
    version: "1",
    sector: "Fitness / Coaching",
    subsectors: ["Fitness", "Fitness Coaching", "Gym", "Personal Training", "Strength Training", "Yoga Studio", "Pilates Studio"],
    topics: ["training guidance", "fitness habits", "nutrition basics", "recovery and mobility"],
    sourceWeights: {
      "agent-reach": 0.9, rss: 0.85, youtube: 0.95, "hacker-news": 0, bluesky: 0.6, github: 0, openalex: 0.25, crossref: 0.2,
    },
    queryTemplates: [
      "fitness {topic} {geography}",
      "training {topic} {audience}",
      "latest {topic}",
    ],
  },
  "home-services": {
    id: "home-services",
    version: "1",
    sector: "Home Services / Trades",
    subsectors: ["Home Services", "Plumbing", "Electrical Services", "Cleaning Services", "Handyman", "Home Renovation", "HVAC"],
    topics: ["home maintenance", "seasonal home care", "repair guidance", "energy-saving home upgrades"],
    sourceWeights: {
      "agent-reach": 0.9, rss: 0.9, youtube: 0.85, "hacker-news": 0, bluesky: 0.5, github: 0, openalex: 0.1, crossref: 0.1,
    },
    queryTemplates: [
      "home services {topic} {geography}",
      "local {topic} {audience}",
      "latest {topic} {geography}",
    ],
  },
  "professional-services": {
    id: "professional-services",
    version: "1",
    sector: "Professional Services",
    subsectors: ["Professional Services", "Audit", "Tax Advisory", "Accounting", "Legal Services", "Advisory", "Audit Tax and Advisory", "Law Firm", "Accounting Firm"],
    topics: ["regulatory updates", "tax deadlines and compliance", "audit guidance", "business advisory for finance leaders"],
    sourceWeights: {
      "agent-reach": 0.75, rss: 0.95, youtube: 0.7, "hacker-news": 0.1, bluesky: 0.4, github: 0, openalex: 0.25, crossref: 0.2,
    },
    queryTemplates: [
      "official {topic} {geography}",
      "professional services {topic}",
      "{topic} {audience}",
    ],
  },
  education: {
    id: "education",
    version: "1",
    sector: "Education / Learning",
    subsectors: ["Education", "School", "College", "Tutoring", "Language School", "Online Learning", "Academy"],
    topics: ["study guidance", "course and enrolment occasions", "learner questions", "education policy"],
    sourceWeights: {
      "agent-reach": 0.8, rss: 0.95, youtube: 0.9, "hacker-news": 0, bluesky: 0.5, github: 0, openalex: 0.35, crossref: 0.3,
    },
    queryTemplates: [
      "education {topic} {geography}",
      "official {topic} {audience}",
      "latest {topic}",
    ],
  },
  "banking-finance": {
    id: "banking-finance", version: "1", sector: "Banking / Finance",
    subsectors: ["Banking", "Bank", "Financial Services", "Insurance", "Mortgages", "Loans", "Payments", "Fintech", "Wealth Management"],
    topics: ["personal banking guidance", "mortgage and loan guidance", "savings and payments", "financial regulation updates"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.75, "hacker-news": 0.15, bluesky: 0.45, github: 0, openalex: 0.15, crossref: 0.1 },
    queryTemplates: ["official {topic} {geography}", "banking {topic}", "{topic} {audience}"],
  },
  "construction-property": {
    id: "construction-property", version: "1", sector: "Construction / Property Development",
    subsectors: ["Construction", "Property Development", "Building Contractor", "Civil Engineering", "Property Group", "Developments"],
    topics: ["construction project updates", "property development guidance", "building safety and standards", "housing and infrastructure developments"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.8, "hacker-news": 0, bluesky: 0.5, github: 0, openalex: 0.1, crossref: 0.05 },
    queryTemplates: ["construction {topic} {geography}", "property development {topic}", "{topic} {audience}"],
  },
  "logistics-freight": {
    id: "logistics-freight", version: "1", sector: "Logistics / Freight / Transport",
    subsectors: ["Logistics", "Freight", "Transport", "Shipping", "Warehousing", "Courier", "Haulage", "Supply Chain", "Trailers"],
    topics: ["freight and shipping updates", "supply chain guidance", "transport regulation", "warehousing and delivery operations"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.8, "hacker-news": 0.05, bluesky: 0.5, github: 0, openalex: 0.1, crossref: 0.05 },
    queryTemplates: ["logistics {topic} {geography}", "freight {topic}", "{topic} {audience}"],
  },

  "energy-utilities": {
    id: "energy-utilities", version: "1", sector: "Energy / Utilities",
    subsectors: ["Electricity", "Energy", "Utilities", "Water Supply", "Gas Supply", "Solar Energy", "Renewable Energy", "Power Grid"],
    topics: ["electricity supply and tariffs", "water supply and conservation", "renewable energy adoption", "energy saving for households"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.75, "hacker-news": 0.05, bluesky: 0.45, github: 0, openalex: 0.15, crossref: 0.1 },
    queryTemplates: ["official {topic} {geography}", "energy utilities {topic}", "{topic} {audience}"],
  },
  "media-publishing": {
    id: "media-publishing", version: "1", sector: "Media / Publishing",
    subsectors: ["Newspaper", "News Media", "Publishing", "Magazine", "Broadcasting", "Radio Station", "TV Station", "Journalism"],
    topics: ["local news and community stories", "media audience habits", "publishing and journalism updates", "community events coverage"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.8, "hacker-news": 0.1, bluesky: 0.65, github: 0, openalex: 0.1, crossref: 0.05 },
    queryTemplates: ["local news {topic} {geography}", "media publishing {topic}", "{topic} {audience}"],
  },
  sports: {
    id: "sports", version: "1", sector: "Sport / Clubs",
    subsectors: ["Football Club", "Sports Club", "Sports Association", "Athletics", "Olympic Sport", "Stadium", "Soccer"],
    topics: ["match fixtures and results", "youth sport development", "fan and community engagement", "athlete training and wellbeing"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.9, "hacker-news": 0, bluesky: 0.65, github: 0, openalex: 0.1, crossref: 0.05 },
    queryTemplates: ["sport {topic} {geography}", "football club {topic}", "{topic} {audience}"],
  },
  telecom: {
    id: "telecom", version: "1", sector: "Telecom / Connectivity",
    subsectors: ["Telecom", "Mobile Network", "Broadband", "Fibre Broadband", "Internet Provider", "Mobile Operator", "5G"],
    topics: ["mobile and broadband plans", "fibre broadband rollout", "5G coverage updates", "roaming and connectivity guidance"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.8, "hacker-news": 0.15, bluesky: 0.5, github: 0, openalex: 0.1, crossref: 0.05 },
    queryTemplates: ["official {topic} {geography}", "telecom {topic}", "{topic} {audience}"],
  },
  "ngo-charity": {
    id: "ngo-charity", version: "1", sector: "NGO / Charity / Community",
    subsectors: ["NGO", "Charity", "Nonprofit", "Foundation", "Community Organisation", "Volunteering", "Fundraising"],
    topics: ["community support programmes", "volunteering opportunities", "fundraising and donations", "social impact stories"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.85, "hacker-news": 0, bluesky: 0.6, github: 0, openalex: 0.15, crossref: 0.1 },
    queryTemplates: ["charity {topic} {geography}", "community {topic}", "{topic} {audience}"],
  },
  "arts-culture": {
    id: "arts-culture", version: "1", sector: "Arts / Culture / Heritage",
    subsectors: ["Museum", "Art Gallery", "Theatre", "Heritage Site", "Cultural Organisation", "Performing Arts", "Exhibition", "Arts Council", "Creative Funding"],
    topics: ["exhibitions and performances", "heritage and museum visits", "arts funding and grants guidance", "creative community programmes"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.85, "hacker-news": 0, bluesky: 0.6, github: 0, openalex: 0.2, crossref: 0.15 },
    queryTemplates: ["arts culture {topic} {geography}", "museum heritage {topic}", "{topic} {audience}"],
  },

  "capital-markets": {
    id: "capital-markets", version: "1", sector: "Capital Markets / Stock Exchange",
    subsectors: ["Stock Exchange", "Capital Markets", "Listed Securities", "Bonds and Equities", "Market Listings"],
    topics: ["listed company announcements", "bond and equity listings", "investor market guidance", "trading and market statistics"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.7, "hacker-news": 0.1, bluesky: 0.45, github: 0, openalex: 0.15, crossref: 0.1 },
    queryTemplates: ["official {topic} {geography}", "stock exchange {topic}", "{topic} {audience}"],
  },
  "development-bank": {
    id: "development-bank", version: "1", sector: "Development Bank / Promotional Finance",
    subsectors: ["Development Bank", "Promotional Bank", "SME Finance Schemes", "Guarantee Schemes", "Blended Finance"],
    topics: ["SME financing schemes", "guarantee and co-financing support", "business investment readiness", "sustainable project finance"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.7, "hacker-news": 0.05, bluesky: 0.4, github: 0, openalex: 0.15, crossref: 0.1 },
    queryTemplates: ["official {topic} {geography}", "development bank {topic}", "{topic} {audience}"],
  },
  "public-transport": {
    id: "public-transport", version: "1", sector: "Public Transport / Transport Authority",
    subsectors: ["Transport Authority", "Public Transport", "Bus Services", "Road Safety", "Maritime Transport", "Aviation Regulation"],
    topics: ["bus routes and service updates", "road safety guidance", "transport licensing and permits", "sustainable mobility choices"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.8, "hacker-news": 0, bluesky: 0.55, github: 0, openalex: 0.1, crossref: 0.05 },
    queryTemplates: ["official {topic} {geography}", "public transport {topic}", "{topic} {audience}"],
  },
  "public-safety": {
    id: "public-safety", version: "1", sector: "Police / Public Safety",
    subsectors: ["Police Force", "Public Safety", "Community Policing", "Crime Prevention", "Emergency Services"],
    topics: ["crime prevention guidance", "community policing updates", "road and personal safety", "reporting and victim support"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.85, "hacker-news": 0, bluesky: 0.55, github: 0, openalex: 0.1, crossref: 0.05 },
    queryTemplates: ["official {topic} {geography}", "police {topic}", "{topic} {audience}"],
  },
  "financial-regulation": {
    id: "financial-regulation", version: "1", sector: "Financial Regulation / Regulator",
    subsectors: ["Financial Regulator", "Financial Services Authority", "Consumer Protection Finance", "Licensing and Supervision", "Anti-Money-Laundering Supervision"],
    topics: ["consumer protection alerts", "licensing and supervision updates", "financial scams prevention", "regulatory guidance for firms"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.7, "hacker-news": 0.1, bluesky: 0.45, github: 0, openalex: 0.15, crossref: 0.1 },
    queryTemplates: ["official {topic} {geography}", "financial regulator {topic}", "{topic} {audience}"],
  },

  "planning-authority": {
    id: "planning-authority", version: "1", sector: "Planning Authority / Development Planning",
    subsectors: ["Planning Authority", "Development Applications", "Planning Permits", "Public Consultation Planning", "Heritage and Environment Planning"],
    topics: ["development applications guidance", "planning permits explained", "public consultation on planning policy", "heritage and environment in planning decisions"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.7, "hacker-news": 0, bluesky: 0.5, github: 0, openalex: 0.15, crossref: 0.1 },
    queryTemplates: ["official {topic} {geography}", "planning authority {topic}", "{topic} {audience}"],
  },
  "taxi-cab": {
    id: "taxi-cab", version: "1", sector: "Taxi / Cab / Private Hire",
    subsectors: ["Taxi Service", "Cab Service", "Airport Transfers", "Private Hire", "Chauffeur Service"],
    topics: ["airport transfers and pickup guidance", "safe late-night cab rides", "booking and pickup tips", "family and group travel by cab"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.9, youtube: 0.75, "hacker-news": 0, bluesky: 0.5, github: 0, openalex: 0.05, crossref: 0.05 },
    queryTemplates: ["{topic} {geography}", "taxi cab {topic}", "{topic} {audience}"],
  },
  "science-research": {
    id: "science-research", version: "1", sector: "Science / Research / Innovation",
    subsectors: ["Science Council", "Research Funding", "Innovation Agency", "Research Institute", "Laboratory Science"],
    topics: ["research funding and grants guidance", "innovation projects and discoveries", "science careers and education", "research impact for the community"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.8, "hacker-news": 0.3, bluesky: 0.6, github: 0.2, openalex: 0.8, crossref: 0.6 },
    queryTemplates: ["official {topic} {geography}", "science research {topic}", "{topic} {audience}"],
  },
  "hospice-care": {
    id: "hospice-care", version: "1", sector: "Hospice / Palliative Care",
    subsectors: ["Hospice Care", "Palliative Care", "Bereavement Support", "Carer Support", "End-of-Life Care"],
    topics: ["palliative care support explained", "support for families and carers", "bereavement support and remembrance", "volunteering and community support"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.9, youtube: 0.7, "hacker-news": 0, bluesky: 0.45, github: 0, openalex: 0.3, crossref: 0.2 },
    queryTemplates: ["official {topic} {geography}", "hospice palliative {topic}", "{topic} {audience}"],
  },
  "central-bank": {
    id: "central-bank", version: "1", sector: "Central Bank / Monetary Policy",
    subsectors: ["Central Bank", "Monetary Policy", "Financial Stability", "Currency and Payments", "Economic Statistics"],
    topics: ["monetary policy explained", "financial stability updates", "currency and payments guidance", "economic statistics and outlook"],
    sourceWeights: { "agent-reach": 0.85, rss: 0.95, youtube: 0.7, "hacker-news": 0.1, bluesky: 0.45, github: 0, openalex: 0.3, crossref: 0.2 },
    queryTemplates: ["official {topic} {geography}", "central bank {topic}", "{topic} {audience}"],
  },
  "government-public-service": {
    id: "government-public-service", version: "1", sector: "Government / Public Service",
    subsectors: ["Government Agency", "Public Services", "Civil Service", "Local Council", "Public Administration"],
    topics: ["public services guidance", "applications and permits explained", "community services and support", "public consultations and policy updates"],
    sourceWeights: { "agent-reach": 0.9, rss: 0.95, youtube: 0.75, "hacker-news": 0, bluesky: 0.5, github: 0, openalex: 0.1, crossref: 0.1 },
    queryTemplates: ["official {topic} {geography}", "government public service {topic}", "{topic} {audience}"],
  },
} as const satisfies Record<string, SectorIntelligencePack>;

export function selectSectorIntelligencePack(
  profile: BrandIntelligenceProfile,
  packs: readonly SectorIntelligencePack[] = Object.values(SECTOR_INTELLIGENCE_PACKS),
): SectorIntelligencePack {
  if (profile.sectorPackId !== undefined) {
    const canonical = packs.find((pack) => pack.id === profile.sectorPackId);
    if (!canonical) throw new DomainValidationError("Canonical Brand sector pack is unavailable");
    return canonical;
  }
  const classifications = [profile.sector, profile.subsector]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map(normalize);
  if (!classifications.length) return packs.find((pack) => pack.id === "generic") ?? SECTOR_INTELLIGENCE_PACKS.generic;

  const ranked = packs
    .map((pack) => ({ pack, score: packMatchScore(classifications, pack) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.pack.id.localeCompare(b.pack.id));
  return ranked[0]?.pack ?? packs.find((pack) => pack.id === "generic") ?? SECTOR_INTELLIGENCE_PACKS.generic;
}

function packMatchScore(classifications: readonly string[], pack: SectorIntelligencePack): number {
  const labels = [pack.sector, ...pack.subsectors].map(normalize).filter(Boolean);
  let best = 0;
  for (const classification of classifications) {
    for (const label of labels) {
      if (classification === label) best = Math.max(best, 100);
      else if (label.includes(classification) || classification.includes(label)) best = Math.max(best, 70);
      else best = Math.max(best, tokenOverlap(classification, label));
    }
  }
  return best;
}

function tokenOverlap(left: string, right: string): number {
  const leftTokens = tokenSet(left);
  const rightTokens = tokenSet(right);
  if (!leftTokens.size || !rightTokens.size) return 0;
  let common = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) common += 1;
  return Math.round((common / Math.max(leftTokens.size, rightTokens.size)) * 50);
}

function tokenSet(value: string): Set<string> {
  return new Set(value.split(/[^a-z0-9]+/g).filter((token) => token.length > 1));
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
