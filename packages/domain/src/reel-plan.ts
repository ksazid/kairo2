/**
 * Native Reels plan (saleable backlog P0-1 / P0-2), free-first.
 *
 * A Reel plan is the licence + production record stored beside the caption
 * in the exact approved version's content JSON (the same shape alt text
 * already uses; publishers extract only the caption). It records which
 * audio lane was chosen and why it is legal — it never contains audio.
 *
 * Honesty rules:
 * - No trending data is invented. The manual-attach lane records the exact
 *   audio a human found in Instagram; Kairo does not claim it is trending.
 * - The Meta Sound Collection lane is only usable through Facebook Login
 *   (Meta Audio API). Instagram-Login accounts get a reconnect explanation,
 *   never a picker that silently publishes silent or wrong audio.
 * - Chart/trending songs are never downloaded or baked in. The only lanes
 *   that put sound in the file are original audio and licensed stock with
 *   a recorded licence ID.
 */

export type ReelAudioLaneId =
  | "meta-sound-collection"
  | "original"
  | "licensed-stock"
  | "manual-trend-attach"
  | "trend-format-cleared";

export type ReelTemplateId =
  | "offer"
  | "before-after"
  | "testimonial"
  | "menu-product"
  | "myth-bust";

export type ReelAuthMethod = "facebook-login" | "instagram-login" | "provider-native";

export type ReelAudioLane = {
  id: ReelAudioLaneId;
  label: string;
  /** Plain en-GB licence summary shown before approval. */
  licence: string;
  /** Whether this lane can be used in ads, as far as Kairo can state. */
  adsEligible: "check-track" | "yes-with-licence" | "original-yours" | "no";
  adsLabel: string;
  requiresFacebookLogin: boolean;
  /** Sound is baked into the uploaded file (vs attached by Meta / by hand). */
  bakedIn: boolean;
  instruction: string;
};

export const REEL_AUDIO_LANES: readonly ReelAudioLane[] = [
  {
    id: "original",
    label: "Original audio",
    licence: "Your own voice, ambient sound or music you made. Name it so it is credited as original audio.",
    adsEligible: "original-yours",
    adsLabel: "Ads: yours to use",
    requiresFacebookLogin: false,
    bakedIn: true,
    instruction: "Record voiceover or keep the footage sound, then name the original audio below.",
  },
  {
    id: "meta-sound-collection",
    label: "Meta Sound Collection",
    licence: "Meta's cleared catalogue, attached by Meta at publish time via the Audio API — never baked into your file.",
    adsEligible: "check-track",
    adsLabel: "Ads: check the track badge",
    requiresFacebookLogin: true,
    bakedIn: false,
    instruction: "Pick the track in Meta's picker when it is connected; record its title and artist here so the approved version shows exactly what will play.",
  },
  {
    id: "manual-trend-attach",
    label: "Trend sound — attach in Instagram",
    licence: "A trending sound a human adds inside the Instagram app. Kairo never downloads or bakes in chart songs.",
    adsEligible: "no",
    adsLabel: "Ads: not eligible",
    requiresFacebookLogin: false,
    bakedIn: false,
    instruction: "Kairo prepares the Reel, caption and exact audio instruction; a person adds the sound in Instagram before posting.",
  },
  {
    id: "trend-format-cleared",
    label: "Trend format, cleared track",
    licence: "Copy the trend's format, hook and beat — with a cleared track of a similar tempo instead of the chart song.",
    adsEligible: "check-track",
    adsLabel: "Ads: depends on cleared track",
    requiresFacebookLogin: false,
    bakedIn: true,
    instruction: "Note the format you are copying and the cleared track you will use instead.",
  },
  {
    id: "licensed-stock",
    label: "Licensed stock music",
    licence: "Stock music under a licence you hold. The licence ID is stored on the approved version.",
    adsEligible: "yes-with-licence",
    adsLabel: "Ads: per your licence",
    requiresFacebookLogin: false,
    bakedIn: true,
    instruction: "Add the track and licence ID from your stock library before approval.",
  },
] as const;

export type ReelTemplate = {
  id: ReelTemplateId;
  label: string;
  niches: string;
  hook: string;
  shotList: readonly string[];
  pacing: string;
  ctaEndCard: string;
  cover: string;
};

