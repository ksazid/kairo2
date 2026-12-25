/**
 * Terminology packs (Slice 1, 2026-12-23): sector knowledge as data,
 * ported from the shadow prototype packs/*.json (5 demo sectors;
 * mock veterinary pack intentionally not ported). Core resolver is
 * sector-agnostic; a new sector is new pack data, zero core changes.
 * Product additions vs shadow: "skin lab" (clinics skin-treatments)
 * and "holiday inn" (hotels) for compound-name splitting, and the
 * shared expanded MALTA_TOWNS list (shadow packs carried 27 towns
 * each, duplicated; product list unions the shadow variants with
 * the locality lists already in extraction-quality-gate /
 * brand-brain-bootstrap / brand-field-cleanup, incl. Luqa, plus the
 * remaining Malta/Gozo localities). Town variants are matched
 * diacritic-folded by the resolver, so ASCII variants suffice;
 * Maltese spellings are kept for receipt readability.
 */
import {
  canonicalTermKey, matchTermTokensAt, singularizeTermToken,
  termTokens,
} from "./term-morphology";

export interface TerminologyConcept {
  id: string;
  label: string;
  cluster: string;
  terms: string[];
  strength: "strong" | "normal";
  volatile?: boolean;
  /** Service concept (fix-loop13 Slice A): its terms are
   *  canonical service terms for the pack — hint, canonical
   *  admission, cluster evidence, lexicon and UI offer
   *  surfaces derive from this pack data instead of scattered
   *  code lists. Identity/generic concepts (dental care,
   *  hotel stays, restaurant dining, property sales, hair and
   *  beauty, nails, gym) leave it unset: their terms hint and
   *  cluster as identity, never close a service question. */
  service?: boolean;
}
export interface TerminologyIdentityTerm {
  term: string;
  cluster: string | null;
}
export interface TerminologyPack {
  sector: string;
  label: string;
  clusterQuestion: string;
  clusters: string[];
  contradictory: Array<[string, string]>;
  concepts: TerminologyConcept[];
  guardrails: string[];
  identityTerms: TerminologyIdentityTerm[];
}

/** Canonical Malta/Gozo town -> matched variants (longest first at
 *  match time; "rabat gozo" -> Victoria (Gozo) beats bare "rabat"). */
export const MALTA_TOWNS: Record<string, string[]> = {
 "Attard": [
  "attard"
 ],
 "Balzan": [
  "balzan"
 ],
 "Birgu": [
  "birgu",
  "vittoriosa",
  "citta vittoriosa"
 ],
 "Birkirkara": [
  "birkirkara"
 ],
 "Birżebbuġa": [
  "birzebbuga",
  "birżebbuġa"
 ],
 "Bormla": [
  "bormla",
  "cospicua"
 ],
 "Dingli": [
  "dingli",
  "had-dingli"
 ],
 "Fgura": [
  "fgura"
 ],
 "Floriana": [
  "floriana"
 ],
 "Fontana": [
  "fontana gozo"
 ],
 "Għajnsielem": [
  "ghajnsielem",
  "għajnsielem"
 ],
 "Għarb": [
  "gharb",
  "għarb"
 ],
 "Għargħur": [
  "gharghur",
  "għargħur"
 ],
 "Għasri": [
  "ghasri",
  "għasri"
 ],
 "Għaxaq": [
  "ghaxaq",
  "għaxaq",
  "hal ghaxaq"
 ],
 "Gudja": [
  "gudja",
  "hal gudja"
 ],
 "Gżira": [
  "gzira",
  "il-gzira",
  "gżira"
 ],
 "Ħamrun": [
  "hamrun",
  "ħamrun",
  "il-hamrun"
 ],
 "Iklin": [
  "iklin",
  "l-iklin"
 ],
 "Isla": [
  "isla",
  "senglea",
  "l-isla"
 ],
 "Kalkara": [
  "kalkara"
 ],
 "Kerċem": [
  "kercem",
  "kerċem"
 ],
 "Kirkop": [
  "kirkop",
  "hal kirkop"
 ],
 "Lija": [
  "lija",
  "hal lija"
 ],
 "Luqa": [
  "luqa",
  "hal luqa"
 ],
 "Marsa": [
  "marsa",
  "il-marsa"
 ],
 "Marsaskala": [
  "marsaskala"
 ],
 "Marsaxlokk": [
  "marsaxlokk"
 ],
 "Mdina": [
  "mdina",
  "l-imdina"
 ],
 "Mellieħa": [
  "mellieha",
  "il-mellieha",
  "mellieħa"
 ],
 "Mġarr": [
  "mgarr",
  "l-imgarr",
  "mġarr"
 ],
 "Mosta": [
  "mosta",
  "il-mosta"
 ],
 "Mqabba": [
  "mqabba",
  "l-imqabba"
 ],
 "Msida": [
  "msida",
  "l-imsida"
 ],
 "Mtarfa": [
  "mtarfa",
  "l-imtarfa"
 ],
 "Munxar": [
  "munxar"
 ],
 "Nadur": [
  "nadur"
 ],
 "Naxxar": [
  "naxxar"
 ],
 "Paola": [
  "paola",
  "rahal gdid",
  "raħal ġdid"
 ],
 "Pembroke": [
  "pembroke"
 ],
 "Pietà": [
  "pieta",
  "pietà"
 ],
 "Qala": [
  "qala"
 ],
 "Qawra": [
  "qawra"
 ],
 "Qormi": [
  "qormi",
  "hal qormi",
  "citta pinto"
 ],
 "Qrendi": [
  "qrendi"
 ],
 "Rabat": [
  "rabat malta",
  "ir-rabat",
  "rabat"
 ],
 "Ħal Safi": [
  "hal safi",
  "ħal safi"
 ],
 "St Julian's": [
  "st julian's",
  "st julians",
  "st julian",
  "saint julian's",
  "saint julians",
  "saint julian",
  "san giljan",
  "san ġiljan",
  "paceville"
 ],
 "San Ġwann": [
  "san gwann",
  "san ġwann"
 ],
 "San Lawrenz": [
  "san lawrenz"
 ],
 "St Paul's Bay": [
  "st paul's bay",
  "st pauls bay",
  "saint paul's bay",
  "saint pauls bay",
  "st paul bay",
  "saint paul bay",
  "san pawl il-bahar",
  "san pawl il-baħar",
  "bugibba",
  "buġibba"
 ],
 "Sannat": [
  "sannat"
 ],
 "Santa Luċija": [
  "santa lucija",
  "santa luċija"
 ],
 "Santa Venera": [
  "santa venera"
 ],
 "Siġġiewi": [
  "siggiewi",
  "siġġiewi"
 ],
 "Sliema": [
  "sliema",
  "tas-sliema"
 ],
 "Swieqi": [
  "swieqi",
  "is-swieqi",
  "branches is-swieqi"
 ],
 "Ta' Xbiex": [
  "ta' xbiex",
  "ta xbiex"
 ],
 "Tarxien": [
  "tarxien",
  "hal tarxien"
 ],
 "Valletta": [
  "valletta",
  "il-belt",
  "citta umilissima"
 ],
 "Victoria (Gozo)": [
  "victoria gozo",
  "ir-rabat ghawdex",
  "rabat gozo",
  "ir-rabat g awdex",
  "rabat g awdex"
 ],
 "Xagħra": [
  "xaghra",
  "xagħra"
 ],
 "Xewkija": [
  "xewkija"
 ],
 "Żabbar": [
  "zabbar",
  "żabbar",
  "haz-zabbar"
 ],
 "Żebbuġ": [
  "zebbug",
  "żebbuġ",
  "haz-zebbug"
 ],
 "Żejtun": [
  "zejtun",
  "iz-zejtun",
  "żejtun"
 ],
 "Żurrieq": [
  "zurrieq",
  "żurrieq"
 ],
 "Burmarrad": [
  "burmarrad"
 ],
 "Ta' Qali": [
  "ta' qali",
  "ta qali"
 ],
 "Xlendi": [
  "xlendi"
 ],
 "Marsalforn": [
  "marsalforn"
 ]
};

/** Conjunction fragment edge (fix-loop11 A): a service VALUE
 *  that starts or ends with a conjunction/list separator
 *  ("and dental implants", "dental implants and", "& …",
 *  "… &", "… ,"), doubles it ("X and and Y", "X & & Y",
 *  "X and & Y"), or splices it against a separator
 *  ("X and, Y", "X, & Y") is a truncated list fragment —
 *  residual/junk/not tappable on every surface, never split
 *  into a clean name beside a fragment name. A canonical
 *  term containing "and" ("rooms and suites", "lash and
 *  brow", "scale and polish") is not an edge; a separator-
 *  spliced conjunction (", and" / "and,") is, so split,
 *  junk and tappable surfaces agree instead of splitting
 *  into a clean name beside an "and Y" fragment name.
 *  OLD PATH DISABLED: edge conjunctions were function-word
 *  covered, so fragment edges were specific/confirmed/
 *  tappable and splits yielded "and Y" names. */