export const REEL_TEMPLATES: readonly ReelTemplate[] = [
  {
    id: "offer",
    label: "Offer",
    niches: "Salons, clinics, local services, D2C",
    hook: "“[Offer] until [date] — here is exactly what is included.”",
    shotList: [
      "Face or hands to camera stating the offer in the first 2 seconds",
      "The service/product being done or used, close up",
      "Price or package card held to camera (only facts you can publish)",
      "One proof shot: finished result, busy diary, packed order",
      "End card: how to book or buy, with the deadline",
    ],
    pacing: "7–15s. Cut every 1–2 seconds; offer on screen from frame one.",
    ctaEndCard: "“DM [keyword] / tap the link — ends [date].” Hold 2 seconds.",
    cover: "Offer text large over the clearest result shot; no small print.",
  },
  {
    id: "before-after",
    label: "Before / after",
    niches: "Salon, clinic, home services, fitness",
    hook: "“Watch this [problem] become [result].”",
    shotList: [
      "Before state, same angle you will end on",
      "Hands/process shot — the work happening",
      "Midpoint detail close-up",
      "After state from the identical angle",
      "End card: who it is for + how to book",
    ],
    pacing: "15s. Before 2s, process 8s, after held 3s so people can compare.",
    ctaEndCard: "“Want this result? DM [keyword].”",
    cover: "Split before/after frame with 3–5 word hook text.",
  },
  {
    id: "testimonial",
    label: "Testimonial",
    niches: "Coaching, clinics, trades, agencies",
    hook: "“I was [problem]. Then [specific change].” — in the customer's words, with permission.",
    shotList: [
      "Customer to camera: the problem they had",
      "B-roll of the service/product in use while they talk",
      "Customer: the specific result (only what they actually said)",
      "You or your team nodding/working — trust shot",
      "End card: “Your turn — DM [keyword].”",
    ],
    pacing: "15–30s. Captions on every phrase; cut pauses, keep natural speech.",
    ctaEndCard: "One action only: DM, call or book link.",
    cover: "Customer mid-sentence with their strongest 4 words as text.",
  },
  {
    id: "menu-product",
    label: "Menu / product",
    niches: "Restaurants, cafés, D2C, retail",
    hook: "“The [dish/product] everyone orders twice.”",
    shotList: [
      "Finished dish/product hero shot, steam/movement if possible",
      "Making-of: hands, pan, unboxing — sound on",
      "Texture close-up (pull, pour, crunch, fit)",
      "Price + where, said out loud and on screen",
      "End card: location / order link / opening hours",
    ],
    pacing: "7–15s. First frame must be the finished product, not the kitchen door.",
    ctaEndCard: "“[Place], open [hours] — save this for your next visit.”",
    cover: "Hero shot with dish/product name in 3–5 words.",
  },
  {
    id: "myth-bust",
    label: "Myth-bust",
    niches: "Property, clinics, finance, coaching",
    hook: "“Stop believing [myth] — here is what actually happens.”",
    shotList: [
      "To camera: state the myth plainly in 2 seconds",
      "Show the evidence: document, room, tool, screen (no private data)",
      "Explain the real rule in one sentence",
      "What to do instead — one concrete step",
      "End card: “Questions? DM [keyword].”",
    ],
    pacing: "15–30s. One myth only; captions carry the explanation for silent viewers.",
    ctaEndCard: "Save/share prompt + one contact action. No medical/financial promises.",
    cover: "“[Myth]?” crossed out over your face or the property/clinic.",
  },
] as const;

export const REEL_DURATIONS = [7, 15, 30] as const;

export type ReelChecklist = {
  hookInFirstTwoSeconds: boolean;
  coverFrameChosen: boolean;
  captionsReadable: boolean;
  footageConsent: boolean;
  audioChecked: boolean;
};

export const REEL_CHECKLIST_ITEMS: readonly { key: keyof ReelChecklist; label: string; hint: string }[] = [
  { key: "hookInFirstTwoSeconds", label: "Hook lands in the first 2 seconds", hint: "Text and picture both say why to keep watching, muted." },
  { key: "coverFrameChosen", label: "Cover frame chosen", hint: "Clear subject, 3–5 word title, nothing important at the edges." },
  { key: "captionsReadable", label: "On-screen captions readable", hint: "3–5 words per phrase, inside the safe zone, checked on a phone." },
  { key: "footageConsent", label: "I have permission for this footage", hint: "Anyone recognisable in it agreed to be posted." },
  { key: "audioChecked", label: "Audio lane checked", hint: "Licence lane above is the sound that will actually play." },
] as const;

export type ReelPlan = {
  audioLane: ReelAudioLaneId;
  /** Track title / original-audio name / exact trend audio name. */
  trackTitle: string;
  trackArtist: string;
  /** Meta audio ID or stock catalogue ID, when known. */
  trackId: string;
  /** Required for licensed-stock. */
  licenceId: string;
  /** Instagram audio link for manual attach, when known. */
  audioLink: string;
  /** 0–100. Applied when Meta attaches audio; guidance otherwise. */
  musicVolume: number;
  videoVolume: number;
  templateId: ReelTemplateId | "";
  durationSeconds: number;
  /** First-2-seconds on-screen hook text. */
  hookText: string;
  /** Editable on-screen caption text (not the post caption). */
  overlayCaptions: string;
  checklist: ReelChecklist;
};