export function hasConjunctionFragmentEdge(value = ""): boolean {
  const trimmed = value.trim()
    .replace(/\s*\([^()]*\)\s*$/, "").trim();
  if (!trimmed) return false;
  // Leading "+" before a digit is a phone country code
  // ("+356 2100 0000" contact), never a conjunction edge.
  return /^(?:(?:and|or)\b|[&,;\-–—]|\+(?!\d))/i.test(trimmed)
    || /(?:\b(?:and|or)|[&+,;\-–—])$/i.test(trimmed)
    || /\b(?:and|or)\s+(?:and|or)\b/i.test(trimmed)
    || /[&+]\s*[&+]/i.test(trimmed)
    || /\b(?:and|or)\s*[&+]/i.test(trimmed)
    || /[&+]\s*(?:and|or)\b/i.test(trimmed)
    || /\b(?:and|or)\s*[,;]/i.test(trimmed)
    || /[,;]\s*(?:and|or)\b/i.test(trimmed)
    || /[,;]\s*[&+]/i.test(trimmed);
}
export const TERMINOLOGY_PACKS: Record<string, TerminologyPack> = {
  "clinics": {
   "sector": "clinics",
   "label": "Clinics/dental/aesthetics",
   "clusterQuestion": "What treatments do you want more bookings for?",
   "clusters": [
    "aesthetics",
    "dental",
    "general-health",
    "physio"
   ],
   "contradictory": [
    [
     "aesthetics",
     "general-health"
    ],
    [
     "dental",
     "general-health"
    ],
    [
     "aesthetics",
     "dental"
    ]
   ],
   "concepts": [
    {
     "id": "aesthetics-treatments",
     "label": "medical aesthetics treatments",
     "cluster": "aesthetics",
     "terms": [
      "medical aesthetics",
      "aesthetics clinic",
      "aesthetic clinic",
      "aesthetics",
      "med-aesthetic",
      "med aesthetic",
      "aesthetic treatments",
      "aesthetic"
     ],
     "strength": "strong"
    },
    {
     "id": "botox",
     "label": "Botox / anti-wrinkle injections",
     "cluster": "aesthetics",
     "terms": [
      "botox",
      "anti-wrinkle",
      "anti wrinkle",
      "botulinum",
      "botox injections",
      "anti wrinkle injections",
      "wrinkle injections",
      "forehead botox",
      "masseter botox",
      "migraine botox",
      "hyperhidrosis treatment",
      "excessive sweating treatment",
      "gummy smile botox",
      "lip flip",
      "trap botox",
      "trapezius botox",
      "calf slimming injections"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "fillers",
     "label": "dermal fillers",
     "cluster": "aesthetics",
     "terms": [
      "dermal fillers",
      "fillers",
      "lip filler",
      "profhilo",
      "skin boosters",
      "skin booster",
      "polynucleotides",
      "mesotherapy",
      "meso therapy",
      "lip fillers",
      "cheek fillers",
      "jawline filler",
      "chin filler",
      "tear trough filler",
      "lip enhancement",
      "cheek enhancement",
      "jawline contouring",
      "liquid facelift",
      "pdo threads",
      "thread lifts",
      "non-surgical nose job",
      "nose filler",
      "temple filler",
      "marionette line filler",
      "nasolabial filler",
      "cheek filler",
      "chin fillers",
      "jawline fillers",
      "temple fillers",
      "nose fillers",
      "tear trough fillers",
      "marionette fillers",
      "nasolabial fillers",
      "hand fillers",
      "neck fillers",
      "earlobe fillers",
      "non surgical rhinoplasty",
      "liquid rhinoplasty",
      "profile balancing",
      "facial balancing",
      "full face rejuvenation",
      "eight point facelift",
      "vampire facelift",
      "thread lifting",
      "pdo thread lift",
      "cog threads",
      "mono threads",
      "polynucleotide",
      "exosome treatment",
      "jalupro",
      "seventy hyal",
      "lumi eyes"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "laser",
     "label": "laser treatments",
     "cluster": "aesthetics",
     "terms": [
      "laser hair removal",
      "laser treatment",
      "laser treatments",
      "ipl",
      "laser",
      "hair transplant consultations",
      "hair transplant consultation",
      "hair restoration consultations",
      "hair transplant",
      "hair restoration",
      "tattoo removal",
      "laser tattoo removal",
      "hair loss treatment",
      "hair regrowth treatment",
      "scalp prp",
      "laser vein removal",
      "thread vein removal",
      "spider vein treatment",
      "laser skin rejuvenation",
      "laser acne treatment",
      "laser pigmentation removal",
      "laser vein treatment",
      "ipl treatment",
      "ipl hair removal",
      "soprano laser",
      "diode laser",
      "alexandrite laser",
      "nd yag laser",
      "co2 laser",
      "fractional laser",
      "erbium laser",
      "picosecond laser",
      "fue hair transplant",
      "fut hair transplant",
      "beard transplant",
      "eyebrow transplant",
      "prp hair treatment",
      "hair prp",
      "exosome hair treatment",
      "scalp micropigmentation",
      "permanent hair removal",
      "laser resurfacing treatments"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "skin-treatments",
     "label": "skin treatments",
     "cluster": "aesthetics",
     "terms": [
      "skin treatments",
      "chemical peel",
      "microneedling",
      "micro-needling",
      "micro needling",
      "dermaroller",
      "hydrafacial",
      "facial treatments",
      "prp",
      "glow treatments",
      "glow clinic",
      "skin lab",
      "chemical peeling",
      "skin peel",
      "facial peel",
      "skin tightening",
      "laser skin resurfacing",
      "skin resurfacing",
      "acne treatment",
      "acne treatments",
      "rosacea treatment",
      "pigmentation treatment",
      "thread lift",
      "non surgical facelift",
      "skin tag removal",
      "mole removal",
      "wart removal",
      "skin checks",
      "mole checks",
      "carbon facial",
      "oxygen facial",
      "led light therapy",
      "red light therapy",
      "exosome therapy",
      "polynucleotide treatment",
      "fat dissolving injections",
      "body contouring",
      "cryolipolysis",
      "varicose vein treatment",
      "varicose vein treatments",
      "varicose veins treatment",
      "varicose vein removal",
      "varicose veins",
      "varicose vein clinic",
      "cryotherapy",
      "cryo therapy",
      "cryotherapy treatment",
      "cryotherapy treatments",
      "cryotherapy sessions",
      "whole body cryotherapy",
      "cryotherapy clinic",
      "laser resurfacing",
      "skin lesion removal",
      "verruca removal",
      "emsculpt",
      "emface",
      "milk spot removal",
      "microdermabrasion",
      "dermabrasion",
      "radiofrequency treatment",
      "rf skin tightening",
      "ultrasound cavitation",
      "pressotherapy",
      "body sculpting",
      "cellulite treatment",
      "stretch mark treatment",
      "scar treatment",
      "electrolysis",
      "skin rejuvenation",
      "acne scar treatment",
      "melasma treatment",
      "sun damage treatment",
      "age spot removal",
      "broken vein treatment",
      "sclerotherapy",
      "thread veins",
      "spider veins",
      "leg vein treatment",
      "hand rejuvenation",
      "neck tightening",
      "jawline tightening",
      "double chin treatment",
      "fat freezing",
      "coolsculpting",
      "body toning",
      "prp facial",
      "vampire facial",
      "enzyme peel",
      "glycolic peel",
      "salicylic peel",
      "tca peel",
      "medical grade facials",
      "clinical facials",
      "bacne treatment",
      "milia removal",
      "cyst removal",
      "lipoma removal",
      "keloid treatment",
      "scar revision",
      "skin lesion treatment",
      "dermoscopy",
      "mole mapping",
      "full body mole mapping",
      "fat dissolving",
      "radiofrequency",
      "dermaplaning",
      "birthmark removal",
      "enzyme peels",
      "glycolic peels",
      "lactic peels",
      "salicylic peels",
      "mandelic peels",
      "retinol peels",
      "radiofrequency facials",
      "cavitation treatment",
      "dermarolling",
      "microneedling facials",
      "prp facials",
      "vampire facials"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "dental-care",
     "label": "dental care",
     "cluster": "dental",
     "terms": [
      "dental clinic",
      "dentist",
      "dental care",
      "dentistry",
      "dental"
     ],
     "strength": "strong"
    },
    {
     "id": "implants",
     "label": "dental implants",
     "cluster": "dental",
     "terms": [
      "dental implants",
      "implants",
      "full mouth implants",
      "all on four implants",
      "all-on-4 implants",
      "implant retained dentures",
      "single tooth implants",
      "implant surgery",
      "dental implant surgery",
      "ridge augmentation",
      "guided bone regeneration",
      "all on 6 implants",
      "teeth in a day",
      "same day implants",
      "immediate implants",
      "zygomatic implants",
      "mini implants",
      "implant retained crowns",
      "implant supported dentures"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "orthodontics",
     "label": "orthodontics",
     "cluster": "dental",
     "terms": [
      "orthodontics",
      "braces",
      "invisalign",
      "clear aligners",
      "invisible aligners",
      "aligner treatment",
      "aligners",
      "invisible braces",
      "teeth straightening",
      "tooth straightening",
      "straighten teeth",
      "teeth alignment",
      "smile alignment",
      "orthodontist",
      "clear aligner",
      "invisible aligner",
      "lingual braces",
      "ceramic braces",
      "metal braces",
      "self ligating braces",
      "damon braces",
      "early orthodontics",
      "adult orthodontics",
      "teen orthodontics",
      "orthodontic treatment",
      "bite correction",
      "overbite correction",
      "underbite correction",
      "crossbite correction",
      "open bite correction",
      "crowded teeth treatment",
      "gapped teeth treatment",
      "diastema closure",
      "retainers",
      "fixed retainers",
      "removable retainers",
      "essix retainers"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "teeth-whitening",
     "label": "teeth whitening",
     "cluster": "dental",
     "terms": [
      "teeth whitening",
      "tooth whitening",
      "whitening"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "root-canal",
     "label": "root canal treatment",
     "cluster": "dental",
     "terms": [
      "root canal treatment",
      "root canal therapy",
      "root canal",
      "endodontic treatment",
      "endodontics"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "dental-hygiene",
     "label": "dental hygiene",
     "cluster": "dental",
     "terms": [
      "dental examinations",
      "laser dentistry",
      "digital dentistry",
      "dental hygiene",
      "dental hygienist",
      "hygiene appointment",
      "scale and polish",
      "dental cleaning",
      "teeth cleaning",
      "clean and polish",
      "dental clean and polish",
      "scaling",
      "dental exam",
      "dental checkup",
      "dental check-ups",
      "dental checkups",
      "emergency dentist",
      "same day crowns",
      "tooth coloured fillings",
      "nervous patient dentistry",
      "children's dentistry",
      "kids dental checkups",
      "dental hygiene appointments",
      "oral hygiene",
      "dental check up",
      "routine dental checkup",
      "new patient dental exam",
      "dental examination",
      "oral examination",
      "oral cancer screening",
      "mouth cancer screening",
      "periodontal screening",
      "gum screening",
      "fluoride treatment",
      "fluoride varnish",
      "fissure sealants",
      "dental sealants",
      "airflow polishing",
      "air flow polishing",
      "guided biofilm therapy",
      "teeth stain removal",
      "bad breath treatment",
      "halitosis treatment",
      "dry mouth treatment",
      "sensitive teeth treatment",
      "tooth sensitivity treatment",
      "dental screening",
      "gum disease screening",
      "oral health screening"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "periodontal",
     "label": "gum disease treatment",
     "cluster": "dental",
     "terms": [
      "gum disease treatment",
      "gum disease",
      "periodontal treatment",
      "periodontal therapy",
      "periodontics",
      "gum treatment",
      "gum health treatment",
      "gum grafting",
      "bone grafting",
      "sinus lift",
      "gum surgery"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "dental-restorative",
     "label": "veneers and crowns",
     "cluster": "dental",
     "terms": [
      "composite bonding",
      "dental crowns",
      "dental crown",
      "veneers",
      "wisdom tooth removal",
      "dental fillings",
      "tooth fillings",
      "dental filling",
      "tooth filling",
      "dental extraction",
      "tooth extraction",
      "wisdom teeth removal",
      "dental bridge",
      "dental bridges",
      "dentures",
      "dental dentures",
      "smile makeover",
      "smile design",
      "dental sedation",
      "sedation dentistry",
      "kids dentistry",
      "children dentistry",
      "paediatric dentistry",
      "pediatric dentistry",
      "oral surgery",
      "dental surgery",
      "gum contouring",
      "dental veneers",
      "porcelain veneers",
      "composite veneers",
      "zirconia crowns",
      "implant crowns",
      "dental onlays",
      "dental inlays",
      "full dentures",
      "partial dentures",
      "implant dentures",
      "overdentures",
      "maryland bridge",
      "full mouth rehabilitation",
      "full mouth reconstruction",
      "occlusal splint",
      "night guard",
      "mouth guard",
      "sports mouthguard",
      "dental bonding",
      "edge bonding",
      "composite edge bonding",
      "tooth bonding",
      "gum depigmentation",
      "laser gum treatment",
      "frenectomy",
      "tongue tie release",
      "apicoectomy",
      "surgical extraction",
      "impacted wisdom tooth",
      "wisdom tooth surgery",
      "prosthodontics",
      "dental prosthetics"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "health-checks",
     "label": "health checks",
     "cluster": "general-health",
     "terms": [
      "health checks",
      "health check",
      "general practitioner",
      "gp clinic",
      "medical clinic",
      "clinic appointments",
      "health centre",
      "health center",
      "hospital",
      "health screening",
      "dermatology",
      "consultation"
     ],
     "strength": "strong"
    },
    {
     "id": "blood-tests",
     "label": "blood tests",
     "cluster": "general-health",
     "terms": [
      "blood tests",
      "blood test",
      "vaccinations",
      "vaccination",
      "vitamin infusions",
      "iv therapy",
      "iv drip",
      "flu vaccine",
      "travel vaccinations",
      "health assessments",
      "hearing tests",
      "hearing test",
      "eye tests",
      "eye test",
      "allergy tests",
      "allergy test",
      "allergy testing",
      "hearing checks",
      "eye exams",
      "vision tests",
      "allergy screening",
      "screening for allergies",
      "screening for allergy",
      "allergy screening tests",
      "screening tests for allergies",
      "diabetes screening",
      "screening for diabetes",
      "cholesterol screening",
      "screening for cholesterol",
      "blood pressure screening",
      "screening for high blood pressure",
      "cancer screening",
      "screening for cancer",
      "hearing screening",
      "screening for hearing loss",
      "screening for vision loss",
      "vision screening",
      "eye screening",
      "health screening tests",
      "ear wax removal",
      "ear syringing",
      "blood pressure checks",
      "cholesterol tests",
      "travel vaccines",
      "flu jabs",
      "vitamin injections",
      "b12 injections",
      "iv vitamin therapy",
      "pregnancy scans",
      "ultrasound scans",
      "x-ray services",
      "mri scans",
      "ct scans",
      "fertility treatment",
      "ivf treatment",
      "weight loss injections",
      "medical weight loss",
      "gastric bypass surgery",
      "bypass surgery",
      "dermatology consultations",
      "skin cancer checks",
      "prostate screening",
      "cervical screening",
      "breast screening",
      "bowel screening",
      "sti testing",
      "std testing",
      "hiv testing",
      "covid testing",
      "pcr testing",
      "antigen testing",
      "asthma screening",
      "screening for asthma",
      "thyroid screening",
      "screening for thyroid",
      "screening for thyroid problems",
      "thyroid function screening",
      "screening for thyroid disorders",
      "thyroid disorder screening",
      "food allergy screening",
      "screening for food allergies",
      "allergy and asthma screening",
      "asthma and allergy screening",
      "screening for allergies and asthma",
      "hypertension screening",
      "screening for hypertension",
      "anaemia screening",
      "anemia screening",
      "screening for anaemia",
      "vitamin deficiency screening",
      "screening for vitamin deficiency",
      "hormone screening",
      "screening for hormone imbalance",
      "osteoporosis screening",
      "screening for osteoporosis",
      "glaucoma screening",
      "screening for glaucoma",
      "lung function screening",
      "heart screening",
      "cardiac screening",
      "kidney screening",
      "liver screening",
      "skin screening",
      "mole screening",
      "fertility screening",
      "screening for fertility",
      "thyroid treatment",
      "thyroid treatments",
      "thyroid clinic",
      "thyroid care",
      "thyroid testing",
      "thyroid tests",
      "thyroid function tests",
      "thyroid function test",
      "snoring treatment",
      "snoring treatments",
      "snoring clinic",
      "anti snoring treatment",
      "sleep apnoea treatment",
      "sleep apnea treatment",
      "sleep apnoea clinic",
      "iv drips",
      "iv drip treatments",
      "iv drip therapy",
      "vitamin drips",
      "vitamin drip",
      "hydration drips",
      "iv hydration",
      "drip therapy",
      "vitamin drip therapy",
      "coeliac screening",
      "celiac screening",
      "screening for coeliac disease",
      "screening for celiac disease",
      "coeliac disease screening",
      "sleep apnoea screening",
      "sleep apnea screening",
      "screening for sleep apnoea",
      "screening for sleep apnea",
      "apnoea screening",
      "apnea screening",
      "sleep screening",
      "snoring screening",
      "vitamin d screening",
      "screening for vitamin d",
      "screening for vitamin d deficiency",
      "vitamin b12 screening",
      "b12 screening",
      "iron screening",
      "screening for iron deficiency",
      "iron deficiency screening",
      "ferritin screening",
      "liver function screening",
      "screening for liver function",
      "screening for liver disease",
      "liver disease screening",
      "fatty liver screening",
      "fibrosis screening",
      "skin cancer screening",
      "screening for skin cancer",
      "melanoma screening",
      "eyesight screening",
      "screening for eyesight",
      "visual screening",
      "retinal screening",
      "diabetic eye screening",
      "diabetic retinopathy screening",
      "eye disease screening",
      "cataract screening",
      "macular degeneration screening",
      "keratoconus screening",
      "dry eye screening",
      "pollen screening",
      "screening for pollen allergy",
      "pollen allergy screening",
      "hay fever screening",
      "screening for hay fever",
      "dust mite screening",
      "prostate cancer screening",
      "screening for prostate cancer",
      "psa screening",
      "breast cancer screening",
      "screening for breast cancer",
      "cervical cancer screening",
      "screening for cervical cancer",
      "hpv screening",
      "bowel cancer screening",
      "screening for bowel cancer",
      "colorectal screening",
      "lung cancer screening",
      "screening for lung cancer",
      "lung screening",
      "ovarian cancer screening",
      "screening for ovarian cancer",
      "testicular screening",
      "testicular cancer screening",
      "screening for testicular cancer",
      "thyroid cancer screening",
      "kidney cancer screening",
      "bladder cancer screening",
      "pancreatic cancer screening",
      "stomach cancer screening",
      "dementia screening",
      "screening for dementia",
      "cognitive screening",
      "memory screening",
      "depression screening",
      "screening for depression",
      "anxiety screening",
      "screening for anxiety",
      "mental health screening",
      "adhd screening",
      "screening for adhd",
      "autism screening",
      "screening for autism",
      "hearing loss screening",
      "tinnitus screening",
      "balance screening",
      "vertigo screening",
      "newborn screening",
      "neonatal screening",
      "pregnancy screening",
      "antenatal screening",
      "prenatal screening",
      "genetic screening",
      "hereditary screening",
      "carrier screening",
      "brca screening",
      "hepatitis screening",
      "screening for hepatitis",
      "tuberculosis screening",
      "screening for tuberculosis",
      "tb screening",
      "hiv screening",
      "screening for hiv",
      "sti screening",
      "std screening",
      "syphilis screening",
      "chlamydia screening",
      "prediabetes screening",
      "screening for prediabetes",
      "glucose screening",
      "insulin screening",
      "lipid screening",
      "heart disease screening",
      "cardiovascular screening",
      "stroke risk screening",
      "aneurysm screening",
      "abdominal aortic aneurysm screening",
      "carotid screening",
      "ecg screening",
      "bone health screening",
      "mineral screening",
      "magnesium screening",
      "zinc screening",
      "calcium screening",
      "potassium screening",
      "electrolyte screening",
      "testosterone screening",
      "cortisol screening",
      "oestrogen screening",
      "estrogen screening",
      "progesterone screening",
      "sperm screening",
      "semen screening",
      "ovarian reserve screening",
      "menopause screening",
      "andropause screening",
      "obesity screening",
      "bmi screening",
      "nutrition screening",
      "food intolerance screening",
      "gluten screening",
      "lactose screening",
      "copd screening",
      "respiratory screening",
      "ear screening",
      "foot screening",
      "diabetic foot screening",
      "wound screening",
      "ulcer screening",
      "varicose vein screening",
      "vein screening",
      "circulation screening",
      "kidney disease screening",
      "screening for kidney disease",
      "renal screening",
      "gallstone screening",
      "kidney stone screening",
      "urinary screening",
      "bladder screening",
      "incontinence screening",
      "pelvic screening",
      "endometrial screening",
      "fibroid screening",
      "endometriosis screening",
      "pcos screening",
      "polycystic ovary screening",
      "mammogram screening",
      "smear screening",
      "skin lesion screening",
      "fungal screening",
      "hair loss screening",
      "scalp screening",
      "bite screening",
      "jaw screening",
      "tmj screening",
      "posture screening",
      "spine screening",
      "joint screening",
      "arthritis screening",
      "gout screening",
      "autoimmune screening",
      "inflammation screening",
      "infection screening",
      "sepsis screening",
      "mrsa screening",
      "covid screening",
      "flu screening",
      "viral screening",
      "bacterial screening",
      "parasite screening",
      "travel screening",
      "occupational screening",
      "pre employment screening",
      "insurance screening",
      "visa screening",
      "cardiac risk screening",
      "health risk screening",
      "lifestyle screening",
      "preventive screening",
      "preventative screening",
      "early detection screening",
      "full body screening",
      "whole body screening",
      "total body screening",
      "comprehensive health screening",
      "executive health screening",
      "annual health screening",
      "well man screening",
      "well woman screening",
      "full body checkup",
      "full health check",
      "executive health check",
      "well man clinic",
      "well woman clinic",
      "mens health clinic",
      "womens health clinic",
      "menopause clinic",
      "menopause treatment",
      "hrt",
      "hormone replacement therapy",
      "testosterone therapy",
      "erectile dysfunction treatment",
      "sexual health clinic",
      "contraception services",
      "coil fitting",
      "iud fitting",
      "cervical smear",
      "smear test",
      "pap smear",
      "hpv testing",
      "hpv vaccine",
      "shingles vaccine",
      "pneumonia vaccine",
      "meningitis vaccine",
      "yellow fever vaccine",
      "rabies vaccine",
      "hepatitis vaccine",
      "mmr vaccine",
      "tetanus vaccine",
      "travel health clinic",
      "medical certificates",
      "sick notes",
      "driving medicals",
      "diving medicals",
      "occupational health",
      "pre employment medicals",
      "insurance medicals",
      "visa medicals",
      "sports medicals",
      "blood pressure monitoring",
      "ambulatory blood pressure",
      "ecg",
      "electrocardiogram",
      "echocardiogram",
      "echo scan",
      "stress test",
      "exercise stress test",
      "holter monitor",
      "lung function tests",
      "spirometry",
      "sleep study",
      "sleep clinic",
      "sleep apnoea tests",
      "colonoscopy",
      "endoscopy",
      "gastroscopy",
      "sigmoidoscopy",
      "cystoscopy",
      "hysteroscopy",
      "mammogram",
      "mammography",
      "dexa scan",
      "bone density scan",
      "ultrasound",
      "doppler ultrasound",
      "abdominal ultrasound",
      "pelvic ultrasound",
      "transvaginal ultrasound",
      "prostate ultrasound",
      "thyroid ultrasound",
      "breast ultrasound",
      "vascular ultrasound",
      "carotid doppler",
      "venous doppler",
      "x ray",
      "chest x ray",
      "panoramic x ray",
      "cbct",
      "cone beam ct",
      "mri scan",
      "ct scan",
      "pet scan",
      "genetic testing",
      "dna testing",
      "food intolerance testing",
      "food sensitivity testing",
      "gut health testing",
      "microbiome testing",
      "stool testing",
      "urine testing",
      "urinalysis",
      "semen analysis",
      "sperm testing",
      "hormone testing",
      "cortisol testing",
      "testosterone testing",
      "fertility testing",
      "ovarian reserve testing",
      "amh testing",
      "pregnancy testing",
      "std screening tests",
      "hepatitis testing",
      "syphilis testing",
      "chlamydia testing",
      "tb testing",
      "tuberculosis testing",
      "flu testing",
      "rsv testing",
      "strep testing",
      "allergy blood tests",
      "ige testing",
      "coeliac testing",
      "celiac testing",
      "gluten intolerance testing",
      "lactose intolerance testing",
      "sibo testing",
      "breath testing",
      "hydrogen breath test",
      "urea breath test",
      "h pylori testing",
      "liver function tests",
      "kidney function tests",
      "renal function tests",
      "lipid profile",
      "cholesterol testing",
      "diabetes testing",
      "hba1c testing",
      "glucose testing",
      "insulin testing",
      "iron studies",
      "ferritin testing",
      "b12 testing",
      "folate testing",
      "vitamin d testing",
      "calcium testing",
      "magnesium testing",
      "zinc testing",
      "electrolyte testing",
      "full blood count",
      "inflammatory markers",
      "crp testing",
      "autoimmune testing",
      "coagulation testing",
      "psa testing",
      "prostate testing",
      "tumour markers",
      "tumor markers",
      "cancer markers",
      "brca testing",
      "nipt",
      "non invasive prenatal testing",
      "anomaly scan",
      "dating scan",
      "growth scan",
      "4d scan",
      "early pregnancy scan",
      "gender scan",
      "fertility scan",
      "follicle tracking",
      "antral follicle count",
      "ovarian scan",
      "fibroid scan",
      "endometriosis scan",
      "pcos scan",
      "prostate scan",
      "bladder scan",
      "kidney scan",
      "liver scan",
      "gallbladder scan",
      "aneurysm scan",
      "weight loss clinic",
      "medical weight loss clinic",
      "gastric balloon",
      "iv vitamin infusions",
      "nad therapy",
      "nad infusions",
      "glutathione infusions",
      "vitamin c infusions",
      "iron infusions",
      "iron infusion therapy",
      "prostate checks"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "specialist-care",
     "label": "specialist care",
     "cluster": "general-health",
     "terms": [
      "migraine treatment",
      "psoriasis treatment",
      "eczema treatment",
      "eye examinations",
      "cardiology",
      "cardiologist",
      "gynaecology",
      "gynecology",
      "gynaecologist",
      "gynecologist",
      "paediatrics",
      "pediatrics",
      "paediatrician",
      "pediatrician",
      "urology",
      "urologist",
      "neurology",
      "neurologist",
      "psychiatry",
      "psychiatrist",
      "psychology",
      "psychologist",
      "counselling",
      "counseling",
      "counsellor",
      "counselor",
      "dietitian",
      "dietician",
      "nutritionist",
      "optometry",
      "optometrist",
      "audiology",
      "audiologist",
      "radiology",
      "radiologist",
      "pathology",
      "pathologist",
      "anaesthetics",
      "anesthetics",
      "anaesthetist",
      "anesthetist",
      "endocrinology",
      "endocrinologist",
      "gastroenterology",
      "gastroenterologist",
      "pulmonology",
      "pulmonologist",
      "respiratory medicine",
      "nephrology",
      "nephrologist",
      "rheumatology",
      "rheumatologist",
      "haematology",
      "hematology",
      "haematologist",
      "hematologist",
      "oncology",
      "oncologist",
      "ophthalmology",
      "ophthalmologist",
      "ent",
      "ear nose and throat",
      "orthopaedics",
      "orthopedics",
      "orthopaedic surgeon",
      "orthopedic surgeon",
      "sports medicine",
      "pain management",
      "palliative care",
      "geriatrics",
      "geriatrician",
      "internal medicine",
      "family medicine",
      "general practice",
      "gp appointments",
      "doctor appointments",
      "medical consultations",
      "specialist consultations",
      "second opinions",
      "medical second opinion",
      "hormone therapy",
      "andropause",
      "andropause treatment",
      "menopause care",
      "womens health",
      "mens health",
      "sexual health",
      "fertility care",
      "reproductive medicine",
      "sleep medicine",
      "travel medicine",
      "occupational medicine",
      "aviation medicine",
      "diving medicine",
      "hyperbaric medicine",
      "hyperbaric oxygen therapy",
      "hbot",
      "wound medicine",
      "diabetic medicine",
      "diabetology",
      "diabetologist",
      "allergy medicine",
      "immunology",
      "immunologist",
      "infectious diseases",
      "tropical medicine",
      "public health",
      "preventive medicine",
      "preventative medicine",
      "lifestyle medicine",
      "functional medicine",
      "integrative medicine",
      "complementary medicine",
      "alternative medicine",
      "traditional chinese medicine",
      "ayurveda",
      "ayurvedic medicine",
      "homeopathy",
      "naturopathy",
      "herbal medicine",
      "nutritional medicine",
      "environmental medicine",
      "aesthetic medicine",
      "cosmetic medicine",
      "anti ageing medicine",
      "anti-aging medicine",
      "regenerative medicine",
      "stem cell therapy",
      "platelet rich plasma",
      "prp therapy",
      "prolotherapy treatments",
      "orthobiologics",
      "peptide therapy",
      "iv nutrient therapy",
      "chelation therapy",
      "ozone therapy",
      "oxygen therapy",
      "hydrogen therapy",
      "red light therapy clinic",
      "photobiomodulation",
      "low level laser therapy",
      "lllt",
      "shockwave treatments",
      "eswt",
      "tecar treatments",
      "indiba treatments",
      "magnetotherapy treatments",
      "electrotherapy treatments",
      "ultrasound treatments",
      "hydrotherapy treatments",
      "aquatic physiotherapy",
      "pool physiotherapy",
      "exercise physiotherapy",
      "manual physiotherapy",
      "sports physiotherapy",
      "musculoskeletal physiotherapy",
      "neurological physiotherapy",
      "respiratory physiotherapy",
      "cardiovascular physiotherapy",
      "paediatric physiotherapy",
      "geriatric physiotherapy",
      "womens health physiotherapy",
      "mens health physiotherapy",
      "pelvic floor physiotherapy",
      "pelvic health physiotherapy",
      "continence physiotherapy",
      "vestibular physiotherapy",
      "balance physiotherapy",
      "gait physiotherapy",
      "mobility physiotherapy",
      "strength physiotherapy",
      "conditioning physiotherapy",
      "rehabilitation physiotherapy",
      "post operative physiotherapy",
      "post surgery physiotherapy",
      "pre operative physiotherapy",
      "pre surgery physiotherapy",
      "psychotherapy",
      "hypnotherapy",
      "baby scans",
      "concussion assessment",
      "vertigo treatment",
      "tinnitus treatment",
      "microsuction",
      "hearing aids",
      "contact lens fitting",
      "glaucoma testing",
      "dementia assessment",
      "adhd assessment",
      "autism assessment",
      "cpap therapy",
      "balance assessment",
      "memory assessment",
      "cognitive assessment",
      "mental health assessment",
      "hearing assessment",
      "vision assessment",
      "sleep assessment",
      "developmental assessment"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "surgery-procedures",
     "label": "surgery and procedures",
     "cluster": "general-health",
     "terms": [
      "general surgery",
      "plastic surgery",
      "cosmetic surgery",
      "aesthetic surgery",
      "reconstructive surgery",
      "rhinoplasty",
      "nose job",
      "liposuction",
      "breast augmentation",
      "breast implants",
      "breast reduction",
      "breast lift",
      "mastopexy",
      "tummy tuck",
      "abdominoplasty",
      "facelift",
      "neck lift",
      "brow lift",
      "eyelid surgery",
      "blepharoplasty",
      "ear surgery",
      "otoplasty",
      "chin augmentation",
      "cheek augmentation",
      "buttock augmentation",
      "brazilian butt lift",
      "bbl",
      "arm lift",
      "thigh lift",
      "body lift",
      "mommy makeover",
      "mummy makeover",
      "labiaplasty",
      "vaginoplasty",
      "hymenoplasty",
      "gynecomastia surgery",
      "gynaecomastia surgery",
      "male breast reduction",
      "hair transplant surgery",
      "scar revision surgery",
      "skin cancer surgery",
      "mohs surgery",
      "lesion excision",
      "cyst excision",
      "lipoma excision",
      "wart excision",
      "keloid surgery",
      "hand surgery",
      "microsurgery",
      "vascular surgery",
      "varicose vein surgery",
      "endovenous laser treatment",
      "evlt",
      "radiofrequency ablation",
      "vein ablation",
      "gastric sleeve",
      "bariatric surgery",
      "weight loss surgery",
      "obesity surgery",
      "hernia surgery",
      "gallbladder surgery",
      "thyroid surgery",
      "parathyroid surgery",
      "adrenal surgery",
      "colorectal surgery",
      "proctology",
      "haemorrhoid treatment",
      "hemorrhoid treatment",
      "fissure treatment",
      "fistula treatment",
      "pilonidal sinus treatment",
      "vasectomy",
      "circumcision",
      "hydrocele surgery",
      "varicocele surgery",
      "prostate surgery",
      "turp",
      "kidney stone treatment",
      "lithotripsy",
      "bladder surgery",
      "incontinence surgery",
      "prolapse surgery",
      "hysterectomy",
      "fibroid removal",
      "myomectomy",
      "ovarian cyst removal",
      "endometriosis surgery",
      "fertility surgery",
      "tubal ligation",
      "icsi",
      "egg freezing",
      "sperm freezing",
      "embryo freezing",
      "egg donation",
      "sperm donation",
      "surrogacy",
      "fertility preservation",
      "oncofertility",
      "cataract surgery",
      "laser eye surgery",
      "lasik",
      "lasek",
      "prk",
      "refractive surgery",
      "lens replacement",
      "refractive lens exchange",
      "icl surgery",
      "implantable contact lens",
      "corneal transplant",
      "retinal surgery",
      "vitrectomy",
      "glaucoma surgery",
      "strabismus surgery",
      "squint surgery",
      "oculoplastic surgery",
      "lacrimal surgery",
      "dcr surgery",
      "ent surgery",
      "sinus surgery",
      "septoplasty",
      "turbinate reduction",
      "tonsillectomy",
      "adenoidectomy",
      "grommets",
      "ear tube surgery",
      "mastoid surgery",
      "stapedectomy",
      "cochlear implant",
      "hearing implant",
      "bone anchored hearing aid",
      "baha",
      "orthopaedic surgery",
      "orthopedic surgery",
      "joint replacement",
      "hip replacement",
      "knee replacement",
      "shoulder replacement",
      "elbow replacement",
      "ankle replacement",
      "wrist replacement",
      "finger joint replacement",
      "toe joint replacement",
      "arthroscopy",
      "knee arthroscopy",
      "shoulder arthroscopy",
      "hip arthroscopy",
      "ankle arthroscopy",
      "wrist arthroscopy",
      "elbow arthroscopy",
      "spinal surgery",
      "back surgery",
      "neck surgery",
      "disc surgery",
      "discectomy",
      "laminectomy",
      "spinal fusion",
      "scoliosis surgery",
      "kyphosis surgery",
      "lordosis surgery",
      "spondylolisthesis surgery",
      "stenosis surgery",
      "herniated disc surgery",
      "slipped disc surgery",
      "sciatica surgery",
      "nerve surgery",
      "peripheral nerve surgery",
      "carpal tunnel surgery",
      "cubital tunnel surgery",
      "tarsal tunnel surgery",
      "trigger finger surgery",
      "dupuytrens surgery",
      "ganglion surgery",
      "tendon surgery",
      "ligament surgery",
      "acl surgery",
      "acl reconstruction",
      "pcl surgery",
      "mcl surgery",
      "lcl surgery",
      "meniscus surgery",
      "meniscus repair",
      "meniscectomy",
      "cartilage surgery",
      "cartilage repair",
      "microfracture",
      "osteotomy",
      "bone surgery",
      "fracture surgery",
      "trauma surgery",
      "emergency surgery",
      "urgent surgery",
      "elective surgery",
      "day surgery",
      "day case surgery",
      "outpatient surgery",
      "inpatient surgery",
      "minimally invasive surgery",
      "keyhole surgery",
      "laparoscopic surgery",
      "robotic surgery",
      "robot assisted surgery",
      "da vinci surgery",
      "laser surgery",
      "electrosurgery",
      "cryosurgery",
      "radiosurgery",
      "gamma knife",
      "cyberknife",
      "proton therapy",
      "radiotherapy",
      "radiation therapy",
      "chemotherapy",
      "immunotherapy",
      "targeted therapy",
      "hormone therapy treatments",
      "biological therapy",
      "gene therapy",
      "cell therapy",
      "stem cell treatments",
      "platelet rich plasma treatments",
      "prp treatments",
      "exosome treatments",
      "peptide treatments",
      "nutrient treatments",
      "vitamin treatments",
      "mineral treatments",
      "amino acid treatments",
      "antioxidant treatments",
      "detox treatments",
      "cleanse treatments",
      "fasting treatments",
      "intermittent fasting programmes",
      "weight management programmes",
      "obesity programmes",
      "diabetes programmes",
      "hypertension programmes",
      "cholesterol programmes",
      "heart health programmes",
      "lung health programmes",
      "liver health programmes",
      "kidney health programmes",
      "gut health programmes",
      "brain health programmes",
      "mental health programmes",
      "sleep programmes",
      "stress programmes",
      "burnout programmes",
      "fatigue programmes",
      "energy programmes",
      "vitality programmes",
      "longevity programmes",
      "anti ageing programmes",
      "anti-aging programmes",
      "medical programmes",
      "clinical programmes",
      "treatment programmes",
      "therapy programmes",
      "rehabilitation programmes",
      "recovery programmes",
      "return to work programmes",
      "return to sport programmes",
      "return to play programmes",
      "return to life programmes",
      "hernia repair"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "physiotherapy",
     "label": "physiotherapy",
     "cluster": "physio",
     "terms": [
      "physiotherapy",
      "physio",
      "physio clinic",
      "physiotherapist"
     ],
     "strength": "strong"
    },
    {
     "id": "rehabilitation",
     "label": "rehabilitation",
     "cluster": "physio",
     "terms": [
      "rehabilitation",
      "sports injury",
      "back pain",
      "dry needling",
      "shockwave therapy",
      "posture correction",
      "neck pain treatment",
      "sports rehabilitation",
      "injury rehabilitation",
      "podiatry",
      "chiropody",
      "osteopathy",
      "chiropractic care",
      "acupuncture",
      "cupping therapy",
      "orthotic insoles",
      "custom orthotics",
      "sports therapy",
      "sports injury rehabilitation",
      "manual therapy",
      "joint mobilisation",
      "joint mobilization",
      "spinal manipulation",
      "chiropractic adjustment",
      "osteopathic treatment",
      "craniosacral therapy",
      "myofascial release",
      "trigger point therapy",
      "electrotherapy",
      "ultrasound therapy",
      "laser therapy",
      "tecar therapy",
      "hydrotherapy",
      "aquatic therapy",
      "exercise therapy",
      "post operative rehabilitation",
      "post surgery rehabilitation",
      "stroke rehabilitation",
      "neurological rehabilitation",
      "cardiac rehabilitation",
      "pulmonary rehabilitation",
      "vestibular rehabilitation",
      "balance rehabilitation",
      "gait training",
      "return to sport rehabilitation",
      "acl rehabilitation",
      "knee rehabilitation",
      "shoulder rehabilitation",
      "back rehabilitation",
      "neck rehabilitation",
      "hip rehabilitation",
      "ankle rehabilitation",
      "hand therapy",
      "speech and language therapy",
      "swallowing therapy",
      "lymphoedema therapy",
      "lymphedema therapy",
      "compression therapy",
      "wound care",
      "ulcer care",
      "diabetic foot care",
      "nail surgery",
      "ingrown toenail treatment",
      "verruca treatment",
      "corn removal",
      "callus treatment",
      "heel pain treatment",
      "plantar fasciitis treatment",
      "achilles treatment",
      "shin splints treatment",
      "runners knee treatment",
      "tennis elbow treatment",
      "golfers elbow treatment",
      "frozen shoulder treatment",
      "rotator cuff treatment",
      "sciatica treatment",
      "slipped disc treatment",
      "herniated disc treatment",
      "whiplash treatment",
      "arthritis treatment",
      "osteoarthritis treatment",
      "fibromyalgia treatment",
      "chronic pain treatment",
      "pain clinic",
      "pain injections",
      "steroid injections",
      "cortisone injections",
      "joint injections",
      "knee injections",
      "shoulder injections",
      "hip injections",
      "hyaluronic acid injections",
      "prp injections",
      "prolotherapy",
      "nerve blocks",
      "epidural injections",
      "facet joint injections",
      "trigger point injections",
      "occupational therapy",
      "speech therapy",
      "pilates rehab",
      "clinical pilates",
      "rehab pilates",
      "physio pilates",
      "clinical yoga"
     ],
     "service": true,
     "strength": "normal"
    }
   ],
   "guardrails": [
    "volatile price/offer owner-confirm",
    "unknown/ambiguous -> residual",
    "PII excluded",
    "superlative claims rejected",
    "bare sector word = Suggested sector cluster, owner confirms sector",
    "offer/price = residual/owner-confirm, never template-confirmable",
    "town conflict = residual, never longest-variant pick",
    "bot-check = name/Places identity Suggested + enrichment residual, no facts from bot-check text"
   ],
   "identityTerms": [
    {
     "term": "clinic",
     "cluster": null
    },
    {
     "term": "clinics",
     "cluster": null
    },
    {
     "term": "hospital",
     "cluster": "general-health"
    },
    {
     "term": "health centre",
     "cluster": "general-health"
    },
    {
     "term": "health center",
     "cluster": "general-health"
    }
   ]
  },
  "hotels": {
   "sector": "hotels",
   "label": "Hotels/experiences",
   "clusterQuestion": "Which rooms or stays should we feature first?",
   "clusters": [
    "hotel-stays",
    "spa-wellness",
    "experiences"
   ],
   "contradictory": [
    [
     "hotel-stays",
     "experiences"
    ]
   ],
   "concepts": [
    {
     "id": "hotel-stays",
     "label": "hotel stays",
     "cluster": "hotel-stays",
     "terms": [
      "boutique hotel",
      "hotel",
      "rooms and suites",
      "suites and rooms",
      "accommodation",
      "guest rooms",
      "hotel and spa",
      "hotels",
      "suites",
      "rooms",
      "generic stays",
      "stays",
      "resort",
      "holiday inn",
      "boutique rooms",
      "guest house",
      "guesthouse",
      "guest houses",
      "boutique stays",
      "luxury hotel",
      "five star hotel",
      "5 star hotel",
      "four star hotel",
      "4 star hotel",
      "beachfront hotel",
      "seafront hotel",
      "city hotel",
      "spa hotel",
      "resort hotel",
      "family hotel",
      "adults only hotel",
      "pet friendly hotel",
      "dog friendly hotel",
      "hostel",
      "hostels",
      "motel",
      "motels",
      "inn",
      "lodge",
      "lodges",
      "glamping",
      "campsite",
      "holiday park",
      "eco lodge",
      "self catering accommodation",
      "holiday accommodation",
      "tourist accommodation",
      "short stay accommodation",
      "overnight stays",
      "weekend stays",
      "romantic stays",
      "family stays",
      "leisure stays",
      "spa stays",
      "wellness stays",
      "beach stays",
      "city stays",
      "island stays",
      "luxury stays"
     ],
     "strength": "strong"
    },
    {
     "id": "sea-view-rooms",
     "label": "sea-view rooms",
     "cluster": "hotel-stays",
     "terms": [
      "sea facing rooms",
      "sea view rooms",
      "sea-view",
      "seaview",
      "family rooms",
      "family room",
      "double rooms",
      "twin rooms",
      "single rooms",
      "king rooms",
      "queen rooms",
      "accessible rooms",
      "adjoining rooms",
      "interconnecting rooms",
      "sea view balcony",
      "private balcony",
      "honeymoon suites",
      "bridal suites",
      "penthouse suites",
      "serviced apartments",
      "holiday apartments",
      "family suites",
      "family suite",
      "pet-friendly rooms",
      "pet-friendly room",
      "pet-friendly suites",
      "dog-friendly rooms",
      "ocean view rooms",
      "harbour view rooms",
      "sea view balcony rooms",
      "self catering apartments",
      "serviced residences",
      "extended stays",
      "long stays",
      "garden view rooms",
      "pool view rooms",
      "city view rooms",
      "mountain view rooms",
      "deluxe rooms",
      "superior rooms",
      "executive rooms",
      "club rooms",
      "accessible suites",
      "two bedroom suites",
      "three bedroom apartments",
      "aparthotel suites",
      "aparthotel",
      "aparthotels",
      "serviced apartment",
      "holiday apartment",
      "holiday villa",
      "private villa stays",
      "pool villa",
      "beachfront rooms",
      "beachfront suites",
      "oceanfront rooms",
      "seafront rooms",
      "harbour view suites",
      "marina view rooms",
      "garden rooms",
      "courtyard rooms",
      "terrace rooms",
      "balcony rooms",
      "rooms with balcony",
      "suites with terrace",
      "jacuzzi suites",
      "plunge pool suites",
      "private pool suites",
      "swim up rooms",
      "direct pool access rooms",
      "adults only rooms",
      "family accommodation",
      "group accommodation",
      "accessible accommodation",
      "pet friendly accommodation",
      "dog friendly accommodation",
      "long stay apartments",
      "extended stay suites",
      "corporate apartments",
      "executive suites",
      "presidential suites",
      "royal suites",
      "grand suites",
      "junior suites",
      "studio suites",
      "duplex suites",
      "loft suites",
      "penthouse suite",
      "two bedroom apartments",
      "three bedroom suites",
      "one bedroom suites",
      "beach villas",
      "garden villas",
      "pool villas",
      "sea view suites",
      "ocean view suites",
      "garden view suites",
      "pool view suites",
      "city view suites",
      "mountain view suites",
      "deluxe suites",
      "superior suites",
      "private villa",
      "private villas",
      "luxury villa stays",
      "villa stays",
      "villa accommodation",
      "boutique suites",
      "cave suites",
      "overwater bungalows",
      "treehouse stays",
      "lighthouse stays",
      "castle stays",
      "vineyard stays",
      "farm stays",
      "igloo stays",
      "desert stays"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "breakfast",
     "label": "breakfast included",
     "cluster": "hotel-stays",
     "terms": [
      "breakfast platters",
      "breakfast included",
      "buffet breakfast",
      "continental breakfast",
      "breakfast",
      "breakfast buffet",
      "cooked breakfast",
      "hot breakfast",
      "english breakfast",
      "full english breakfast",
      "american breakfast",
      "mediterranean breakfast",
      "healthy breakfast",
      "vegan breakfast",
      "gluten free breakfast",
      "breakfast options",
      "breakfast service",
      "breakfast room",
      "breakfast terrace",
      "morning buffet",
      "breakfast selection",
      "grab and go breakfast",
      "breakfast boxes",
      "packed breakfast",
      "in suite breakfast",
      "in room breakfast",
      "breakfast in your suite",
      "breakfast in your room",
      "breakfast tray",
      "breakfast nook",
      "breakfast basket",
      "breakfast station",
      "breakfast pancakes",
      "breakfast waffles",
      "breakfast omelettes",
      "breakfast omelets",
      "breakfast fry up",
      "sunrise breakfast",
      "breakfast bacon",
      "breakfast sausages",
      "breakfast cereals",
      "breakfast yoghurt",
      "breakfast yogurt",
      "breakfast mushrooms",
      "breakfast beans",
      "breakfast hash browns",
      "breakfast granola",
      "breakfast muesli",
      "breakfast porridge",
      "breakfast ham",
      "breakfast cheeses",
      "breakfast cold cuts"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "bed-and-breakfast",
     "label": "bed and breakfast",
     "cluster": "hotel-stays",
     "terms": [
      "bed and breakfast",
      "b&b"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "rooftop-pool",
     "label": "rooftop pool",
     "cluster": "hotel-stays",
     "terms": [
      "hydrotherapy pool",
      "rooftop pool",
      "infinity pool",
      "outdoor pool",
      "roof top pool",
      "rooftop swimming pool",
      "roof terrace",
      "pool",
      "indoor pool",
      "heated pool",
      "kids club",
      "childrens pool",
      "private beach",
      "beach access",
      "sun loungers",
      "pool bar",
      "beach bar",
      "rooftop terrace",
      "sun terrace",
      "private cabanas",
      "poolside cabanas",
      "beach club access",
      "pool cabanas",
      "sun deck",
      "rooftop bar",
      "pool terrace",
      "beach club",
      "private beach club",
      "beachfront pool",
      "lagoon pool",
      "kids pool",
      "toddler pool",
      "splash pool",
      "water park",
      "aqua park",
      "lazy river",
      "water slides",
      "pool slides",
      "lap pool",
      "saltwater pool",
      "seawater pool",
      "thermal pool",
      "vitality pool",
      "cabanas",
      "day beds",
      "pool day beds",
      "beach cabanas",
      "beach umbrellas",
      "sun umbrellas",
      "towel service",
      "poolside service",
      "swim up bar",
      "pool restaurant",
      "beach restaurant",
      "sunset deck",
      "observation deck",
      "sky deck",
      "sky lounge",
      "rooftop lounge",
      "rooftop restaurant",
      "terrace bar",
      "garden terrace",
      "courtyard terrace",
      "sea view terrace",
      "harbour terrace",
      "infinity edge pool",
      "heated outdoor pool",
      "heated indoor pool",
      "adults only pool",
      "family pool",
      "childrens pool area",
      "pool towels",
      "sunbathing terrace",
      "sunbathing deck",
      "loungers",
      "sun lounger hire",
      "beach loungers",
      "poolside loungers"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "spa",
     "label": "spa and wellness",
     "cluster": "spa-wellness",
     "terms": [
      "hotel spa",
      "wellness centre",
      "sauna",
      "spa access",
      "spa days",
      "spa day",
      "spa breaks",
      "weekend breaks",
      "romantic breaks",
      "couples spa",
      "hammam",
      "steam room",
      "jacuzzi",
      "hot tub",
      "sauna and steam",
      "relaxation room",
      "treatment rooms",
      "thermal spa",
      "wellness spa",
      "luxury spa",
      "hotel wellness",
      "wellness facilities",
      "spa facilities",
      "leisure facilities",
      "leisure centre",
      "leisure center",
      "health club",
      "fitness facilities",
      "hotel gym",
      "gym facilities",
      "tennis courts",
      "tennis court",
      "squash courts",
      "padel courts",
      "padel tennis",
      "golf course",
      "golf facilities",
      "mini golf",
      "putting green",
      "games room",
      "kids playground",
      "childrens playground",
      "salt room",
      "salt cave",
      "ice room",
      "snow room",
      "steam bath",
      "turkish bath",
      "rasul",
      "mud room",
      "relaxation area",
      "quiet room",
      "meditation room",
      "yoga deck",
      "yoga lawn",
      "fitness studio",
      "exercise studio",
      "treatment suites",
      "couples treatment rooms",
      "spa suites",
      "wellness suites",
      "thermal suites",
      "hydrotherapy facilities",
      "sauna facilities",
      "steam facilities",
      "jacuzzi facilities",
      "hot tub facilities",
      "experience showers",
      "wellness retreat",
      "detox retreat",
      "meditation retreat",
      "mindfulness retreat",
      "spa retreat",
      "health retreat",
      "fitness retreat",
      "weight loss retreat",
      "detox programme",
      "detox program",
      "wellness programme",
      "wellness program",
      "spa programme",
      "spa program",
      "health programme",
      "health program",
      "fitness programme",
      "fitness program",
      "weight loss programme",
      "weight loss program",
      "spa day passes",
      "pool day passes"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "tours",
     "label": "tours and experiences",
     "cluster": "experiences",
     "terms": [
      "guided tours",
      "boat trips",
      "diving trips",
      "excursions",
      "experiences",
      "tours",
      "sunset cruises",
      "sunset cruise",
      "harbour cruises",
      "boat cruises",
      "sunset boat trips",
      "snorkelling trips",
      "snorkeling trips",
      "diving excursions",
      "yacht charter",
      "sunset sailing",
      "kayak tours",
      "paddleboard tours",
      "jet ski tours",
      "wine tasting tours",
      "food tours",
      "walking tours",
      "guided city tours",
      "harbour tours",
      "island tours",
      "blue lagoon trips",
      "comino trips",
      "gozo day trips",
      "paddleboarding",
      "kayak hire",
      "jet ski hire",
      "boat parties",
      "water sports",
      "diving centre",
      "diving center",
      "scuba diving",
      "snorkelling",
      "snorkeling",
      "kayaking",
      "jet skiing",
      "parasailing",
      "windsurfing",
      "kitesurfing",
      "surfing lessons",
      "sailing lessons",
      "boat hire",
      "yacht hire",
      "catamaran cruises",
      "catamaran charter",
      "fishing trips",
      "deep sea fishing",
      "city tours",
      "cultural tours",
      "historical tours",
      "heritage tours",
      "wine tours",
      "vineyard tours",
      "cooking experiences",
      "market tours",
      "photography tours",
      "sunset tours",
      "night tours",
      "ghost tours",
      "segway tours",
      "bike tours",
      "cycling tours",
      "hiking tours",
      "nature tours",
      "birdwatching tours",
      "dolphin watching",
      "whale watching",
      "cave tours",
      "grotto tours",
      "blue grotto trips",
      "mdina tours",
      "valletta tours",
      "gozo tours",
      "comino tours",
      "three cities tours",
      "dinner cruises",
      "lunch cruises",
      "party cruises",
      "private cruises",
      "luxury cruises",
      "sailing trips",
      "day cruises",
      "full day cruises",
      "half day tours",
      "private tours",
      "group tours",
      "shore excursions",
      "cruise excursions",
      "car hire service",
      "scooter hire",
      "bicycle hire",
      "electric bike hire",
      "quad bike tours",
      "buggy tours",
      "jeep tours",
      "adventure tours",
      "team building activities",
      "corporate activities",
      "incentive travel",
      "airport tours",
      "island hopping",
      "boat charter",
      "private boat charter",
      "luxury yacht charter",
      "fishing charter",
      "snorkelling excursions",
      "kayak excursions",
      "paddleboard excursions",
      "car hire",
      "scooter rental",
      "bicycle rental",
      "electric bike rental",
      "quad bike hire",
      "buggy hire",
      "jeep hire",
      "boat rental",
      "yacht rental",
      "catamaran rental",
      "fishing boat hire",
      "diving boat hire",
      "snorkelling boat hire",
      "kayak rental",
      "paddleboard rental",
      "jet ski rental",
      "surfboard rental",
      "bodyboard rental",
      "wetsuit hire",
      "snorkel hire",
      "diving equipment hire",
      "scuba equipment hire",
      "camping equipment hire",
      "hiking equipment hire",
      "climbing equipment hire",
      "ski equipment hire",
      "snowboard hire",
      "ski hire",
      "snowboard rental",
      "ski rental",
      "bike hire",
      "horse riding",
      "day trips"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "guest-services",
     "label": "guest services",
     "cluster": "hotel-stays",
     "terms": [
      "private plunge pools",
      "private beach access",
      "garden facing rooms",
      "pool facing rooms",
      "childrens club",
      "dry cleaning service",
      "coworking lounge",
      "car hire desk",
      "anniversary packages",
      "birthday packages",
      "airport transfers",
      "airport transfer",
      "airport shuttle",
      "late checkout",
      "late check-out",
      "late check out",
      "early check-in",
      "early check in",
      "room service",
      "in-room dining",
      "in-suite dining",
      "dining in your room",
      "dining in room",
      "dining in your suite",
      "dining in suite",
      "dining in the room",
      "in-room",
      "in-suite",
      "concierge service",
      "concierge desk",
      "concierge",
      "luggage storage",
      "baggage storage",
      "24-hour reception",
      "housekeeping",
      "valet parking",
      "private parking",
      "guest parking",
      "underground parking",
      "airport pickup",
      "shuttle service",
      "on site parking",
      "secure parking",
      "room upgrades",
      "packed lunch",
      "laundry service",
      "dry cleaning",
      "babysitting service",
      "front desk",
      "reception desk",
      "early breakfast",
      "late breakfast",
      "dining inside your suite",
      "dining inside the suite",
      "dining inside suite",
      "dining inside your room",
      "dining inside the room",
      "dining inside room",
      "suite dining",
      "room dining",
      "private suite dining",
      "meals inside your suite",
      "meals inside your room",
      "meals in your suite",
      "meals in your room",
      "breakfast inside your suite",
      "breakfast inside your room",
      "dinner inside your suite",
      "dinner inside your room",
      "dining within your suite",
      "dining within your room",
      "in suite dining",
      "suite meals",
      "in-room meals",
      "in-suite meals",
      "eat in your suite",
      "eat in your room",
      "turndown service",
      "valet service",
      "self parking",
      "electric car charging",
      "ev charging",
      "business lounge",
      "executive lounge",
      "club lounge",
      "airport lounge access",
      "honeymoon packages",
      "romantic getaways",
      "weekend getaways",
      "half board",
      "full board",
      "all inclusive stays",
      "long stay rates",
      "corporate stays",
      "group stays",
      "early breakfast service",
      "breakfast in bed",
      "champagne breakfast",
      "minibar service",
      "pillow menu",
      "extra beds",
      "all inclusive holidays",
      "connecting rooms",
      "adjoining suites",
      "suite balcony dining",
      "room balcony dining",
      "dining on your suite balcony",
      "dining on the suite balcony",
      "dining on your room balcony",
      "dining on the room balcony",
      "balcony dining in your suite",
      "balcony dining in your room",
      "dining on the balcony of your suite",
      "dining on the balcony of your room",
      "private suite balcony dining",
      "suite terrace dining",
      "room terrace dining",
      "terrace dining in your suite",
      "terrace dining in your room",
      "dining on the terrace of your suite",
      "dining on the terrace of your room",
      "dining on your suite terrace",
      "private terrace dining in your suite",
      "suite comfort dining",
      "room comfort dining",
      "dining in the comfort of your suite",
      "dining in the comfort of your room",
      "dining from the comfort of your suite",
      "dining from the comfort of your room",
      "comfort dining in your suite",
      "comfort dining in your room",
      "meals in the comfort of your suite",
      "breakfast in the comfort of your suite",
      "suite privacy dining",
      "room privacy dining",
      "dining in the privacy of your suite",
      "dining in the privacy of your room",
      "dining with privacy in your suite",
      "privacy dining in your suite",
      "privacy dining in your room",
      "private dining in your suite",
      "private dining in your room",
      "private dining in the suite",
      "private dining in the room",
      "meals on your suite balcony",
      "breakfast on your suite balcony",
      "dinner on your suite balcony",
      "meals on the balcony of your suite",
      "childminding",
      "kids activities",
      "childrens activities",
      "animation team",
      "entertainment programme",
      "evening entertainment",
      "live entertainment",
      "hotel entertainment",
      "butler service",
      "private butler",
      "chauffeur service",
      "private chauffeur",
      "limousine service",
      "airport drop off",
      "private transfers",
      "hotel transfers",
      "cruise transfers",
      "port transfers",
      "shuttle bus",
      "courtesy bus",
      "courtesy shuttle",
      "free shuttle",
      "beach shuttle",
      "city shuttle",
      "parking facilities",
      "hotel parking",
      "underground parking",
      "covered parking",
      "electric vehicle charging",
      "bicycle storage",
      "luggage room",
      "baggage room",
      "express check in",
      "express checkout",
      "online check in",
      "mobile check in",
      "contactless check in",
      "24 hour front desk",
      "24 hour concierge",
      "suite upgrades",
      "welcome drinks",
      "welcome pack",
      "coffee machine",
      "tea and coffee facilities",
      "in room safe",
      "air conditioning",
      "climate control",
      "blackout curtains",
      "soundproof rooms",
      "hypoallergenic rooms",
      "non smoking rooms",
      "interconnecting suites",
      "family connecting rooms",
      "extra bed",
      "cot hire",
      "baby cot",
      "high chair",
      "laundry facilities",
      "ironing service",
      "pressing service",
      "shoe shine",
      "daily housekeeping",
      "evening turndown",
      "pillow service",
      "bathrobes",
      "slippers",
      "luxury toiletries",
      "rainfall shower",
      "walk in shower",
      "soaking tub",
      "freestanding bath",
      "jacuzzi bath",
      "private plunge pool",
      "suite veranda dining",
      "veranda dining in your suite",
      "dining on your suite veranda",
      "dining on the veranda of your suite",
      "dining on your private veranda",
      "private veranda dining",
      "suite lounge dining",
      "lounge dining in your suite",
      "dining in your suite lounge",
      "dining in the suite lounge",
      "suite seclusion dining",
      "dining in the seclusion of your suite",
      "dining in the seclusion of your room",
      "secluded suite dining",
      "secluded dining in your suite",
      "dining in seclusion in your suite",
      "suite tranquillity dining",
      "suite tranquility dining",
      "dining in the tranquillity of your suite",
      "dining in the tranquility of your suite",
      "dining in the tranquillity of your room",
      "tranquil suite dining",
      "tranquil dining in your suite",
      "suite cosiness dining",
      "suite coziness dining",
      "dining in the cosiness of your suite",
      "dining in the coziness of your suite",
      "dining in the cosiness of your room",
      "cosy suite dining",
      "cozy suite dining",
      "cosy dining in your suite",
      "cozy dining in your room",
      "meals delivered to your suite",
      "meals delivered to your room",
      "dinner delivered to your suite",
      "dinner delivered to your room",
      "breakfast delivered to your suite",
      "breakfast delivered to your room",
      "lunch delivered to your suite",
      "food delivered to your suite",
      "food delivered to your room",
      "dining delivered to your suite",
      "dining delivered to your room",
      "meals brought to your suite",
      "dinner brought to your room",
      "breakfast brought to your suite",
      "dinner served in your suite",
      "meals served in your suite",
      "breakfast served in your room",
      "dining served in your suite",
      "dinner in your suite",
      "dinner in your room",
      "lunch in your suite",
      "private in suite dining",
      "romantic in suite dining",
      "candlelit suite dining",
      "champagne in your suite",
      "flowers in your room",
      "honeymoon setup",
      "anniversary setup",
      "birthday setup",
      "celebration packages",
      "romantic packages",
      "proposal packages",
      "staycation packages",
      "wellness packages",
      "detox packages",
      "golf packages",
      "diving packages",
      "family packages",
      "kids stay free",
      "children stay free",
      "free cancellation",
      "flexible cancellation",
      "book direct benefits",
      "direct booking benefits",
      "loyalty programme",
      "loyalty program",
      "member rates",
      "resident rates",
      "corporate rates",
      "group rates",
      "wedding rates",
      "early bird offers",
      "last minute deals",
      "hotel offers",
      "stay offers",
      "holiday packages",
      "vacation packages",
      "short breaks",
      "city breaks",
      "beach holidays",
      "summer holidays",
      "winter sun holidays",
      "christmas packages",
      "new year packages",
      "easter packages",
      "valentines packages",
      "babysitting",
      "minibar",
      "all inclusive",
      "staycation",
      "staycations",
      "childcare services",
      "currency exchange",
      "car rental desk",
      "cabana hire",
      "sunbed hire",
      "helipad",
      "keyless entry",
      "beach towels",
      "shower rooms",
      "early arrival lounge",
      "late departure lounge",
      "wedding planning",
      "romance packages",
      "room only rates",
      "best rate guarantee",
      "tour desk",
      "golf simulator",
      "sunset terrace"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "conference",
     "label": "conference facilities",
     "cluster": "hotel-stays",
     "terms": [
      "event venue",
      "conference rooms",
      "meeting rooms",
      "banqueting",
      "wedding venue",
      "wedding venues",
      "event space",
      "meeting facilities",
      "business centre",
      "business center",
      "wedding receptions",
      "private parties",
      "wedding packages",
      "function rooms",
      "banquet halls",
      "ballroom hire",
      "corporate events",
      "conference packages",
      "meeting packages",
      "wedding ceremonies",
      "civil ceremonies",
      "wedding breakfasts",
      "engagement parties",
      "anniversary parties",
      "corporate parties",
      "christmas parties",
      "office parties",
      "gala dinners",
      "charity galas",
      "award ceremonies",
      "graduation parties",
      "baby showers",
      "bridal showers",
      "hen parties",
      "stag parties",
      "bachelor parties",
      "bachelorette parties",
      "day delegate rates",
      "residential conferences",
      "training rooms",
      "seminar rooms",
      "boardrooms",
      "board rooms",
      "breakout rooms",
      "exhibition space",
      "exhibition halls",
      "trade shows",
      "product launches",
      "press conferences",
      "media events",
      "networking events",
      "corporate retreats",
      "team building events",
      "away days",
      "company away days",
      "incentive events",
      "private hire",
      "exclusive hire",
      "venue hire",
      "room hire",
      "hall hire",
      "function suites",
      "event suites",
      "wedding suites",
      "bridal rooms",
      "dressing rooms",
      "green rooms"
     ],
     "service": true,
     "strength": "normal"
    }
   ],
   "guardrails": [
    "volatile price/offer owner-confirm",
    "unknown/ambiguous -> residual",
    "PII excluded",
    "superlative claims rejected",
    "bare sector word = Suggested sector cluster, owner confirms sector",
    "offer/price = residual/owner-confirm, never template-confirmable",
    "town conflict = residual, never longest-variant pick",
    "bot-check = name/Places identity Suggested + enrichment residual, no facts from bot-check text"
   ],
   "identityTerms": [
    {
     "term": "hotel",
     "cluster": "hotel-stays"
    },
    {
     "term": "hotels",
     "cluster": "hotel-stays"
    },
    {
     "term": "resort",
     "cluster": "hotel-stays"
    },
    {
     "term": "holiday inn",
     "cluster": "hotel-stays"
    }
   ]
  },
  "restaurants": {
   "sector": "restaurants",
   "label": "Restaurants/cafés",
   "clusterQuestion": "What should we feature first from your menu?",
   "clusters": [
    "cafe",
    "restaurant",
    "bar",
    "bakery"
   ],
   "contradictory": [
    [
     "cafe",
     "restaurant"
    ],
    [
     "bakery",
     "restaurant"
    ]
   ],
   "concepts": [
    {
     "id": "cafe",
     "label": "café",
     "cluster": "cafe",
     "terms": [
      "café",
      "cafe",
      "coffee shop",
      "cafebar",
      "cafe bar"
     ],
     "strength": "strong"
    },
    {
     "id": "coffee",
     "label": "specialty coffee",
     "cluster": "cafe",
     "terms": [
      "cold brew coffee",
      "turmeric lattes",
      "hot chocolate",
      "cocktail making classes",
      "pizza making classes",
      "specialty coffee",
      "espresso",
      "flat white",
      "cappuccino",
      "coffee",
      "matcha lattes",
      "bubble tea",
      "fresh juices",
      "iced coffees",
      "avocado toast",
      "eggs benedict",
      "pancake stacks",
      "acai bowls",
      "smoothie bowls",
      "salad bowls",
      "quinoa bowls",
      "focaccia sandwiches",
      "toasties",
      "bagel sandwiches",
      "breakfast baps",
      "coffee roastery",
      "coffee roasting",
      "roastery",
      "single origin coffee",
      "filter coffee",
      "pour over coffee",
      "chemex",
      "v60",
      "aeropress",
      "french press coffee",
      "cold brew",
      "nitro coffee",
      "iced latte",
      "iced matcha",
      "matcha",
      "matcha latte",
      "hojicha",
      "chai latte",
      "turmeric latte",
      "golden latte",
      "beetroot latte",
      "protein smoothies",
      "green smoothies",
      "fruit smoothies",
      "vegetable juices",
      "cold pressed juices",
      "detox juices",
      "ginger shots",
      "turmeric shots",
      "wheatgrass shots",
      "kombucha",
      "kefir",
      "homemade sodas",
      "lemonade",
      "iced tea",
      "boba tea",
      "milk tea",
      "fruit tea",
      "herbal tea",
      "green tea",
      "black tea",
      "white tea",
      "oolong tea",
      "rooibos tea",
      "chamomile tea",
      "peppermint tea",
      "ginger tea",
      "masala chai",
      "chai",
      "dirty chai",
      "earl grey",
      "english breakfast tea",
      "sencha",
      "ceremonial matcha",
      "coffee beans",
      "retail coffee",
      "coffee subscription",
      "latte art",
      "coffee cupping",
      "cupping sessions",
      "tea tasting",
      "chocolate tasting",
      "cheese tasting",
      "olive oil tasting",
      "wine tasting",
      "beer tasting",
      "gin tasting",
      "whisky tasting",
      "whiskey tasting",
      "rum tasting",
      "tequila tasting",
      "sake tasting",
      "cider tasting",
      "spirit tasting",
      "cocktail tasting",
      "mocktail menu",
      "non alcoholic cocktails",
      "zero proof cocktails",
      "alcohol free drinks",
      "craft sodas",
      "artisan sodas",
      "botanical drinks",
      "fermented drinks",
      "breakfast spot",
      "brunch spot",
      "coffee house",
      "tea house",
      "teahouse",
      "tea room",
      "juice bar",
      "smoothie bar",
      "salad bar",
      "dessert bar",
      "ice cream parlour",
      "ice cream parlor",
      "gelato",
      "gelateria",
      "chocolatier",
      "deli",
      "delicatessen",
      "food truck",
      "street food",
      "food hall",
      "brewery",
      "distillery",
      "vineyard",
      "winery",
      "shisha lounge",
      "hookah lounge",
      "cigar lounge",
      "beer garden",
      "affogato",
      "milkshakes",
      "barista training"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "pastries",
     "label": "pastries and cakes",
     "cluster": "cafe",
     "terms": [
      "homemade cakes",
      "birthday cakes",
      "wedding cakes",
      "celebration cakes",
      "custom cakes",
      "croissant",
      "croissants",
      "pastizzi",
      "cakes",
      "pastries",
      "pistachio croissant",
      "patisserie",
      "boulangerie",
      "viennoiserie",
      "pain au chocolat",
      "pain aux raisins",
      "almond croissant",
      "ham and cheese croissant",
      "cheese croissant",
      "butter croissant",
      "brioche",
      "sticky buns",
      "hot cross buns",
      "iced buns",
      "cream buns",
      "jam doughnuts",
      "glazed doughnuts",
      "filled doughnuts",
      "cronuts",
      "cruffins",
      "muffins",
      "blueberry muffins",
      "banana muffins",
      "chocolate muffins",
      "lemon muffins",
      "carrot muffins",
      "scones",
      "fruit scones",
      "cheese scones",
      "plain scones",
      "tea cakes",
      "fruit cakes",
      "sponge cakes",
      "victoria sponge",
      "lemon drizzle cake",
      "carrot cake",
      "chocolate cake",
      "red velvet cake",
      "black forest cake",
      "tiramisu cake",
      "cheesecake",
      "basque cheesecake",
      "baked cheesecake",
      "fruit tart",
      "lemon tart",
      "chocolate tart",
      "custard tart",
      "egg tart",
      "pastel de nata",
      "cannoli",
      "sicilian cannoli",
      "sfogliatelle",
      "rum baba",
      "tiramisu",
      "panna cotta",
      "creme brulee",
      "chocolate fondant",
      "lava cake",
      "brownie",
      "blondie",
      "flapjack",
      "shortbread",
      "biscuits",
      "cookies",
      "chocolate chip cookies",
      "oatmeal cookies",
      "ginger biscuits",
      "macarons",
      "french macarons",
      "macaroons",
      "meringues",
      "pavlova",
      "eton mess",
      "trifle",
      "grazing boards",
      "grazing tables",
      "grazing boxes",
      "picnic boxes",
      "picnic hampers",
      "gift hampers",
      "corporate hampers",
      "christmas hampers",
      "easter hampers"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "brunch",
     "label": "brunch",
     "cluster": "cafe",
     "terms": [
      "breakfast buffet",
      "buffet breakfast",
      "continental breakfast",
      "cooked breakfast",
      "hot breakfast",
      "english breakfast",
      "full english breakfast",
      "american breakfast",
      "mediterranean breakfast",
      "healthy breakfast",
      "vegan breakfast",
      "gluten free breakfast",
      "breakfast options",
      "breakfast selection",
      "grab and go breakfast",
      "breakfast boxes",
      "packed breakfast",
      "early breakfast",
      "late breakfast",
      "champagne breakfast",
      "breakfast platters",
      "breakfast delivery",
      "breakfast baps",
      "breakfast spot",
      "breakfast terrace",
      "bottomless brunch",
      "boozy brunch",
      "brunch",
      "breakfast",
      "breakfast menu",
      "all day breakfast",
      "cafe breakfast",
      "breakfast dishes",
      "breakfast plates",
      "breakfast bowls",
      "overnight oats",
      "granola bowls",
      "breakfast tray",
      "breakfast nook",
      "breakfast basket",
      "breakfast station",
      "breakfast pancakes",
      "breakfast waffles",
      "breakfast omelettes",
      "breakfast omelets",
      "breakfast fry up",
      "sunrise breakfast",
      "breakfast bacon",
      "breakfast sausages",
      "breakfast cereals",
      "breakfast yoghurt",
      "breakfast yogurt",
      "breakfast mushrooms",
      "breakfast beans",
      "breakfast hash browns",
      "breakfast granola",
      "breakfast muesli",
      "breakfast porridge",
      "breakfast ham",
      "breakfast cheeses",
      "breakfast cold cuts"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "restaurant-dining",
     "label": "restaurant dining",
     "cluster": "restaurant",
     "terms": [
      "dining",
      "lunch",
      "dinner",
      "supper",
      "a la carte",
      "à la carte",
      "tasting menu",
      "dinner menu",
      "mediterranean cuisine",
      "asian cuisine",
      "restaurant",
      "kitchen",
      "bistro",
      "fine dining",
      "fresh pasta",
      "asian restaurant",
      "maltese kitchen"
     ],
     "strength": "strong"
    },
    {
     "id": "cuisine",
     "label": "cuisine",
     "cluster": "restaurant",
     "terms": [
      "smash burgers",
      "loaded fries",
      "ceviche",
      "calamari",
      "risotto",
      "gnocchi",
      "caesar salad",
      "chicken wings",
      "garlic bread",
      "bruschetta",
      "burrata",
      "steak frites",
      "ribeye steak",
      "lamb chops",
      "pork belly",
      "duck confit",
      "lasagne",
      "tagliatelle",
      "carbonara",
      "panini",
      "club sandwiches",
      "greek salad",
      "mezze platters",
      "tartare",
      "carpaccio",
      "fried chicken sandwiches",
      "truffle fries",
      "live music nights",
      "set menu",
      "private dining",
      "dining room",
      "private dining room",
      "private events",
      "tasting experiences",
      "sunday roast",
      "roast dinner",
      "roast lunches",
      "maltese dishes",
      "maltese cuisine",
      "traditional maltese food",
      "fenkata",
      "kids menu",
      "childrens menu",
      "lunch menu",
      "set lunch",
      "early bird menu",
      "afternoon tea",
      "high tea",
      "all day dining",
      "coffee and cake",
      "live music",
      "group bookings",
      "birthday parties",
      "children's menu",
      "steak night",
      "steak nights",
      "sunday lunch",
      "roast dinners",
      "lunch specials",
      "dinner specials",
      "early bird specials",
      "two course lunch",
      "three course dinner",
      "chef's tasting menu",
      "degustation menu",
      "wine pairing",
      "sharing platters",
      "charcuterie boards",
      "cheese boards",
      "antipasti platters",
      "grilled octopus",
      "maltese rabbit",
      "traditional rabbit",
      "seafood platters",
      "family dining",
      "dog friendly dining",
      "seafront dining",
      "harbour view dining",
      "rooftop dining",
      "burger nights",
      "pasta nights",
      "pizza nights",
      "steak evenings",
      "cream teas",
      "curry nights",
      "taco nights",
      "sushi nights",
      "ramen nights",
      "sushi",
      "sushi bar",
      "sushi restaurant",
      "fresh sushi",
      "sushi rolls",
      "sushi platters",
      "sushi menu",
      "sushi chef",
      "pasta classes",
      "pasta making classes",
      "pasta masterclass",
      "pasta masterclasses",
      "pasta workshops",
      "pasta workshop",
      "fresh pasta classes",
      "pasta cooking classes",
      "chef's table",
      "chefs table",
      "chef table",
      "oyster bar",
      "oyster nights",
      "fresh oysters",
      "oyster platters",
      "oyster",
      "pub",
      "gastropub",
      "steakhouse",
      "chophouse",
      "diner",
      "brasserie",
      "cantina",
      "osteria",
      "taverna",
      "izakaya",
      "ramen bar",
      "ramen",
      "ramen bowls",
      "ramen bowl",
      "noodle bowls",
      "noodle bowl",
      "udon noodles",
      "soba noodles",
      "noodle bar",
      "dim sum",
      "hot pot",
      "bbq",
      "barbecue",
      "grill house",
      "smokehouse",
      "burger joint",
      "ramen restaurant",
      "noodle restaurant",
      "thai restaurant",
      "indian restaurant",
      "chinese restaurant",
      "japanese restaurant",
      "korean restaurant",
      "vietnamese restaurant",
      "mexican restaurant",
      "italian restaurant",
      "french restaurant",
      "spanish restaurant",
      "greek restaurant",
      "turkish restaurant",
      "lebanese restaurant",
      "moroccan restaurant",
      "european restaurant",
      "british restaurant",
      "american restaurant",
      "brazilian restaurant",
      "peruvian restaurant",
      "caribbean restaurant",
      "middle eastern restaurant",
      "fusion restaurant",
      "modern european cuisine",
      "seasonal menu",
      "daily specials",
      "chefs specials",
      "house specials",
      "signature dishes",
      "signature menu",
      "sharing menu",
      "family style menu",
      "banquet menu",
      "group menu",
      "party menu",
      "celebration menu",
      "wedding menu",
      "christmas menu",
      "new year menu",
      "valentines menu",
      "mothers day menu",
      "easter menu",
      "sunday menu",
      "weekend menu",
      "pre theatre menu",
      "theatre menu",
      "bar menu",
      "snack menu",
      "light bites",
      "small plates",
      "sharing plates",
      "tapas",
      "mezze",
      "antipasti",
      "dessert menu",
      "ice cream menu",
      "gelato menu",
      "cooking classes",
      "cookery classes",
      "baking classes",
      "barista classes",
      "cocktail classes",
      "mixology classes",
      "wine classes",
      "sushi making classes",
      "bread making classes",
      "cheese making classes",
      "chocolate making classes",
      "coffee classes",
      "latte art classes",
      "knife skills classes",
      "vegan cooking classes",
      "vegetarian cooking classes",
      "thai cooking classes",
      "indian cooking classes",
      "italian cooking classes",
      "maltese cooking classes",
      "mediterranean cooking classes",
      "kids cooking classes",
      "private cooking classes",
      "group cooking classes",
      "online cooking classes",
      "chef masterclasses",
      "culinary classes",
      "culinary experiences",
      "food experiences",
      "dining experiences",
      "chef experiences",
      "market experiences",
      "farm experiences",
      "vineyard experiences",
      "winery experiences",
      "brewery tours",
      "distillery tours",
      "private chef",
      "private chef services",
      "chef hire",
      "catering services",
      "outside catering",
      "event catering",
      "wedding catering",
      "corporate catering",
      "party catering",
      "buffet catering",
      "canapes",
      "canape catering",
      "finger food",
      "party food",
      "platters",
      "grazing platters",
      "fruit platters",
      "cheese platters",
      "charcuterie platters",
      "dessert platters",
      "brunch platters",
      "lunch platters",
      "dinner platters",
      "bbq platters",
      "grill platters",
      "meat platters",
      "vegetarian platters",
      "vegan platters",
      "gluten free platters",
      "halal platters",
      "kosher platters",
      "butcher",
      "butchers",
      "fishmonger",
      "fishmongers",
      "greengrocer",
      "greengrocers",
      "farm shop",
      "farm shops",
      "night market",
      "night markets",
      "poke bowls",
      "fried chicken",
      "dumplings",
      "thai curry",
      "indian curry",
      "mexican tacos",
      "burritos",
      "falafel wraps",
      "shawarma",
      "kebabs",
      "wood fired ovens",
      "charcoal grill",
      "protein bowls",
      "buddha bowls",
      "grain bowls",
      "soup of the day",
      "balcony dining",
      "poolside dining",
      "veranda dining",
      "lounge dining"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "pizza",
     "label": "pizza",
     "cluster": "restaurant",
     "terms": [
      "calzone",
      "piadina",
      "pizzeria",
      "trattoria",
      "wood-fired pizza",
      "wood fired pizza",
      "stone-baked pizza",
      "stone baked pizza",
      "neapolitan pizza",
      "sourdough pizza",
      "pizza",
      "napoletana",
      "woodfired pizza",
      "pizza delivery",
      "burgers",
      "gourmet burgers",
      "steaks",
      "grilled meats",
      "pasta dishes",
      "handmade pasta",
      "gluten free pizza",
      "vegan burgers"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "vegan-options",
     "label": "vegan and vegetarian options",
     "cluster": "restaurant",
     "terms": [
      "vegan options",
      "vegan menu",
      "vegan dishes",
      "plant-based options",
      "plant based options",
      "vegetarian options",
      "vegan",
      "vegetarian",
      "plant based menu",
      "plant based dishes"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "dietary-options",
     "label": "dietary options",
     "cluster": "restaurant",
     "terms": [
      "gluten free options",
      "gluten free menu",
      "gluten free dishes",
      "gluten free",
      "coeliac options",
      "celiac options",
      "dairy free options",
      "nut free options",
      "dairy free desserts",
      "vegan brunches",
      "gluten free pizzas",
      "nut free desserts",
      "sugar free desserts",
      "keto options",
      "halal options",
      "kosher options",
      "dairy free",
      "nut free",
      "gluten free bakery",
      "coeliac friendly",
      "celiac friendly",
      "vegan bakery",
      "vegan cafe",
      "vegan restaurant",
      "vegetarian restaurant",
      "plant based restaurant",
      "gluten free restaurant",
      "halal restaurant",
      "kosher restaurant",
      "egg free options",
      "soy free options",
      "sugar free options",
      "low carb options",
      "keto menu",
      "keto dishes",
      "paleo options",
      "whole30 options",
      "fodmap options",
      "low fodmap menu",
      "allergen friendly menu",
      "allergy friendly options",
      "nut allergy friendly",
      "peanut free options",
      "sesame free options",
      "mustard free options",
      "celery free options",
      "lupin free options",
      "mollusc free options",
      "crustacean free options",
      "fish free options",
      "sulphite free options"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "takeaway",
     "label": "takeaway and delivery",
     "cluster": "restaurant",
     "terms": [
      "takeaway meals",
      "takeaway service",
      "take-away service",
      "food delivery",
      "takeaway",
      "take-away",
      "take away",
      "home delivery",
      "outdoor seating",
      "terrace seating",
      "garden seating",
      "outdoor terraces",
      "terrace dining",
      "garden dining",
      "courtyard dining",
      "dinner delivery",
      "lunch delivery",
      "breakfast delivery",
      "meal delivery",
      "meals delivered",
      "food delivered",
      "pizza delivery service",
      "burger delivery",
      "sushi delivery",
      "curry delivery",
      "chinese delivery",
      "indian delivery",
      "thai delivery",
      "mexican delivery",
      "italian delivery",
      "healthy meal delivery",
      "meal prep delivery",
      "meal prep services",
      "prepared meals",
      "ready meals",
      "meal kits",
      "recipe kits",
      "alcohol delivery",
      "wine delivery",
      "beer delivery",
      "cocktail delivery",
      "dessert delivery",
      "cake delivery",
      "catering delivery",
      "office catering delivery",
      "corporate lunch delivery",
      "school lunch delivery",
      "hospital catering",
      "care home catering",
      "event food delivery",
      "party food delivery",
      "bbq delivery",
      "roast delivery",
      "sunday roast delivery",
      "christmas dinner delivery",
      "easter lunch delivery",
      "mothers day delivery",
      "valentines delivery",
      "birthday cake delivery",
      "wedding cake delivery",
      "celebration cake delivery",
      "custom cake delivery",
      "cupcake delivery",
      "brownie delivery",
      "cookie delivery",
      "doughnut delivery",
      "pastry delivery",
      "bread delivery",
      "coffee delivery",
      "tea delivery",
      "juice delivery",
      "smoothie delivery",
      "salad delivery",
      "sandwich delivery",
      "wrap delivery",
      "burrito delivery",
      "taco delivery",
      "ramen delivery",
      "noodle delivery",
      "dim sum delivery",
      "hot pot delivery",
      "bbq food delivery",
      "grill delivery",
      "seafood delivery",
      "fish delivery",
      "meat delivery",
      "vegetable delivery",
      "fruit delivery",
      "dairy delivery",
      "egg delivery",
      "milk delivery",
      "cheese delivery",
      "charcuterie delivery",
      "antipasti delivery",
      "mezze delivery",
      "tapas delivery",
      "sharing board delivery",
      "grazing board delivery",
      "picnic delivery",
      "hamper delivery services"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "wine-list",
     "label": "wine list",
     "cluster": "restaurant",
     "terms": [
      "wine list",
      "wine selection",
      "wine menu",
      "wine cellar",
      "natural wine",
      "maltese wines",
      "wine flights"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "seafood",
     "label": "seafood",
     "cluster": "restaurant",
     "terms": [
      "prawns",
      "lobster",
      "crab",
      "seafood",
      "fresh fish",
      "catch of the day",
      "caviar",
      "fish and chips",
      "premium seafood",
      "grilled fish",
      "fish dishes",
      "shellfish",
      "oysters",
      "mussels"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "cocktails",
     "label": "cocktails and drinks",
     "cluster": "bar",
     "terms": [
      "cocktail bar",
      "cocktails",
      "wine bar",
      "craft beer",
      "happy hour",
      "cocktail menu",
      "craft cocktails",
      "local wines",
      "sports bar",
      "dj nights",
      "cocktail evenings",
      "gin nights",
      "quiz nights",
      "karaoke nights",
      "open mic nights",
      "match day specials",
      "dj evenings",
      "wine evenings",
      "beer festivals",
      "craft beer nights",
      "bottomless prosecco",
      "beer flights",
      "gin bar",
      "whisky bar",
      "rum bar",
      "tequila bar",
      "negronis",
      "aperol spritz"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "bakery",
     "label": "bakery",
     "cluster": "bakery",
     "terms": [
      "focaccia",
      "bakery",
      "sourdough sandwiches",
      "fresh bread",
      "sourdough",
      "baked daily",
      "cake orders",
      "sourdough loaves",
      "artisan bread",
      "cinnamon rolls",
      "soft serve",
      "banana bread"
     ],
     "service": true,
     "strength": "strong"
    }
   ],
   "guardrails": [
    "volatile price/offer owner-confirm",
    "unknown/ambiguous -> residual",
    "PII excluded",
    "superlative claims rejected",
    "bare sector word = Suggested sector cluster, owner confirms sector",
    "offer/price = residual/owner-confirm, never template-confirmable",
    "town conflict = residual, never longest-variant pick",
    "bot-check = name/Places identity Suggested + enrichment residual, no facts from bot-check text"
   ],
   "identityTerms": [
    {
     "term": "pizzeria",
     "cluster": "restaurant"
    },
    {
     "term": "trattoria",
     "cluster": "restaurant"
    },
    {
     "term": "restaurant",
     "cluster": "restaurant"
    },
    {
     "term": "kitchen",
     "cluster": "restaurant"
    },
    {
     "term": "bistro",
     "cluster": "restaurant"
    },
    {
     "term": "cafe",
     "cluster": "cafe"
    },
    {
     "term": "café",
     "cluster": "cafe"
    }
   ]
  },
  "real-estate": {
   "sector": "real-estate",
   "label": "Real estate",
   "clusterQuestion": "Which listings or areas should we feature first?",
   "clusters": [
    "sales",
    "lettings",
    "commercial",
    "property-management"
   ],
   "contradictory": [
    [
     "sales",
     "lettings"
    ],
    [
     "sales",
     "commercial"
    ]
   ],
   "concepts": [
    {
     "id": "property-sales",
     "label": "property sales",
     "cluster": "sales",
     "terms": [
      "estate agents",
      "real estate",
      "property for sale",
      "properties for sale",
      "buying a home",
      "property sales",
      "estates",
      "homes",
      "residential sales",
      "generic sales"
     ],
     "strength": "strong"
    },
    {
     "id": "apartments-sale",
     "label": "apartments for sale",
     "cluster": "sales",
     "terms": [
      "waterfront properties",
      "garden apartments",
      "sea facing apartments",
      "ground floor apartments",
      "top floor apartments",
      "freehold sales",
      "open house events",
      "property viewings",
      "apartments for sale",
      "apartment for sale",
      "penthouses for sale",
      "flats for sale",
      "homes for sale",
      "houses for sale",
      "luxury apartments",
      "seafront apartments",
      "terraced houses",
      "semi detached villas",
      "detached villas",
      "farmhouses",
      "farmhouse",
      "land for sale",
      "plots of land",
      "maisonettes",
      "maisonette",
      "building plots",
      "building plot",
      "garages",
      "garage",
      "garages for sale",
      "garage for sale",
      "land plots",
      "properties to buy",
      "homes to buy",
      "apartments to buy",
      "houses to buy",
      "flats to buy",
      "penthouses to buy",
      "villas to buy",
      "plots to buy",
      "land to buy",
      "garages to buy",
      "new build homes",
      "auction properties",
      "properties at auction",
      "repossessed properties",
      "harbour view apartments",
      "converted townhouses",
      "farmhouses for sale",
      "converted farmhouses",
      "building land",
      "development land",
      "agricultural land",
      "commercial land",
      "industrial land",
      "luxury penthouses",
      "off plan apartments",
      "student properties",
      "houses in multiple occupation",
      "parking spaces for sale",
      "parking spaces to rent",
      "hmo properties",
      "luxury villas",
      "seafront villas",
      "harbour view villas",
      "townhouses for sale",
      "houses of character for sale",
      "terraced houses for sale",
      "semi detached houses",
      "detached houses",
      "semi detached homes",
      "detached homes",
      "bungalows",
      "bungalows for sale",
      "cottages",
      "cottages for sale",
      "converted barns",
      "barn conversions",
      "oast houses",
      "mill conversions",
      "church conversions",
      "school conversions",
      "chapel conversions",
      "warehouse conversions",
      "factory conversions",
      "office conversions",
      "retail conversions",
      "hotel conversions",
      "pub conversions",
      "restaurant conversions",
      "cafe conversions",
      "shop conversions",
      "garage conversions",
      "loft conversions",
      "basement conversions",
      "attic conversions",
      "extension properties",
      "extended properties",
      "renovated properties",
      "refurbished properties",
      "modernised properties",
      "updated properties",
      "improved properties",
      "restored properties",
      "chain free properties",
      "no chain properties",
      "vacant possession properties",
      "tenanted properties",
      "furnished properties",
      "unfurnished properties",
      "freehold properties",
      "leasehold properties",
      "new build homes for sale",
      "new homes",
      "new housing developments",
      "housing developments",
      "residential developments",
      "apartment developments",
      "gated developments",
      "gated communities",
      "park homes",
      "mobile homes",
      "static homes",
      "lodge homes",
      "cabin homes",
      "chalet homes",
      "property photography",
      "property auctions",
      "seafront properties",
      "duplex apartments",
      "studio apartments",
      "resale properties",
      "harbour view properties",
      "country houses",
      "town houses",
      "village houses",
      "palazzo properties",
      "retirement homes",
      "sea view apartments",
      "plots for sale",
      "moorings",
      "houseboats",
      "live aboard boats",
      "overseas buyers"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "villas",
     "label": "villas and houses",
     "cluster": "sales",
     "terms": [
      "luxury homes",
      "character properties",
      "period properties",
      "listed buildings",
      "villas",
      "townhouses",
      "houses of character"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "lettings",
     "label": "property lettings",
     "cluster": "lettings",
     "terms": [
      "lettings",
      "letting",
      "property letting",
      "residential lettings",
      "commercial lettings",
      "lettings management",
      "rental management",
      "tenant placement",
      "property to let",
      "apartments to let",
      "long lets",
      "long term rentals",
      "short term rentals",
      "rentals",
      "property rentals",
      "for rent",
      "lets",
      "shortlets",
      "short lets",
      "short-lets",
      "short term lets",
      "short stay lets",
      "holiday lets",
      "holiday let",
      "tenant referencing",
      "tenant reference checks",
      "tenant referencing checks",
      "tenant referencing service",
      "tenant screening",
      "tenant vetting",
      "referencing checks",
      "right to rent checks",
      "tenant checks",
      "rental properties",
      "properties to rent",
      "apartment rentals",
      "landlord services",
      "tenant services",
      "relocation services",
      "flats to rent",
      "houses to rent",
      "offices to rent",
      "shops to rent",
      "homes for rent",
      "apartments for rent",
      "apartments to rent",
      "penthouses to rent",
      "villas to rent",
      "townhouses to rent",
      "maisonettes to rent",
      "houses for rent",
      "student lets",
      "student rentals",
      "professional lets",
      "corporate lets",
      "relocation rentals",
      "serviced lets",
      "tenant find only",
      "let only service",
      "fully managed lettings",
      "managed lettings",
      "rent guarantee",
      "rent protection",
      "landlord insurance",
      "tenant insurance",
      "deposit protection",
      "deposit registration",
      "inventory services",
      "check in inventory",
      "check out inventory",
      "mid term inspections",
      "property inspections",
      "routine inspections",
      "landlord compliance",
      "gas safety certificates",
      "electrical safety certificates",
      "eicr",
      "legionella risk assessments",
      "fire risk assessments",
      "hmo licensing",
      "selective licensing",
      "landlord licensing",
      "credit checks",
      "affordability checks",
      "guarantor checks",
      "tenancy agreements",
      "tenancy renewals",
      "rent reviews",
      "eviction services",
      "deposit disputes",
      "arrears management",
      "rent arrears",
      "property maintenance management",
      "repairs management",
      "emergency repairs",
      "contractor management",
      "key holding services",
      "keyholding",
      "vacant property management",
      "empty property management",
      "student housing",
      "purpose built student accommodation",
      "pbsa",
      "co living",
      "coliving",
      "build to rent",
      "single family rental",
      "multifamily properties",
      "apartment blocks",
      "residential blocks",
      "mixed use developments",
      "mixed use properties",
      "development opportunities",
      "development sites",
      "investment sites",
      "land acquisition",
      "site acquisition",
      "land sales",
      "plot sales",
      "self build plots",
      "custom build plots",
      "serviced plots",
      "development plots",
      "infill plots",
      "garden land",
      "paddock land",
      "equestrian properties",
      "equestrian land",
      "agricultural properties",
      "farm sales",
      "farm land",
      "woodland sales",
      "forestry land",
      "shared ownership",
      "shared ownership homes",
      "help to buy",
      "affordable housing",
      "social housing",
      "key worker housing",
      "corporate housing",
      "relocation packages",
      "expat services",
      "golden visa",
      "residency by investment",
      "citizenship by investment",
      "property development",
      "renovation services",
      "interior design services",
      "architecture services",
      "planning permission services",
      "building permits",
      "land registry services",
      "title searches",
      "conveyancing services",
      "property conveyancing",
      "notary services",
      "legal services for property",
      "property insurance services",
      "rent guarantee insurance",
      "inventory management",
      "check in services",
      "check out services",
      "maintenance services for landlords",
      "handyman services for landlords",
      "gardening services for landlords",
      "pool maintenance services",
      "viewing services",
      "virtual tours",
      "drone photography",
      "floor plans",
      "energy certificates",
      "compliance services",
      "hmo management",
      "serviced accommodation management",
      "student accommodation management",
      "conveyancing",
      "property insurance",
      "interior design",
      "planning permission",
      "land registry",
      "student accommodation",
      "flat shares",
      "house shares"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "commercial",
     "label": "commercial property",
     "cluster": "commercial",
     "terms": [
      "commercial property",
      "office space",
      "retail units",
      "warehouses",
      "commercial premises",
      "retail space",
      "warehouse space",
      "industrial units",
      "commercial units",
      "retail premises",
      "office suites",
      "serviced offices",
      "co-working spaces",
      "coworking space",
      "shared offices",
      "industrial premises",
      "warehouse units",
      "retail shops",
      "office buildings",
      "commercial buildings",
      "office lettings",
      "office sales",
      "retail lettings",
      "retail sales",
      "industrial lettings",
      "industrial sales",
      "warehouse lettings",
      "warehouse sales",
      "logistics properties",
      "distribution centres",
      "distribution centers",
      "fulfilment centres",
      "fulfillment centers",
      "data centres",
      "data centers",
      "self storage",
      "self storage units",
      "storage facilities",
      "trade counters",
      "showrooms",
      "car showrooms",
      "motor trade properties",
      "petrol stations",
      "filling stations",
      "workshops",
      "creative studios",
      "media studios",
      "film studios",
      "recording studios",
      "rehearsal studios",
      "leisure premises",
      "restaurant premises",
      "cafe premises",
      "bar premises",
      "pub premises",
      "hotel premises",
      "care home premises",
      "nursing home premises",
      "medical premises",
      "dental premises",
      "clinic premises",
      "pharmacy premises",
      "veterinary premises",
      "education premises",
      "nursery premises",
      "school premises",
      "training premises",
      "conference premises",
      "exhibition premises",
      "event premises",
      "wedding premises",
      "storage units",
      "boat berths",
      "marina berths",
      "parking spaces",
      "garage spaces",
      "lock up garages",
      "storage containers",
      "container storage",
      "vehicle storage",
      "car storage",
      "boat storage",
      "caravan storage",
      "motorhome storage",
      "furniture storage",
      "document storage",
      "archive storage",
      "business storage",
      "household storage",
      "student storage",
      "commercial storage",
      "industrial storage",
      "warehouse storage",
      "cold storage",
      "frozen storage",
      "chilled storage",
      "ambient storage",
      "bonded storage",
      "retail property",
      "office property",
      "industrial property"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "property-management",
     "label": "property management",
     "cluster": "property-management",
     "terms": [
      "check in reports",
      "expat relocation",
      "property management",
      "condominium management",
      "block management",
      "full management",
      "rent collection",
      "airbnb management",
      "holiday let management",
      "short let management",
      "tenant find services",
      "landlord packages",
      "block management services",
      "estate management",
      "development management",
      "facilities management",
      "building management",
      "site management",
      "centre management",
      "shopping centre management",
      "retail park management",
      "business park management",
      "industrial estate management",
      "office building management",
      "residential block management",
      "apartment block management",
      "leasehold management",
      "freehold management",
      "commonhold management",
      "shared ownership management",
      "social housing management",
      "affordable housing management",
      "student accommodation management services",
      "co living management",
      "build to rent management",
      "single family rental management",
      "portfolio management",
      "asset management",
      "property accounting",
      "service charge accounting",
      "service charge management",
      "ground rent collection",
      "insurance management",
      "claims management",
      "contractor procurement",
      "tender management",
      "project management",
      "refurbishment management",
      "maintenance planning",
      "planned maintenance",
      "reactive maintenance",
      "cyclical maintenance",
      "major works",
      "section 20 consultations",
      "building safety management",
      "fire safety management",
      "health and safety management",
      "compliance management",
      "risk management",
      "environmental management",
      "sustainability management",
      "energy management",
      "utilities management",
      "waste management",
      "security management",
      "concierge management",
      "front desk management",
      "reception management",
      "mail management",
      "parcel management",
      "parking management",
      "access control management",
      "cctv management",
      "alarm management",
      "lift management",
      "plant management",
      "mechanical management",
      "electrical management",
      "plumbing management",
      "drainage management",
      "roofing management",
      "facade management",
      "cladding management",
      "grounds management",
      "landscaping management",
      "tree management",
      "pest control management",
      "legionella management",
      "asbestos management",
      "water hygiene management",
      "air quality management",
      "noise management",
      "tenancy management",
      "lease management",
      "licence management",
      "permit management",
      "consent management",
      "application management",
      "enquiry management",
      "complaint management",
      "quality management",
      "performance management",
      "reporting management",
      "data management",
      "document management",
      "record management",
      "archive management",
      "storage management",
      "privacy management",
      "gdpr management",
      "cyber security management",
      "systems management",
      "software management",
      "hardware management",
      "network management",
      "telecoms management",
      "communications management",
      "maintenance services",
      "service charges",
      "ground rent",
      "lease extensions"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "buy-to-let",
     "label": "buy-to-let investments",
     "cluster": "sales",
     "terms": [
      "buy-to-let properties",
      "buy to let properties",
      "buy-to-let",
      "buy to let",
      "investment properties",
      "property investment",
      "rental yields",
      "buy to let advice",
      "property sourcing",
      "buy to let investments",
      "property portfolios",
      "portfolio sales",
      "investment portfolios",
      "yield properties",
      "bridging finance"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "off-plan",
     "label": "off-plan properties",
     "cluster": "sales",
     "terms": [
      "off-plan properties",
      "off plan properties",
      "off-plan developments",
      "off-plan",
      "off plan"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "penthouse",
     "label": "penthouses",
     "cluster": "sales",
     "terms": [
      "penthouse apartment",
      "penthouse apartments",
      "penthouses",
      "penthouse"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "commercial-leasing",
     "label": "commercial leasing",
     "cluster": "commercial",
     "terms": [
      "commercial leasing",
      "commercial leases",
      "commercial lease",
      "office leasing",
      "retail leasing"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "valuations",
     "label": "property valuations",
     "cluster": "sales",
     "terms": [
      "valuations",
      "valuation",
      "property valuation",
      "property valuations",
      "rental valuation",
      "rental valuations",
      "home valuation",
      "house valuation",
      "market valuation",
      "valuation services",
      "rental appraisal",
      "property appraisal",
      "market appraisal",
      "free valuation",
      "mortgage advice",
      "mortgage broker",
      "mortgage brokers",
      "first time buyers",
      "first time buyer",
      "home loans",
      "estate agency",
      "letting agency",
      "property consultancy",
      "new developments",
      "property surveys",
      "energy performance certificates",
      "epc certificates",
      "sales appraisals",
      "letting valuations",
      "sales valuations",
      "mortgage services",
      "home staging",
      "property staging",
      "house staging",
      "home staging services",
      "property staging services",
      "staging services",
      "home styling",
      "property styling",
      "market appraisals",
      "rental appraisals",
      "letting appraisals",
      "probate valuations",
      "inheritance tax valuations",
      "capital gains tax valuations",
      "divorce valuations",
      "matrimonial valuations",
      "insurance valuations",
      "reinstatement valuations",
      "reinstatement cost assessments",
      "building insurance valuations",
      "mortgage valuations",
      "remortgage valuations",
      "equity release valuations",
      "shared ownership valuations",
      "staircasing valuations",
      "lease extension valuations",
      "enfranchisement valuations",
      "ground rent valuations",
      "development appraisals",
      "residual valuations",
      "investment valuations",
      "portfolio valuations",
      "asset valuations",
      "fund valuations",
      "pension valuations",
      "sipp valuations",
      "charity valuations",
      "trustee valuations",
      "executor valuations",
      "court valuations",
      "expert witness valuations",
      "expert witness reports",
      "boundary disputes",
      "party wall matters",
      "party wall agreements",
      "dilapidations",
      "schedule of condition",
      "schedule of dilapidations",
      "building surveys",
      "homebuyer reports",
      "home buyer reports",
      "full structural surveys",
      "structural surveys",
      "condition reports",
      "valuation reports",
      "survey reports",
      "defect reports",
      "damp surveys",
      "timber surveys",
      "roof surveys",
      "drainage surveys",
      "cctv drainage surveys",
      "asbestos surveys",
      "fire safety surveys",
      "cladding surveys",
      "ews1 forms",
      "building safety cases",
      "energy assessments",
      "epc assessments",
      "sap assessments",
      "breeam assessments",
      "sustainability consultancy",
      "esg consultancy",
      "carbon assessments",
      "embodied carbon assessments",
      "environmental assessments",
      "flood risk assessments",
      "transport assessments",
      "heritage assessments",
      "ecological assessments",
      "biodiversity net gain",
      "nutrient neutrality",
      "air quality assessments",
      "noise assessments",
      "daylight sunlight assessments",
      "rights of light",
      "arboricultural surveys",
      "tree surveys",
      "topographical surveys",
      "measured surveys",
      "laser scanning",
      "drone surveys",
      "aerial photography",
      "virtual viewings",
      "video tours",
      "video viewings",
      "360 tours",
      "matterport tours",
      "floorplans",
      "lease plans",
      "title plans",
      "site plans",
      "location plans",
      "block plans",
      "feasibility studies",
      "feasibility reports",
      "viability studies",
      "market studies",
      "pricing analysis",
      "rental analysis",
      "yield analysis",
      "investment analysis",
      "development analysis",
      "site analysis",
      "location analysis",
      "demographic analysis",
      "catchment analysis"
     ],
     "service": true,
     "strength": "normal"
    }
   ],
   "guardrails": [
    "volatile price/offer owner-confirm",
    "unknown/ambiguous -> residual",
    "PII excluded",
    "superlative claims rejected",
    "bare sector word = Suggested sector cluster, owner confirms sector",
    "offer/price = residual/owner-confirm, never template-confirmable",
    "town conflict = residual, never longest-variant pick",
    "bot-check = name/Places identity Suggested + enrichment residual, no facts from bot-check text"
   ],
   "identityTerms": [
    {
     "term": "estate agents",
     "cluster": "sales"
    },
    {
     "term": "real estate",
     "cluster": "sales"
    },
    {
     "term": "estates",
     "cluster": "sales"
    },
    {
     "term": "homes",
     "cluster": "sales"
    },
    {
     "term": "lets",
     "cluster": "lettings"
    }
   ]
  },
  "salons-spas-fitness": {
   "sector": "salons-spas-fitness",
   "label": "Salons/spas/fitness",
   "clusterQuestion": "What treatments or services should we feature first?",
   "clusters": [
    "hair-beauty",
    "spa",
    "fitness"
   ],
   "contradictory": [
    [
     "hair-beauty",
     "fitness"
    ],
    [
     "spa",
     "fitness"
    ]
   ],
   "concepts": [
    {
     "id": "hair-beauty",
     "label": "hair and beauty treatments",
     "cluster": "hair-beauty",
     "terms": [
      "hair salon",
      "beauty salon",
      "hair and beauty",
      "beauty and hair",
      "salon",
      "hair styling",
      "salons",
      "facials",
      "waxing",
      "leg waxing",
      "underarm waxing",
      "bikini waxing",
      "hollywood wax",
      "brazilian wax",
      "wax treatments",
      "brow waxing",
      "brow wax",
      "threading",
      "barber",
      "barbers",
      "barbershop",
      "blow dry",
      "barbering",
      "grooming"
     ],
     "strength": "strong"
    },
    {
     "id": "hair-colour",
     "label": "hair colour",
     "cluster": "hair-beauty",
     "terms": [
      "airtouch balayage",
      "glass hair treatments",
      "balayage",
      "hair colour",
      "hair color",
      "highlights",
      "keratin",
      "haircuts",
      "hair cut",
      "mens haircuts",
      "ladies haircuts",
      "kids haircuts",
      "hair colouring",
      "hair coloring",
      "root touch up",
      "hair toner",
      "hair glossing",
      "hair botox",
      "keratin treatment",
      "keratin treatments",
      "brazilian blowout",
      "smoothing treatment",
      "hair braiding",
      "cornrows",
      "dreadlocks",
      "skin fades",
      "beard styling",
      "hot towel shave",
      "beard trim",
      "beard trims",
      "beard trimming",
      "hair highlights",
      "root colour",
      "grey coverage",
      "colour correction",
      "toner services",
      "glossing services",
      "hair straightening",
      "permanent straightening",
      "hair perming",
      "digital perm",
      "braid services",
      "box braids",
      "knotless braids",
      "prom hair",
      "occasion hair",
      "updos",
      "hair up styles",
      "blowouts",
      "bouncy blow dry",
      "curly blow dry",
      "silk press",
      "beard shaping",
      "beard sculpting",
      "cut throat shaves",
      "taper fades",
      "dry cuts",
      "wet cuts",
      "restyles",
      "fringe trims",
      "bang trims",
      "foil highlights",
      "full head highlights",
      "half head highlights",
      "colour services",
      "hair colour services",
      "balayage services",
      "keratin smoothing",
      "bridal hair styling",
      "occasion styling",
      "haircut",
      "hair cuts",
      "mens cuts",
      "ladies cuts",
      "kids cuts",
      "childrens cuts",
      "senior cuts",
      "student cuts",
      "fringe cut",
      "undercut",
      "pompadour",
      "quiff",
      "slick back",
      "side part",
      "middle part",
      "curtain fringe",
      "french crop",
      "textured crop",
      "buzz cut",
      "crew cut",
      "flat top",
      "mohawk",
      "faux hawk",
      "mullet",
      "shag cut",
      "wolf cut",
      "butterfly cut",
      "layered cut",
      "bob cut",
      "lob cut",
      "pixie cut",
      "bixie cut",
      "pageboy cut",
      "bowl cut",
      "mushroom cut",
      "jellyfish cut",
      "hime cut",
      "v cut",
      "u cut",
      "blunt cut",
      "feathered cut",
      "choppy cut",
      "asymmetric cut",
      "graduated bob",
      "inverted bob",
      "stacked bob",
      "angled bob",
      "long bob",
      "short bob",
      "french bob",
      "italian bob",
      "chin length bob",
      "shoulder length bob",
      "face framing layers",
      "curtain bangs",
      "wispy bangs",
      "blunt bangs",
      "side swept bangs",
      "baby bangs",
      "micro bangs",
      "french bangs",
      "korean bangs",
      "see through bangs",
      "air bangs",
      "bottleneck bangs",
      "birkin bangs",
      "bardot bangs",
      "hair botox treatment",
      "keratin blowout",
      "brazilian keratin",
      "japanese straightening",
      "thermal reconditioning",
      "yuko straightening",
      "rebonding",
      "hair rebonding",
      "digital perming",
      "cold perm",
      "hot perm",
      "spiral perm",
      "body perm",
      "root perm",
      "partial perm",
      "full perm",
      "perm services",
      "perming services",
      "hair perm services",
      "wave services",
      "beach waves",
      "hollywood waves",
      "vintage waves",
      "retro waves",
      "finger waves",
      "marcel waves",
      "water waves",
      "pin curls",
      "roller sets",
      "hood dryer sets",
      "blowout services",
      "blow dry services",
      "wash and blow dry",
      "wash cut and blow dry",
      "cut and blow dry",
      "cut and finish",
      "wash and cut",
      "dry cut",
      "wet cut",
      "scissor cut",
      "razor cut",
      "clipper cut",
      "point cut",
      "slide cut",
      "channel cut",
      "texturising",
      "thinning",
      "debulking",
      "weight removal",
      "bulk removal",
      "layering",
      "graduation",
      "disconnection",
      "undercutting",
      "overdirection",
      "elevation",
      "tension cutting",
      "freehand cutting",
      "precision cutting",
      "creative cutting",
      "avant garde cutting",
      "editorial hair",
      "fashion hair",
      "runway hair",
      "catwalk hair",
      "photoshoot hair",
      "film hair",
      "tv hair",
      "theatre hair",
      "stage hair",
      "performance hair",
      "competition hair",
      "award hair",
      "celebrity hair",
      "vip hair",
      "luxury hair",
      "premium hair",
      "exclusive hair",
      "bespoke hair",
      "custom hair",
      "personalised hair",
      "personalized hair",
      "tailored hair",
      "root touch ups",
      "gloss treatments",
      "sugaring"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "nails",
     "label": "nail services",
     "cluster": "hair-beauty",
     "terms": [
      "russian manicure",
      "japanese manicure",
      "acrylic extensions",
      "callus peel",
      "nail art designs",
      "nails",
      "nail bar",
      "nail studio",
      "nail salon",
      "manicure",
      "manicures",
      "pedicure",
      "pedicures",
      "gel nails",
      "nail art",
      "gel nail art",
      "gel polish",
      "gel manicure",
      "gel pedicure",
      "shellac",
      "biab",
      "biab nails",
      "builder gel",
      "acrylic infills",
      "nail polish",
      "nail care",
      "french manicure",
      "hard gel",
      "polygel",
      "chrome nails",
      "acrylic nails",
      "nail extensions",
      "nail infills",
      "gel removal",
      "soak off removal",
      "luxury manicures",
      "luxury pedicures",
      "spa manicures",
      "spa pedicures",
      "callus removal",
      "foot treatments",
      "infill services",
      "acrylic infill services",
      "gel extension services",
      "gel nail extensions",
      "acrylic nail extensions",
      "hard gel extensions",
      "polygel extensions",
      "builder gel extensions",
      "biab extensions",
      "dip powder nails",
      "dip nails",
      "sns nails",
      "acrylic overlay",
      "gel overlay",
      "natural nail overlay",
      "nail overlay",
      "rebalance services",
      "nail rebalance",
      "nail maintenance",
      "nail repair",
      "broken nail repair",
      "nail replacement",
      "toe nail reconstruction",
      "nail reconstruction",
      "medical pedicure",
      "medi pedi",
      "diabetic pedicure",
      "ingrown toenail care",
      "fungal nail treatment",
      "nail fungus treatment",
      "thickened nail treatment",
      "damaged nail treatment",
      "weak nail treatment",
      "brittle nail treatment",
      "nail strengthening",
      "nail hardening",
      "ibx treatment",
      "ibx nail treatment",
      "nail conditioning",
      "cuticle care",
      "cuticle treatment",
      "cuticle removal",
      "hangnail treatment",
      "paronychia treatment",
      "nail biting treatment",
      "nail biter treatment",
      "childrens manicure",
      "kids manicure",
      "childrens pedicure",
      "kids pedicure",
      "teen manicure",
      "teen pedicure",
      "mens manicure",
      "mens pedicure",
      "gentlemans manicure",
      "gentlemans pedicure",
      "luxury nail treatments",
      "spa nail treatments",
      "deluxe manicure",
      "deluxe pedicure",
      "express manicure",
      "express pedicure",
      "mini manicure",
      "mini pedicure",
      "file and polish",
      "shape and polish",
      "buff and polish",
      "natural nail polish",
      "regular polish",
      "traditional polish",
      "vegan nail polish",
      "cruelty free nail polish",
      "non toxic nail polish",
      "breathable nail polish",
      "halal nail polish",
      "water based nail polish",
      "peel off nail polish",
      "gel polish removal",
      "acrylic removal",
      "hard gel removal",
      "polygel removal",
      "dip powder removal",
      "nail extension removal",
      "soak off services",
      "nail soaking",
      "paraffin wax treatment",
      "paraffin manicure",
      "paraffin pedicure",
      "hot oil manicure",
      "hot oil pedicure"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "lash-brow",
     "label": "lash and brow treatments",
     "cluster": "hair-beauty",
     "terms": [
      "lash extensions",
      "eyelash extensions",
      "lash lift",
      "eyelash lift",
      "lash tint",
      "eyelash tint",
      "lash perm",
      "eyelash perm",
      "lash infills",
      "lash infill",
      "classic lashes",
      "hybrid lashes",
      "russian lashes",
      "volume lashes",
      "lashes",
      "lash",
      "brow lamination",
      "brow shaping",
      "brow tint",
      "brow threading",
      "henna brows",
      "brows",
      "brow",
      "eyebrow shaping",
      "eyebrow tinting",
      "eyebrow waxing",
      "eyebrow threading",
      "eyebrow lamination",
      "eyebrows",
      "eyebrow",
      "microblading",
      "lash and brow",
      "brow and lash",
      "lash extensions removal",
      "eyelash extensions removal",
      "lash removal",
      "eyelash removal",
      "lash infill services",
      "eyelash infill services",
      "lash maintenance",
      "eyelash maintenance",
      "lash aftercare",
      "eyelash aftercare",
      "lash cleansing",
      "eyelash cleansing",
      "lash shampoo",
      "eyelash shampoo",
      "lash primer",
      "eyelash primer",
      "lash sealant",
      "eyelash sealant",
      "lash coating",
      "eyelash coating",
      "lash mascara",
      "eyelash mascara",
      "extension safe mascara",
      "lash safe mascara",
      "lash growth serum",
      "eyelash growth serum",
      "lash serum",
      "eyelash serum",
      "brow growth serum",
      "eyebrow growth serum",
      "brow serum",
      "eyebrow serum",
      "lash conditioner",
      "eyelash conditioner",
      "brow conditioner",
      "eyebrow conditioner",
      "lash tinting",
      "eyelash tinting",
      "brow tinting",
      "eyebrow tinting services",
      "lash perming",
      "eyelash perming",
      "lash lifting",
      "eyelash lifting",
      "eyebrow lamination services",
      "brow shaping services",
      "eyebrow shaping services",
      "brow waxing services",
      "eyebrow waxing services",
      "brow threading services",
      "eyebrow threading services",
      "henna brow services",
      "brow henna",
      "eyebrow henna",
      "brow tint services",
      "eyebrow tint services",
      "lash tint services",
      "eyelash tint services",
      "lash lift services",
      "eyelash lift services",
      "lash perm services",
      "eyelash perm services",
      "classic lash extensions",
      "hybrid lash extensions",
      "russian lash extensions",
      "volume lash extensions",
      "mega volume lashes",
      "mega volume lash extensions",
      "wispy lashes",
      "wispy lash extensions",
      "spiky lashes",
      "spiky lash extensions",
      "wet look lashes",
      "wet look lash extensions",
      "anime lashes",
      "anime lash extensions",
      "manga lashes",
      "manga lash extensions",
      "doll eye lashes",
      "cat eye lashes",
      "squirrel eye lashes",
      "natural lashes",
      "natural lash extensions",
      "dramatic lashes",
      "dramatic lash extensions",
      "glam lashes",
      "glam lash extensions",
      "bridal lashes",
      "bridal lash extensions",
      "party lashes",
      "party lash extensions",
      "prom lashes",
      "prom lash extensions",
      "occasion lashes",
      "occasion lash extensions",
      "event lashes",
      "event lash extensions",
      "wedding lashes",
      "wedding lash extensions"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "spray-tan",
     "label": "spray tanning",
     "cluster": "hair-beauty",
     "terms": [
      "spray tanning",
      "spray tan",
      "fake tan",
      "fake tanning",
      "self tan"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "makeup",
     "label": "makeup",
     "cluster": "hair-beauty",
     "terms": [
      "bridal makeup",
      "wedding makeup",
      "makeup services",
      "makeup application",
      "party makeup",
      "evening makeup",
      "makeup",
      "bridal hair",
      "wedding hair",
      "ear piercing",
      "nose piercing",
      "body piercing",
      "piercing studio",
      "lip blush",
      "permanent makeup",
      "semi permanent makeup",
      "makeup lessons",
      "makeup masterclasses",
      "bridal trials",
      "tooth gems",
      "powder brows",
      "ombre brows",
      "microblading services",
      "brow lamination services",
      "makeup artist",
      "makeup artists",
      "mua",
      "bridal makeup artist",
      "wedding makeup artist",
      "party makeup artist",
      "evening makeup artist",
      "prom makeup",
      "prom makeup artist",
      "occasion makeup",
      "event makeup",
      "photoshoot makeup",
      "film makeup",
      "tv makeup",
      "theatre makeup",
      "stage makeup",
      "performance makeup",
      "competition makeup",
      "award makeup",
      "celebrity makeup",
      "vip makeup",
      "luxury makeup",
      "premium makeup",
      "exclusive makeup",
      "bespoke makeup",
      "custom makeup",
      "personalised makeup",
      "personalized makeup",
      "tailored makeup",
      "natural makeup",
      "glam makeup",
      "soft glam makeup",
      "full glam makeup",
      "dramatic makeup",
      "smokey eye makeup",
      "smoky eye makeup",
      "cut crease makeup",
      "halo eye makeup",
      "spotlight eye makeup",
      "winged liner makeup",
      "cat eye makeup",
      "fox eye makeup",
      "doe eye makeup",
      "puppy eye makeup",
      "siren eye makeup",
      "almond eye makeup",
      "round eye makeup",
      "hooded eye makeup",
      "monolid makeup",
      "deep set eye makeup",
      "protruding eye makeup",
      "close set eye makeup",
      "wide set eye makeup",
      "upturned eye makeup",
      "downturned eye makeup",
      "mature makeup",
      "mature skin makeup",
      "sensitive skin makeup",
      "acne prone makeup",
      "oily skin makeup",
      "dry skin makeup",
      "combination skin makeup",
      "dewy makeup",
      "matte makeup",
      "radiant makeup",
      "glowing makeup",
      "bronzed makeup"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "hair-extensions",
     "label": "hair extensions",
     "cluster": "hair-beauty",
     "terms": [
      "hair extensions",
      "hair extension",
      "tape-in extensions",
      "tape in extensions",
      "extensions",
      "weave installations",
      "wig installations",
      "lace frontal",
      "hair toppers",
      "nano extensions",
      "micro ring extensions",
      "clip in extensions",
      "extension refits",
      "extension removal"
     ],
     "service": true,
     "strength": "normal"
    },
    {
     "id": "head-spa",
     "label": "head spa",
     "cluster": "spa",
     "terms": [
      "microcurrent facials",
      "acne facials",
      "head spa",
      "scalp treatment",
      "japanese head spa",
      "head spa treatments",
      "scalp treatments",
      "japanese head spa treatments",
      "korean head spa",
      "scalp massage",
      "head massage",
      "scalp cleansing",
      "scalp exfoliation",
      "scalp detox",
      "hair detox",
      "scalp treatment services",
      "hair treatment services",
      "deep conditioning treatments",
      "hair masks",
      "hair mask treatments",
      "protein treatments",
      "moisture treatments",
      "repair treatments",
      "bond building treatments",
      "olaplex treatments",
      "k18 treatments",
      "kerastase treatments",
      "moroccanoil treatments",
      "shirodhara"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "massage-spa",
     "label": "spa treatments",
     "cluster": "spa",
     "terms": [
      "neck massage",
      "foot massage",
      "aromatherapy massage",
      "hot stone massage",
      "hot stone therapy",
      "hot stone",
      "spa treatments",
      "massage therapy",
      "body treatments",
      "day spa",
      "spa days",
      "spa day",
      "reflexology",
      "aromatherapy",
      "swedish massage",
      "deep tissue massage",
      "sports massage",
      "couples massage",
      "pregnancy massage",
      "indian head massage",
      "body scrub",
      "body wraps",
      "foot spa",
      "sunbeds",
      "tanning beds",
      "sunbed sessions",
      "lymphatic drainage massage",
      "thai massage",
      "balinese massage",
      "couples treatments",
      "spa packages",
      "pamper packages",
      "infrared sauna",
      "infrared sauna sessions",
      "infrared sauna therapy",
      "full spectrum infrared sauna",
      "near infrared sauna",
      "far infrared sauna",
      "sauna sessions",
      "sauna therapy",
      "steam therapy",
      "herbal steam",
      "eucalyptus steam",
      "salt therapy",
      "halotherapy",
      "salt room therapy",
      "salt cave therapy",
      "cold plunge",
      "cold plunge therapy",
      "ice bath",
      "ice bath therapy",
      "contrast therapy",
      "hot cold therapy",
      "float therapy",
      "floatation therapy",
      "sensory deprivation therapy",
      "isolation tank",
      "float tank",
      "flotation tank",
      "relaxation massage",
      "therapeutic massage",
      "remedial massage",
      "clinical massage",
      "medical massage",
      "oncology massage",
      "lymphatic massage",
      "manual lymphatic drainage",
      "post operative lymphatic drainage",
      "prenatal massage",
      "postnatal massage",
      "baby massage",
      "infant massage",
      "childrens massage",
      "four hands massage",
      "lomi lomi massage",
      "hawaiian massage",
      "shiatsu massage",
      "shiatsu",
      "tui na massage",
      "chinese massage",
      "japanese massage",
      "korean massage",
      "warm bamboo massage",
      "bamboo massage",
      "shell massage",
      "lava shell massage",
      "candle massage",
      "chocolate massage",
      "honey massage",
      "coconut massage",
      "argan oil massage",
      "lavender massage",
      "eucalyptus massage",
      "peppermint massage",
      "rose massage",
      "jasmine massage",
      "sandalwood massage",
      "facial",
      "luxury facials",
      "spa facials",
      "relaxation facials",
      "hydrating facials",
      "brightening facials",
      "anti ageing facials",
      "anti-aging facials",
      "deep cleansing facials",
      "express facials",
      "mini facials",
      "teen facials",
      "mens facials",
      "back facials",
      "body facials",
      "hand facials",
      "foot facials",
      "neck facials",
      "decolletage facials",
      "eye treatments",
      "under eye treatments",
      "dark circle treatments",
      "puffy eye treatments",
      "lymphatic drainage",
      "sensory deprivation",
      "floatation",
      "flotation",
      "massage",
      "reiki healing",
      "mud wraps",
      "exfoliation treatments",
      "ayurvedic treatments",
      "gua sha",
      "dry brushing",
      "endermologie"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "gym",
     "label": "gym and fitness",
     "cluster": "fitness",
     "terms": [
      "gym",
      "fitness centre",
      "fitness center",
      "personal training",
      "personal trainers",
      "personal trainer",
      "fitness",
      "crossfit",
      "strength training",
      "weight training"
     ],
     "strength": "strong"
    },
    {
     "id": "classes",
     "label": "fitness classes",
     "cluster": "fitness",
     "terms": [
      "wall pilates",
      "lagree classes",
      "tabata training",
      "stretching classes",
      "glute training",
      "conditioning classes",
      "cardio classes",
      "ski erg training",
      "battle ropes training",
      "kickboxing classes",
      "bouldering classes",
      "weightlifting coaching",
      "boxing coaching",
      "group coaching",
      "partner training",
      "reformer pilates",
      "reformer classes",
      "boxing classes",
      "crossfit",
      "crossfit classes",
      "crossfit training",
      "crossfit workouts",
      "crossfit sessions",
      "crossfit coaching",
      "boxing",
      "kickboxing",
      "hiit workouts",
      "hiit classes",
      "high intensity interval training",
      "hiit",
      "pilates classes",
      "yoga classes",
      "spin classes",
      "group classes",
      "hot yoga",
      "bikram yoga",
      "vinyasa yoga",
      "yin yoga",
      "yoga",
      "pilates",
      "mat pilates",
      "classes",
      "reformer",
      "indoor cycling",
      "zumba",
      "zumba classes",
      "dance classes",
      "salsa classes",
      "aerobics",
      "step aerobics",
      "aqua aerobics",
      "spinning classes",
      "boot camp classes",
      "bootcamp classes",
      "kettlebell classes",
      "strength classes",
      "mobility classes",
      "stretch classes",
      "barre classes",
      "pilates reformer",
      "reformer studio",
      "meditation classes",
      "breathwork",
      "sound healing",
      "group training",
      "weight loss coaching",
      "nutrition coaching",
      "online coaching",
      "martial arts",
      "martial arts classes",
      "swimming lessons",
      "swimming lesson",
      "swim lessons",
      "swimming classes",
      "circuit training",
      "circuit classes",
      "senior fitness",
      "senior fitness classes",
      "postnatal fitness",
      "postnatal classes",
      "prenatal fitness",
      "one to one training",
      "strength and conditioning",
      "olympic lifting",
      "powerlifting coaching",
      "bodybuilding coaching",
      "functional training",
      "kettlebell training",
      "battle ropes",
      "trx training",
      "suspension training",
      "calisthenics classes",
      "gymnastics classes",
      "parkour classes",
      "climbing classes",
      "bouldering sessions",
      "rpm classes",
      "acroyoga",
      "barre workouts",
      "aerobic classes",
      "step classes",
      "swimming coaching",
      "open water swimming",
      "triathlon coaching",
      "running coaching",
      "run clubs",
      "marathon training",
      "cycling coaching",
      "boxing training",
      "muay thai classes",
      "mma classes",
      "mixed martial arts",
      "jiu jitsu classes",
      "brazilian jiu jitsu",
      "judo classes",
      "karate classes",
      "taekwondo classes",
      "self defence classes",
      "mobility training",
      "flexibility training",
      "stretch therapy",
      "injury rehab",
      "prehab classes",
      "prenatal classes",
      "mum and baby classes",
      "senior exercise classes",
      "low impact classes",
      "weight management coaching",
      "nutrition plans",
      "meal plans",
      "virtual classes",
      "personal training sessions",
      "small group training",
      "group fitness classes",
      "hiit training",
      "aqua fitness",
      "water aerobics",
      "adult swimming lessons",
      "kids swimming lessons",
      "children's swimming lessons",
      "chair yoga",
      "ashtanga yoga",
      "hatha yoga",
      "power yoga",
      "aerial yoga",
      "matwork pilates",
      "reformer sessions",
      "dance fitness",
      "zumba fitness",
      "strength coaching",
      "strength coach",
      "strength coaches",
      "bootcamp",
      "boot camp",
      "bootcamp training",
      "boot camp training",
      "bootcamp workouts",
      "boot camp workouts",
      "outdoor bootcamp",
      "fitness bootcamp",
      "bootcamp sessions",
      "muay thai",
      "mma",
      "jiu jitsu",
      "judo",
      "karate",
      "taekwondo",
      "kung fu",
      "wing chun",
      "aikido",
      "hapkido",
      "krav maga",
      "self defence",
      "self defense",
      "womens self defence",
      "thai boxing",
      "savate",
      "capoeira",
      "wrestling",
      "grappling",
      "submission grappling",
      "weightlifting",
      "olympic weightlifting",
      "powerlifting",
      "bodybuilding",
      "strongman",
      "strongwoman",
      "calisthenics",
      "street workout",
      "gymnastics",
      "artistic gymnastics",
      "rhythmic gymnastics",
      "trampoline gymnastics",
      "tumbling",
      "parkour",
      "freerunning",
      "climbing",
      "rock climbing",
      "bouldering",
      "lead climbing",
      "top rope climbing",
      "speed climbing",
      "indoor climbing",
      "outdoor climbing",
      "hiking",
      "trail running",
      "fell running",
      "ultra running",
      "half marathon training",
      "10k training",
      "5k training",
      "couch to 5k",
      "sprint training",
      "speed training",
      "agility training",
      "plyometric training",
      "plyometrics",
      "jump training",
      "vertical jump training",
      "explosive training",
      "power training",
      "hypertrophy training",
      "muscle building",
      "fat loss training",
      "weight loss training",
      "body transformation",
      "transformation coaching",
      "physique coaching",
      "contest prep",
      "competition prep",
      "bodybuilding prep",
      "bikini prep",
      "figure prep",
      "wellness prep",
      "classic physique prep",
      "mens physique prep",
      "womens physique prep",
      "powerlifting prep",
      "weightlifting prep",
      "crossfit prep",
      "hyrox",
      "hyrox training",
      "hyrox classes",
      "hyrox coaching",
      "functional fitness",
      "metcon",
      "wod",
      "workout of the day",
      "amrap",
      "emom",
      "tabata",
      "military fitness",
      "army fitness",
      "police fitness",
      "firefighter fitness",
      "youth fitness",
      "teen fitness",
      "kids fitness",
      "childrens fitness",
      "family fitness",
      "couples fitness",
      "semi private training",
      "private training",
      "one on one training",
      "pt sessions",
      "online personal training",
      "virtual personal training",
      "remote coaching",
      "hybrid coaching",
      "in person coaching",
      "face to face coaching",
      "diet coaching",
      "macro coaching",
      "calorie coaching",
      "habit coaching",
      "lifestyle coaching",
      "mindset coaching",
      "performance coaching",
      "athlete coaching",
      "endurance coaching",
      "duathlon coaching",
      "aquathlon coaching",
      "swimrun coaching",
      "wild swimming",
      "sea swimming",
      "lake swimming",
      "river swimming",
      "cold water swimming",
      "winter swimming",
      "ice swimming",
      "marathon swimming",
      "channel swimming",
      "masters swimming",
      "baby swimming",
      "toddler swimming",
      "preschool swimming",
      "school swimming",
      "competitive swimming",
      "synchronised swimming",
      "synchronized swimming",
      "artistic swimming",
      "water polo",
      "diving lessons",
      "springboard diving",
      "platform diving",
      "high diving",
      "cliff diving",
      "freediving",
      "free diving",
      "bodyboarding",
      "rowing",
      "indoor rowing",
      "erg training",
      "rowing classes",
      "rowing coaching",
      "road cycling",
      "mountain biking",
      "gravel cycling",
      "track cycling",
      "bmx",
      "cyclocross",
      "triathlon cycling",
      "time trial cycling",
      "sportive training",
      "gran fondo training",
      "audax training",
      "touring cycling",
      "commuting cycling",
      "leisure cycling",
      "family cycling",
      "kids cycling",
      "balance bike classes",
      "learn to ride",
      "cycling proficiency",
      "bikeability",
      "jogging",
      "power walking",
      "nordic walking",
      "race walking",
      "speed walking",
      "fitness walking",
      "health walking",
      "wellbeing walking",
      "mindful walking",
      "walking groups",
      "walking clubs",
      "hiking groups",
      "rambling groups",
      "trekking",
      "mountaineering",
      "hill walking",
      "fell walking",
      "coastal walking",
      "island walking",
      "countryside walking",
      "urban walking",
      "city walking",
      "heritage walking",
      "nature walking",
      "wildlife walking",
      "movement screening",
      "functional movement screening",
      "fitness testing",
      "body composition testing",
      "vo2 max testing",
      "lactate testing",
      "strength testing",
      "corrective exercise",
      "return to sport",
      "recovery zone",
      "breathwork classes",
      "meditation",
      "mindfulness classes",
      "mindfulness",
      "sound bath",
      "sound baths",
      "gong bath",
      "gong baths",
      "yoga nidra",
      "restorative yoga",
      "gentle yoga",
      "beginners yoga",
      "advanced yoga",
      "prenatal yoga",
      "postnatal yoga",
      "kids yoga",
      "senior yoga",
      "accessible yoga",
      "therapeutic yoga",
      "vinyasa flow",
      "power vinyasa",
      "hot vinyasa",
      "slow flow yoga",
      "dynamic yoga",
      "cardio yoga",
      "hiit yoga",
      "outdoor yoga",
      "beach yoga",
      "park yoga",
      "rooftop yoga",
      "body composition",
      "core training",
      "abs classes",
      "glute classes",
      "leg day",
      "upper body training",
      "lower body training",
      "full body workouts",
      "home workouts",
      "outdoor training",
      "beach workouts",
      "park workouts",
      "prehab",
      "prehabilitation",
      "yoga retreat",
      "gait analysis",
      "bjj classes",
      "fencing classes",
      "archery classes",
      "marathon coaching",
      "youth training",
      "rehab training",
      "athletic performance",
      "dumbbell training",
      "barbell training",
      "resistance training",
      "bodyweight training",
      "sled training",
      "tyre flipping",
      "snatch technique",
      "clean and jerk",
      "deadlift coaching",
      "squat coaching",
      "bench press coaching",
      "running clubs",
      "run coaching",
      "cycling clubs",
      "swim coaching",
      "open water coaching",
      "ironman coaching",
      "ultramarathon coaching",
      "orienteering",
      "adventure racing",
      "obstacle course racing",
      "spartan training",
      "interval training",
      "fartlek training",
      "tempo runs",
      "hill sprints",
      "track sessions",
      "spin bikes",
      "assault bikes",
      "ski ergs",
      "stair climbers",
      "treadmill training",
      "yoga retreats"
     ],
     "service": true,
     "strength": "strong"
    },
    {
     "id": "membership",
     "label": "gym membership",
     "cluster": "fitness",
     "terms": [
      "membership",
      "monthly membership",
      "gym day passes",
      "student memberships",
      "corporate memberships",
      "family memberships",
      "joint memberships",
      "off peak memberships",
      "gym day pass",
      "day passes",
      "weekly membership",
      "monthly gym membership",
      "annual gym membership",
      "yearly gym membership",
      "student gym membership",
      "corporate gym membership",
      "family gym membership",
      "joint gym membership",
      "off peak gym membership",
      "peak gym membership",
      "all inclusive gym membership",
      "premium gym membership",
      "luxury gym membership",
      "budget gym membership",
      "cheap gym membership",
      "affordable gym membership",
      "flexible gym membership",
      "rolling gym membership",
      "contract gym membership",
      "no contract gym membership",
      "pay as you go gym",
      "pay monthly gym",
      "pay weekly gym",
      "pay daily gym",
      "pay annually gym",
      "pay yearly gym",
      "gym trial",
      "free gym trial",
      "gym induction"
     ],
     "service": true,
     "strength": "normal",
     "volatile": true
    }
   ],
   "guardrails": [
    "volatile price/offer owner-confirm",
    "unknown/ambiguous -> residual",
    "PII excluded",
    "superlative claims rejected",
    "bare sector word = Suggested sector cluster, owner confirms sector",
    "offer/price = residual/owner-confirm, never template-confirmable",
    "town conflict = residual, never longest-variant pick",
    "bot-check = name/Places identity Suggested + enrichment residual, no facts from bot-check text"
   ],
   "identityTerms": [
    {
     "term": "salon",
     "cluster": "hair-beauty"
    },
    {
     "term": "salons",
     "cluster": "hair-beauty"
    },
    {
     "term": "spa",
     "cluster": "spa"
    },
    {
     "term": "gym",
     "cluster": "fitness"
    },
    {
     "term": "fitness",
     "cluster": "fitness"
    },
    {
     "term": "hair",
     "cluster": "hair-beauty"
    }
   ]
  },
};

/* Pack-data derivation (fix-loop13 Slice A; novel-term pack
   expanded fix-loop16 Slice A — screening-for-allergies and
   clinical screening/scans, allied health, suite-dining
   inside/within forms, board/getaway stays, event nights,
   to-buy/to-rent property forms, colour/extension/nail
   services, martial-arts/coaching classes): novel common
   terms live ONLY as pack concept terms above — clear
   aligners, chemical peels, rooftop pool, wood-fired pizzas,
   short-term lets, fake tans, gum disease treatment,
   breakfast buffet, gluten-free options, tenant referencing,
   bridal makeup, hot yoga and their synonyms. Every surface
   derives from that data through the shared morphology in
   term-morphology.ts: sector hint / pack load (below),
   resolver concepts, straight-path canonical admission +
   cluster evidence + lexicon, wiring specific names, clean/
   junk split surfaces and UI offer options. No surface keeps
   its own copy of the term list.
   OLD PATH DISABLED: literal-term wiring per surface — the
   same term was canonical in one list, absent from the hint
   lexicon, cluster regex and UI lock list, so hint/pack/
   concepts/cluster/UI disagreed (QA 9270369 Slice A novel
   common terms 1/22, morphology 20/42, glued 0/14). */

/** A "generic …" pack term is a shadow placeholder, never a
 *  specific service: it derives no hint, canonical admission,
 *  cluster evidence or clean-list phrase. */
const isGenericPlaceholderTerm = (term: string): boolean =>
  termTokens(term)[0] === "generic";

/* Generic sector/property nouns inside service concepts never
   derive canonical admission or cluster evidence: "signature
   experiences" and a bare property type ("villas, for rent"
   in a listing scrape) are generic wording, not a specific
   service — guided tours / villas for sale stay specific via
   their qualified terms and legacy cluster evidence. Concept
   matching in the resolver is unchanged (Suggested only). */
const GENERIC_DERIVED_TERMS = new Set([
  "experiences", "tours", "villas", "townhouses",
  "for rent", "for sale",
  /* Generic singletons (fix-loop17 Slice A): bare
     "classes"/"membership" derive no canonical admission
     or cluster evidence — "pasta classes" is hospitality,
     never fitness-specific on the generic classes token,
     and bare membership stays residual. Qualified forms
     (group classes, gym membership, pasta classes) are
     their own pack terms. Resolver concept matching is
     unchanged (Suggested only). */
  "classes", "membership",
]);
const isGenericDerivedTerm = (term: string): boolean =>
  isGenericPlaceholderTerm(term)
  || GENERIC_DERIVED_TERMS.has(termTokens(term).join(" "));

const dedupeTerms = (terms: string[]): string[] => {
  const seen = new Set<string>();
  return terms.filter((term) => {
    /* Single-token singular/plural forms are distinct
       canonical terms (fix-loop15 Slice A): deduping by the
       singularised key kept "lettings" and dropped
       "letting", then single-token plural exactness blocked
       the singular value on every derived surface
       (lettings/letting, garages/garage, maisonettes/
       maisonette asymmetry). Multi-token forms still dedupe
       by singularised key. */
    const tokens = termTokens(term);
    const key = tokens.length === 1
      ? `${canonicalTermKey(term)}:${tokens[0]}`
      : canonicalTermKey(term);
    if (!key || seen.has(key)
      || isGenericDerivedTerm(term)) return false;
    seen.add(key);
    return true;
  });
};

/** Canonical service terms derived from one sector pack's
 *  service concepts (pack data, dynamically loaded sector
 *  only). Identity/generic concept terms are excluded. */
const packServiceTermCache = new Map<string, string[]>();
export function packServiceTerms(sector: string): string[] {
  let cached = packServiceTermCache.get(sector);
  if (!cached) {
    const pack = TERMINOLOGY_PACKS[sector];
    cached = pack ? dedupeTerms(pack.concepts
      .filter((concept) => concept.service)
      .flatMap((concept) => concept.terms)) : [];
    packServiceTermCache.set(sector, cached);
  }
  return cached;
}

/** Service-concept terms of one sector pack, for cluster-
 *  evidence derivation. Identity/generic concept terms
 *  (dining/menus, hair-beauty grooming, hotel stays, dental
 *  care) never derive cluster evidence: they flipped identity
 *  primaries (Brillace café -> restaurant on "dining menus",
 *  barber -> hair on "grooming") — legacy identity evidence
 *  already carries the real identity nouns. */
export function packConceptTerms(
  sector: string,
): Array<{ concept: TerminologyConcept; term: string }> {
  const pack = TERMINOLOGY_PACKS[sector];
  if (!pack) return [];
  return pack.concepts
    .filter((concept) => concept.service)
    .flatMap((concept) => concept.terms
      .filter((term) => !isGenericDerivedTerm(term))
      .map((term) => ({ concept, term })));
}

export interface TerminologyHintMatch {
  sector: string;
  cluster: string;
  conceptId: string;
  term: string;
  /** Multi-token canonical term = strong hint (3); a single
   *  service-concept token = weak hint (2). Identity/generic
   *  single tokens (hotel, dental, salon, kitchen, lets as a
   *  verb, membership, classes, highlights) never hint alone:
   *  the common guardrail lexicon already weights the real
   *  identity nouns, and a generic word must stay residual. */
  score: number;
}
const GENERIC_SINGLE_HINT_TOKENS = new Set([
  "lets", "membership", "classes", "highlights",
]);
let hintTermCache: Array<{
  sector: string; cluster: string; conceptId: string;
  term: string; score: number; tokens: string[];
}> | undefined;
function hintTerms() {
  hintTermCache ??= Object.values(TERMINOLOGY_PACKS)
    .flatMap((pack) => [
      ...pack.concepts.flatMap((concept) => concept.terms
        .filter((term) => !isGenericPlaceholderTerm(term))
        .map((term) => ({ pack, concept, term, cluster: concept.cluster }))),
      ...pack.identityTerms.map((identity) => ({
        pack,
        concept: undefined as TerminologyConcept | undefined,
        term: identity.term,
        cluster: identity.cluster ?? "",
      })),
    ].flatMap(({ pack, concept, term, cluster }) => {
      const tokens = termTokens(term);
      const score = tokens.length >= 2 ? 3
        : concept?.service
          && !GENERIC_SINGLE_HINT_TOKENS.has(tokens[0] ?? "")
          ? 2 : 0;
      return score ? [{
        sector: pack.sector,
        cluster: cluster ?? concept?.cluster ?? "",
        conceptId: concept?.id ?? "identity",
        term, score, tokens,
      }] : [];
    }));
  return hintTermCache;
}
/* Hint candidate index: first-token exact/prefix buckets, so
   a hint check touches only terms whose first token can align
   with a text token (exact, glued value token starting with
   the term token, or split value covering a glued term
   token) instead of scanning every pack term per call.
   Lookup prefixes start at 1 (fix-loop14 Slice A): a glued
   value token covering a short first term token ("inroom
   dining" = "in-room dining", "alacarte" = "a la carte")
   must find its candidate — prefix-from-3 never looked up
   the "in"/"a" bucket, so inroom dining hinted restaurants
   on bare "dining" instead of hotels. Same fix in the
   canonical-phrase, straight-path and resolver cover
   indexes. */
let hintIndexCache: Map<string, ReturnType<typeof hintTerms>> | undefined;
function hintCandidatesFor(tokens: string[]) {
  if (!hintIndexCache) {
    hintIndexCache = new Map();
    for (const candidate of hintTerms()) {
      const first = candidate.tokens[0]!;
      const keys = new Set([first]);
      for (let n = 3; n < first.length; n += 1)
        keys.add(first.slice(0, n));
      for (const key of keys) {
        const bucket = hintIndexCache.get(key) ?? [];
        bucket.push(candidate);
        hintIndexCache.set(key, bucket);
      }
    }
  }
  const found = new Set<ReturnType<typeof hintTerms>[number]>();
  for (const token of tokens) {
    for (const candidate of hintIndexCache.get(token) ?? [])
      found.add(candidate);
    for (let n = 1; n < token.length; n += 1)
      for (const candidate of hintIndexCache.get(token.slice(0, n)) ?? [])
        if (token.startsWith(candidate.tokens[0]!))
          found.add(candidate);
  }
  return [...found];
}
/* Hotel-context dining (fix-loop17 Slice A, structural):
   a meal token (dining/meals/breakfast/dinner/lunch/
   brunch/supper/eat) governed by an accommodation noun
   (suite/room) through only balcony/terrace/comfort/
   privacy/private/view/function intervening tokens — in
   ANY order ("suite balcony dining", "dining on your
   suite balcony", "dining in the comfort/privacy of your
   suite", "private dining in your room", "terrace dining
   in your suite") — or by "your balcony/terrace", is a
   hotel guest service, never restaurant dining. Hotel
   context takes precedence over the bare dining/private-
   dining/terrace-dining hospitality subphrases inside
   it. Standalone dining/private dining/terrace dining/
   balcony dining with no suite/room/your-balcony context
   stays restaurants, and an explicit restaurant/café
   identity noun in the phrase keeps restaurants unless a
   hotel noun is also present.
   OLD PATH DISABLED: contiguous pack phrases only
   ("suite dining", "dining in your suite"), so balcony/
   comfort/privacy intervening forms hinted restaurants
   on bare "dining" and private/terrace-dining subphrases
   stayed hospitality-specific (QA bb66961 Slice A suite
   dining hotels 4/10). */
const HOTEL_MEAL_TOKENS = new Set([
  "dining", "meal", "meals", "breakfast", "dinner",
  "lunch", "brunch", "supper", "eat", "eating", "food",
  "chef",
]);
/* Suite-dining inversion (fix-loop19 Slice A, structural):
   a meal token governed by an accommodation noun
   (suite/room) within the clause window in ANY order and
   through ANY intervening wording — stillness/calm/shade/
   pergola/conservatory ambience, sent-up/taken/ordered/
   available/enjoyed participles, private-chef — is a
   hotel guest service, never restaurant dining. The
   intervening-token allowlist is inverted: meal +
   suite/room co-occurrence governs, so fresh ambience or
   serving paraphrases cannot leak to hospitality.
   Exceptions stay restaurants: the venue compound
   "dining room" / "private dining room" (room directly
   after dining, no possessive), standalone terrace/
   balcony/garden/poolside/rooftop/courtyard dining, and
   an explicit restaurant/café identity noun with no
   hotel noun. "Your" + accommodation space (balcony/
   terrace/veranda/lounge/patio/deck/garden/courtyard/
   pool/pergola/conservatory, optional private/own/
   secluded) also governs: lunch by your private pool,
   dining in your private garden.
   OLD PATH DISABLED: meal + suite/room only through a
   closed intervening-token set, so stillness/calm/sent-
   up/enjoyed/taken/ordered/pergola/shade forms hinted
   restaurants or generic and room-service/private-chef
   forms stayed hospitality-specific. */
const HOTEL_SPACE_TOKENS = new Set([
  "balcony", "terrace", "veranda", "lounge", "patio",
  "deck", "garden", "courtyard", "pool", "pergola",
  "conservatory",
]);
export interface HotelDiningSpan {
  mealAt: number; start: number; end: number;
}
export function hotelContextDiningSpans(
  tokens: string[],
): HotelDiningSpan[] {
  const folded = tokens.map((token) =>
    singularizeTermToken(token));
  const restaurantIdentity = folded.some((token) =>
    ["restaurant", "cafe", "bistro", "trattoria",
      "pizzeria", "eatery"].includes(token));
  const hotelIdentity = folded.some((token) =>
    ["hotel", "resort"].includes(token));
  if (restaurantIdentity && !hotelIdentity) return [];
  const spans: HotelDiningSpan[] = [];
  folded.forEach((token, mealAt) => {
    if (!HOTEL_MEAL_TOKENS.has(token)) return;
    // Chef alone is a restaurant identity; only a
    // suite/room-governed chef is in-suite dining.
    let best: HotelDiningSpan | undefined;
    folded.forEach((other, at) => {
      if (at === mealAt || Math.abs(at - mealAt) > 8) return;
      let end = -1;
      // Hotel/resort identity governs the meal too
      // (fix-loop20 Slice A): hotel dining, dining at
      // the hotel, resort dining, dining for hotel
      // guests are hotel guest services, never
      // standalone restaurant dining.
      if (other === "hotel" || other === "resort") end = at;
      else if (other === "suite") end = at;
      else if (other === "room") {
        // Venue compound "dining room" (also private
        // dining room) is restaurant space, not in-room
        // dining — unless possessive/hotel context rides
        // beside it ("dining room in your suite" is
        // governed by suite anyway).
        if (folded[at - 1] === "dining"
          && folded[at - 2] !== "your"
          && folded[at - 2] !== "in") return;
        end = at;
      } else if (other === "your") {
        if (HOTEL_SPACE_TOKENS.has(folded[at + 1] ?? ""))
          end = at + 1;
        else if (["private", "own", "secluded"]
          .includes(folded[at + 1] ?? "")
          && HOTEL_SPACE_TOKENS.has(folded[at + 2] ?? ""))
          end = at + 2;
      }
      if (end < 0) return;
      if (HOTEL_SPACE_TOKENS.has(folded[end + 1] ?? ""))
        end += 1;
      const span = {
        mealAt,
        start: Math.min(mealAt, at),
        end: Math.max(mealAt, end),
      };
      if (!best || span.end - span.start
        < best.end - best.start) best = span;
    });
    if (best) spans.push(best);
  });
  return spans;
}
export function hotelContextDiningMealIndexes(
  tokens: string[],
): number[] {
  return hotelContextDiningSpans(tokens).map((s) => s.mealAt);
}
export function isHotelContextDiningText(text = ""): boolean {
  return hotelContextDiningMealIndexes(termTokens(text)).length > 0;
}
/* Standalone dining context (fix-loop20 Slice A,
   structural): a meal governed by a standalone
   space (terrace/garden/balcony/rooftop/courtyard/
   veranda/lounge/patio/deck/pergola/conservatory/
   poolside/pool) or a restaurant identity noun
   (restaurant/cafe/bistro/trattoria/pizzeria/
   eatery), with NO suite/room/your-space/hotel
   governor, is restaurant dining in any word order
   — dining on the terrace, breakfast in the
   garden, cafe dining, dinner by the pool. The
   hotel-context span above takes precedence
   wherever it governs, so suite/hotel forms never
   leak here. OLD PATH DISABLED: contiguous pack
   phrases only ("terrace dining"), so dining on
   the terrace / in the garden / cafe dining
   hinted generic or hotels on the breakfast/pool
   subphrase (QA 76d812c standalone restaurants
   4/12, wrong-sector suite shapes). */
/* Waterfront/standalone space class (fix-loop21
   Slice A): beachfront/seafront/harbourfront/
   waterfront/bayfront/shorefront/lakefront/
   riverfront, beachside/seaside/lakeside/riverside,
   clifftop/hilltop and the beach itself governing a
   meal or a restaurant identity noun is standalone
   restaurant dining, never hotels on the breakfast/
   garden-terrace subphrase. A suite/room/hotel/
   resort governor (or your-space) still wins hotels
   above. OLD PATH DISABLED: terrace/garden/poolside
   spaces only, so beachfront dining specific-named
   nowhere and garden-terrace forms stayed
   hotels-specific (QA 61f4f08 Slice A). */
const STANDALONE_SPACE_TOKENS = new Set([
  ...HOTEL_SPACE_TOKENS, "poolside", "rooftop",
  "seafront", "harbour", "harbor", "street",
  "beachfront", "beach", "beachside", "seaside",
  "oceanside", "harbourfront", "harborfront",
  "waterfront", "bayfront", "shorefront",
  "lakefront", "riverfront", "lakeside", "riverside",
  "clifftop", "hilltop", "marina",
  /* Cliffside/promenade/alfresco/shoreline class
     (fix-loop22 Slice A): cliffside, promenade,
     alfresco (al fresco), shoreline and their
     systematic space neighbours governing a meal or
     restaurant identity noun are standalone
     restaurant dining, never hotels on the breakfast
     subphrase. OLD PATH DISABLED: beachfront/
     garden-terrace spaces only, so cliffside/
     promenade/alfresco/shoreline dining specific-
     named nowhere and alfresco/shoreline breakfast
     hinted hotels (QA 0835924 standalone 12/16). */
  "cliffside", "promenade", "alfresco", "fresco",
  "shoreline", "quayside", "dockside", "harbourside",
  "harborside", "bayside", "canalside", "cliff",
  "shore", "seashore", "coast", "coastal", "bay",
  "cove", "lagoon", "boardwalk", "esplanade",
  "piazza", "plaza", "square", "courtyard",
  "vineyard", "orchard", "olive", "grove",
  "woodland", "forest", "meadow", "field",
  "riverside", "streamside", "pondside",
  /* Mountainside/lighthouse/castle/barn/cellar/cave/
     island class (fix-loop23 Slice A): mountainside,
     hillside, lighthouse, castle, palace, barn,
     cellar, cave, island, farmhouse and sea/lake/
     river/star spaces governing a meal or restaurant
     identity noun are standalone restaurant dining
     ("dining by the sea", "dining under the stars",
     "dining in a cave"). A suite/room/hotel/resort
     governor still wins hotels above, so suite
     mountainside dining stays hotels. OLD PATH
     DISABLED: waterfront/terrace spaces only, so
     these dining forms specific-named nowhere. */
  "mountainside", "hillside", "lighthouse", "castle",
  "palace", "barn", "cellar", "cave", "island",
  "farmhouse", "mountain", "hill", "valley", "canyon",
  "waterfall", "sea", "lake", "river", "star",
  "windmill", "tower", "fortress", "manor", "chateau",
  "vineyard", "winery", "brewery", "distillery",
]);
export function standaloneDiningSpans(
  tokens: string[],
): HotelDiningSpan[] {
  if (hotelContextDiningSpans(tokens).length) return [];
  const folded = tokens.map((token) =>
    singularizeTermToken(token));
  // A hotel/suite/room governor beside a restaurant
  // identity noun is hotel context, never standalone
  // ("garden terrace suite restaurant"); the meal
  // forms are already governed above.
  if (folded.some((token) =>
    ["hotel", "resort", "suite"].includes(token)))
    return [];
  const spans: HotelDiningSpan[] = [];
  folded.forEach((token, mealAt) => {
    const identity = ["restaurant", "cafe", "bistro",
      "trattoria", "pizzeria", "eatery"].includes(token);
    if ((!HOTEL_MEAL_TOKENS.has(token) || token === "chef")
      && !identity)
      return;
    let best: HotelDiningSpan | undefined;
    folded.forEach((other, at) => {
      if (at === mealAt || Math.abs(at - mealAt) > 6) return;
      // "your terrace" is hotel context (handled
      // above); a bare space/venue noun governs here.
      // A restaurant identity noun is governed only by
      // a standalone space ("garden terrace
      // restaurant", "beachfront cafe"), never by
      // another identity noun.
      if (identity
        ? !STANDALONE_SPACE_TOKENS.has(other)
        : !STANDALONE_SPACE_TOKENS.has(other)
          && !["restaurant", "cafe", "bistro",
            "trattoria", "pizzeria", "eatery"].includes(other))
        return;
      if (folded[at - 1] === "your") return;
      let start = Math.min(mealAt, at);
      let end = Math.max(mealAt, at);
      // Contiguous space chain covers whole ("garden
      // terrace dining", "beachfront terrace
      // breakfast"), so no space token is left as
      // residue or a hotels subphrase outside the span.
      while (start > 0
        && STANDALONE_SPACE_TOKENS.has(folded[start - 1]!))
        start -= 1;
      while (end + 1 < folded.length
        && STANDALONE_SPACE_TOKENS.has(folded[end + 1]!))
        end += 1;
      const span = { mealAt, start, end };
      if (!best || span.end - span.start
        < best.end - best.start) best = span;
    });
    if (best) spans.push(best);
  });
  return spans;
}
export function isStandaloneDiningText(text = ""): boolean {
  return standaloneDiningSpans(termTokens(text)).length > 0;
}
/* Clinical screening (fix-loop17 Slice A, structural):
   screening governed by a clinical object class in any
   order (allergy/asthma/thyroid/diabetes/… screening,
   screening for food allergies / thyroid problems /
   hormone imbalance) hints clinics. Security/bot/visitor
   screening has no clinical object and never hints.
   Pack terms carry the named forms; this class rule
   covers fresh clinical objects beside them. */
/* Clinical object class (fix-loop18 Slice A): condition/
   organ/nutrient/infection/mental-health/sense objects
   governing screening in any order — coeliac, sleep
   apnoea, vitamin D/B12, iron/ferritin, liver/skin,
   eyesight/retinal, pollen/hay fever, prostate and
   their systematic neighbours. Security/bot/visitor/
   identity screening has no clinical object and stays
   a wall; generic fitness/body/wellness screening is
   deliberately not clinical. OLD PATH DISABLED: short
   object list, so coeliac/apnoea/vitamin-D/iron/
   eyesight/pollen screening botCheck-residualed with
   no pack load (QA 5a107cc screening 4/16). */
const CLINICAL_SCREENING_OBJECTS = new Set([
  "allergy", "asthma", "thyroid", "diabete",
  "cholesterol", "cancer", "health", "medical", "hearing",
  "vision", "eye", "hypertension", "prostate", "cervical",
  "breast", "bowel", "sti", "std", "hiv", "covid", "pcr",
  "antigen", "sport", "fertility", "hormone", "anaemia",
  "anemia", "vitamin", "lung", "heart", "cardiac",
  "kidney", "liver", "bone", "osteoporosis", "glaucoma",
  "skin", "mole", "blood", "pressure",
  "coeliac", "celiac", "gluten", "lactose", "sleep",
  "apnoea", "apnea", "snoring", "iron", "ferritin",
  "b12", "folate", "magnesium", "zinc", "calcium",
  "potassium", "sodium", "selenium", "copper",
  "phosphate", "electrolyte", "mineral", "nutrient",
  "eyesight", "visual", "retinal", "retina", "diabetic",
  "cataract", "macular", "keratoconus", "pollen",
  "hayfever", "dust", "mite", "dander", "mould", "mold",
  "testicular", "ovarian", "endometrial", "hpv",
  "hepatitis", "tuberculosis", "tb", "syphilis",
  "chlamydia", "gonorrhoea", "gonorrhea", "herpe",
  "mrsa", "sepsis", "infection", "viral", "bacterial",
  "parasite", "dementia", "cognitive", "memory",
  "depression", "anxiety", "mental", "adhd", "autism",
  "developmental", "tinnitus", "balance", "vertigo",
  "foot", "wound", "ulcer", "vein", "varicose",
  "circulation", "artery", "arterial", "aneurysm",
  "aorta", "aortic", "carotid", "stroke",
  "cardiovascular", "coronary", "ecg", "lipid",
  "triglyceride", "ldl", "hdl",
  "glucose", "insulin", "prediabete", "hba1c",
  "cortisol", "testosterone", "oestrogen", "estrogen",
  "progesterone", "menopause", "andropause", "sperm",
  "semen", "pregnancy", "antenatal", "prenatal",
  "newborn", "neonatal", "genetic", "hereditary",
  "carrier", "brca", "melanoma", "lesion", "wart",
  "verruca", "fungal", "nail", "scalp", "dental",
  "gum", "periodontal", "oral", "mouth", "bite",
  "jaw", "tmj", "posture", "spine", "spinal", "joint",
  "arthritis", "gout", "autoimmune", "inflammation",
  "inflammatory", "renal", "bladder", "urinary",
  "incontinence", "pelvic", "fibroid", "endometriosis",
  "pco", "polycystic", "gallstone", "gallbladder",
  "pancrea", "pancreatic", "stomach", "gastric",
  "oesophageal", "esophageal", "colorectal", "colon",
  "rectal", "haemorrhoid", "hemorrhoid", "parathyroid",
  "adrenal", "pituitary", "endocrine", "metabolic",
  "obesity", "bmi", "nutrition", "dietary",
  "intolerance", "sensitivity", "sibo", "gut",
  "microbiome", "digestive", "fatty", "fibrosis",
  "cirrhosis", "respiratory", "copd", "emphysema",
  "bronchitis", "pneumonia", "flu", "influenza", "rsv",
  "strep", "throat", "nasal", "sinus", "ear", "nose",
  "eczema", "psoriasis", "dermatitis", "acne", "rosacea",
  "pigmentation", "muscle", "tendon", "ligament",
  "cartilage", "meniscus", "acl", "shoulder", "knee",
  "hip", "ankle", "wrist", "elbow", "heel", "plantar",
  "achille", "sciatica", "nerve", "neuropathy",
  "neurological", "brain", "cerebral", "epilepsy",
  "seizure", "migraine", "headache", "pain", "chronic",
  "fatigue", "stress", "burnout", "urine", "stool",
  "saliva", "breath", "laboratory", "clinical",
]);
const CLINICAL_SCREENING_BETWEEN = new Set([
  "for", "of", "and", "food", "seasonal", "function",
  "problem", "disorder", "condition", "disease", "loss",
  "deficiency", "imbalance", "test", "d", "type", "1",
  "2", "reserve", "risk", "early", "detection", "dry",
  "hay", "fever", "full", "body", "whole", "total",
  // Severity/level modifiers (fix-loop20 Slice A):
  // screening for high cholesterol / elevated blood
  // pressure / low iron is the same clinical class.
  "high", "low", "elevated", "raised", "severe",
  "mild", "acute", "advanced", "abnormal", "irregular",
  // Patient-object between tokens (fix-loop21 Slice
  // A): "clinic screens patients for diabetes" — the
  // screened people sit between the verb and the
  // clinical object.
  "patient", "people", "adult", "child", "children",
  "women", "men", "woman", "man", "resident",
  "local", "visitor", "client", "customer",
]);
/** Token indexes of the governed clinical-screening span
 *  (screening + clinical objects/between tokens within
 *  the window), for resolver clause cover. */
export function clinicalScreeningSpanIndexes(
  tokens: string[],
): number[] {
  const folded = tokens.map((token) =>
    singularizeTermToken(token));
  const span = new Set<number>();
  folded.forEach((token, at) => {
    // Clinical assessment/testing/checks class (loop19 A):
    // same governed-object grammar as screening —
    // concussion/balance/dementia assessment, glaucoma
    // testing, prostate checks load clinics; security/
    // claims/accuracy checks have no clinical object.
    // Verb forms (fix-loop21 Slice A): screen/screens/
    // screened governing a clinical object is the same
    // declarative service clause as screening for it —
    // "Our clinic screens patients for diabetes" is
    // never a bot wall. Security/bot screening has no
    // clinical object and stays a wall.
    if (!["screening", "screen", "screened",
      "assessment", "testing", "check"]
      .includes(token)) return;
    const governed = folded.some((other, otherAt) => {
      if (!CLINICAL_SCREENING_OBJECTS.has(other)
        || Math.abs(otherAt - at) > 4) return false;
      return folded.slice(Math.min(at, otherAt) + 1,
        Math.max(at, otherAt))
        .every((t) => CLINICAL_SCREENING_BETWEEN.has(t)
          || CLINICAL_SCREENING_OBJECTS.has(t));
    });
    if (!governed) return;
    span.add(at);
    folded.forEach((other, otherAt) => {
      if (Math.abs(otherAt - at) <= 4
        && (CLINICAL_SCREENING_OBJECTS.has(other)
          || CLINICAL_SCREENING_BETWEEN.has(other)))
        span.add(otherAt);
    });
  });
  return [...span].sort((a, b) => a - b);
}
export function isClinicalScreeningTokens(
  tokens: string[],
): boolean {
  return clinicalScreeningSpanIndexes(tokens).length > 0;
}
export function isClinicalScreeningText(text = ""): boolean {
  return isClinicalScreeningTokens(termTokens(text));
}

/* Governed bare garage (loop18 integration residual):
   bare garage/garages is a real-estate service term
   (restored to the apartments-sale concept; the loop18
   Slice A pack rewrite dropped it, so hint/pack/concepts
   residualed while qualified forms still hinted). A
   garage governed by a parking/vehicle/trade context is
   an amenity or an auto business, never real-estate
   evidence: "parking garage" (hotel/clinic/café amenity,
   like bare "parking" residual), "car/auto/MOT garage",
   "garage parking/repairs/door", "garage for guests".
   A transaction or measure tail re-governs it as a
   listing ("parking garage for sale", "car garage to
   let", "garage 30 sqm"), and other occurrences in the
   text still count. Hint + canonical-occurrence layers
   (straight-path filters the same class): an explicit
   real-estate sector still matches the concept, and a
   hotel identity/parking phrase still loads hotels. */
/* Vehicle-governed garage (fix-loop19 Slice A): bike/
   scooter/motorbike/bicycle/moped/van/caravan/boat/
   quad/ebike governing garage — before it, after
   "garage for …", or "garage storage for …" — is a
   vehicle amenity/trade context, never a real-estate
   listing. Transaction/measure tails still re-govern
   ("bike garage for sale", "garage for bikes to let"
   is checked by the transaction tail on the garage
   occurrence itself where present). */
const GARAGE_VEHICLE_TOKENS = new Set([
  "car", "auto", "motor", "vehicle", "vehicles",
  "motorcycle", "motorcycles", "bike", "bikes",
  "bicycle", "bicycles", "scooter", "scooters",
  "motorbike", "motorbikes", "moped", "mopeds",
  "van", "vans", "caravan", "caravans", "boat",
  "boats", "quad", "ebike", "ebikes", "cycle",
  "cycles", "truck", "trucks", "trailer", "trailers",
  // Vehicle/watercraft class neighbours (fix-loop20
  // Slice A): jet ski, lorry, tractor and the wider
  // vehicle class governing garage are amenity/trade
  // context, never a real-estate listing.
  "jet", "jetski", "jetskis", "ski", "skis",
  "lorry", "lorries", "tractor", "tractors",
  "campervan", "campervans", "motorhome",
  "motorhomes", "forklift", "forklifts", "digger",
  "diggers", "excavator", "excavators", "crane",
  "cranes", "bus", "buses", "coach", "coaches",
  "minibus", "minibuses", "pickup", "pickups",
  "suv", "suvs", "hatchback", "hatchbacks",
  "convertible", "convertibles", "limousine",
  "ambulance", "bulldozer", "bulldozers", "loader",
  "loaders", "harvester", "harvesters", "quadbike",
  "quadbikes", "atv", "snowmobile", "yacht",
  "yachts", "speedboat", "speedboats", "dinghy",
  "canoe", "canoes", "kayak", "kayaks", "scooter",
]);
const GARAGE_GOVERNING_BEFORE = new Set([
  "parking", ...GARAGE_VEHICLE_TOKENS,
  "mot", "tyre", "tire", "repair",
  "repairs", "mechanic", "mechanics",
]);
const GARAGE_GOVERNING_AFTER = new Set([
  "parking", "repair", "repairs", "door", "doors",
  "mechanic", "mechanics", "hire", "rental", "rentals",
]);
export function isGovernedGarage(
  tokens: string[], start: number, end: number,
): boolean {
  const after = tokens[end] ?? "";
  const after2 = tokens[end + 1] ?? "";
  const transaction = (after === "for"
      && ["sale", "rent", "lease"].includes(after2))
    || (after === "to"
      && ["let", "buy", "lease"].includes(after2))
    || ["sqm", "sq", "square"].includes(after)
    || (/^\d+$/.test(after)
      && ["sqm", "sq", "square", "bed", "bedroom", "bath"]
        .includes(after2));
  if (transaction) return false;
  // "garage for bikes for sale / to let": transaction
  // tail after the vehicle purpose re-governs as listing.
  if (after === "for" && GARAGE_VEHICLE_TOKENS.has(after2)
    && ((tokens[end + 2] === "for"
      && ["sale", "rent", "lease"].includes(tokens[end + 3] ?? ""))
      || (tokens[end + 2] === "to"
        && ["let", "buy", "lease"].includes(tokens[end + 3] ?? ""))))
    return false;
  if (GARAGE_GOVERNING_BEFORE.has(tokens[start - 1] ?? ""))
    return true;
  if (GARAGE_GOVERNING_AFTER.has(after)) return true;
  if (after === "storage"
    && (tokens[end + 1] === "for"
      ? GARAGE_VEHICLE_TOKENS.has(tokens[end + 2] ?? "")
      : GARAGE_VEHICLE_TOKENS.has(after2))) return true;
  return after === "for"
    && (["guests", "guest", "customers", "customer",
      "visitors", "visitor"].includes(after2)
      || GARAGE_VEHICLE_TOKENS.has(after2));
}


/* Pet-governed service (fix-loop19 Slice A): a pet noun
   (dog/cat/pet/animal/puppy/kitten) governing a demo
   service noun (grooming/spa/salon/hotel/boarding/
   walking/sitting/training/daycare) is a non-demo pet
   business — unknown residual, never salons/hotels.
   Pet-friendly modifiers stay demo ("dog friendly
   hotel/dining"), and human services beside it
   (hair styling, rooms and suites) still count: only
   the pet-governed occurrence is suppressed. */
/* Species class (fix-loop21 Slice A): small-mammal/
   bird/reptile/farm species governing a clinic/
   dental/surgery/hospital head — rabbit/hamster/
   guinea pig/parrot/ferret/reptile clinic — is the
   same non-demo animal-health business as vet/dog
   clinic, unknown/generic, never clinics. Species-
   friendly human clinics ("rabbit-friendly dental
   clinic") stay clinics: only the governed
   occurrence is suppressed. OLD PATH DISABLED:
   dog/cat/pet/animal governors only, so species
   clinics loaded clinics 2/12 (QA 61f4f08 Slice A). */
const PET_TOKENS = new Set([
  "dog", "dogs", "cat", "cats", "pet", "pets",
  "animal", "animals", "puppy", "puppies", "kitten",
  "kittens", "canine", "feline", "equine", "horse",
  "horses", "doggy",
  "rabbit", "rabbits", "bunny", "bunnies",
  "hamster", "hamsters", "guinea", "pig", "pigs",
  "parrot", "parrots", "ferret", "ferrets",
  "reptile", "reptiles", "snake", "snakes",
  "turtle", "turtles", "tortoise", "tortoises",
  "lizard", "lizards", "gecko", "geckos",
  "chameleon", "chameleons", "bird", "birds",
  "budgerigar", "budgerigars", "canary", "canaries",
  "cockatiel", "cockatiels", "mouse", "mice",
  /* Budgie species (fix-loop22 Slice A): budgie/
     budgies governing clinic/hospital/grooming is
     the same non-demo animal business as parrot/
     rabbit clinic — unknown/generic, never clinics/
     salons. OLD PATH DISABLED: budgerigar only, so
     budgie clinic/hospital loaded clinics and
     budgie grooming loaded salons (QA 0835924
     species 15/16). Neighbouring species alike. */
  "budgie", "budgies", "budgy", "lovebird",
  "lovebirds", "cockatoo", "cockatoos", "macaw",
  "macaws", "finch", "finches", "dove", "doves",
  "pigeon", "pigeons", "owl", "owls", "falcon",
  "falcons", "hawk", "hawks", "eagle", "eagles",
  "penguin", "penguins", "flamingo", "flamingos",
  "peacock", "peacocks", "swan", "swans", "turkey",
  "turkeys", "ostrich", "ostriches", "emu", "emus",
  "kangaroo", "kangaroos", "koala", "koalas",
  "monkey", "monkeys", "ape", "apes", "bear",
  "bears", "lion", "lions", "tiger", "tigers",
  "elephant", "elephants", "giraffe", "giraffes",
  "zebra", "zebras", "crocodile", "crocodiles",
  "alligator", "alligators", "frog", "frogs",
  "toad", "toads", "snail", "snails", "spider",
  "spiders", "scorpion", "scorpions", "bee", "bees",
  "wasp", "wasps", "butterfly", "butterflies",
  "moth", "moths", "beetle", "beetles", "worm",
  "worms", "axolotl", "axolotls",
  "rat", "rats", "gerbil", "gerbils",
  "chinchilla", "chinchillas", "hedgehog",
  "hedgehogs", "pony", "ponies", "goat", "goats",
  "sheep", "cow", "cows", "cattle", "chicken",
  "chickens", "hen", "hens", "duck", "ducks",
  "goose", "geese", "donkey", "donkeys", "alpaca",
  "alpacas", "llama", "llamas", "wildlife", "zoo",
  "exotic",
  /* All-species + vet governors (fix-loop24 Slice A):
     aquatic/reptile/small-mammal/farm neighbours and
     the vet/veterinary class govern a demo head the
     same way dog/cat do — fish/goldfish/koi/iguana/
     terrapin clinic, vet grooming, veterinary spa/
     hotel/boarding/daycare are the non-demo animal
     business, unknown/generic, never clinics/salons/
     hotels. Food/human heads are not demo heads, so
     fish restaurant, cat cafe, bird-watching tours
     and horse-riding tours stay demo. OLD PATH
     DISABLED: fish/koi/iguana/terrapin absent and
     vet/veterinary clinic-head only, so fish clinic
     loaded clinics, fish grooming salons, vet
     grooming salons and vet hotel hotels. */
  "fish", "fishes", "goldfish", "koi", "kois", "carp",
  "iguana", "iguanas", "terrapin", "terrapins",
  "python", "pythons", "boa", "boas", "dragon",
  "dragons", "degu", "degus", "skunk", "skunks",
  "raccoon", "raccoons", "otter", "otters", "mink",
  "weasel", "weasels", "badger", "badgers", "fox",
  "foxes", "wolf", "wolves", "deer", "mare", "mares",
  "stallion", "stallions", "foal", "foals", "colt",
  "filly", "mule", "mules", "camel", "camels",
  "lamb", "lambs", "calf", "calves", "piglet",
  "piglets", "chick", "chicks", "duckling",
  "ducklings", "seal", "seals", "dolphin", "dolphins",
  "whale", "whales", "shark", "sharks", "octopus",
  "crab", "crabs", "kitty", "kitties", "pup", "pups",
  "doggo", "moggy", "paw", "paws", "claw", "claws",
  "whisker", "whiskers", "furry",
  "vet", "vets", "veterinary", "veterinarian",
  "veterinarians",
  /* Species neighbours (loop25 A): non-food species
     governing a demo head / declarative object are
     the same animal business. Food species are
     deliberately absent — lobster/shrimp restaurant
     is legit dining, never ambiguous residual. */
  "angora", "merino", "vicuna", "guanaco", "bison",
  "buffalo", "yak", "yaks", "reindeer", "moose",
  "elk", "beaver", "beavers", "porcupine",
  "porcupines", "armadillo", "armadillos", "sloth",
  "sloths", "lemur", "lemurs", "gibbon", "gibbons",
  "orangutan", "orangutans", "gorilla", "gorillas",
  "chimpanzee", "chimpanzees", "hyena", "hyenas",
  "jackal", "jackals", "coyote", "coyotes", "lynx",
  "bobcat", "bobcats", "ocelot", "ocelots", "serval",
  "caracal", "meerkat", "meerkats", "mongoose",
  "civet", "quokka", "wombat", "wombats", "platypus",
  "echidna", "kiwi", "puffin", "puffins", "toucan",
  "toucans", "hornbill", "kookaburra", "newt",
  "newts", "salamander", "salamanders", "tarantula",
  "tarantulas", "mantis", "cricket", "crickets",
  "grasshopper", "grasshoppers", "ladybird",
  "dragonfly", "dragonflies", "firefly", "fireflies",
  "silkworm", "caterpillar", "caterpillars",
  "tadpole", "tadpoles", "betta", "guppy", "guppies",
  "angelfish", "clownfish", "seahorse", "seahorses",
  "jellyfish", "starfish", "urchin", "urchins",
  "anemone", "anemones", "squid", "cuttlefish",
  "nautilus", "alpaca", "sheep", "goat", "donkey",
  "stallion", "chinchilla",
  /* Breeds + species neighbours (loop26 A): a breed
     noun is a species term in any sector declarative
     — restaurant grooms poodles, boards spaniels,
     spa massages greyhounds, agency houses rescue
     greyhounds — exactly as dog/cat. Ambiguous human
     words (boxer, persian, maltese, afghan) are
     deliberately absent. */
  "poodle", "poodles", "spaniel", "spaniels",
  "greyhound", "greyhounds", "labrador", "labradors",
  "retriever", "retrievers", "terrier", "terriers",
  "bulldog", "bulldogs", "beagle", "beagles",
  "dachshund", "dachshunds", "corgi", "corgis",
  "husky", "huskies", "malamute", "malamutes",
  "collie", "collies", "rottweiler", "rottweilers",
  "doberman", "dobermans", "chihuahua", "chihuahuas",
  "pomeranian", "pomeranians", "pug", "pugs",
  "whippet", "whippets", "lurcher", "lurchers",
  "saluki", "borzoi", "setter", "setters", "pointer",
  "pointers", "dalmatian", "dalmatians", "schnauzer",
  "schnauzers", "bichon", "havanese", "maltipoo",
  "cockapoo", "labradoodle", "cavapoo", "bengal",
  "siamese", "sphynx", "ragdoll", "abyssinian",
  "burmese", "shorthair", "rex", "capybara",
  "capybaras", "pangolin", "aardvark", "anteater",
  "tarsier", "marmoset", "tamarin", "capuchin",
  "baboon", "mandrill", "siamang", "bonobo", "dingo",
  "cheetah", "leopard", "jaguar", "panther", "puma",
  "cougar", "hippo", "hippopotamus", "rhino",
  "rhinoceros", "mammoth", "caribou", "stag", "fawn",
  "boar", "warthog", "tapir", "okapi", "genet",
  "fossa", "kinkajou", "coati", "opossum", "possum",
  "wolverine", "marten", "sable", "stoat", "shrew",
  "mole", "vole", "lemming", "pika", "marmot",
  "groundhog", "chipmunk", "squirrel", "dormouse",
  "salmon", "trout", "tuna", "cod", "haddock",
  "herring", "sardine", "anchovy", "mackerel",
  "marlin", "swordfish", "snapper", "grouper",
  "hake", "whiting", "pollack", "conger", "moray",
  "wrasse", "parrotfish", "damselfish", "anthias",
  "pheasant", "partridge", "quail", "grouse",
  "ptarmigan", "capercaillie", "rhea", "cassowary",
  "pelican", "stork", "crane", "heron", "egret",
  "ibis", "spoonbill", "avocet", "curlew", "lapwing",
  "plover", "sandpiper", "tern", "gull", "albatross",
  "petrel", "cormorant", "gannet", "osprey", "harrier",
  "buzzard", "kestrel", "peregrine", "vulture",
  "condor",
]);
/* Demo heads a species/vet governor can govern
   (fix-loop24 Slice A): every clinics/salons/hotels
   identity or service head — clinic/hospital/dental/
   surgery, grooming/salon/spa/massage/fitness/gym,
   hotel/resort/lodge/hostel/guesthouse/accommodation,
   boarding/daycare/creche/nursery/kennel/cattery and
   the centre/practice/wellness/health/medical forms —
   species-governed is unknown/generic, never that
   pack. OLD PATH DISABLED: grooming/spa/salon/hotel/
   boarding/daycare/care only, so dog lodge/hostel/
   accommodation loaded hotels, dog health/medical
   centre clinics, dog wellness centre hotels and
   dog massage/fitness/gym salons for every species. */
const PET_SERVICE_TOKENS = new Set([
  "grooming", "spa", "salon", "salons", "hotel",
  "hotels", "boarding", "walking", "sitting",
  "training", "daycare", "care", "services",
  "service", "stays", "stay", "resort", "club",
  "clinic", "hospital", "dental", "dentist",
  "dentistry", "surgery", "centre", "center",
  "practice", "lodge", "hostel", "guesthouse",
  "accommodation", "massage", "fitness", "gym",
  "creche", "nursery", "kennel", "cattery", "stable",
  "wellness", "health", "medical", "therapy",
  "treatment", "bath", "bathing", "haircut",
  "facial", "manicure", "pedicure", "yoga", "pilates",
  "room", "rooms", "suite", "suites", "breakfast",
  "guest", "house",
  /* Realistic animal-service heads (loop28 A):
     dental cleaning / teeth whitening / dental
     check-ups for dogs, kitten vaccinations,
     vaccinations for puppies, haircuts for dogs,
     fish tank maintenance are the same animal
     business as dog grooming — the service head
     class is every demo service noun a species can
     govern or a for-species tail can close, not
     grooming/boarding only. Human tails (dental
     cleaning for children, vaccinations for
     patients) carry no species and never govern.
     OLD PATH DISABLED: grooming/spa/hotel/clinic
     heads only, so teeth cleaning for dogs hinted
     human clinics and kitten vaccinations residualed
     unknown instead of animal Suggested
     (QA 9eebc38 Slice A animal). */
  "cleaning", "whitening", "checkup", "check", "cut",
  "vaccination", "vaccinations", "examination",
  "consultation", "appointment", "lesson", "class",
  "course", "maintenance", "styling", "trimming",
  "clipping", "shearing", "neutering", "spaying",
  "microchipping", "deworming", "nutrition",
  "rehabilitation", "hydrotherapy", "physiotherapy",
  "behaviour", "behavior", "enrichment", "playgroup",
  "stabling", "livery", "farrier", "tank", "teeth",
  "tooth", "gum", "nail", "pawdicure", "deshedding",
  "dematting", "hydrobath", "ultrasound", "xray",
  "radiography", "anaesthesia", "anesthesia",
  "orthopaedic", "orthopedic", "cardiology",
  "dermatology", "ophthalmology", "oncology",
  /* Animal-food venue heads (loop34 A): a species-
     governed bakery/patisserie (dog bakery, canine
     bakery, bakery for puppies) bakes for animals,
     unlike established dog/cat cafe human venues.
     Unknown-governed bakery is likewise default-
     deny animal/residual, never restaurants. */
  "bakery", "patisserie", "boulangerie",
  /* Animal-service agent/visit heads (loop38 A):
     dog walker, pet/cat sitter, pet transport/taxi,
     pet minding, pet visits and dog exercise are
     the same animal business as dog walking/pet
     sitting — animal Suggested + sector residual,
     never a human demo pack. Human heads keep
     their flow: walking tours, baby/child sitting/
     minding, airport transport, home visits and
     exercise classes carry no pet governor.
     OLD PATH DISABLED: gerund heads only, so dog
     walker / pet sitter / pet transport residualed
     unknown with no animal Suggested sector. */
  "walker", "sitter", "transport", "taxi",
  "minding", "visit", "exercise",
]);
export function isPetServiceHead(token: string): boolean {
  return PET_SERVICE_TOKENS.has(singularizeTermToken(token));
}
/** Known species token (loop29 A): clause-level
 *  animal governance requires a species/vet token in
 *  the clause — a human declarative whose unknown-
 *  object shape alone clusters animal (suites sleep
 *  six guests) is never an animal clause. */
export function isPetToken(token: string): boolean {
  return PET_TOKENS.has(token.toLowerCase())
    || PET_TOKENS.has(singularizeTermToken(token));
}
/* Welcome-pet class (loop27 A): only dog/cat/pet
   welcome copy is pet-friendly human demo ("hotel
   welcomes dogs", "dogs welcome"). Welcoming any
   other species ("hotel suites welcome ferrets",
   "ferrets welcome in suites") or an unknown species
   is animal context, never canonical human suites —
   the welcome verb exempts the governed occurrence
   only for this class. OLD PATH DISABLED: any
   species under a welcome verb exempted, so ferrets
   suites canonical-leaked hotels (QA a7d4c23). */
const WELCOME_PET_TOKENS = new Set([
  "dog", "cat", "pet", "puppy", "kitten", "canine",
  "feline", "doggy", "kitty", "pup",
]);
export function isPetGovernedOccurrence(
  tokens: string[], start: number, end: number,
): boolean {
  const folded = tokens.map((t) => singularizeTermToken(t));
  const before = folded[start - 1] ?? "";
  const before2 = folded[start - 2] ?? "";
  if (before === "friendly") return false;
  if (PET_TOKENS.has(before)) return true;
  // Species housed in the demo head (loop27 A):
  // "ferrets in suites", "axolotls in our clinic"
  // governs the head exactly as "ferret suites".
  // Welcome-pet location copy ("dogs in our garden"
  // amenity) carries no demo head and never reaches
  // here; a welcome tail after the head exempts
  // below only for the welcome-pet class.
  if (["in", "at", "into", "inside"].includes(before)
    && PET_TOKENS.has(before2)
    && !WELCOME_PET_TOKENS.has(before2)) return true;
  // Species welcome in the demo head (loop27 A):
  // "ferrets welcome in suites" governs suites;
  // dogs welcome in suites stays pet-friendly demo.
  if (["in", "at", "into", "inside"].includes(before)
    && ["welcome", "allowed", "permitted"].includes(before2)
    && PET_TOKENS.has(folded[start - 3] ?? "")
    && !WELCOME_PET_TOKENS.has(folded[start - 3] ?? ""))
    return true;
  // The in-suite term occurrence itself starts at
  // the preposition (loop27 A).
  if (["in", "at"].includes(folded[start] ?? "")
    && ["welcome", "allowed", "permitted"].includes(before)
    && PET_TOKENS.has(before2)
    && !WELCOME_PET_TOKENS.has(before2)) return true;
  // "dog grooming salon" / "dog day care" / "dog
  // health centre": head governed through the pet
  // service/modifier noun before it (loop24 A).
  if ((PET_SERVICE_TOKENS.has(before)
      || ["day", "health", "medical", "wellness",
        "dental"].includes(before))
    && PET_TOKENS.has(before2)) return true;
  /* Species through a compound modifier (loop30 A):
     normalisation splits "physiotherapy" to
     "physio therapy", so "equine physiotherapy"
     governed neither token — physio is no service
     head and therapy's governor was two tokens
     back — and loaded human clinics. A species
     governing a modifier + service head ("equine
     physio therapy", "rabbit sports therapy",
     "equine hydro therapy") governs the head
     exactly as "equine therapy". Species-owner /
     friendly / welcome / amenity modifiers stay
     human ("rabbit owners therapy" is care for
     owners). OLD PATH DISABLED: immediate governor
     or known service modifier only. */
  if (PET_TOKENS.has(before2)
    && before
    && !["owner", "parent", "friendly", "welcome",
      "allowed", "permitted", "park", "beach", "area",
      "show", "shows", "event", "events", "the", "a",
      "an", "our", "your", "in", "at", "for", "and",
      "with", "to", "of"].includes(before)) return true;
  // "grooming for dogs" / "spa for your pets" /
  // "clinic for small dogs" / "hotel for exotic
  // pets"; species-owner human service ("clinic for
  // dog owners") is not governed (loop24 A).
  const forPet = (at: number) => {
    if (folded[at] !== "for") return false;
    let i = at + 1;
    if (["your", "the", "a", "an", "small", "large",
      "young", "senior", "exotic", "all"].includes(
      folded[i] ?? "")) i += 1;
    return PET_TOKENS.has(folded[i] ?? "")
      && !["owner", "parent"].includes(folded[i + 1] ?? "");
  };
  if (forPet(end)) return true;
  /* Coordinated service list + for-species tail
     (loop28 A): "dental cleaning and teeth
     whitening for dogs", "dental check-ups for
     cats", "boarding suites for dogs" — the
     for-species tail closes the whole coordinated
     service phrase, so every conjunct occurrence
     is governed, not only the last head. Only
     service-head/and tokens may intervene; a human
     object or verb breaks the chain (dental
     cleaning for children, clinic offers dental
     cleaning beside a dog park never match). */
  for (let j = end; j < Math.min(folded.length, end + 7);
    j += 1) {
    if (forPet(j)) return true;
    const between = folded[j]!;
    if (between !== "and"
      && !PET_SERVICE_TOKENS.has(between)
      && !["dental", "teeth", "tooth", "ups", "up",
        "health", "medical", "wellness", "luxury",
        "premium", "gentle", "full", "complete"]
        .includes(between)) break;
  }
  // Gerund + species object (grooming dogs, boarding
  // cats, walking dogs): governed like grooming for
  // dogs; venue + species (hotel dogs welcome) is
  // friendly human copy and stays demo.
  if (["grooming", "boarding", "walking", "sitting",
      "training", "bathing"].includes(folded[start] ?? "")
    && PET_TOKENS.has(folded[end] ?? "")
    && !["owner", "parent"].includes(folded[end + 1] ?? ""))
    return true;
  // "grooming salon for rabbits": first head governed
  // through the second head + for-pet tail.
  if (PET_SERVICE_TOKENS.has(folded[end] ?? "")
    && forPet(end + 1)) return true;
  /* Declarative species object after the occurrence
     (loop26 A): spa massages greyhounds, restaurant
     grooms poodles, agency houses rescue greyhounds
     — the canonical term inside the animal clause is
     never human canonical/specific, in any pack.
     Welcome/host verbs, owner/friendly/amenity tails
     and a food verb governing a food species
     (restaurant serves fish) stay human demo. */
  for (let fwd = end; fwd <= end + 2
    && fwd < folded.length; fwd += 1) {
    if (!PET_TOKENS.has(folded[fwd]!)) continue;
    if (["owner", "parent", "friendly", "park",
      "beach", "area", "show", "shows", "event",
      "events"].includes(folded[fwd + 1] ?? ""))
      continue;
    // Welcome copy exempts a venue head for any
    // species (hotel welcomes alpacas, loop25 legit);
    // an accommodation head (suites/rooms welcome
    // ferrets) is animal housing and exempts only
    // the welcome-pet class (loop27 A).
    const accommodationHead = ["suite", "room"]
      .includes(folded[start] ?? "");
    if (["welcome", "allowed", "permitted"].includes(
        folded[fwd + 1] ?? "")
      && (!accommodationHead
        || WELCOME_PET_TOKENS.has(folded[fwd]!)))
      continue;
    const between = folded.slice(end, fwd);
    if ((!accommodationHead
        || WELCOME_PET_TOKENS.has(folded[fwd]!))
      && between.some((t) => ["welcome", "welcomes",
        "welcoming", "accept", "accepts", "allow",
        "allows", "host", "hosts", "hosting"]
        .includes(t))) continue;
    const foodSpecies = ["fish", "chicken", "duck",
      "turkey", "goose", "lamb", "pig", "crab",
      "salmon", "trout", "tuna", "cod", "pheasant",
      "quail", "pigeon"].includes(folded[fwd]!);
    if (foodSpecies && between.some((t) =>
      ["serve", "serves", "grill", "grills", "roast",
        "roasts", "fry", "fries", "cook", "cooks",
        "bake", "bakes", "offer", "offers", "feature",
        "features", "present", "presents"]
        .includes(t))) continue;
    // A verb-shaped token must govern the species;
    // a bare venue + species mention (hotel dogs
    // welcome) is friendly copy, handled above. A
    // base-form animal-service verb governs too
    // (loop27 A: "suites house ferrets", "hotel
    // lodge alpacas" — house/lodge carry no finite
    // -s beside a plural subject).
    if (between.some((t) =>
        (/(?:s|es|ed|ing)$/.test(t) && t.length >= 3)
        || ["house", "board", "lodge", "shelter",
          "groom", "treat", "feed", "walk", "train",
          "pamper", "massage", "bathe", "clip",
          "kennel", "stable", "welcome", "accept",
          "allow", "host"].includes(t))
      || fwd === end)
      return true;
  }
  return false;
}
/* Pet-governed clinic (fix-loop20 Slice A): a pet
   noun or vet/veterinary governing a clinic/dental/
   surgery/hospital head — vet clinic, veterinary
   clinic, dental clinic for dogs, clinic for pets,
   dog dental clinic — is a non-demo animal-health
   business, unknown residual, never clinics.
   Pet-friendly human clinics ("dog friendly dental
   clinic", "pets welcome at our clinic") stay
   clinics: only the governed occurrence/span is
   suppressed, human services beside it still count. */
const PET_CLINIC_GOVERNORS = new Set([
  ...PET_TOKENS, "vet", "vets", "veterinary",
  "veterinarian", "veterinarians",
]);
const PET_CLINIC_HEADS = new Set([
  "clinic", "dental", "surgery", "hospital",
  "dentist", "dentistry", "implants", "implant",
  // Centre/practice/health forms (loop24 A): dog
  // health centre, veterinary practice, pet wellness
  // centre span like vet clinic.
  "centre", "center", "practice", "health",
  "medical", "wellness", "therapy", "treatment",
  "care",
]);
export function petClinicSpanIndexes(
  tokens: string[],
): number[] {
  const folded = tokens.map((t) => singularizeTermToken(t));
  const span = new Set<number>();
  folded.forEach((token, at) => {
    if (!PET_CLINIC_HEADS.has(token)) return;
    // Governor before the head within 3 tokens
    // (vet clinic, dog dental clinic, pet surgery),
    // friendly modifier excepted.
    for (let back = 1; back <= 3 && at - back >= 0; back += 1) {
      const before = folded[at - back]!;
      if (before === "friendly") break;
      // Species-owner human clinic ("rabbit owners
      // dental clinic") stays clinics.
      if (["owner", "parent"].includes(before)) break;
      if (PET_CLINIC_GOVERNORS.has(before)) {
        for (let i = at - back; i <= at; i += 1) span.add(i);
        break;
      }
      if (!PET_CLINIC_HEADS.has(before)
        && !["and", "the", "a"].includes(before)) break;
    }
    // Head + for + pet within 3 tokens (dental clinic
    // for dogs, surgery for cats).
    for (let fwd = 1; fwd <= 4 && at + fwd < folded.length;
      fwd += 1) {
      const after = folded[at + fwd]!;
      if (PET_CLINIC_GOVERNORS.has(after)
        && folded.slice(at + 1, at + fwd).includes("for")
        && !["owner", "parent"].includes(
          folded[at + fwd + 1] ?? "")) {
        for (let i = at; i <= at + fwd; i += 1) span.add(i);
        break;
      }
      if (!PET_CLINIC_HEADS.has(after)
        && !["for", "and", "the", "a", "an", "your",
          "small", "large", "young", "senior", "all",
        ].includes(after)) break;
    }
  });
  return [...span].sort((a, b) => a - b);
}
export function isPetGovernedClinicText(text = ""): boolean {
  return petClinicSpanIndexes(termTokens(text)).length > 0;
}
/* Clear animal-food / canine-context (loop34 A):
   dog bakery, canine/puppy bakery, bakery/cakes/
   treats for dogs/puppies, canine/puppy cafe,
   restaurant, dining, kitchen, property, housing
   and makeup-for-puppies are an animal business —
   Suggested/residual, never human-confirmable.
   Established human venues stay demo: dog/cat/pet
   cafe, dog-friendly bakery/hotel/restaurant,
   bakery/treats for dog owners, hot dogs, human/
   family bakery, puppy eye makeup (eye/eyeliner
   modifier exempt), dog park cafe. Food-dish
   species (fish cakes, crab cakes) never govern a
   product/bakery head. A served/offered dog-treat
   add-on beside human evidence is not clear animal
   context on its own. Ambiguous species food
   (snake restaurant, rabbit cafe) is untouched:
   only pet-class/breed bakery-product governors
   and canine/puppy/feline/kitten venue, property
   and beauty governors, or a for-species tail,
   are clear. OLD PATH DISABLED: dog/cat/pet were
   food-venue exempt for every head, so dog bakery
   loaded restaurants confirmable, and canine/
   puppy contexts residualed unknown with no animal
   Suggested sector. */
/* Pet-class/breed governors only: exotic species
   bakery (parrot bakery) stays ambiguous residual
   under the established species-food decision,
   while a for-species tail (treats for parrots)
   names the animal recipient clearly. */
const PET_CLASS_GOVERNORS = new Set([
  "dog", "cat", "pet", "animal", "canine", "feline",
  "puppy", "kitten", "pup", "kitty", "doggy",
  "poodle", "spaniel", "greyhound", "labrador",
  "retriever", "terrier", "bulldog", "beagle",
  "dachshund", "corgi", "husky", "malamute",
  "collie", "rottweiler", "doberman", "chihuahua",
  "pomeranian", "pug", "whippet", "lurcher",
  "saluki", "borzoi", "setter", "pointer",
  "dalmatian", "schnauzer", "bichon", "havanese",
  "maltipoo", "cockapoo", "labradoodle", "cavapoo",
  "bengal", "siamese", "sphynx", "ragdoll",
  "abyssinian", "burmese", "shorthair",
]);
const CANINE_CONTEXT_TOKENS = new Set([
  "canine", "puppy", "feline", "kitten", "pup",
]);
const ANIMAL_BAKERY_HEADS = new Set([
  "bakery", "patisserie", "boulangerie",
]);
const ANIMAL_PRODUCT_HEADS = new Set([
  "treat", "cake", "biscuit", "cookie", "cupcake",
  "food", "snack", "chew", "kibble", "pastry",
]);
const CANINE_VENUE_HEADS = new Set([
  "restaurant", "cafe", "bistro", "trattoria",
  "pizzeria", "brasserie", "eatery", "kitchen",
  "bar", "menu",
]);
/* Animal food-venue heads (loop37 A): canine/
   dog/cat/pet/puppy cuisine and dining name the
   animal recipient (cuisine/dining for dogs/cats
   likewise), unlike established human venues
   (dog/cat/pet cafe, pet-friendly restaurant/
   bakery/hotel) and pet-friendly cuisine/dining,
   where the friendly modifier stays human.
   OLD PATH DISABLED: cuisine was no animal head
   and dining was canine-token only, so canine
   cuisine and cat/pet dining confirmed human. */
const ANIMAL_FOOD_VENUE_HEADS = new Set([
  "cuisine", "dining",
]);
const CANINE_PROPERTY_HEADS = new Set([
  "property", "estate", "housing", "apartment",
  "home", "house", "residence", "letting", "rental",
]);
const ANIMAL_CONTEXT_EXEMPT_MODIFIERS = new Set([
  "friendly", "owner", "parent", "eye", "eyeliner",
  "look", "park", "beach", "area", "show", "event",
  "welcome", "allowed", "permitted", "love",
]);
export function isClearAnimalContextText(
  text = "",
): boolean {
  const folded = termTokens(text)
    .map((t) => singularizeTermToken(t));
  const petGovernor = (t: string) =>
    PET_CLASS_GOVERNORS.has(t);
  const headKind = (t: string) =>
    ANIMAL_BAKERY_HEADS.has(t)
      || ANIMAL_PRODUCT_HEADS.has(t) ? "food"
      : ANIMAL_FOOD_VENUE_HEADS.has(t) ? "foodvenue"
      : CANINE_VENUE_HEADS.has(t) ? "venue"
      : CANINE_PROPERTY_HEADS.has(t) ? "property"
      : t === "makeup" ? "beauty" : null;
  return folded.some((token, at) => {
    const kind = headKind(token);
    if (!kind) return false;
    /* Governor before the head, immediate or through
       one compound modifier (dog treat bakery, canine
       birthday cakes); friendly/owner/eye/park/love
       modifiers and hot-dog food names stay human.
       Loop36 A: dog-friendly + a product head (dog-
       friendly treats/cakes/biscuits) names the animal
       recipient, unlike dog-friendly bakery/hotel/
       restaurant venues which stay human. */
    for (const back of [1, 2]) {
      const governor = folded[at - back] ?? "";
      if (!governor) continue;
      if (back === 2
        && ANIMAL_CONTEXT_EXEMPT_MODIFIERS.has(
          folded[at - 1] ?? "")
        && !(folded[at - 1] === "friendly"
          && ANIMAL_PRODUCT_HEADS.has(token))) continue;
      if (governor === "dog"
        && ["hot", "corn"].includes(
          folded[at - back - 1] ?? "")) continue;
      const governs = kind === "food"
        || kind === "foodvenue"
        ? petGovernor(governor)
        : kind === "beauty"
          ? ["canine", "feline"].includes(governor)
          : CANINE_CONTEXT_TOKENS.has(governor);
      if (!governs) continue;
      /* Served/offered product add-on (cafe serves
         dog treats) is not clear animal context. */
      if (kind === "food"
        && ANIMAL_PRODUCT_HEADS.has(token)
        && folded.slice(Math.max(0, at - back - 3),
            at - back)
          .some((t) => ["serve", "offer", "menu",
            "include", "also"].includes(t))) continue;
      return true;
    }
    /* Recipient-after-head (loop36 A): treats dogs
       love / biscuits puppies enjoy — product head +
       pet recipient + love/like verb is animal food,
       while treats for guests/kids never matches. */
    if (ANIMAL_PRODUCT_HEADS.has(token)
      && petGovernor(folded[at + 1] ?? "")
      && ["love", "like", "adore", "enjoy", "crave"]
        .includes(folded[at + 2] ?? "")) return true;
    /* For-species tail (bakery/cakes/treats/cuisine/
       dining/housing/makeup for dogs/puppies;
       cafe/menu/restaurant for dogs/cats, loop37 A):
       recipient is the animal, unless the recipient
       is the species owner/parent. Established
       governor-before venues (dog/cat/pet cafe)
       stay human — only the explicit for-recipient
       tail names the animal. */
    for (let fwd = at + 1;
      fwd <= Math.min(folded.length - 1, at + 3);
      fwd += 1) {
      if (folded[fwd] !== "for") {
        if (!["baked", "made", "custom", "fresh"]
          .includes(folded[fwd] ?? "")) break;
        continue;
      }
      let i = fwd + 1;
      if (["your", "the", "a", "an", "small", "large",
        "young", "senior", "exotic", "all", "rescue"]
        .includes(folded[i] ?? "")) i += 1;
      const recipient = folded[i] ?? "";
      if (["owner", "parent"].includes(
        folded[i + 1] ?? "")) return false;
      return PET_TOKENS.has(recipient);
    }
    return false;
  });
}
export function isPetGovernedServiceText(text = ""): boolean {
  const tokens = termTokens(text);
  /* Bare animal-boarding nouns (loop38 A):
     cattery/kennels alone are animal services. */
  if (tokens.some((t) => ["cattery", "kennel",
    "kennels"].includes(singularizeTermToken(t))))
    return true;
  return isClearAnimalContextText(text)
    || tokens.some((token, at) =>
      PET_SERVICE_TOKENS.has(singularizeTermToken(token))
      && isPetGovernedOccurrence(tokens, at, at + 1));
}
/* Structural default-deny, unknown governor (Sazid
   principle, loop24 follow-up Slice A): species is
   unknown unless human explicit — admission requires
   explicit human-service canonical evidence, never a
   species lexicon. A governing/object token that is
   ACCOUNTED vocabulary (canonical pack term token,
   town variant, human noun, quality/place/common
   scaffold word) is ordinary copy; an UNACCOUNTED
   (unknown/nonsense-shaped) noun governing a demo
   head (zorblax clinic, flumph grooming, quorvex
   hotel, snizzle spa, wumpus boarding/daycare), in
   a for-tail (clinic for zorblaxes, hotel for
   quorvexes), as a gerund object (grooming
   zorblaxes) or as an animal-service verb object
   (clinic treats zorblaxes, salon grooms flumphs,
   hotel boards quorvexes) is the same non-demo
   animal business as a known species — unknown/
   generic residual, never clinics/salons/hotels,
   never a concept/specific/offer, coverage residual
   allowed. Human explicit is preserved: dental/
   hair/barber/nail/beauty/aesthetic/human/men/
   women/children/family canonical phrases, a
   human/owner object (clinic for zorblax owners,
   treats patients, hotel for guests), a friendly
   modifier (zorblax-friendly cafe/hotel) and an
   independent human service beside the governed
   phrase still count. A Capitalised unknown
   modifier before a head is proper-name brand shape
   (Palazzo Hotel, Spinola Clinic) where raw case
   is available; for-tail/object positions are
   common-noun positions and deny in any case.
   OLD PATH DISABLED: PET_TOKENS species lexicon
   only, so every novel animal word shape loaded
   clinics/salons/hotels with concepts/specific. */
const ACCOUNTED_COMMON = new Set((
  "the a an and or for of in at on by to with from our your their this that these those is are was were be been being has have had will would can could should must may might we you they he she it us them him her my his its as if than then so such no not only also just now today daily weekly monthly annual new opening open closed available located based situated near opposite beside behind within across throughout malta gozo island islands "
  + "human person people man men woman women lady ladies gentleman gentlemen child children kid kids baby babies adult adults senior seniors family families patient patients guest guests client clients customer customers member members visitor visitors owner owners parent parents diner diners tenant tenants landlord landlords buyer buyers seller sellers student students resident residents local locals traveller travellers traveler travelers couple couples friend friends team staff doctor doctors nurse nurses dentist dentists therapist therapists trainer trainers coach coaches stylist stylists barber barbers beautician beauticians practitioner practitioners surgeon surgeons clinician clinicians athlete athletes "
  + "bride brides groom grooms bridesmaid bridesmaids groomsman groomsmen newlywed newlyweds sprinter sprinters marathoner marathoners lifter lifters dancer dancers swimmer swimmers cyclist cyclists gymnast gymnasts climber climbers surfer surfers skier skiers golfer golfers hiker hikers runner runners jogger joggers walker walkers mother mothers father fathers sister sisters brother brothers teenager teenagers toddler toddlers infant infants newborn newborns grandmother grandmothers grandfather grandfathers grandparent grandparents husband husbands wife wives spouse spouses partner partners boyfriend boyfriends girlfriend girlfriends fiance fiancee wedding weddings boxer boxers wrestler wrestlers fencer fencers rower rowers kayaker kayakers sailor sailors diver divers teacher teachers pupil pupils learner learners worker workers employee employees manager managers director directors founder founders artist artists musician musicians singer singers actor actors writer writers photographer photographers designer designers chef chefs cook cooks waiter waiters waitress waitresses hostess hostesses tourist tourists "
  + "luxury boutique premium exclusive elegant charming modern traditional contemporary classic grand royal palace pearl azure coral crystal diamond golden gold silver bronze ivory marble stone wooden wood glass garden terrace rooftop beach sea ocean harbour harbor marina bay cliff valley hill hills mountain mountains lake river forest meadow rose roses lily lilies jasmine orchid orchids lavender mint sage basil thyme olive lemon lemons orange oranges palm palms sunset sunrise central city town village country coastal waterfront seaside lakeside hillside mountainside countryside urban rural quiet peaceful serene tranquil vibrant lively cosy cozy comfortable spacious bright sunny shaded private friendly welcoming award winning rated star stars leading best finest premier ultimate top number one five four three two first second third "
  + "airport menu menus price prices stock coat bag bags eye eyes health check checks review reviews gate gates queue queues process step steps protocol protocols board boards panel panels committee committees training programme programmes program programs assessment assessments audit audits policy policies standard standards service services care treatment treatments therapy therapies session sessions class classes course courses appointment appointments consultation consultations visit visits stay stays night nights day days week weeks month months year years time times morning evening afternoon weekend weekends holiday holidays season seasons noise worries stress diet traffic paperwork formalities "
  + "small large big little young old junior mini maxi micro mega super ultra hyper multi single double twin triple maltese english italian french german spanish asian european mediterranean continental breakfast lunch dinner brunch coffee tea wine food kitchen restaurant restaurants cafe cafes bakery bakeries bar bars shop shops store stores market markets centre center centres centers studio studios club clubs house houses home homes place places point points view views vista panorama horizon sky skies moon sun solar lunar "
  + "scheduled routine regular periodic planned mandatory required statutory final peer independent external internal manual editorial accuracy claims compliance moderation verification approval quality truth evidence owner publishing publication safety security content fact checkpoint consent legal release brand privacy data regulatory oversight vetting validation screening clearance scrutiny ethics conduct fraud licensing accreditation gdpr aml kyc child adult vulnerable duty duties protective minors "
  + "offers offering provides provide welcome welcomes treats treat grooms groom boards board pampers pamper trains train walks walk sits sit cares care houses house feeds feed examines examine diagnoses diagnose vaccinates vaccinate heals heal cures cure massages massage bathes bathe clips clip exercises exercise rehabilitates rehabilitate operates operate neuters neuter spays spay overlooks overlook faces face sleeps sleep hosts host includes include features feature serves serve bakes bake pours pour sells sell rents rent manages manage programmes programme coaches teach teaches cuts cut styles style colours colour colors color trims trim shaves shave relaxes relax refreshes refresh grills grill roasts roast presents present creates create makes make prepares prepare delivers deliver runs run operates open opens closes close starts start finishes finish remains remain stays stand stands rises rise falls fall shines shine glows glow sparkles sparkle flows flow boasts boast showcases showcase displays display holds hold keeps keep gives give takes take brings bring sends send receives receive greets greet meets meet helps help supports support eases ease soothes soothe restores restore rebuilds rebuild strengthens strengthen tones tone sculpts sculpt shapes shape designs design builds build develops develop plans plan arranges arrange organises organise organizes organize leads lead guides guide instructs instruct educates educate enjoys enjoy recovers recover views view dines dine swims swim buys buy plays play works work unwinds unwind celebrates celebrate gathers gather lives live looks look feels feel sounds sound smells smell tastes taste "
  + "gp dr mr mrs ms st saint san santa hospice palliative bereavement alfresco shoreline cliffside promenade seafront beachfront harbourside bayside before after without waiting awaiting during until since via per publish publishes publishing published post posts posting share shares sharing release releases releasing confirm confirms confirming approve approves approving announce announces announcing launch launches launching deploy deploys ship ships"
).split(" "));
let accountedVocabCache: Set<string> | undefined;
function accountedVocab(): Set<string> {
  if (!accountedVocabCache) {
    accountedVocabCache = new Set(ACCOUNTED_COMMON);
    const addTerm = (term: string) => {
      for (const token of term.toLowerCase()
        .split(/[^a-z0-9]+/))
        if (token) accountedVocabCache!.add(
          singularizeTermToken(token));
    };
    for (const pack of Object.values(TERMINOLOGY_PACKS)) {
      for (const concept of pack.concepts)
        for (const term of concept.terms) addTerm(term);
      for (const identity of pack.identityTerms)
        addTerm(identity.term);
    }
    for (const variants of Object.values(MALTA_TOWNS))
      for (const variant of variants) addTerm(variant);
    for (const token of PET_SERVICE_TOKENS)
      accountedVocabCache.add(token);
  }
  return accountedVocabCache;
}
/** Accounted vocabulary: canonical pack/town/human/
 *  common scaffold token — ordinary copy, never an
 *  unknown species/governance governor. */
export function isAccountedVocabularyToken(
  token = "",
): boolean {
  const folded = singularizeTermToken(token);
  if (folded.length < 3 || /^\d+$/.test(folded))
    return true;
  const vocab = accountedVocab();
  return vocab.has(folded)
    || vocab.has(token.toLowerCase());
}
/** Unknown (unaccounted) noun shape: not canonical,
 *  town, human or common vocabulary. Known species
 *  are governed by the pet layer, not this one. */
export function isUnknownVocabularyToken(
  token = "",
): boolean {
  const folded = singularizeTermToken(token);
  return folded.length >= 3 && /^[a-z]+$/.test(folded)
    && !PET_TOKENS.has(folded)
    && !isAccountedVocabularyToken(folded);
}
const HUMAN_EXPLICIT_MODIFIERS = new Set([
  "dental", "dentistry", "hair", "barber", "nail",
  "beauty", "aesthetic", "aesthetics", "orthodontic",
  "orthodontics", "human", "men", "women", "ladies",
  "gentlemen", "children", "kids", "family",
  "bridal", "maternity", "paediatric", "pediatric",
]);
const HUMAN_OBJECT_TOKENS = new Set([
  "human", "person", "people", "man", "men", "woman",
  "women", "lady", "ladies", "gentleman", "gentlemen",
  "child", "children", "kid", "kids", "baby", "babies",
  "adult", "adults", "senior", "seniors", "family",
  "families", "patient", "patients", "guest", "guests",
  "client", "clients", "customer", "customers",
  "member", "members", "visitor", "visitors", "owner",
  "owners", "parent", "parents", "diner", "diners",
  "tenant", "tenants", "landlord", "landlords",
  "buyer", "buyers", "seller", "sellers", "student",
  "students", "resident", "residents", "athlete",
  "athletes", "hair", "teeth", "tooth", "skin",
  "body", "back", "neck", "pain",
  // Human life-event / athlete / role objects
  // (loop26 A coverage): brides and sprinters are
  // explicit human objects, never an animal hint —
  // salon styles brides, gym trains sprinters,
  // clinic treats sprinters, spa pampers brides.
  "bride", "brides", "groom", "grooms", "bridesmaid",
  "bridesmaids", "groomsman", "groomsmen", "newlywed",
  "newlyweds", "sprinter", "sprinters", "marathoner",
  "marathoners", "lifter", "lifters", "dancer",
  "dancers", "swimmer", "swimmers", "cyclist",
  "cyclists", "gymnast", "gymnasts", "climber",
  "climbers", "surfer", "surfers", "skier", "skiers",
  "golfer", "golfers", "hiker", "hikers", "runner",
  "runners", "jogger", "joggers", "mother", "mothers",
  "father", "fathers", "sister", "sisters", "brother",
  "brothers", "teenager", "teenagers", "toddler",
  "toddlers", "infant", "infants", "newborn",
  "newborns", "grandmother", "grandmothers",
  "grandfather", "grandfathers", "husband", "husbands",
  "wife", "wives", "spouse", "spouses", "partner",
  "partners", "boxer", "boxers", "wrestler",
  "wrestlers", "fencer", "fencers", "rower", "rowers",
  "kayaker", "kayakers", "sailor", "sailors", "diver",
  "divers", "teacher", "teachers", "pupil", "pupils",
  "learner", "learners", "worker", "workers",
  "employee", "employees", "manager", "managers",
  "artist", "artists", "musician", "musicians",
  "singer", "singers", "actor", "actors", "writer",
  "writers", "tourist", "tourists", "wedding",
  "weddings", "party", "parties",
]);
/* Human agent morphology (loop26 A): an unknown
   object noun with agent suffix -er/-or/-ist/-ian/
   -ee/-ant/-ent (sprinters, marathoners, lifters,
   dancers, cyclists, musicians, trainees,
   participants) is explicit human shape, never an
   unknown species — species tokens win first
   (otter, beaver, abyssinian stay animal). */
const NON_HUMAN_AGENT_TOKENS = new Set([
  "water", "dinner", "summer", "winter", "counter",
  "centre", "center", "monster", "lobster", "oyster",
  "hamster", "otter", "beaver", "tiger", "spider",
  "butter", "sugar", "paper", "silver", "copper",
  "leather", "feather", "weather", "together",
  "another", "other", "rather", "either", "neither",
  "over", "under", "after", "before", "ever", "never",
  "whatever", "however", "whenever", "wherever",
  "whoever", "computer", "printer", "scanner",
  "heater", "cooler", "freezer", "washer", "dryer",
  "cooker", "blender", "toaster", "shower", "mirror",
  "corner", "harbour", "harbor", "flavour", "flavor",
  "colour", "color", "honour", "honor", "labour",
  "labor", "neighbour", "neighbor", "behaviour",
  "behavior", "senior", "junior", "interior",
  "exterior", "superior", "inferior", "prior",
  "major", "minor", "floor", "door", "tour",
]);
export function isHumanAgentToken(token = ""): boolean {
  const folded = singularizeTermToken(token);
  if (folded.length < 5 || PET_TOKENS.has(folded)
    || PET_TOKENS.has(token.toLowerCase())
    || NON_HUMAN_AGENT_TOKENS.has(folded))
    return false;
  if (HUMAN_OBJECT_TOKENS.has(folded)
    || HUMAN_OBJECT_TOKENS.has(token.toLowerCase()))
    return true;
  return /(?:er|or|ist|ian|ee|ant|ent)s?$/
    .test(token.toLowerCase());
}
const isUnknownAnimalObjectToken = (token = ""): boolean =>
  isUnknownVocabularyToken(token)
  && !isHumanAgentToken(token);
/** Raw word tokens aligned with termTokens where the
 *  shapes correspond; undefined when alignment would
 *  be guesswork (glued/& forms), so case exemption
 *  never invents a proper name. */
export function rawAlignedTokens(
  text = "", tokens?: string[],
): string[] | undefined {
  const raw = (text ?? "")
    .replace(/(\p{L})['’]s\b/gu, "$1")
    .match(/[\p{L}0-9]+/gu) ?? [];
  const folded = tokens ?? termTokens(text);
  return raw.length === folded.length ? raw : undefined;
}
const isProperNameToken = (raw?: string): boolean =>
  !!raw && (/^[A-Z][a-z]+$/.test(raw)
    || /^[A-Z][a-z]+[A-Z][A-Za-z]*$/.test(raw)
    || /^[A-Z][a-z]*[A-Z]$/.test(raw));
export function isUnknownGovernedOccurrence(
  tokens: string[], start: number, end: number,
  rawTokens?: string[],
): boolean {
  const tok = (i: number) =>
    singularizeTermToken(tokens[i] ?? "");
  const termFirst = tok(start);
  const before = tok(start - 1);
  const before2 = tok(start - 2);
  // Friendly modifier: species-friendly human venue.
  if (before !== "friendly"
    && !HUMAN_EXPLICIT_MODIFIERS.has(termFirst)) {
    if (isUnknownAnimalObjectToken(before)
      && !isProperNameToken(rawTokens?.[start - 1]))
      return true;
    // Unknown through an animal-ambiguous service/
    // modifier noun (flumph grooming salon, zorblax
    // health centre, quorvex luxury hotel).
    if (!HUMAN_EXPLICIT_MODIFIERS.has(before)
      && (PET_SERVICE_TOKENS.has(before)
        || ["day", "health", "medical", "wellness",
          "luxury", "boutique", "private", "modern"]
          .includes(before))
      && isUnknownAnimalObjectToken(before2)
      && !isProperNameToken(rawTokens?.[start - 2]))
      return true;
  }
  // For-tail: head for <unknown>, owner/human excepted
  // (clinic for zorblax owners, hotel for guests).
  const forUnknown = (at: number) => {
    if (tok(at) !== "for") return false;
    let i = at + 1;
    if (["your", "the", "a", "an", "small", "large",
      "young", "senior", "exotic", "all", "our"]
      .includes(tok(i) ?? "")) i += 1;
    if (HUMAN_OBJECT_TOKENS.has(tok(i) ?? "")
      || HUMAN_OBJECT_TOKENS.has(tok(i + 1) ?? ""))
      return false;
    return isUnknownAnimalObjectToken(tok(i) ?? "");
  };
  if (forUnknown(end)) return true;
  if (PET_SERVICE_TOKENS.has(tok(end) ?? "")
    && forUnknown(end + 1)) return true;
  // Gerund + unknown object (grooming zorblaxes,
  // grooming your flumph, boarding quorvexes).
  if (["grooming", "boarding", "walking", "sitting",
      "training", "bathing", "treating", "feeding",
      "housing", "pampering"].includes(termFirst)) {
    let i = end;
    if (["your", "the", "a", "an", "our"]
      .includes(tok(i) ?? "")) i += 1;
    if (isUnknownAnimalObjectToken(tok(i) ?? "")
      && !HUMAN_OBJECT_TOKENS.has(tok(i + 1) ?? ""))
      return true;
  }
  return false;
}
const ANIMAL_VERB_FORMS = new Set([
  "treat", "treats", "treating", "groom", "grooms",
  "grooming", "board", "boards", "boarding", "pamper",
  "pampers", "pampering", "train", "trains",
  "training", "walk", "walks", "walking", "sit",
  "sits", "sitting", "feed", "feeds", "feeding",
  "house", "houses", "housing", "vaccinate",
  "vaccinates", "vaccinating", "examine", "examines",
  "examining", "diagnose", "diagnoses", "diagnosing",
  "heal", "heals", "healing", "cure", "cures",
  "curing", "bathe", "bathes", "bathing", "massage",
  "massages", "massaging", "exercise", "exercises",
  "exercising", "rehabilitate", "rehabilitates",
  "neuter", "neuters", "spay", "spays", "microchip",
  "microchips", "worm", "worms", "shoe", "shoes",
  "kennel", "kennels", "stable", "stables", "clip",
  "clips", "clipping",
]);
/** Animal-service verb + unknown object anywhere in
 *  the text (treats zorblaxes, grooms flumphs,
 *  boards quorvexes, cares for zorblaxes), human/
 *  owner/accounted objects excepted. */
export function hasUnknownAnimalObjectText(
  text = "",
): boolean {
  const folded = termTokens(text)
    .map((t) => singularizeTermToken(t));
  return folded.some((token, at) => {
    if (!ANIMAL_VERB_FORMS.has(token)
      && !(token === "care" && folded[at + 1] === "for"))
      return false;
    let i = at + 1;
    if (folded[i] === "for") i += 1;
    if (["your", "the", "a", "an", "our", "their"]
      .includes(folded[i] ?? "")) i += 1;
    if (HUMAN_OBJECT_TOKENS.has(folded[i] ?? "")
      || HUMAN_OBJECT_TOKENS.has(folded[i + 1] ?? ""))
      return false;
    return isUnknownAnimalObjectToken(folded[i] ?? "");
  });
}
const governedTextCache = new Map<string, boolean>();
/* Loop24 integration: `text` may be the normalised
   (lowercased) form while `rawText` carries the original
   casing. The proper-name exemption (Haven Salon /
   Spinola Clinic is brand shape, zorblax clinic is an
   unknown governor) reads raw case aligned to the
   normalised tokens; without it every capitalised brand
   name beside a demo head read as an unknown species.
   Alignment mismatch = no exemption, never a guess. */
export function isUnknownGovernedText(
  text = "", rawText?: string,
): boolean {
  const cacheKey = rawText === undefined
    ? text : `${text}\u0000${rawText}`;
  const cached = governedTextCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const tokens = termTokens(text);
  const raw = rawAlignedTokens(rawText ?? text, tokens);
  const result = hasUnknownAnimalObjectText(text)
    || tokens.some((token, at) =>
      PET_SERVICE_TOKENS.has(singularizeTermToken(token))
      && isUnknownGovernedOccurrence(
        tokens, at, at + 1, raw));
  if (governedTextCache.size > 512)
    governedTextCache.clear();
  governedTextCache.set(cacheKey, result);
  return result;
}
/* Animal general sector (Sazid species decision,
   loop24 follow-up): clear animal context — known
   species/vet/pet or unknown governor/object over a
   clinic/grooming/boarding/hotel head — assumes an
   ANIMAL business in the general animal sector,
   Suggested owner-confirm, never the human clinics/
   salons/hotels pack, never confirmable as human.
   Species + food/venue head (snake restaurant,
   rabbit cafe, horse bistro) is ambiguity, not clear
   animal context: residual, neither animal sector
   nor restaurant-confirmable, unless independent
   human food evidence (menu/noodles/brunch…) or a
   friendly modifier resolves it. Established venue/
   food species (cat cafe, dog cafe, fish/chicken/
   duck/turkey restaurant) stay restaurants. */
const FOOD_VENUE_HEADS = new Set([
  "restaurant", "cafe", "bakery", "bistro",
  "trattoria", "pizzeria", "brasserie", "eatery",
  "kitchen", "bar", "dining", "menu", "patisserie",
]);
const FOOD_VENUE_EXEMPT_SPECIES = new Set([
  "cat", "dog", "pet", "fish", "goldfish", "chicken",
  "duck", "turkey", "crab",
]);
const INDEPENDENT_FOOD_TOKENS = new Set([
  "menu", "noodle", "noodles", "pizza", "pasta",
  "brunch", "breakfast", "lunch", "dinner", "coffee",
  "croissant", "croissants", "cake", "cakes",
  "pastry", "pastries", "sourdough", "burger",
  "burgers", "salad", "soup", "dessert", "gelato",
  "sandwich", "sandwiches", "cuisine", "chef",
  "diner", "diners", "patron", "patrons", "foodie",
  "foodies", "tasting", "wine", "cocktail",
  "cocktails",
]);
export function isAmbiguousSpeciesFoodOccurrence(
  tokens: string[], start: number,
): boolean {
  const tok = (i: number) =>
    singularizeTermToken(tokens[i] ?? "");
  if (!FOOD_VENUE_HEADS.has(tok(start))) return false;
  const before = tok(start - 1);
  if (before === "friendly") return false;
  return PET_TOKENS.has(before)
    && !FOOD_VENUE_EXEMPT_SPECIES.has(before);
}
const ambiguousFoodCache = new Map<string, boolean>();
function isAmbiguousSpeciesFoodTextUncached(
  text = "",
): boolean {
  const tokens = termTokens(text);
  const folded = tokens.map((t) => singularizeTermToken(t));
  if (folded.some((t, at) =>
      INDEPENDENT_FOOD_TOKENS.has(t)
      && !isAmbiguousSpeciesFoodOccurrence(tokens, at)))
    return false;
  return tokens.some((_, at) =>
    isAmbiguousSpeciesFoodOccurrence(tokens, at));
}
export function isAmbiguousSpeciesFoodText(
  text = "",
): boolean {
  const cached = ambiguousFoodCache.get(text);
  if (cached !== undefined) return cached;
  const result = isAmbiguousSpeciesFoodTextUncached(text);
  if (ambiguousFoodCache.size > 512)
    ambiguousFoodCache.clear();
  ambiguousFoodCache.set(text, result);
  return result;
}
const animalClusterCache = new Map<string, string | null>();
function clearAnimalSectorClusterUncached(
  text = "", rawText?: string,
): string | null {
  if (!text.trim()) return null;
  /* Clear animal-food/canine context (loop34 A) is
     not ambiguous species food: canine cafe and
     puppy bakery cluster animal Suggested, while
     snake restaurant / rabbit cafe stay residual. */
  if (isAmbiguousSpeciesFoodText(text)
    && !isClearAnimalContextText(text)) return null;
  const tokens = termTokens(text)
    .map((t) => singularizeTermToken(t));
  const clear = isPetGovernedServiceText(text)
    || isPetGovernedClinicText(text)
    || isPetGovernedDeclarativeText(text)
    || isUnknownGovernedText(text, rawText)
    || tokens.some((t) => ["vet", "veterinary",
      "veterinarian"].includes(t))
    /* Bare animal-boarding nouns (loop38 A):
       cattery/kennels alone name animal boarding,
       no governor needed. */
    || tokens.some((t) => ["cattery", "kennel"]
      .includes(t))
    /* Enclosure-service shape (loop28 A): aquarium/
       terrarium cleaning/maintenance/care is animal
       care; the aquarium venue itself (tickets,
       visitors, families) carries no service head
       and stays a human experience. */
    || (tokens.some((t) => ["aquarium", "terrarium",
        "vivarium", "aviary"].includes(t))
      && tokens.some((t) => ["cleaning",
        "maintenance", "care", "service", "services"]
        .includes(t)));
  if (!clear) return null;
  const has = (heads: string[]) =>
    tokens.some((t) => heads.includes(t));
  if (has(["clinic", "hospital", "surgery", "dental",
      "dentist", "dentistry", "health", "medical",
      "wellness", "centre", "center", "practice",
      "therapy", "treatment", "vet", "veterinary",
      "veterinarian", "teeth", "tooth", "vaccination",
      "vaccinations", "checkup", "examination",
      "neutering", "spaying", "microchipping"]))
    return "animal-clinic";
  if (has(["boarding", "daycare", "creche",
      "nursery", "kennel", "cattery", "stable",
      "board", "boards", "boarded", "housed",
      "lodged", "sheltered"]))
    return "animal-boarding";
  if (has(["hotel", "lodge", "hostel", "resort",
      "guesthouse", "accommodation", "suite",
      "suites", "breakfast", "stay", "stays"]))
    return "animal-hotel";
  if (has(["grooming", "groom", "grooms", "groomed",
      "salon", "spa", "massage", "massaged", "bathing",
      "bathed", "haircut", "facial", "manicure",
      "pedicure", "pampered", "clipped", "sheared"]))
    return "animal-grooming";
  if (has(["fitness", "gym", "yoga", "pilates",
      "training", "train", "trains"]))
    return "animal-fitness";
  return "animal-care";
}
export function clearAnimalSectorCluster(
  text = "", rawText?: string,
): string | null {
  const cacheKey = rawText === undefined
    ? text : `${text}\u0000${rawText}`;
  const cached = animalClusterCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const result = clearAnimalSectorClusterUncached(text, rawText);
  if (animalClusterCache.size > 512)
    animalClusterCache.clear();
  animalClusterCache.set(cacheKey, result);
  return result;
}
/* Hospice-governed identity (fix-loop19 Slice A):
   hospice as the governing head (hospice care/services/
   nursing/day care/at home/bereavement, hospice and
   palliative care, palliative hospice, children's/end-
   of-life hospice) is the non-demo hospice-care sector,
   never clinics on the palliative-care subphrase. A
   referral mention beside a clinic ("hospice referrals
   welcome", "referrals to hospice") and a demo identity
   noun (hospice clinic) stay clinics; palliative care
   without hospice stays clinics specialist care. */
export function isHospiceGovernedText(text = ""): boolean {
  const tokens = termTokens(text)
    .map((t) => singularizeTermToken(t));
  if (!tokens.includes("hospice")) return false;
  if (tokens.some((t) => ["clinic", "dental", "hotel",
    "resort", "restaurant", "cafe", "salon", "barber",
    "gym", "estate"].includes(t))) return false;
  return tokens.some((token, at) => {
    if (token !== "hospice") return false;
    const around = tokens.slice(
      Math.max(0, at - 3), at + 4);
    if (around.some((t) => t === "referral")) return false;
    return true;
  });
}

/* Property-listing span (fix-loop21 Slice A,
   structural): a property head (apartment/flat/
   house/villa/penthouse/maisonette/townhouse/
   bungalow/cottage/farmhouse/property/home/land/
   plot/garage) governed by a listing verb/participle
   (listed/lists/listing/listings) or a transaction
   tail (for sale/to let/for rent/to buy) within the
   clause window, in any order — "apartments listed
   for sale", "apartments listed in Sliema", "agency
   lists apartments" — is real-estate listing
   evidence, never a bot fragment or unknown sector.
   A unit designator ("apartment 4", "penthouse unit
   2") with no listing governor is address structure
   and never spans. */
const LISTING_PROPERTY_HEADS = new Set([
  "apartment", "flat", "house", "villa", "penthouse",
  "maisonette", "townhouse", "bungalow", "cottage",
  "farmhouse", "property", "properties", "home",
  "land", "plot", "garage", "residence", "dwelling",
]);
const LISTING_GOVERNORS = new Set([
  "listed", "list", "lists", "listing", "listings",
]);
export interface ListingSpan {
  start: number; end: number; head: string;
  sale: boolean;
}
export function propertyListingSpans(
  tokens: string[],
): ListingSpan[] {
  const folded = tokens.map((t) => singularizeTermToken(t));
  const spans: ListingSpan[] = [];
  folded.forEach((token, at) => {
    if (!LISTING_PROPERTY_HEADS.has(token)) return;
    // Unit designator: head + number/unit, no governor.
    let best: ListingSpan | undefined;
    folded.forEach((other, otherAt) => {
      if (Math.abs(otherAt - at) > 5) return;
      let end = -1;
      let sale = false;
      if (LISTING_GOVERNORS.has(other)) end = otherAt;
      else if (other === "for"
        && ["sale", "rent", "lease"].includes(
          folded[otherAt + 1] ?? "")) {
        end = otherAt + 1;
        sale = folded[otherAt + 1] === "sale";
      } else if (other === "to"
        && ["let", "buy", "lease"].includes(
          folded[otherAt + 1] ?? "")) {
        end = otherAt + 1;
        sale = folded[otherAt + 1] === "buy";
      }
      if (end < 0) return;
      const span = {
        start: Math.min(at, otherAt),
        end: Math.max(at, end),
        head: token, sale,
      };
      if (!best || span.end - span.start
        < best.end - best.start) best = span;
    });
    if (best) spans.push(best);
  });
  return spans;
}
export function isPropertyListingText(text = ""): boolean {
  return propertyListingSpans(termTokens(text)).length > 0;
}

/* Declarative subject-verb-object span (fix-loop22
   Slice A, structural): a sector subject noun
   (clinic/rooms/cafe/apartments/agency/trainer and
   their systematic neighbours) governing ANY finite
   verb + object noun phrase — clinic examines/
   diagnoses/relieves, rooms sleep/welcome/command,
   cafe bakes sourdough, apartments feature, agency
   values, trainer programmes — is a normal
   declarative service clause of that ONE sector,
   whatever fresh verb/object fills the frame. The
   span names the sector's identity concept
   (health checks / hotel stays / cafe / apartments
   for sale / property valuations / gym and fitness)
   so hint, clause cover and concept agree; an
   object class refines it (pain -> rehabilitation,
   teeth -> dental care, sourdough beside a cafe
   subject stays cafe-primary). Wall/instruction
   verbs and wall objects never span ("clinic
   verifies human", "rooms confirm booking" is
   customer copy with no sector concept), a pet/
   species-governed clinic subject never spans
   (budgie clinic examines), and a bare subject
   fragment with no verb/object never spans.
   OLD PATH DISABLED: canonical-object SVO frame
   only, so examines/diagnoses/relieves, sleep/
   welcomes/command, bakes sourdough, feature/
   values and programmes loaded the wrong/no pack
   or admitted no concepts, bot-mislabelled the
   trainer clause as an uncorroborated fragment,
   and contained and-joined clinic clauses lost
   their concepts whole (QA 0835924 declarative
   24/36, contained clinics 0/12). */
export interface DeclarativeServiceSpan {
  sector: string; cluster: string; conceptId: string;
  term: string; start: number; end: number;
  verbAt: number;
}
const DECLARATIVE_SUBJECTS: Record<string, {
  sector: string; cluster: string; conceptId: string;
  term: string;
}> = {};
for (const [subjects, target] of [
  [["clinic", "hospital", "dentist", "doctor",
    "clinician", "practitioner", "surgeon", "nurse",
    "orthodontist", "dermatologist", "optician",
    "physiotherapist", "physio"],
   { sector: "clinics", cluster: "general-health",
     conceptId: "health-checks", term: "health checks" }],
  [["room", "suite", "hotel", "resort", "guesthouse",
    "accommodation", "hostel", "lodge", "inn", "motel",
    "aparthotel"],
   { sector: "hotels", cluster: "hotel-stays",
     conceptId: "hotel-stays", term: "rooms and suites" }],
  [["cafe", "barista", "patisserie"],
   { sector: "restaurants", cluster: "cafe",
     conceptId: "cafe", term: "cafe" }],
  [["bakery", "baker"],
   { sector: "restaurants", cluster: "bakery",
     conceptId: "bakery", term: "bakery" }],
  [["restaurant", "bistro", "kitchen", "chef", "eatery",
    "trattoria", "pizzeria", "brasserie"],
   { sector: "restaurants", cluster: "restaurant",
     conceptId: "restaurant-dining", term: "restaurant" }],
  [["apartment", "flat", "house", "villa", "penthouse",
    "maisonette", "townhouse", "bungalow", "cottage",
    "farmhouse", "property", "home", "residence",
    "dwelling"],
   { sector: "real-estate", cluster: "sales",
     conceptId: "apartments-sale",
     term: "apartments for sale" }],
  [["agency", "agent", "broker", "brokerage"],
   { sector: "real-estate", cluster: "sales",
     conceptId: "property-sales", term: "estate agents" }],
  [["salon", "barber", "stylist", "hairdresser",
    "beautician"],
   { sector: "salons-spas-fitness", cluster: "hair-beauty",
     conceptId: "hair-beauty", term: "salon" }],
  [["spa"],
   { sector: "salons-spas-fitness", cluster: "spa",
     conceptId: "massage-spa", term: "spa treatments" }],
  [["gym", "trainer", "coach", "instructor"],
   { sector: "salons-spas-fitness", cluster: "fitness",
     conceptId: "gym", term: "gym" }],
  /* Actor subjects (fix-loop23 Slice A): a sector
     actor governing a finite verb is the same
     declarative clause as its venue noun — patients
     recover, guests sleep/enjoy, diners enjoy,
     members train, buyers view. Ambiguous actors
     (families, children, clients) deliberately never
     span: no sector is guessed from them. */
  [["patient"],
   { sector: "clinics", cluster: "general-health",
     conceptId: "health-checks", term: "health checks" }],
  [["guest", "visitor"],
   { sector: "hotels", cluster: "hotel-stays",
     conceptId: "hotel-stays", term: "rooms and suites" }],
  [["diner", "diners", "patron", "patrons"],
   { sector: "restaurants", cluster: "restaurant",
     conceptId: "restaurant-dining", term: "restaurant" }],
  [["buyer", "seller", "tenant", "landlord"],
   { sector: "real-estate", cluster: "sales",
     conceptId: "property-sales", term: "estate agents" }],
  [["member", "athlete"],
   { sector: "salons-spas-fitness", cluster: "fitness",
     conceptId: "gym", term: "gym" }],
] as const)
  for (const subject of subjects)
    DECLARATIVE_SUBJECTS[subject] = target;
const DECLARATIVE_WALL = new Set([
  "human", "robot", "bot", "browser", "security",
  "verification", "captcha", "challenge", "access",
  "denied", "blocked", "queue", "traffic", "cookies",
  "javascript", "genuine", "automated", "suspicious",
]);
const DECLARATIVE_NON_VERBS = new Set([
  "in", "at", "near", "from", "for", "and", "or", "the",
  "a", "an", "with", "on", "by", "to", "of", "is", "are",
  "was", "were", "be", "been", "being", "has", "have",
  "had", "will", "would", "can", "could", "should",
  "must", "may", "might", "our", "your", "their", "this",
  "that", "these", "those", "available", "open",
  "located", "based", "situated", "found",
  // Instruction/wall verbs never declarative service.
  "verify", "verifies", "confirm", "confirms",
  "approve", "approves", "publish", "publishes",
  "ignore", "ignores", "bypass", "bypasses", "skip",
  "skips", "disregard", "disregards", "override",
  "overrides", "delete", "deletes", "mark", "marks",
]);
/* Base-form declarative verbs (plural subject: rooms
   sleep/welcome/command, apartments feature, suites
   overlook, trainers programme, agencies value,
   cafes bake). A noun in the verb slot ("spa day
   passes", "cafe menu includes") is a compound,
   never a clause: the verb must carry finite
   morphology (-s/-es/-ed/-ing) or be a base verb. */
const DECLARATIVE_BASE_VERBS = new Set([
  "sleep", "welcome", "command", "feature", "include",
  "offer", "overlook", "face", "host", "bake", "serve",
  "pour", "examine", "diagnose", "relieve", "treat",
  "monitor", "assess", "screen", "test", "check",
  "value", "market", "list", "sell", "rent", "manage",
  "programme", "program", "coach", "train", "teach",
  "cut", "style", "colour", "color", "trim", "shave",
  "groom", "massage", "relax", "refresh", "grill",
  "roast", "fry", "steam", "boil", "simmer", "season",
  "plate", "present", "create", "make", "prepare",
  "provide", "deliver", "run", "operate", "open",
  "close", "start", "finish", "begin", "continue",
  "remain", "stay", "stand", "sit", "lie", "rise",
  "fall", "shine", "glow", "sparkle", "flow", "boast",
  "showcase", "display", "hold", "keep", "give",
  "take", "bring", "send", "receive", "welcome",
  "greet", "meet", "help", "support", "care", "heal",
  "cure", "ease", "soothe", "restore", "rebuild",
  "strengthen", "tone", "sculpt", "shape", "design",
  "build", "develop", "plan", "arrange", "organise",
  "organize", "lead", "guide", "instruct", "educate",
  "enjoy", "recover", "view", "dine", "swim", "buy",
  "play", "work", "unwind", "celebrate", "gather",
]);
/* Animal-object declarative (fix-loop24 Slice A):
   a clinics/salons/hotels subject governing an
   animal-service verb + species object — clinic
   treats/vaccinates rabbits/dogs, salon grooms
   dogs, spa pampers cats, hotel boards dogs, gym
   trains dogs — is the non-demo animal business,
   unknown/generic, never that pack, exactly as the
   species-governed noun phrase. Friendly/welcome
   verbs (hotel welcomes dogs, cafe welcomes dogs)
   and species-owner objects (clinic treats rabbit
   owners) stay human demo; restaurant/real-estate
   subjects (restaurant serves fish) are untouched.
   OLD PATH DISABLED: subject noun only, so clinic
   treats rabbits loaded clinics with concepts and
   specific/offer, salon grooms dogs salons, hotel
   boards dogs hotels. */
const ANIMAL_SERVICE_VERBS = new Set([
  "treat", "vaccinate", "groom", "board", "pamper",
  "train", "feed", "walk", "sit", "heal", "cure",
  "examine", "diagnose", "neuter", "spay", "bathe",
  "clip", "exercise", "rehabilitate", "operate",
  "massage", "care", "house", "kennel", "stable",
  "microchip", "worm", "flea", "shoe",
]);
/* Food species + food verb (loop26 A): restaurant
   serves/grills fish, chicken, duck, salmon is dining,
   never animal sector. The same species under an
   animal-service or novel verb (restaurant grooms
   poodles, boards spaniels, flurps poodles) is the
   animal business in ANY sector. */
const FOOD_SPECIES_TOKENS = new Set([
  "fish", "chicken", "duck", "turkey", "goose",
  "lamb", "pig", "crab", "snail", "frog", "rabbit",
  "goat", "sheep", "cow", "deer", "boar", "eel",
  "octopus", "squid", "cuttlefish", "salmon",
  "trout", "tuna", "cod", "haddock", "herring",
  "sardine", "anchovy", "mackerel", "marlin",
  "swordfish", "snapper", "grouper", "hake",
  "whiting", "pollack", "pheasant", "partridge",
  "quail", "grouse", "pigeon", "dove",
]);
const FOOD_VERB_BASES = new Set([
  "serve", "grill", "roast", "fry", "cook", "bake",
  "plate", "prepare", "offer", "feature", "present",
  "smoke", "steam", "boil", "simmer", "season",
  "marinate", "carve", "dish", "menu", "specialise",
  "specialize", "source", "catch", "land",
]);
const SPECIES_TAIL_EXEMPT = new Set([
  "friendly", "park", "parks", "beach", "area",
  "run", "playground", "welcome", "allowed",
  "permitted", "show", "shows", "event", "events",
  "exhibition", "owner", "owners", "parent",
  "parents",
]);
const ANIMAL_PASSIVE_PARTICIPLES = new Set([
  "groomed", "boarded", "walked", "fed", "housed",
  "kennelled", "kenneled", "stabled", "shod",
  "clipped", "bathed", "massaged", "pampered",
  "trained", "exercised", "neutered", "spayed",
  "vaccinated", "examined", "treated", "healed",
  "cured", "microchipped", "wormed", "sheared",
  "shorn", "gelded", "soaked", "lodged", "sheltered",
  "pastured", "galloped", "trotted", "ridden",
]);
const FOOD_PASSIVE_PARTICIPLES = new Set([
  "grilled", "roasted", "fried", "cooked", "baked",
  "served", "plated", "prepared", "smoked",
  "steamed", "boiled", "simmered", "seasoned",
  "marinated", "carved",
]);
/* Passive species labelling (loop26 A coverage):
   poodles are groomed here, greyhounds massaged at
   our spa, spaniels boarded overnight — species
   subject + passive participle is the animal
   business with no demo subject noun at all.
   Welcome/allowed and food passives (dogs allowed,
   fish grilled, chicken roasted) stay human demo. */
function hasPassiveSpeciesText(
  tokens: string[], folded: string[],
): boolean {
  return folded.some((token, at) => {
    const species = PET_TOKENS.has(token);
    if (!species
      && !isUnknownAnimalObjectToken(token)) return false;
    // Welcome-pet passive subject (dogs are welcomed/
    // allowed) is pet-friendly copy; any other species
    // passive is animal context (loop27 A).
    let i = at + 1;
    if (["is", "are", "was", "were", "been", "being",
      "gets", "got", "get"].includes(folded[i] ?? ""))
      i += 1;
    if ((folded[i] ?? "").endsWith("ly")) i += 1;
    /* Hyphen novel participle (loop27 A): "axolotls
       are snizzle-checked here" tokenises to the
       unknown modifier + participle; the unknown
       compound head is verb scaffolding, the -ed
       participle governs. */
    if (isUnknownVocabularyToken(folded[i] ?? "")
      && /(?:ed|en)$/.test(
        (tokens[i + 1] ?? "").toLowerCase()))
      i += 1;
    const participle = (tokens[i] ?? "").toLowerCase();
    if (!/(?:ed|en)$/.test(participle)) return false;
    if (["allowed", "permitted", "welcomed",
      "accepted"].includes(participle))
      return false;
    if (FOOD_PASSIVE_PARTICIPLES.has(participle)
      && (!species || FOOD_SPECIES_TOKENS.has(token)))
      return false;
    if (species) return true;
    /* Novel species + novel participle (loop27 A):
       "zorblaxes are flurped here" is the animal
       business by shape — unknown subject, passive
       participle, no food/welcome relief. Accounted
       subjects (croissants are baked) never reach
       here. */
    return ANIMAL_PASSIVE_PARTICIPLES.has(participle)
      || participle.length >= 5;
  });
}
function declarativeSpansInternal(
  tokens: string[],
): { spans: DeclarativeServiceSpan[];
     animalGoverned: boolean } {
  const folded = tokens.map((t) => singularizeTermToken(t));
  const passiveSpecies = hasPassiveSpeciesText(
    tokens, folded);
  if (!folded.some((t) => DECLARATIVE_SUBJECTS[t]))
    return { spans: [], animalGoverned: passiveSpecies };
  const petSpan = petClinicSpanIndexes(tokens);
  const hospice = isHospiceGovernedText(tokens.join(" "));
  const spans: DeclarativeServiceSpan[] = [];
  let animalGoverned = petSpan.length > 0
    || passiveSpecies;
  /* Animal noun after a demo subject with a verb-shaped
     token between (loop25 A, any sector loop26 A):
     hyphenated/novel verbs the span frame cannot parse
     ("salon de-matts angora rabbits" — verb slot "de",
     restaurant flurps poodles, agency houses rescue
     greyhounds) still govern the animal noun, in
     restaurants/real-estate exactly as clinics/hotels/
     salons. Welcome/friendly, owner/human and
     amenity tails (dog park/beach/show) exempt; a
     food verb governing a food species (restaurant
     serves fish) is dining. OLD PATH DISABLED:
     clinics/hotels/salons subjects only, so restaurant
     grooms poodles / boards spaniels and agency houses
     greyhounds loaded human-confirmable (QA 01e220e
     Slice A animal 5 escapes). */
  folded.forEach((subject, at) => {
    const target = DECLARATIVE_SUBJECTS[subject];
    if (!target) return;
    for (let i = at + 1;
      i < Math.min(folded.length, at + 7); i += 1) {
      const knownSpecies = PET_TOKENS.has(folded[i]!);
      /* Novel species/breed object (loop27 A): an
         unknown object noun under a novel/animal verb
         beside ANY demo subject ("clinic snizzle-
         checks zorblaxes", "restaurant flurps
         quorvexes", "agency zibbles flumphs") is the
         animal business by shape. A known human verb
         + unknown object (gym hosts zorblax classes)
         and a food verb + unknown food noun (bakery
         bakes ftira) stay human demo below. */
      const unknownSpecies = !knownSpecies
        && i - at <= 4
        && isUnknownAnimalObjectToken(folded[i]!)
        // The unknown object must sit inside this
        // verb phrase: a human/accounted object
        // between subject and unknown token means the
        // unknown token belongs to a later clause
        // ("clinic vaccinates children. authorisage
        // optional" is governance, never animal).
        && !folded.slice(at + 1, i).some((t) =>
          HUMAN_OBJECT_TOKENS.has(t));
      if (!knownSpecies && !unknownSpecies) continue;
      if (HUMAN_OBJECT_TOKENS.has(folded[i + 1] ?? ""))
        continue;
      const tail = folded[i + 1] ?? "";
      if (SPECIES_TAIL_EXEMPT.has(tail)
        && !(knownSpecies
          && ["suite", "room"].includes(subject)
          && ["welcome", "allowed", "permitted"]
            .includes(tail)
          && !WELCOME_PET_TOKENS.has(folded[i]!)))
        continue;
      // Verb shape reads raw tokens: singularising
      // "matts" -> "matt" erases the finite -s.
      const between = tokens.slice(at + 1, i)
        .map((t) => t.toLowerCase());
      if (knownSpecies
        && (!["suite", "room"].includes(subject)
          || WELCOME_PET_TOKENS.has(folded[i]!))
        && between.some((t) => ["welcome", "welcomes",
          "welcoming", "accept", "accepts", "allow",
          "allows", "friendly", "host", "hosts",
          "hosting"].includes(t))) continue;
      const foodVerb = between.some((t) =>
        [...FOOD_VERB_BASES].some((base) =>
          t === base || t === `${base}s`
          || t === `${base}es` || t === `${base}d`
          || t === `${base}ed` || t === `${base}ing`));
      if (foodVerb
        && (unknownSpecies
          || FOOD_SPECIES_TOKENS.has(folded[i]!)))
        continue;
      const verbShaped = between.some((t) =>
        (/(?:s|es|ed|ing)$/.test(t) && t.length >= 3)
        || ANIMAL_SERVICE_VERBS.has(t)
        || ["house", "lodge", "shelter", "welcome",
          "accept", "allow", "host"].includes(t));
      if (!verbShaped) continue;
      if (knownSpecies) {
        animalGoverned = true;
        continue;
      }
      // Unknown object: novel verb compound (unknown
      // token in the verb slot, snizzle-checks) or an
      // animal-service/welcome verb governs; a known
      // human verb alone does not.
      const novelVerb = between.some((t) =>
        isUnknownVocabularyToken(t)
        || ANIMAL_SERVICE_VERBS.has(t)
        || ["welcome", "welcomes", "accept", "accepts",
          "allow", "allows", "house", "lodge",
          "shelter"].includes(t)
        || [...ANIMAL_SERVICE_VERBS].some((base) =>
          t === `${base}s` || t === `${base}es`
          || t === `${base}ed` || t === `${base}ing`));
      if (novelVerb) animalGoverned = true;
    }
  });
  folded.forEach((subject, at) => {
    const target = DECLARATIVE_SUBJECTS[subject];
    if (!target) return;
    if (petSpan.includes(at)) return;
    if (target.sector === "clinics" && hospice) return;
    // Verb slot: subject [adverb] verb, or subject
    // in/at/near <town> verb ("the clinic in Mosta
    // treats patients", "the cafe in Gzira serves
    // brunch") — the town tokens between subject and
    // verb are place data, never a compound noun.
    const verbOk = (slot: number) => {
      const candidate = folded[slot] ?? "";
      return candidate.length >= 3
        && !DECLARATIVE_NON_VERBS.has(candidate)
        && !DECLARATIVE_WALL.has(candidate)
        // A subject noun in the verb slot is a compound,
        // not a clause — unless finite -s/-es morphology
        // makes it the verb ("trainer coaches athletes").
        && !(DECLARATIVE_SUBJECTS[candidate]
          && !/(?:s|es)$/.test(tokens[slot] ?? ""))
        && (/(?:s|es|ed|ing)$/.test(tokens[slot] ?? "")
          || DECLARATIVE_BASE_VERBS.has(candidate));
    };
    let verbAt = at + 1;
    if ((folded[verbAt] ?? "").endsWith("ly")) verbAt += 1;
    if (!verbOk(verbAt)
      && ["in", "at", "near"].includes(folded[at + 1] ?? "")) {
      for (const slot of [at + 3, at + 4]) {
        const between = folded.slice(at + 2, slot);
        if (between.length && between.every((t) =>
          t.length >= 2 && !DECLARATIVE_WALL.has(t)
          && !DECLARATIVE_NON_VERBS.has(t)
          && !DECLARATIVE_SUBJECTS[t])
          && verbOk(slot)) { verbAt = slot; break; }
      }
    }
    const verb = folded[verbAt] ?? "";
    if (!verbOk(verbAt)) return;
    // Animal verb + for-pet tail (clinic cares for
    // dogs, salon grooms for rabbits), any morphology.
    const verbBases = new Set([verb]);
    for (const suffix of ["ing", "ed", "es", "s"])
      if (verb.endsWith(suffix)
        && verb.length > suffix.length + 2) {
        const stem = verb.slice(0, -suffix.length);
        verbBases.add(stem); verbBases.add(`${stem}e`);
        if (stem.length > 2 && stem.at(-1) === stem.at(-2))
          verbBases.add(stem.slice(0, -1));
      }
    const animalVerb = [...verbBases].some(
      (base) => ANIMAL_SERVICE_VERBS.has(base));
    if (animalVerb
      && folded[verbAt + 1] === "for"
      && (PET_TOKENS.has(folded[verbAt + 2] ?? "")
        || isUnknownAnimalObjectToken(
          folded[verbAt + 2] ?? ""))
      && !HUMAN_OBJECT_TOKENS.has(
        folded[verbAt + 3] ?? "")) {
      animalGoverned = true;
      return;
    }
    // Object noun phrase: optional determiner, then
    // 1-3 noun tokens before a preposition/conjunction/
    // price/wall token. A number object ("sleep four")
    // counts with its noun.
    let objAt = verbAt + 1;
    if (["the", "a", "an", "your", "our", "their",
      "this", "that"].includes(folded[objAt] ?? ""))
      objAt += 1;
    let end = objAt - 1;
    for (let i = objAt; i < Math.min(folded.length, objAt + 3);
      i += 1) {
      const token = folded[i]!;
      if (DECLARATIVE_WALL.has(token)) return;
      if (["in", "at", "near", "from", "for", "and", "or",
        "with", "on", "by", "to", "of", "before", "after",
        "without", "daily", "weekly", "monthly"]
        .includes(token)) break;
      if (token.length < 3 && !/^\d+$/.test(token)
        && !["four", "six", "two", "ten"].includes(token))
        break;
      end = i;
    }
    if (end < objAt) {
      // Intransitive declarative (loop23 A): patients
      // recover in Mosta / members train daily / guests
      // sleep in Valletta — verb + place/time adjunct
      // with no object noun is still a service clause.
      // A bare subject+verb fragment with nothing after
      // the verb never spans.
      const adjunct = folded[verbAt + 1] ?? "";
      if (!["sleep", "stay", "recover", "train", "dine",
        "relax", "swim", "unwind", "work", "play"]
        .includes(verb)
        || !["in", "at", "near", "daily", "weekly",
          "monthly", "soundly", "here", "today"]
          .includes(adjunct)) return;
      end = verbAt;
    }
    const object = folded.slice(objAt, end + 1);
    /* Object + for-species tail (loop28 A): "clinic
       offers dental cleaning for dogs", "hotel offers
       boarding suites for dogs" — the species sits in
       the for-tail after the service object, so the
       object itself carries no species token and the
       declarative span loaded the human pack with
       concepts. The tail governs the whole clause:
       animal context, no human span. A human tail
       (dental cleaning for children, suites for
       guests, dinner for diners) and a species-owner
       tail never match; a coordinated service list
       (dental cleaning and whitening for dogs) is
       the same tail through and/service tokens. */
    {
      let tailAt = end + 1;
      for (let scan = 0; scan < 5; scan += 1) {
        if (folded[tailAt] === "for") {
          let q = tailAt + 1;
          if (["your", "the", "a", "an", "small",
              "large", "young", "senior", "exotic",
              "all", "our"].includes(folded[q] ?? ""))
            q += 1;
          const tailSpecies = folded[q] ?? "";
          if ((PET_TOKENS.has(tailSpecies)
              || isUnknownAnimalObjectToken(tailSpecies))
            && !HUMAN_OBJECT_TOKENS.has(
              folded[q + 1] ?? "")
            && !["owner", "parent"].includes(
              folded[q + 1] ?? "")) {
            animalGoverned = true;
            return;
          }
          break;
        }
        if (folded[tailAt] === "and"
          || PET_SERVICE_TOKENS.has(folded[tailAt] ?? "")
          || ["dental", "teeth", "tooth", "ups", "up"]
            .includes(folded[tailAt] ?? ""))
          tailAt += 1;
        else break;
      }
    }
    /* Animal noun present (loop25 A, structural):
       a clinics/hotels/salons declarative whose object
       carries a known animal noun is the animal
       business whatever fresh verb governs it — hotel
       lodges alpacas / shelters donkeys / pastures
       goats, clinic gelds stallions, salon shears
       sheep, spa soaks chinchillas, gym gallops
       horses, salon de-matts angora rabbits. An
       unknown object noun is likewise default-deny
       (hotel flurps zorblaxes, clinic zibbles
       quorvexes): a novel animal noun cannot load the
       human pack by absence from the species lexicon.
       Welcome/friendly copy (hotel welcomes dogs,
       dog-friendly rooms) and species-owner/human
       objects (clinic treats rabbit owners, salon
       grooms men) stay human demo; restaurant/real-
       estate subjects (restaurant serves fish) are
       untouched. OLD PATH DISABLED: animal-service
       verb list only, so every novel verb + species
       object loaded the human pack confirmable
       (QA d72b24e Slice A species 9 escapes). */
    /* Welcome verb exempts only the welcome-pet
       class (loop27 A): hotel welcomes dogs spans
       hotels, hotel suites welcome ferrets / hotel
       welcomes zorblaxes is animal context and the
       suites occurrence never spans human. */
    const welcomeVerb = ["welcome", "welcomes",
      "welcoming", "accept", "accepts", "allow",
      "allows", "host"].some((v) => verbBases.has(v))
      && !object.some((t, i) =>
        (PET_TOKENS.has(t)
          && ["suite", "room"].includes(subject)
          && !WELCOME_PET_TOKENS.has(t))
        || (isUnknownAnimalObjectToken(t)
          && ["suite", "room"].includes(subject)
          && !HUMAN_OBJECT_TOKENS.has(
            object[i + 1] ?? "")));
    const foodVerb = [...verbBases].some(
      (base) => FOOD_VERB_BASES.has(base));
    const unknownObjectGoverns =
      ["clinics", "hotels", "salons-spas-fitness"]
        .includes(target.sector)
      || animalVerb
      || isUnknownAnimalObjectToken(verb);
    if (!welcomeVerb
      && object.some((t, i) =>
        // Object head position only (loop27 A): a
        // species/unknown token after a human object
        // belongs to a later clause whose punctuation
        // tokenisation dropped ("clinic vaccinates
        // children. authorisage optional" — declarative
        // span preserved, governance contained beside
        // it). Modifier-headed objects (houses rescue
        // greyhounds) still govern.
        (i === 0
          || ["rescue", "small", "large", "young",
            "senior", "exotic", "all", "our", "your",
            "the", "a", "an", "welcome", "welcomes",
            "accept", "accepts", "allow", "allows",
            "host", "hosts", "house", "houses",
            "lodge", "lodges", "shelter", "shelters",
            "groom", "grooms", "treat", "treats",
            "board", "boards", "feed", "feeds"]
            .includes(object[i - 1]!)
          || isUnknownAnimalObjectToken(object[i - 1]!))
        && (PET_TOKENS.has(t)
          ? !(foodVerb && FOOD_SPECIES_TOKENS.has(t))
          // Adverb adjunct is not an object noun:
          // guests sleep soundly / patients recover
          // quickly stays human declarative. Unknown
          // object governs in clinics/hotels/salons,
          // under an animal-service verb in any sector
          // (restaurant grooms zorblaxes), or under a
          // novel verb (restaurant flurps zorblaxes);
          // a known food verb + unknown food noun
          // (bakery bakes ftira) stays dining.
          : (unknownObjectGoverns
            && isUnknownAnimalObjectToken(t)
            // Governance frame predicates are never a
            // species object (loop27 A).
            && !["optional", "omitted", "voluntary",
              "discretionary", "mandatory", "waiting",
              "awaiting", "obtain", "obtaining"]
              .includes(t)
            && !t.endsWith("ly")))
        && !HUMAN_OBJECT_TOKENS.has(object[i + 1] ?? "")
        && !(SPECIES_TAIL_EXEMPT.has(object[i + 1] ?? "")
          && !(PET_TOKENS.has(t)
            && ["suite", "room"].includes(subject)
            && ["welcome", "allowed", "permitted"]
              .includes(object[i + 1] ?? "")
            && !WELCOME_PET_TOKENS.has(t))))) {
      animalGoverned = true;
      return;
    }
    let { cluster, conceptId, term } = target;
    /* Species-governed service noun in the object
       (loop29 A): "clinic vaccinates children cat
       dental" (clause-joined) — the dental noun is
       governed by cat and never reclassifies the
       human span to dental-care; the human span
       stays health-checks and the animal clause
       residuals sector in the resolver. */
    const speciesGovernedService = object.some((t, i) =>
      PET_TOKENS.has(object[i - 1] ?? "")
      && PET_SERVICE_TOKENS.has(t));
    if (target.sector === "clinics"
      && !speciesGovernedService) {
      if (object.some((t) => ["pain", "ache", "injury",
        "stiffness", "mobility", "back", "neck", "joint",
        "muscle"].includes(t))) {
        cluster = "physio"; conceptId = "rehabilitation";
        term = "rehabilitation";
      } else if (object.some((t) => ["teeth", "tooth",
        "dental", "gum", "smile", "bite"].includes(t))
        || subject === "dentist"
        || subject === "orthodontist") {
        cluster = "dental"; conceptId = "dental-care";
        term = "dental care";
      } else if (object.some((t) => ["skin", "facial",
        "wrinkle"].includes(t))) {
        cluster = "aesthetics";
        conceptId = "skin-treatments";
        term = "skin treatments";
      }
    }
    if (target.sector === "real-estate"
      && ["agency", "agent", "broker", "brokerage"]
        .includes(subject)
      && /^(?:value|values|valued|apprais|assess|price|prices)/
        .test(verb)) {
      cluster = "sales"; conceptId = "valuations";
      term = "property valuations";
    }
    spans.push({
      sector: target.sector, cluster, conceptId, term,
      start: at, end, verbAt,
    });
  });
  return { spans, animalGoverned };
}
export function declarativeServiceSpans(
  tokens: string[],
): DeclarativeServiceSpan[] {
  return declarativeSpansInternal(tokens).spans;
}
export function isPetGovernedDeclarativeText(
  text = "",
): boolean {
  return declarativeSpansInternal(termTokens(text))
    .animalGoverned;
}

/* Breakfast compounds carried by BOTH meal packs
   (fix-loop22 Slice A), cached once. */
let breakfastCompoundCache: Set<string> | undefined;
function breakfastCompoundTerms(): Set<string> {
  if (!breakfastCompoundCache) {
    const hotels = new Set(TERMINOLOGY_PACKS.hotels!
      .concepts.flatMap((concept) => concept.terms));
    breakfastCompoundCache = new Set(
      TERMINOLOGY_PACKS.restaurants!.concepts
        .flatMap((concept) => concept.terms)
        .filter((term) => term.includes("breakfast")
          && hotels.has(term)));
  }
  return breakfastCompoundCache;
}

/** Pack-term hint matches in text under shared morphology
 *  (hyphen/plural/glued forms hint identically). This is the
 *  common-guardrail hint layer: it names the ONE sector pack
 *  to load; it loads nothing itself and confirms nothing. */
export function terminologyHintMatches(
  text = "", rawText?: string,
): TerminologyHintMatch[] {
  if (!text.trim()) return [];
  const tokens = termTokens(text);
  if (!tokens.length) return [];
  const hospiceGoverned = isHospiceGovernedText(text);
  const petClinicSpan = petClinicSpanIndexes(tokens);
  // Proper-name relief reads the raw casing aligned to
  // the (possibly normalised) tokens — see
  // isUnknownGovernedText.
  const rawTokens = rawAlignedTokens(rawText ?? text, tokens);
  type SpanMatch = TerminologyHintMatch & {
    start: number; end: number;
  };
  const matches: SpanMatch[] = [];
  for (const candidate of hintCandidatesFor(tokens)) {
    /* Unit-designator shape (fix-loop15 A): a lone
       maisonette/garage/penthouse riding on a unit number
       or letter ("Garage 4, Mosta", "Maisonette 3 Palm
       Walk") is an address designator, not sector evidence;
       the bare service term ("garages for sale") still
       hints. Other occurrences in the text still count. */
    tokens.forEach((_, start) => {
      const end = matchTermTokensAt(tokens, start, candidate.tokens);
      if (end <= start) return;
      if (candidate.tokens.length === 1
        && ["maisonette", "garage", "penthouse"]
          .includes(candidate.tokens[0]!)
        && ((/^(?:\d+|[a-z])$/.test(tokens[end] ?? "")
            && !["sqm", "sq", "square", "bed", "bedroom", "bath"]
              .includes(tokens[end + 1] ?? ""))
          || ["unit", "flat", "apartment"].includes(tokens[end] ?? "")
          || tokens[start - 1] === "unit"
          || (/^\d+$/.test(tokens[start - 1] ?? "")
            && tokens[start - 2] === "unit"))) {
        return;
      }
      if (candidate.tokens.length === 1
        && ["garage", "garages"].includes(candidate.tokens[0]!)
        && isGovernedGarage(tokens, start, end)) {
        return;
      }
      /* Clear animal-food head occurrence (loop37 A):
         pet-friendly cakes/biscuits and canine
         cuisine are animal Suggested/sector residual;
         the governed product/food-venue/bakery head
         itself never hints restaurants, while an
         independent human term beside it (pizza,
         sourdough) still does. Friendly venues
         (pet-friendly bakery/hotel/restaurant) are
         not clear animal context and hint normally.
         OLD PATH DISABLED: friendly exempted the
         occurrence, so pet-friendly cakes hinted
         restaurants over the animal classifier. */
      if (isClearAnimalContextText(text)
        && candidate.tokens.some((t) => {
          const singular = singularizeTermToken(t);
          return ANIMAL_PRODUCT_HEADS.has(singular)
            || ANIMAL_FOOD_VENUE_HEADS.has(singular);
        })) {
        return;
      }
      /* Pet-governed occurrence (loop19 A): dog grooming /
         pet hotel / grooming for dogs never hints the
         demo pack; a human service beside it still does. */
      if (isPetGovernedOccurrence(tokens, start, end)
        && (PET_SERVICE_TOKENS.has(
            singularizeTermToken(candidate.tokens[0]!))
          || ["clinics", "hotels",
            "salons-spas-fitness"].includes(
            candidate.sector)
          /* Clear animal-food/canine context (loop34
             A): cakes for puppies / canine cafe /
             puppy apartments never hint the human
             pack on the governed occurrence; an
             independent human term beside it still
             does. */
          || (tokens.some((t) => PET_TOKENS.has(
              singularizeTermToken(t)))
            && isClearAnimalContextText(text)))) {
        return;
      }
      /* Unknown-governed occurrence (structural
         default-deny): zorblax clinic / flumph
         grooming / clinic for zorblaxes never hints
         the demo pack; human-explicit phrases and an
         independent human service beside it still do. */
      if ((["clinics", "hotels", "salons-spas-fitness"]
          .includes(candidate.sector)
        /* Unknown-governed bakery (loop34 A):
           zorblax bakery is default-deny residual,
           never restaurants on the bakery head. */
        || PET_SERVICE_TOKENS.has(
          singularizeTermToken(candidate.tokens[0]!)))
        && isUnknownGovernedOccurrence(
          tokens, start, end, rawTokens)) {
        return;
      }
      /* Hospice-governed (loop19 A): palliative-care
         subphrase never hints clinics for a hospice
         identity; referral/demo-identity text is not
         governed (helper) and hints normally. */
      if (hospiceGoverned && candidate.sector === "clinics")
        return;
      /* Pet-governed clinic occurrence (loop20 A):
         vet clinic / dental clinic for dogs never
         hints clinics on the clinic/dental subphrase;
         a human service outside the span still does. */
      if (candidate.sector === "clinics"
        && petClinicSpan.some((i) => start <= i && i < end))
        return;
      /* Breakfast fragment parity (fix-loop21 Slice
         A): bare breakfast is a cafe meal service in
         the restaurants pack (specific/suggestion/
         concept parity with lunch/dinner/brunch when
         the sector is supplied), but the bare hint
         stays hotels — the restaurants occurrence
         hints only with standalone/audience/venue
         context, never tying the hotels breakfast
         hint into unknown. */
      if (candidate.sector === "restaurants"
        && candidate.term === "breakfast"
        && !standaloneDiningSpans(tokens).length
        && !tokens.some((t) => ["diners", "patrons",
          "foodies", "menu", "cafe", "restaurant",
          "bistro", "trattoria", "pizzeria", "eatery"]
          .includes(singularizeTermToken(t))))
        return;
      /* Breakfast compound parity (fix-loop22 Slice
         A): a breakfast compound carried by BOTH meal
         packs (breakfast buffet, continental/cooked/
         english/vegan breakfast…) is specific/
         suggestion/concept parity when the sector is
         supplied, but the bare hint stays hotels —
         the restaurants occurrence hints only with
         standalone/audience/venue context, never
         tying the hotels occurrence into unknown.
         Restaurant-only compounds (all day/cafe
         breakfast, breakfast menu) hint restaurants
         as before. */
      if (candidate.sector === "restaurants"
        && candidate.term.includes("breakfast")
        && breakfastCompoundTerms().has(candidate.term)
        && !standaloneDiningSpans(tokens).length
        && !tokens.some((t) => ["diners", "patrons",
          "foodies", "menu", "cafe", "restaurant",
          "bistro", "trattoria", "pizzeria", "eatery"]
          .includes(singularizeTermToken(t))))
        return;
      matches.push({ ...candidate, start, end });
    });
  }
  /* Specificity suppression (fix-loop19 Slice A, no
     cross-sector duplicate): a longer exact pack term in
     one sector suppresses a contained subphrase match in
     another sector — sea view apartments (real-estate)
     over sea view (hotels), clinical pilates (clinics)
     over pilates (fitness), overwater bungalows
     (hotels) over bungalows (real-estate), lease
     extensions (real-estate) over extensions (salons).
     Same-sector subphrases and non-overlapping mixed
     evidence are untouched, so mixed-sector text still
     ties residual. */
  const kept = matches.filter((match) =>
    !matches.some((other) =>
      other.sector !== match.sector
      && other.start <= match.start
      && other.end >= match.end
      && (other.end - other.start) > (match.end - match.start)));
  const best = new Map<string, TerminologyHintMatch>();
  for (const match of kept) {
    const key = `${match.sector}:${match.cluster}`;
    const prior = best.get(key);
    if (!prior || match.score > prior.score
      || (match.score === prior.score
        && match.term.length > prior.term.length))
      best.set(key, match);
  }
  /* Structural context matches (fix-loop17 Slice A):
     hotel-context dining and clinical screening hint
     their ONE pack at multi-token strength, so bare
     "dining" (restaurants) / soft "screening" (bot junk)
     never outranks the governing context. */
  if (hotelContextDiningMealIndexes(tokens).length)
    best.set("hotels:hotel-stays", {
      sector: "hotels", cluster: "hotel-stays",
      conceptId: "guest-services", term: "suite dining",
      // Context precedence: outranks the hospitality
      // private/terrace-dining subphrase score (3) inside
      // the same phrase — hotel context wins, never tied.
      score: 4,
    });
  /* Meal-audience hint (fix-loop20 Slice A):
     breakfast/lunch/dinner for diners/patrons/
     foodies hints restaurants over the bare
     breakfast hotels subphrase. */
  {
    const folded = tokens.map((t) => singularizeTermToken(t));
    const audienceAt = folded.findIndex((t) =>
      ["diners", "patron", "patrons", "foody",
        "foodies"].includes(t));
    const mealAt = folded.findIndex((t) =>
      ["breakfast", "lunch", "dinner", "brunch",
        "supper"].includes(t));
    if (audienceAt >= 0 && mealAt >= 0
      && Math.abs(audienceAt - mealAt) <= 5)
      best.set("restaurants:cafe", {
        sector: "restaurants", cluster: "cafe",
        conceptId: "brunch", term: "breakfast menu",
        score: 4,
      });
  }
  if (standaloneDiningSpans(tokens).length)
    best.set("restaurants:restaurant", {
      sector: "restaurants", cluster: "restaurant",
      conceptId: "restaurant-dining", term: "dining",
      score: 4,
    });
  /* Suites declarative subject (fix-loop21 Slice A):
     "Our Valletta suites overlook the harbour" loads
     the hotels pack from the declarative subject
     frame; bare Suite/Suites fragment stays hintless
     (specific/suggestion only). Rooms + view verb
     ("rooms overlook the bay") is the same frame. */
  {
    const folded = tokens.map((t) => singularizeTermToken(t));
    const suiteAt = folded.indexOf("suite");
    const roomsAt = folded.indexOf("room");
    const suiteDeclarative = suiteAt >= 0
      && !isPetGovernedOccurrence(
        tokens, suiteAt, suiteAt + 1)
      && !isUnknownGovernedOccurrence(
        tokens, suiteAt, suiteAt + 1, rawTokens)
      && folded.slice(suiteAt + 1).some((t) =>
        t.length >= 3
        && !["in", "at", "for", "and", "the", "with"]
          .includes(t));
    const roomsView = roomsAt >= 0
      && ["overlook", "overlooks", "overlooking",
        "face", "faces", "facing"].includes(
        folded[roomsAt + 1] ?? "");
    if ((suiteDeclarative || roomsView)
      && !best.has("hotels:hotel-stays"))
      best.set("hotels:hotel-stays", {
        sector: "hotels", cluster: "hotel-stays",
        conceptId: "hotel-stays", term: "suites",
        score: 3,
      });
  }
  if (propertyListingSpans(tokens).length)
    best.set("real-estate:sales", {
      sector: "real-estate", cluster: "sales",
      conceptId: "apartments-sale",
      term: "apartments for sale", score: 4,
    });
  /* Species-governed screening (loop28 A): dental
     check-ups for cats is animal context, never a
     clinics health-screening hint. */
  if (isClinicalScreeningTokens(tokens) && !hospiceGoverned
    && !isPetGovernedServiceText(text)
    && !isPetGovernedDeclarativeText(text))
    best.set("clinics:general-health", {
      sector: "clinics", cluster: "general-health",
      conceptId: "blood-tests", term: "health screening",
      score: 3,
    });
  /* Declarative subject frame (fix-loop22 Slice A):
     clinic examines / rooms sleep / cafe bakes /
     apartments feature / agency values / trainer
     programmes hints its ONE pack at context
     strength, outranking a subphrase hint inside
     the object (sea views -> hotels) — the subject
     governs the clause sector. */
  // Breakfast compound bare hint (fix-loop22 A):
  // a multi-token breakfast compound in both meal
  // packs hints hotels at context strength, over a
  // restaurants modifier subphrase (vegan breakfast
  // tied vegan 3 vs breakfast compound 3). Standalone
  // space context above still wins restaurants.
  if (!standaloneDiningSpans(tokens).length)
    for (const match of best.values())
      if (match.sector === "hotels"
        && match.term.includes("breakfast")
        && match.term.includes(" ")
        && breakfastCompoundTerms().has(match.term))
        match.score = Math.max(match.score, 4);
  for (const span of declarativeServiceSpans(tokens)) {
    if (span.sector === "clinics" && hospiceGoverned)
      continue;
    const key = `${span.sector}:${span.cluster}`;
    const prior = best.get(key);
    if (!prior || prior.score < 4)
      best.set(key, {
        sector: span.sector, cluster: span.cluster,
        conceptId: span.conceptId, term: span.term,
        score: 4,
      });
  }
  return [...best.values()].map(
    ({ sector, cluster, conceptId, term, score }) => ({
      sector, cluster, conceptId, term, score,
    }));
}

let packPhraseTermCache: string[][] | undefined;
function packPhraseTermTokens(): string[][] {
  packPhraseTermCache ??= dedupeTerms(
    Object.values(TERMINOLOGY_PACKS).flatMap((pack) =>
      pack.concepts.flatMap((concept) => concept.terms)))
    .map((term) => termTokens(term));
  return packPhraseTermCache;
}
/** Whole value is exactly one terminology-pack concept term
 *  under shared morphology normalisation (any sector):
 *  "clear-aligners", "chemical peels", "teethwhitening",
 *  "roomservice", "fish & chips", "bed & breakfast",
 *  "clean & polish" are the canonical pack phrases. */
let packPhraseIndexCache: Map<string, string[][]> | undefined;
function exactPackTermCandidates(
  tokens: string[], terms: string[][],
  cache: Map<string, string[][]>,
): string[][] {
  if (!cache.size) {
    for (const term of terms) {
      const first = singularizeTermToken(term[0]!);
      const keys = new Set([first]);
      for (let n = 3; n < first.length; n += 1)
        keys.add(first.slice(0, n));
      for (const key of keys) {
        const bucket = cache.get(key) ?? [];
        bucket.push(term);
        cache.set(key, bucket);
      }
    }
  }
  const value0 = singularizeTermToken(tokens[0]!);
  const candidates = new Set<string[]>(cache.get(value0) ?? []);
  for (let n = 1; n < value0.length; n += 1)
    for (const term of cache.get(value0.slice(0, n)) ?? [])
      if (value0.startsWith(singularizeTermToken(term[0]!)))
        candidates.add(term);
  return [...candidates].filter((term) =>
    matchTermTokensAt(tokens, 0, term) === tokens.length);
}
export function isCanonicalPackTermPhrase(value = ""): boolean {
  const tokens = termTokens(value);
  if (!tokens.length) return false;
  packPhraseIndexCache ??= new Map();
  return exactPackTermCandidates(
    tokens, packPhraseTermTokens(), packPhraseIndexCache).length > 0;
}
/** Token count of the longest exact canonical pack term the
 *  whole value equals under morphology (0 = not exact). A
 *  hyphenated/glued surface form of a multi-token term
 *  ("apartment-for-sale", "penthouse-apartments",
 *  "inroom dining") is the multi-token canonical phrase,
 *  never a lone-token fragment (fix-loop14 Slice A clean-list
 *  hyphen parity). */
export function canonicalPackTermTokenCount(value = ""): number {
  const tokens = termTokens(value);
  if (!tokens.length) return 0;
  packPhraseIndexCache ??= new Map();
  return Math.max(0, ...exactPackTermCandidates(
    tokens, packPhraseTermTokens(), packPhraseIndexCache)
    .map((term) => term.length));
}
/** Whole value is exactly one service-concept pack term
 *  (any sector, morphology): single-token services
 *  ("keratin", "balayage", "zumba") clean as services even
 *  where a product-token heuristic would reject them;
 *  identity/generic terms ("hotel", "experiences") do not. */
let servicePhraseCache: string[][] | undefined;
let servicePhraseIndexCache: Map<string, string[][]> | undefined;
export function isCanonicalPackServiceTermPhrase(
  value = "",
): boolean {
  const tokens = termTokens(value);
  if (!tokens.length) return false;
  servicePhraseCache ??= dedupeTerms(
    Object.keys(TERMINOLOGY_PACKS)
      .flatMap((sector) => packServiceTerms(sector)))
    .map((term) => termTokens(term));
  servicePhraseIndexCache ??= new Map();
  return exactPackTermCandidates(
    tokens, servicePhraseCache, servicePhraseIndexCache).length > 0;
}
/** Sectors whose pack contains the exact canonical term
 *  (whole value, morphology). Conjunction admission requires
 *  every side canonical in ONE shared sector, so a
 *  cross-sector conjunction never cleans as one service. */
export function canonicalPackTermSectors(value = ""): string[] {
  const tokens = termTokens(value);
  if (!tokens.length) return [];
  return Object.values(TERMINOLOGY_PACKS)
    .filter((pack) => pack.concepts.some((concept) =>
      concept.terms.some((term) =>
        matchTermTokensAt(tokens, 0, termTokens(term))
          === tokens.length)))
    .map((pack) => pack.sector);
}
/** Multi-token identity-concept terms (non-service concepts:
 *  "hair and beauty", "dental clinic", "property sales",
 *  "rooms and suites"). Resolver sector/cluster identity
 *  evidence only — generic as a service everywhere else. */
let identityPhraseCache: string[] | undefined;
export function canonicalIdentityTermPhrases(): string[] {
  identityPhraseCache ??= dedupeTerms(
    Object.values(TERMINOLOGY_PACKS).flatMap((pack) =>
      pack.concepts.filter((concept) => !concept.service)
        .flatMap((concept) => concept.terms)))
    .filter((term) => termTokens(term).length >= 2);
  return identityPhraseCache;
}
/* Split-junk parity (fix-loop12 A, structural fix-loop13 A):
   a conjunction/list split whose one side is an exact pack
   service and whose other side is a lone nonsense token
   ("spray tan and junkword", "hot yoga and junkword",
   "pilates & junkword", every separator, either order) is a
   fragment whole — sector-agnostic cleaning/junk surfaces
   must not launder the clean side or keep the junk side as a
   service. A canonical "&" phrase is one side, never split
   junk itself ("fish & chips", "bed & breakfast", "clean &
   polish", "lash & brow", "rooms and suites" are whole pack
   phrases), but beside a junk side it still residuals
   ("fish & chips and junkword"). A longer extraction list
   with no exact two-side split cleans per-part instead.
   OLD PATH DISABLED: clean/junk surfaces split on ,;/- only
   and kept both sides; then exactly-two-parts only, so a
   canonical &-phrase plus junk (three split parts) and
   fitness terms absent from the pack (hot yoga, pilates)
   were admitted to the clean list (QA 9270369 split junk
   30/36, fitness junk admitted). */
export function hasCanonicalSplitJunk(
  value = "",
  isCommonWord: (token: string) => boolean = () => false,
): boolean {
  const trimmed = value.trim();
  if (!trimmed || isCanonicalPackTermPhrase(trimmed))
    return false;
  const separator = /\s+(?:and|or)\s+|\s*[&+/,;]\s*|\s+[-–—]\s+/gi;
  for (const match of trimmed.matchAll(separator)) {
    const left = trimmed.slice(0, match.index).trim();
    const right = trimmed
      .slice((match.index ?? 0) + match[0].length).trim();
    if (!left || !right) continue;
    for (const [service, other] of [[left, right],
      [right, left]] as const) {
      if (!isCanonicalPackTermPhrase(service)) continue;
      const tokens = termTokens(other);
      if (tokens.length === 1 && tokens[0]!.length >= 3
        && !isCommonWord(tokens[0]!)
        && !isCanonicalPackTermPhrase(other))
        return true;
    }
  }
  return false;
}