export const EMPTY_REEL_PLAN: ReelPlan = {
  audioLane: "original",
  trackTitle: "",
  trackArtist: "",
  trackId: "",
  licenceId: "",
  audioLink: "",
  musicVolume: 70,
  videoVolume: 100,
  templateId: "",
  durationSeconds: 15,
  hookText: "",
  overlayCaptions: "",
  checklist: {
    hookInFirstTwoSeconds: false,
    coverFrameChosen: false,
    captionsReadable: false,
    footageConsent: false,
    audioChecked: false,
  },
};

const LANE_IDS = new Set(REEL_AUDIO_LANES.map((lane) => lane.id));
const TEMPLATE_IDS = new Set(REEL_TEMPLATES.map((template) => template.id));

function cleanText(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, limit) : "";
}

function cleanVolume(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, Math.round(number))) : fallback;
}

/** Validate/sanitise anything read back from stored content. Never throws. */
export function normalizeReelPlan(input: unknown): ReelPlan {
  const record = input && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown> : {};
  const checklist = record.checklist && typeof record.checklist === "object"
    ? record.checklist as Record<string, unknown> : {};
  const duration = typeof record.durationSeconds === "number" ? record.durationSeconds : Number(record.durationSeconds);
  return {
    audioLane: LANE_IDS.has(record.audioLane as ReelAudioLaneId)
      ? record.audioLane as ReelAudioLaneId : EMPTY_REEL_PLAN.audioLane,
    trackTitle: cleanText(record.trackTitle, 200),
    trackArtist: cleanText(record.trackArtist, 200),
    trackId: cleanText(record.trackId, 200),
    licenceId: cleanText(record.licenceId, 200),
    audioLink: cleanText(record.audioLink, 500),
    musicVolume: cleanVolume(record.musicVolume, EMPTY_REEL_PLAN.musicVolume),
    videoVolume: cleanVolume(record.videoVolume, EMPTY_REEL_PLAN.videoVolume),
    templateId: TEMPLATE_IDS.has(record.templateId as ReelTemplateId)
      ? record.templateId as ReelTemplateId : "",
    durationSeconds: (REEL_DURATIONS as readonly number[]).includes(duration) ? duration : 15,
    hookText: cleanText(record.hookText, 120),
    overlayCaptions: cleanText(record.overlayCaptions, 2_000),
    checklist: {
      hookInFirstTwoSeconds: checklist.hookInFirstTwoSeconds === true,
      coverFrameChosen: checklist.coverFrameChosen === true,
      captionsReadable: checklist.captionsReadable === true,
      footageConsent: checklist.footageConsent === true,
      audioChecked: checklist.audioChecked === true,
    },
  };
}

export function reelLane(id: ReelAudioLaneId): ReelAudioLane {
  return REEL_AUDIO_LANES.find((lane) => lane.id === id) ?? REEL_AUDIO_LANES[0]!;
}

export function reelTemplate(id: ReelTemplateId | ""): ReelTemplate | undefined {
  return REEL_TEMPLATES.find((template) => template.id === id);
}

export type ReelLaneHealth = {
  state: "ready" | "reconnect-facebook" | "connection-unknown" | "manual-step";
  message: string;
};

/**
 * Connection health for the chosen lane. Meta's Audio API needs Facebook
 * Login; an Instagram-Login connection cannot attach Sound Collection
 * audio, and Kairo must say so instead of publishing silent.
 */
export function reelLaneHealth(plan: ReelPlan, authMethod?: ReelAuthMethod): ReelLaneHealth {
  const lane = reelLane(plan.audioLane);
  if (lane.id === "manual-trend-attach") {
    return {
      state: "manual-step",
      message: "Manual step: a person adds this sound in the Instagram app. Do not auto-publish this Reel expecting the trend sound to be there.",
    };
  }
  if (!lane.requiresFacebookLogin) {
    return { state: "ready", message: "This lane works with your current connection — the sound is in the file or added by hand." };
  }
  if (authMethod === "facebook-login") {
    return { state: "ready", message: "Connected via Facebook Login, so Meta can attach Sound Collection audio at publish time." };
  }
  if (authMethod === "instagram-login") {
    return {
      state: "reconnect-facebook",
      message: "This account is connected via Instagram Login. Meta's audio catalogue needs Facebook Login — reconnect via Facebook in Settings, or choose original / manual-attach audio. Kairo will not silently publish this Reel silent.",
    };
  }
  return {
    state: "connection-unknown",
    message: "Meta's audio catalogue needs a Facebook Login connection. Check Settings: if this account connected via Instagram Login, reconnect via Facebook or choose another lane.",
  };
}

export type ReelPlanIssue = { severity: "blocker" | "advice"; message: string };

/** Deterministic checks only — nothing here claims a sound is trending. */
export function reelPlanIssues(plan: ReelPlan, authMethod?: ReelAuthMethod): ReelPlanIssue[] {
  const issues: ReelPlanIssue[] = [];
  const health = reelLaneHealth(plan, authMethod);
  if (health.state === "reconnect-facebook") issues.push({ severity: "blocker", message: health.message });
  if (plan.audioLane === "licensed-stock" && !plan.licenceId.trim()) {
    issues.push({ severity: "blocker", message: "Add the stock licence ID — licensed music cannot be approved without its licence recorded." });
  }
  if (plan.audioLane === "manual-trend-attach" && !plan.trackTitle.trim()) {
    issues.push({ severity: "blocker", message: "Name the exact Instagram audio to attach, so the person posting can find the same sound." });
  }
  if (plan.audioLane === "meta-sound-collection" && !plan.trackTitle.trim()) {
    issues.push({ severity: "advice", message: "Record the Sound Collection track title (and ID if you have it) so the approved version shows what will play." });
  }
  if (plan.audioLane === "original" && !plan.trackTitle.trim()) {
    issues.push({ severity: "advice", message: "Name your original audio so it is credited to you when others reuse it." });
  }
  if (plan.audioLink.trim() && !/^https:\/\/(?:www\.)?instagram\.com\//i.test(plan.audioLink.trim())) {
    issues.push({ severity: "advice", message: "The audio link does not look like an Instagram link — check it opens the right sound." });
  }
  if (!plan.hookText.trim()) {
    issues.push({ severity: "advice", message: "Add the first-2-seconds hook text — most viewers decide muted." });
  } else if (plan.hookText.trim().split(/\s+/).length > 8) {
    issues.push({ severity: "advice", message: "Hook text is long for 2 seconds — aim for 8 words or fewer on screen." });
  }
  if (!plan.overlayCaptions.trim()) {
    issues.push({ severity: "advice", message: "Add on-screen captions — silent autoplay is the default." });
  }
  if (!plan.templateId) {
    issues.push({ severity: "advice", message: "Pick a template for a shot list and pacing, or keep filming free-form." });
  }
  const unchecked = REEL_CHECKLIST_ITEMS.filter((item) => !plan.checklist[item.key]);
  if (unchecked.length) {
    issues.push({ severity: "advice", message: `Checklist: ${unchecked.map((item) => item.label.toLowerCase()).join("; ")}.` });
  }
  return issues;
}

/**
 * Split on-screen caption text into readable phrases of 3–5 words,
 * respecting sentence breaks. This is the burned-in caption plan; the
 * text stays editable and nothing is transcribed or paid for.
 */
export function captionPhrases(text: string, maxWords = 5): string[] {
  const limit = Math.min(8, Math.max(2, Math.round(maxWords) || 5));
  const phrases: string[] = [];
  for (const sentence of text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+|\n+/)) {
    const words = sentence.trim().split(/\s+/).filter(Boolean);
    for (let index = 0; index < words.length; index += limit) {
      const chunk = words.slice(index, index + limit);
      // Avoid a trailing 1–2 word orphan by borrowing from the previous chunk.
      if (chunk.length <= 2 && phrases.length && index > 0) {
        phrases[phrases.length - 1] = `${phrases[phrases.length - 1]} ${chunk.join(" ")}`;
      } else if (chunk.length) {
        phrases.push(chunk.join(" "));
      }
    }
  }
  return phrases;
}

export const CAPTION_SAFE_ZONE =
  "Keep captions in the middle band of the frame: clear of the top profile row and the bottom caption, buttons and progress bar. Large text, high contrast, 3–5 words at a time.";

/** Copy-paste package for the manual-attach trend workflow (<2 minutes). */
export function manualAttachPackage(plan: ReelPlan, caption: string): string {
  const lines = [
    "Post this Reel in Instagram and attach this exact audio:",
    `Audio: ${plan.trackTitle.trim() || "(name the audio in Kairo first)"}${plan.trackArtist.trim() ? ` — ${plan.trackArtist.trim()}` : ""}`,
  ];
  if (plan.audioLink.trim()) lines.push(`Audio link: ${plan.audioLink.trim()}`);
  lines.push(
    `Volumes: music ${plan.musicVolume}, original/video ${plan.videoVolume}.`,
    "Steps: upload the video → tap the music note → search the audio above (or open the link) → set volumes → paste the caption → post.",
    "",
    "Caption:",
    caption.trim(),
  );
  return lines.join("\n");
}
