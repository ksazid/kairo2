import http from "node:http";

const PORT = Number(process.env.KAIRO_E2E_STUB_PORT ?? 4189);
// 3s 270x480 VP9 WebM (Playwright Chromium has no H.264): 0.6s black, then orange.
const PREVIEW_REEL_WEBM_BASE64 = "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAULEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEnTbuMU6uEHFO7a1OsggT17AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAyV0GNTGF2ZjYyLjEyLjEwMkSJiECncAAAAAAAFlSua8quAQAAAAAAAEHXgQFzxYg7v4JiOxq2vpyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAX14QDgkrCCAQ66ggHgmoECVbCEVbmBARJUw2dAgHNzoGPAgGfImkWjh0VOQ09ERVJEh41MYXZmNjIuMTIuMTAyc3PaY8CLY8WIO7+CYjsatr5nyKVFo4dFTkNPREVSRIeYTGF2YzYyLjI4LjEwMiBsaWJ2cHgtdnA5Z8ihRaOIRFVSQVRJT05Eh5MwMDowMDowMy4wMDAwMDAwMDAAH0O2dUNC54EAo7WBAACAgkmDQgAQ0B32ADgkHBiCAABwYfYwAo8AAGcJzuJ3HLwKWFbjZPv5YVuNk+/+UOR+AKObgQBkAIYAQJKcAFBAAAYmrCVpAABeKqFvoT6Ao5iBAMgAhgBAkpwAWAAAAyAAAF4qoW+hPoCjmIEBLACGAECSnABPYAADIAAAXiqhb6E+gKOYgQGQAIYAQJKcAE4gAAMgAABeKqFvoT6Ao5iBAfQAhgBAkpwATWAAAyAAAF4qoW+hPoCjq4ECWACGAECSnABMoAAHYQYh17QAAACopAAIMXIOzfHjKPfJhWGrlTd4lACjmIECvACGAECSnABMAAADIAAAXiqhb6E+gKOYgQMgAIYAQJKcAEsAAAMgAABeKqFvoT6Ao5iBA4QAhgBAkpwASeAAAyAAAF4qoW+hPoCjmIED6ACGAMCSnABFYAADIAAAXiqhb6E+gKOYgQRMAIYAQJKcAEjAAAMgAABeKqFvoT6Ao5iBBLAAhgBAkpwAR6AAAyAAAF4qoW+hPoCjmIEFFACGAECSnABHAAADIAAAXiqhb6E+gKOYgQV4AIYAQJKcAEZgAAMgAABeKqFvoT6Ao5iBBdwAhgBAkpwARcAAAyAAAF4qoW+hPoCjmIEGQACGAECSnABFQAADIAAAXiqhb6E+gKOYgQakAIYAQJKcAETgAAMgAABeKqFvoT6Ao5iBBwgAhgBAkpwARGAAAyAAAF4qoW+hPoCjmIEHbACGAECSnABEAAADIAAAXiqhb6E+gKOYgQfQAIYAwJKcAEIAAAMgAABeKqFvoT6Ao5iBCDQAhgBAkpwAQ6AAAyAAAF4qoW+hPoCjmIEImACGAECSnABDQAADIAAAXiqhb6E+gKOYgQj8AIYAQJKcAEMAAAMgAABeKqFvoT6Ao5iBCWAAhgBAkpwAQsAAAyAAAF4qoW+hPoCjmIEJxACGAECSnABCgAADIAAAXiqhb6E+gKOYgQooAIYAQJKcAEJAAAMgAABeKqFvoT6Ao5iBCowAhgBAkpwAQgAAAyAAAF4qoW+hPoCjmIEK8ACGAECSnABB4AADIAAAXiqhb6E+gKOYgQtUAIYAQJKcAEHAAAMgAABeKqFvoT6AHFO7a5G7j7OBALeK94EB8YIBrfCBAw==";
const PREVIEW_REEL_SQUARE_WEBM_BASE64 = "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAANREU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggElTbuMU6uEHFO7a1OsggM77AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAyV0GNTGF2ZjYyLjEyLjEwMkSJiECncAAAAAAAFlSua8iuAQAAAAAAAD/XgQFzxYiKCogIdORi2JyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAvrwgDgkLCB8LqB8JqBAlWwhFW5gQESVMNnQIBzc6BjwIBnyJpFo4dFTkNPREVSRIeNTGF2ZjYyLjEyLjEwMnNz2mPAi2PFiIoKiAh05GLYZ8ilRaOHRU5DT0RFUkSHmExhdmM2Mi4yOC4xMDIgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDMuMDAwMDAwMDAwAB9DtnVBiueBAKOogQAAgIJJg0IADvAO9gA4JBwYQgAAUGH2MAAAZxsUzSd3FosYTqN+gKOWgQDIAIYAQJKcAElAAAMgAABaM+hyUKOWgQGQAIYAQJKcAFCgAAMgAABaM+hyUKOjgQJYAIYAQJKcAEugAAdhBiHXtAAAAGdOAANji3GzTa8GJUCjloEDIACGAECSnABKoAADIAAAWjPoclCjloED6ACGAECSnABJgAADIAAAWjPoclCjloEEsACGAECSnABIYAADIAAAWjPoclCjloEFeACGAECSnABHgAADIAAAWjPoclCjloEGQACGAECSnABGwAADIAAAWjPoclCjloEHCACGAECSnABGQAADIAAAWjPoclCjloEH0ACGAMCSnABDQAADIAAAWjPoclCjloEImACGAECSnABFwAADIAAAWjPoclCjloEJYACGAECSnABFQAADIAAAWjPoclCjloEKKACGAECSnABE4AADIAAAWjPoclCjloEK8ACGAECSnABEYAADIAAAWjPoclAcU7trkbuPs4EAt4r3gQHxggGr8IED";
const PREVIEW_REEL_LANDSCAPE_WEBM_BASE64 = "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAANREU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEmTbuMU6uEHFO7a1OsggM77AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjIuMTIuMTAyV0GNTGF2ZjYyLjEyLjEwMkSJiECncAAAAAAAFlSua8muAQAAAAAAAEDXgQFzxYjcLddxHT3lZpyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAvrwgDgkbCCAUC6gbSagQJVsIRVuYEBElTDZ0CAc3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2Mi4xMi4xMDJzc9pjwItjxYjcLddxHT3lZmfIpUWjh0VOQ09ERVJEh5hMYXZjNjIuMjguMTAyIGxpYnZweC12cDlnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAzLjAwMDAwMDAwMAAfQ7Z1QYnngQCjqIEAAICCSYNCABPwCzYAOCQcGEIAAFBh9jAAAGcbFM0ndxam67fTRACjloEAyACGAECSnABJQAADIAAAWjUXrhCjloEBkACGAECSnABRIAADIAAAWjUXrhCjooECWACGAECSnABLwAAHYQYh17QAAACcDAAIOvHhcNg0VwCjloEDIACGAECSnABKwAADIAAAWjUXrhCjloED6ACGAECSnABJwAADIAAAWjUXrhCjloEEsACGAECSnABIoAADIAAAWjUXrhCjloEFeACGAECSnABHgAADIAAAWjUXrhCjloEGQACGAECSnABG4AADIAAAWjUXrhCjloEHCACGAECSnABGQAADIAAAWjUXrhCjloEH0ACGAMCSnABDQAADIAAAWjUXrhCjloEImACGAECSnABFwAADIAAAWjUXrhCjloEJYACGAECSnABFQAADIAAAWjUXrhCjloEKKACGAECSnABE4AADIAAAWjUXrhCjloEK8ACGAECSnABEYAADIAAAWjUXrhAcU7trkbuPs4EAt4r3gQHxggGs8IED";
const workspace = { id: "ws-1", name: "Kairo E2E", role: "owner" };
const brands = [{ id: "brand-1", name: "Acme" }];

const baseOpportunities = [
  {
    id: "opp-ai",
    title: "AI workflows your team can use this week",
    rationale: "Useful operational guidance fits the Brand audience.",
    whyNow: "Teams are actively looking for practical AI workflows.",
    developmentDirection: "Turn the trend into a concise carousel with actionable examples.",
    status: "new",
    // Production-like long source titles: the preview Sources list must use
    // the card's text column, not collapse into the number column.
    evidenceSources: [
      {
        id: "src-photobooks",
        title: "Photobooks of the Year, 2026 – as nominated by the V&A Photography team",
        summary: "Photobooks of the Year, 2026 – as nominated by the V&A Photography team, with the full shortlist and judges' notes for every category.",
        sourceUrl: "https://example.com/photobooks-of-the-year-2026",
        publisher: "V&A Blog",
        publishedAt: "2026-12-11T09:00:00Z",
        retrievedAt: "2026-12-11T10:00:00Z",
        provider: "e2e"
      },
      {
        id: "src-riders",
        title: "Rider-generated photo journals: what community submissions teach small brands about memorable stops",
        summary: "Owners submit two or three high-quality images with brief, plain-spoken captions of memorable stops.",
        sourceUrl: "https://example.com/rider-photo-journals",
        publisher: "Example Review",
        publishedAt: "2026-12-10T09:00:00Z",
        retrievedAt: "2026-12-11T10:00:00Z",
        provider: "e2e"
      }
    ],
    scores: { relevance: 0.94, audienceFit: 0.92, overall: 0.93 },
    details: {
      recommendedFormat: "carousel",
      recommendedChannel: "instagram",
      targetAudience: "Operations teams",
      objective: "Educate",
      source: "Evidence"
    }
  },
  {
    id: "opp-trust",
    title: "How to build trust before customers compare providers",
    rationale: "Trust-building education aligns with the Brand position.",
    whyNow: "Comparison-led buyer journeys are increasing.",
    developmentDirection: "Create a practical proof-led post.",
    status: "saved",
    scores: { relevance: 0.87, audienceFit: 0.9, overall: 0.89 },
    details: {
      recommendedFormat: "image",
      recommendedChannel: "linkedin",
      targetAudience: "Prospective customers",
      objective: "Build trust",
      source: "Evidence"
    }
  }
];

const opportunityStatus = new Map(baseOpportunities.map((item) => [item.id, item.status]));
let creationStarted = false;
let plannedAssetCount;
let review = null;
let approval = null;
const commands = [];
const publishingRequests = [];
let lateMetricFixture = false;
let onboardingMode = "";
let onboardingDelay = false;
let onboardingCreates = 0;
// Opt-in journey tests run through one freshly added Brand rather than Acme.
let journeyBrandId;
let journeyHunterRan = false;
const onboardingSources = new Map();
let sectorReviewRequired = false;
let sectorReviewAlsoMissingAudience = false;
let activationUnavailable = false;
let richBrandBrain = false;
let firstWeekFixture = false;
const confirmedBrainFields = new Map();
let confirmedSector = null;
const brandKitVoice = new Map();
let campaignBookmarked = false;
const campaignAddedDrafts = new Map();
let hunterZeroResult = false;
let limitHomeOpportunities;
let secondCalendarCampaign = false;
let editorialEvidenceRequested = false;
let mediaDraft = false;
let contentItemsFixture = false;
let contentManyFixture = false;
let staleClaimDraft = false;
let uploadComplete = false;
let uploadReceived = false;
let pendingUpload = null;
let uploadedMedia = null;
let queueImmediatePublish = false;
const initialSources = [{ id: "src-1", type: "website", status: "active", title: "Public website", sourceUrl: "https://example.com/" }];
let brandSources = initialSources.map(source => ({ ...source }));
let metricRetryState;
const zeroDiagnostics = {
  stage: "quality-filter", fetchedCount: 12, scoredCount: 4, qualityFilteredCount: 4,
  rankingFilteredCount: 0, recordFilteredCount: 0, qualityExclusions: { "below-quality-floor": 4 },
};

let manualDraftState = null;
let matrixFixture = null;
let carouselTemplateFixture = null;
let creationBusy = false;
let creationStatusLost = false;
let creationPosts = 0;
let manualDraftRequests = [];

const teamFixtureCode = "Q".repeat(43);
let teamMemberOnly = false;
let directoryUnavailable;
let contentUnavailable = false;
let directoryFailuresRemaining;
let directoryFailuresServed = 0;
let directoryDelayMs = 0;
let directoryDelaysRemaining = 0;
let sandboxBilling = "off";
let presenterDraftFixture = null;
let presenterLastWrite = null;
let weeklyFixture = false;
let weeklyRetryCount = 0;
let weeklyBriefFixture = false;
let weeklyBriefStarted = false;
let weeklyBriefReads = 0;
let teamInvitations = [];
let alertPrefs = { approvalRequired: true, publishingFailed: true, connectionRequired: true };

function resetState() {
  weeklyFixture = false;
  brands[0].name = "Acme";
  weeklyRetryCount = 0;
  weeklyBriefFixture = false;
  weeklyBriefStarted = false;
  weeklyBriefReads = 0;
  brands.splice(1);
  teamMemberOnly = false;
  directoryUnavailable = undefined;
  contentUnavailable = false;
  directoryFailuresRemaining = undefined;
  directoryFailuresServed = 0;
  directoryDelayMs = 0;
  directoryDelaysRemaining = 0;
  sandboxBilling = "off";
  presenterDraftFixture = null;
  presenterLastWrite = null;
  teamInvitations = [];
  alertPrefs = { approvalRequired: true, publishingFailed: true, connectionRequired: true };
  for (const item of baseOpportunities) opportunityStatus.set(item.id, item.status);
  creationStarted = false;
  manualDraftState = null;
  matrixFixture = null;
  carouselTemplateFixture = null;
  manualDraftRequests = [];
  creationBusy = false;
  creationStatusLost = false;
  creationPosts = 0;
  plannedAssetCount = undefined;
  review = null;
  approval = null;
  commands.splice(0, commands.length);
  publishingRequests.length=0;
  lateMetricFixture=false;
  onboardingMode = "";
  onboardingDelay = false;
  onboardingCreates = 0;
  journeyBrandId = undefined;
  journeyHunterRan = false;
  onboardingSources.clear();
  sectorReviewRequired = false;
  sectorReviewAlsoMissingAudience = false;
  activationUnavailable = false;
  richBrandBrain = false;
  firstWeekFixture = false;
  confirmedBrainFields.clear();
  confirmedSector = null;
  brandKitVoice.clear();
  campaignBookmarked = false;
  campaignAddedDrafts.clear();
  hunterZeroResult = false;
  limitHomeOpportunities = undefined;
  secondCalendarCampaign = false;
  editorialEvidenceRequested = false;
  mediaDraft = false;
  contentItemsFixture = false;
  contentManyFixture = false;
  staleClaimDraft = false;
  uploadComplete = false;
  uploadReceived = false;
  pendingUpload = null;
  uploadedMedia = null;
  queueImmediatePublish = false;
  brandSources = initialSources.map(source => ({ ...source }));
  metricRetryState = undefined;
  versions = [version];
}

const campaign = {
  id: "campaign-ai",
  workspaceId: workspace.id,
  brandId: "brand-1",
  ideaId: "idea-ai",
  name: "AI Workflow Education",
  objective: "Educate operations teams with practical AI workflows",
  status: "draft",
  createdAt: "2026-10-02T00:00:00Z"
};

const asset = {
  id: "asset-ai",
  campaignId: campaign.id,
  channel: "instagram",
  format: "carousel",
  audience: "Operations teams",
  topic: "AI workflows your team can use this week",
  hookType: "practical-guide",
  cta: "Save this workflow guide",
  currentVersion: 1,
  status: "draft",
  createdAt: "2026-10-02T00:00:00Z"
};

const version = {
  id: "version-ai-1",
  assetId: asset.id,
  version: 1,
  content: JSON.stringify({
    caption: "Five practical AI workflows your operations team can use this week.",
    slides: [
      "Start with one repeatable task",
      "Define the input clearly",
      "Add a human review point",
      "Measure the result",
      "Keep the workflow if it saves time"
    ]
  }),
  actor: "ai",
  createdAt: "2026-10-02T00:00:00Z",
  libraryAssetRefs: [{ kind: "image", previewRef: "/malta-car.webp" }]
};

let versions = [version];
const TEST_UPLOAD_ID = "media-kai-07";
const uploadedImage = { id: TEST_UPLOAD_ID, name: "workflows.png", kind: "image", mimeType: "image/png", libraryId: "private-media", previewRef: "/malta-drive.webp" };
function currentUploadedMedia() { return uploadedMedia ?? uploadedImage; }
function latestVersion() { return versions.at(-1); }
function appendDraft(content, libraryAssetRefs) {
  const parent = latestVersion();
  const next = { ...parent, content, libraryAssetRefs, actor: "user", version: parent.version + 1, id: `version-ai-${parent.version + 1}` };
  versions.push(next);
  return next;
}

const account = {
  id: "channel-instagram-1",
  channel: "instagram",
  accountRef: "ig-acme",
  displayName: "Acme Instagram",
  capabilities: ["publish-image", "publish-carousel", "publish-reel", "publish-video"],
  status: "connected"
};

function opportunities() {
  return baseOpportunities.map((item) => ({ ...item, status: opportunityStatus.get(item.id) ?? item.status }));
}

function opportunitiesFor(brandId) {
  return brandId === (journeyBrandId ?? campaign.brandId) && (!journeyBrandId || journeyHunterRan) ? opportunities() : [];
}

function contentFixtureAssets() {
  const topics = [
    ["asset-long-post", "image", "Safety Gear Guide Featuring Dainese Smart Airbag for Duke Riders on Longer Weekend Rides"],
    ["asset-long-post-copy", "image", "Safety Gear Guide Featuring Dainese Smart Airbag for Duke Riders on Longer Weekend Rides"],
    ["asset-long-reel", "reel", "Duke 390 rider tip: look where you want to go on unfamiliar mountain roads"],
    ["asset-long-carousel", "carousel", "2026 KTM 390 Duke seat height: a dealer-visit checklist for shorter riders"],
    ["asset-reel-landscape", "reel", "Duke 390 rider tip: smooth inputs, steady ride on a landscape clip", "/preview-reel-landscape.webm"],
    ["asset-reel-square", "reel", "Duke 390 rider tip: plan your stops on a square clip", "/preview-reel-square.webm"],
    ["asset-draft-reel", "reel", "Duke 390 rider tip: check before you roll on a cold morning"],
  ];
  if (contentManyFixture) {
    for (let index = 1; index <= 24; index += 1) {
      topics.push([`asset-many-${index}`, index % 3 === 0 ? "reel" : index % 3 === 1 ? "image" : "carousel",
        `Rider note ${index}: a deliberately long title about steady throttle control on unfamiliar roads`]);
    }
  }
  return topics.map(([id, format, topic, previewPath]) => ({
    asset: { ...asset, id, format, topic, currentVersion: 12, createdAt: "2026-12-10T10:00:00Z" },
    versions: [{ ...version, id: `${id}-v12`, assetId: id, version: 12, content: "A longer caption first line that should ellipsise cleanly inside the card without pushing anything off-screen. Save this for your next ride.", libraryAssetRefs: format === "reel" ? [{ kind: "video", previewRef: `http://127.0.0.1:${PORT}${previewPath ?? "/preview-reel.webm"}` }] : format === "carousel" ? [] : version.libraryAssetRefs }],
  }));
}

function campaignDetail() {
  // contentItemsFixture mirrors production mobile cards: a long campaign
  // title/objective, no scheduled dates and no preview media (placeholder),
  // so layout geometry tests catch narrow-column/overlap regressions.
  return { saved: campaignBookmarked, campaign: { ...campaign, ...(contentItemsFixture ? { name: "DukeMan One-Stop Rides: One-stop Malta ride idea: Dingli Cliffs", objective: "Pick Dingli Cliffs as one possible stop and recognise the chapel landmark, without implying the route is suitable for every rider or every weather condition", plannedAssetCount: 1 } : {}), brandId: journeyBrandId ?? campaign.brandId, ...(manualDraftState?.format === "carousel" && !manualDraftState.claimId ? { ideaId: null } : {}), ...(plannedAssetCount === undefined ? {} : { plannedAssetCount }) }, assets: [{ asset: { ...asset, format: matrixFixture?.format ?? (staleClaimDraft ? "text" : manualDraftState?.format ?? (mediaDraft ? "image" : asset.format)), ...(manualDraftState?.title ? { topic: manualDraftState.title } : {}), ...(matrixFixture?.channel ? {channel:matrixFixture.channel} : staleClaimDraft ? { channel: "linkedin" } : {}), currentVersion: latestVersion().version }, versions: contentItemsFixture ? versions.map((entry) => ({ ...entry, libraryAssetRefs: [] })) : versions }, ...(contentItemsFixture ? contentFixtureAssets() : []), ...campaignAddedDrafts.values()] };
}

function liveMetricsFor(brandId) {
  if (brandId !== "brand-1") return [];
  const common = {
    publishedPostId: "post-ai",
    campaignId: campaign.id,
    assetId: asset.id,
    versionId: version.id,
    collectionWindow: "24h",
    collectionScheduledFor: "2026-10-01T12:00:00Z",
    collectionFreshness: "fresh",
    channel: "instagram",
    status: "available"
  };
  if (lateMetricFixture) return [
    { ...common, collectionFreshness:"delayed", name:"reach",capturedAt:"2026-10-01T14:00:00Z",value:0 },
    { ...common, collectionFreshness:"delayed", name:"impressions",capturedAt:"2026-10-01T14:00:00Z",status:"unavailable" },
  ];
  return [
    { ...common, name: "reach", capturedAt: "2026-09-30T12:00:00Z", value: 1200 },
    { ...common, name: "reach", capturedAt: "2026-10-01T12:00:00Z", value: 2000 },
    { ...common, name: "impressions", capturedAt: "2026-10-01T12:00:00Z", value: 2500 },
    { ...common, name: "likes", capturedAt: "2026-10-01T12:00:00Z", value: 160 },
    { ...common, name: "comments", capturedAt: "2026-10-01T12:00:00Z", value: 40 },
    { ...common, name: "saves", capturedAt: "2026-10-01T12:00:00Z", value: 80 },
    { ...common, name: "videoViews", capturedAt: "2026-10-01T12:00:00Z", value: 1500 }
  ];
}

function activation(brandId) {
  const setupMode = onboardingSources.get(brandId)?.mode;
  const sectorMissing = setupMode === "sector" || (brandId === "brand-1" && sectorReviewRequired && !confirmedSector);
  const needsAudience = brandId === "brand-1" && sectorReviewAlsoMissingAudience;
  const ready = (setupMode === "ready" || setupMode === "journey") || (brandId === "brand-1" && !sectorMissing && !needsAudience);
  const sector = confirmedSector ?? (sectorMissing ? null : firstWeekFixture ? "hospitality" : "ai-technology");
  return {
    brain: [
      ...(firstWeekFixture && brandId === "brand-1" ? [
        ["audience.primary","audience","Cake lovers in Malta"],
        ["identity.products-services","identity","Celebration cakes, pastries, coffee"],
      ].map(([fieldKey, section, value]) => confirmedBrainFields.get(fieldKey) ?? ({ fieldKey, section, value, state: "suggested", sourceIds: ["src-1"], version: 1, updatedAt: "2026-11-24T00:00:00Z" })) : []),
      ...(richBrandBrain && brandId === "brand-1" ? [
        ["audience.primary","audience","Families in Indiranagar"],["voice.tone","voice","Warm, direct, Hinglish"],
        ["content.pillars","content-strategy","Food, people, offers"],["content.preferred-topics","content-strategy","Menu, weekday lunch"],
        ["identity.language","identity","Hinglish, dish names in Hindi"],["voice.vocabulary","voice","Ghar jaisa khana; pet bhar, dil khush"],
        ["voice.prohibited-wording","voice","cheap, guaranteed, best in town"],["voice.examples","voice","Ghar jaisa khana, bina jhanjhat. Aaj ki thali ready hai."],
        ["identity.offers","identity","Weekday thali ₹249, 12–3pm"],["identity.geography","identity","Indiranagar, Bengaluru"],
        ["audience.pains","audience","Bland office lunch; long queues"],["audience.motivations","audience","Tastes like home; quick service"],
        ["content.terminology","content-strategy","Dal Tadka, Jeera Rice, Masala Chaas"],["content.competitors-watchlist","content-strategy","Two nearby lunch places"],
        ["content.visual-direction","content-strategy","Bright thali close-ups, natural light"],
      ].map(([fieldKey, section, value]) => ({ fieldKey, section, value, state: "confirmed", sourceIds: ["src-1"], version: 1, updatedAt: "2026-11-24T00:00:00Z" })) : []),
      ...(sector ? [{ fieldKey: "identity.sector-pack-id", section: "identity", value: sector, state: "confirmed", sourceIds: [], version: 1, updatedAt: "2026-11-24T00:00:00Z" }] : []),
      ...(brandKitVoice.has(brandId) ? [brandKitVoice.get(brandId)] : []),
    ],
    sources: setupMode ? (onboardingSources.get(brandId).sources ?? []) : brandSources,
    status: ready ? "ready-for-hunter" : "needs-enrichment",
    hunterReady: ready,
    sectorClassification: { status: sectorMissing ? "needs-confirmation" : "ready", ...(sector ? { sectorPackId: sector } : {}), candidatePackIds: ["ai-technology"], evidenceFieldKeys: ["content.pillars"], sourceIds: ["src-1"], reason: sectorMissing ? "Confirm the suggested brand sector before finding ideas." : "Owner-confirmed Brand sector." },
    readiness: {
      status: ready ? "ready" : "needs-review",
      score: ready ? 96 : 62,
      brandIntelligenceScore: ready ? 94 : 62,
      evidenceCoverage: ready ? 90 : 58,
      confidence: ready ? 0.95 : 0.62,
      gaps: sectorMissing ? (needsAudience ? ["sector", "audience"] : ["sector"]) : ready ? [] : needsAudience ? ["audience"] : ["audience", "positioning"]
    },
    completeness: { score: 100, knownGroups: 7, totalGroups: 7 },
    fields: [],
    weakFields: [],
    recommendedSources: [],
    evidenceSourceCount: 1,
    updatedAt: "2026-10-02T00:00:00Z",
    discoveryPlan: {
      schemaVersion: "1",
      workspaceId: workspace.id,
      brandId,
      revision: 1,
      planVersion: "plan-1",
      snapshotVersion: "snapshot-1",
      state: "initial",
      topics: [{
        id: "topic-1",
        name: "Practical AI workflows",
        priority: "High",
        audience: "Operations teams",
        entities: ["AI workflows", "automation"],
        sourceClasses: ["web"]
      }],
      excludedTopics: [],
      updatedAt: "2026-10-02T00:00:00Z"
    },
    discoveryRun: null,
    schedule: null
  };
}

function shouldFailDirectory(target) {
  if (directoryUnavailable !== target || directoryFailuresRemaining === 0) return false;
  if (directoryFailuresRemaining !== undefined) directoryFailuresRemaining--;
  directoryFailuresServed++;
  return true;
}

function send(res, status, body, headers = {}) {
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
    // The full journey reads the receipt after a polling delay and a hard reload.
    // Avoid reusing a loopback connection that the fixture may have just expired.
    ...(journeyBrandId ? { connection: "close" } : {}),
    ...headers
  });
  res.end(payload);
}

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return {}; }
}

function brandIdFrom(pathname) {
  return pathname.match(/^\/api\/v1\/brands\/([^/]+)/)?.[1] ?? "brand-1";
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const path = url.pathname;

  if (path === "/__e2e/weekly" && req.method === "POST") {
    weeklyFixture = true;
    weeklyBriefFixture = url.searchParams.get("brief") === "1";
    brands[0].name = "DukeMan Studio";
    return send(res, 200, { ok: true });
  }
  if (weeklyFixture && path === "/api/v1/brands/brand-1/channel-accounts" && req.method === "GET") {
    return send(res, 200, [{ id: "weekly-ig", channel: "instagram", displayName: "DukeMan · Instagram", status: "connected", capabilities: ["publish-carousel"] }]);
  }
  const weeklyPrefix = "/api/v1/brands/brand-1/weekly-instagram-briefs";
  if (weeklyFixture && path.startsWith(weeklyPrefix) && req.headers.authorization === "Bearer e2e-token") {
    if (path === weeklyPrefix && req.method === "POST") {
      const input = await body(req);
      if (input.channelAccountId !== "weekly-ig" || input.timeZone !== "Europe/Malta" || !input.weekOf) return send(res, 400, {});
      weeklyBriefStarted = true;
      return send(res, 202, { id: "weekly-once", stage: "queued" });
    }
    if (path.startsWith(weeklyPrefix + "/") && req.method === "GET") {
      return send(res, 200, weeklyBriefStarted ? { id: "weekly-once", stage: ++weeklyBriefReads > 1 ? "review-ready" : "preparing" } : null);
    }
  }
  if (weeklyFixture && /^\/api\/v1\/brands\/brand-1\/weekly-instagram-batches\/[^/]+\/progress$/.test(path) && req.method === "GET") {
    if (req.headers.authorization !== "Bearer e2e-token") return send(res, 401, {});
    if (weeklyBriefFixture && (!weeklyBriefStarted || weeklyBriefReads < 1)) return send(res, 404, {});
    return send(res, 200, {
      weekOf: "2026-12-14", timeZone: "Europe/Malta", channelAccountId: "weekly-ig", degradedSourceCount: 0,
      items: [
        { opportunityId: "ride", title: "Plan one stop before your next ride", state: "media-ready",
          brandFitReason: "A useful, saveable idea for weekend riders.",
          campaignId: "camp-1", assetId: "asset-1", caption: "Pick a place to stop before the ride. Save the route for later.",
          evidence: [{ title: "Fixture rider guide", url: "https://example.com/ride" }],
          slides: ["Plan one stop", "Pick your stopping point", "Save the route"].map((headline, position) => ({
            headline, position, imageUrl: `/e2e-weekly/slide-${position + 1}.jpeg`,
          })),
        },
        { opportunityId: "service", title: "A better service log in five fields",
          state: weeklyRetryCount ? "preparing-caption" : "needs-attention",
          brandFitReason: "Fits DukeMan’s practical ownership theme.",
          canRetry: !weeklyRetryCount, ...(weeklyRetryCount ? {} : { reason: "The caption didn’t finish. Retry this item." }),
        },
      ],
    });
  }
  if (weeklyFixture && path === "/api/v1/brands/brand-1/weekly-instagram-batches/2026-12-14/items/service/prepare" && req.method === "POST") {
    if (req.headers.authorization !== "Bearer e2e-token") return send(res, 401, {});
    const input = await body(req);
    if (input.retry !== true) return send(res, 400, {});
    weeklyRetryCount++;
    return send(res, 200, { state: "preparing-caption" });
  }

  // Real (tiny) fixture Reel: black intro then colour, so E2E can prove the
  // card seeks past the black first frame instead of painting a black box.
  if (/^\/preview-reel(?:-(landscape|square))?\.webm$/.test(path) && req.method === "GET") {
    const variant = path.includes("-landscape") ? PREVIEW_REEL_LANDSCAPE_WEBM_BASE64 : path.includes("-square") ? PREVIEW_REEL_SQUARE_WEBM_BASE64 : PREVIEW_REEL_WEBM_BASE64;
    const data = Buffer.from(variant, "base64");
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
    const headers = { "content-type": "video/webm", "accept-ranges": "bytes", "access-control-allow-origin": "*", "cache-control": "no-store" };
    if (range) {
      const start = Number(range[1]); const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${data.length}`, "content-length": end - start + 1 });
      return res.end(data.subarray(start, end + 1));
    }
    res.writeHead(200, { ...headers, "content-length": data.length });
    return res.end(data);
  }
  if (path === "/health") return send(res, 200, { ok: true });
  if (path === "/__e2e/rich-brand-brain" && req.method === "POST") {
    richBrandBrain = true;
    brandSources = [
      { id: "src-ig", type: "instagram", status: "active", title: "Instagram (official connect)", sourceUrl: "https://www.instagram.com/example/" },
      { id: "src-web", type: "website", status: "active", title: "Website", sourceUrl: "https://example.com/" },
      { id: "src-menu", type: "website", status: "active", title: "Menu / price list", sourceUrl: "https://example.com/menu" },
      { id: "src-reviews", type: "document", status: "active", title: "Reviews you supplied" },
    ];
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/first-week" && req.method === "POST") {
    firstWeekFixture = true;
    creationStarted = true;
    brands[0].name = "Manouche";
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/reset" && req.method === "POST") {
    resetState();
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/directory-unavailable" && req.method === "POST") {
    const { target, once } = await body(req);
    directoryUnavailable = target === "session" || target === "brands" ? target : undefined;
    directoryFailuresRemaining = once === true ? 1 : undefined;
    directoryFailuresServed = 0;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/directory-unavailable" && req.method === "GET") return send(res, 200, { failures: directoryFailuresServed });
  if (path === "/__e2e/directory-delay" && req.method === "POST") {
    // Simulate an API cold start: hold the next session read(s) before replying.
    const { delayMs, times } = await body(req);
    directoryDelayMs = Number.isFinite(delayMs) ? Math.min(Math.max(delayMs, 0), 20_000) : 0;
    directoryDelaysRemaining = Number.isInteger(times) ? Math.min(Math.max(times, 0), 3) : 0;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/content-items" && req.method === "POST") {
    creationStarted = true;
    contentItemsFixture = true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/content-many" && req.method === "POST") {
    creationStarted = true;
    contentItemsFixture = true;
    contentManyFixture = true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/content-unavailable" && req.method === "POST") {
    contentUnavailable = true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/metric-retry" && req.method === "POST") {
    metricRetryState = "failed";
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/publish-state" && req.method === "GET") return send(res,200,{requests:publishingRequests,commands});
  if (path === "/__e2e/late-metrics" && req.method === "POST") { lateMetricFixture=true; return send(res,200,{ok:true}); }
  if (path === "/__e2e/publish-state" && req.method === "POST") {
    const { status } = await body(req);
    queueImmediatePublish = true;
    if (commands[0] && ["scheduled","dispatching","published","failed","unknown","cancelled"].includes(status)) {
      commands[0].status = status;
      if (status === "published") commands[0].publishedUrl = "https://www.instagram.com/p/E2EPublishReceipt/";
      else delete commands[0].publishedUrl;
    }
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/stale-claim" && req.method === "POST") {
    creationStarted = true;
    mediaDraft = true;
    staleClaimDraft = true;
    versions = [{ ...version, content: "The service costs ten euros.", libraryAssetRefs: [] }];
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/media-draft" && req.method === "POST") {
    const input = await body(req);
    creationStarted = true;
    mediaDraft = true;
    versions = [{ ...version, libraryAssetRefs: input?.withImage === true ? version.libraryAssetRefs : [] }];
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/editor-state" && req.method === "GET") return send(res, 200, { version: latestVersion(), review, approval });
  if (path === "/__e2e/upload" && req.method === "PUT") {
    let count = 0;
    for await (const chunk of req) count += chunk.length;
    uploadReceived = count > 0;
    res.writeHead(204, { "access-control-allow-origin": "*" });
    return res.end();
  }
  if (path === "/__e2e/upload" && req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "PUT", "access-control-allow-headers": "content-type" });
    return res.end();
  }
  if (path === "/__e2e/hunter-zero-results" && req.method === "POST") {
    hunterZeroResult = true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/carousel-template" && req.method === "POST") {
    const input = await body(req);
    if (input?.photo === true) uploadComplete = true;
    if(input?.reviewState === "private-import" || input?.reviewState === "operator-import"){
      carouselTemplateFixture={id:"carousel-fixture",contentVersionId:latestVersion().id,assetVersion:1,
        renderVersionId:"carousel-import-"+"a".repeat(64),status:input.reviewState==="private-import"?"rendering":"draft",templateId:"kairo-brand",
        ...(input.reviewState==="private-import"?{privateImport:true}:{importAvailable:true}),
        slides:[{id:"cover",headline:"Check your tyres",body:"Fixture cover."},{id:"body",headline:"Check them cold",body:"Fixture tip."},
          {id:"cta",headline:"Save for your next ride",body:"Fixture last slide."}],
        qualitySummary:{errors:1,warnings:0,advisories:0}};
      review={versionId:latestVersion().id,status:"revision-required",truth:{findings:[]},critic:{findings:[]}};
    }
    if ((input?.reviewState === "approved-slides" || input?.reviewState === "other-version-slides")) {
      carouselTemplateFixture = {
        id: "carousel-fixture", contentVersionId: input.reviewState === "other-version-slides" ? "another-version" : latestVersion().id, assetVersion: 1, renderVersionId: "fixture-render-1", status: "approved",
        templateId: "kairo-brand",
        slides: [
          { id: "cover", headline: "One clear idea", body: "A useful hook.", renderedUrl: "/kairo-media-placeholder.svg" },
          { id: "cta", headline: "Try it", body: "Save this for later.", renderedUrl: "/kairo-media-placeholder.svg" },
        ],
        qualitySummary: { errors: 0, warnings: 0, advisories: 0 }
      };
      review = { versionId: latestVersion().id, status: "revision-required", truth: { findings: [] }, critic: { findings: [
        { code: "missing-approved-carousel-slides", severity: "revision", message: "Render and approve the slides for this exact draft, then run readiness review again." }
      ] } };
    }
    if (input?.reviewState === "stale-evidence") {
      review = { versionId: latestVersion().id, status: "revision-required", truth: { findings: [
        { code: "stale-evidence", severity: "hard-fail", claimId: "old-claim", message: "Claim evidence is outside freshness policy",
          evidence: { text: "The service costs ten euros.", freshness: "stale", sources: [{ sourceTitle: "Archived dealer fee list", sourceUrl: "https://example.com/archive", retrievedAt: "2026-04-04T10:00:00Z" }] } }
      ] } };
    }
    creationStarted = true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/carousel-template" && req.method === "GET") return send(res, 200, {
    templateId: carouselTemplateFixture?.templateId, commands: commands.length
  });
  const carouselFixturePath = "/api/v1/brands/brand-1/campaigns/campaign-ai/assets/asset-ai/carousel-review";
  if(path===carouselFixturePath+"/verified-source" && manualDraftState?.fixtureVerifiedSource && !manualDraftState.claimId){
    if(req.headers.authorization!=="Bearer e2e-token")return send(res,401,{error:"Sign in"});
    if(req.method==="GET")return send(res,200,{available:true});
    if(req.method==="POST"){
      const input=await body(req);
      if(!input || Object.keys(input).length)return send(res,400,{error:"Source input not allowed"});
      manualDraftState.claimId="current-workflow-claim";
      const next=appendDraft(latestVersion().content,[]);
      return send(res,200,{version:next.version,versionId:next.id});
    }
  }
  if(path===carouselFixturePath+"/verified-source")return send(res,404,{error:"No verified source"});
  const importedPreview = path.match(/^\/api\/v1\/brands\/brand-1\/carousel-projects\/carousel-fixture\/import-preview\/(carousel-import-[a-f0-9]{64})\/([0-2])$/);
  if(importedPreview && req.method==="GET" && carouselTemplateFixture?.privateImport && carouselTemplateFixture.renderVersionId===importedPreview[1]){
    if(req.headers.authorization!=="Bearer e2e-token")return send(res,401,{error:"Sign in"});
    const dir=process.env.KAIRO_IMPORT_REVIEW_FIXTURES;
    const bytes=dir ? await (await import("node:fs/promises")).readFile(`${dir}/slide-00${Number(importedPreview[2])}.jpg`) :
      await (await import("sharp")).default({create:{width:1080,height:1350,channels:3,background:["#331144","#224466","#664422"][Number(importedPreview[2])]}}).jpeg().toBuffer();
    res.writeHead(200,{"content-type":"image/jpeg","content-length":bytes.length,"cache-control":"private, no-store"});
    return res.end(bytes);
  }
  if(path==="/api/v1/brands/brand-1/carousel-projects/carousel-fixture/import-preview" && req.method==="POST"){
    if(!carouselTemplateFixture?.importAvailable || req.headers.authorization!=="Bearer e2e-token")return send(res,404,{error:"Not found"});
    const input=await body(req);
    const files=await Promise.all([0,1,2].map(async position=>
      (await (await import("sharp")).default({create:{width:1080,height:1350,channels:3,background:["#331144","#224466","#664422"][position]}}).jpeg().toBuffer()).toString("base64")));
    if(JSON.stringify(input?.slides)!==JSON.stringify(carouselTemplateFixture.slides.map(({id:slideId},i)=>({slideId,jpegBase64:files[i]}))))
      return send(res,400,{error:"Wrong files"});
    carouselTemplateFixture={...carouselTemplateFixture,status:"rendering",privateImport:true,importAvailable:false};
    return send(res,201,{id:carouselTemplateFixture.renderVersionId});
  }
  if (path === carouselFixturePath && req.method === "GET") {
    return carouselTemplateFixture ? send(res, 200, carouselTemplateFixture) : send(res, 404, { detail: "No carousel project" });
  }
  if (path === carouselFixturePath + "/bootstrap" && req.method === "POST") {
    const input = await body(req);
    carouselTemplateFixture ??= {
      id: "carousel-fixture", assetVersion: 1, renderVersionId: "", status: "draft",
      templateId: input.templateId ?? "kairo-brand",
      slides: [
        { id: "cover", headline: "One clear idea", body: "A useful hook." },
        { id: "cta", headline: "Try it", body: "Save this for later." }
      ],
      qualitySummary: { errors: 0, warnings: 0, advisories: 0 }
    };
    return send(res, 201, carouselTemplateFixture);
  }
  if (path === carouselFixturePath + "/slides/cover/image" && req.method === "PATCH") {
    const input = await body(req);
    if (!carouselTemplateFixture || input.expectedAssetVersion !== carouselTemplateFixture.assetVersion) return send(res, 409, { detail: "Draft changed." });
    if (input.imageAssetId !== null && (!uploadComplete || input.imageAssetId !== TEST_UPLOAD_ID || currentUploadedMedia().kind !== "image")) return send(res, 404, { detail: "Photo not found for this Brand." });
    carouselTemplateFixture.assetVersion++;
    if (input.imageAssetId === null) delete carouselTemplateFixture.slides[0].imageAssetId;
    else carouselTemplateFixture.slides[0].imageAssetId = input.imageAssetId;
    return send(res, 200, carouselTemplateFixture);
  }
  if (path === "/__e2e/publishing-format-matrix" && req.method === "POST") {
    matrixFixture = await body(req);
    creationStarted = true;
    review = { versionId: latestVersion().id, status: "passed", truth: { findings: [] }, critic: { score: 0.96, findings: [] } };
    approval = { versionId: latestVersion().id, destination: { channel: matrixFixture.channel, accountRef: account.accountRef } };
    if (matrixFixture.approvedRenderVersionId && matrixFixture.status === "published") {
      commands.push({ id: "carousel-command", assetId: asset.id, campaignId: campaign.id,
        versionId: latestVersion().id, approvedAssetVersionId: matrixFixture.approvedRenderVersionId,
        contentType: "carousel", status: "published", scheduledFor: "2026-10-02T00:00:00Z",
        createdAt: "2026-10-02T00:00:00Z", publishedUrl: "https://www.instagram.com/p/E2ECarouselReceipt/" });
    }
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/publishing-format-matrix" && req.method === "GET") return send(res, 200, commands.map(x => x.contentType));
  if (path === "/__e2e/creation-resume" && req.method === "POST") { creationStatusLost = true; return send(res, 200, { ok: true }); }
  if (path === "/__e2e/creation-resume" && req.method === "GET") return send(res, 200, { posts: creationPosts });
  if (path === "/__e2e/home-one-opportunity" && req.method === "POST") {
    limitHomeOpportunities = 1;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/creation-busy" && req.method === "POST") { creationBusy = true; return send(res, 200, { ok: true }); }
  if (path === "/__e2e/calendar-second-campaign" && req.method === "POST") {
    secondCalendarCampaign = true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/manual-draft-state" && req.method === "GET") return send(res, 200, { draft: manualDraftState, attempts: manualDraftRequests, commands: commands.length });
  if (path === "/__e2e/activation-unavailable" && req.method === "POST") {
    activationUnavailable = true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/onboarding" && req.method === "POST") {
    const input = await body(req);
    onboardingMode = input.mode;
    onboardingDelay = input.delay === true;
    return send(res, 200, { ok: true });
  }
  if (path === "/__e2e/onboarding" && req.method === "GET") return send(res, 200, { creates: onboardingCreates });
  if (path === "/__e2e/require-sector-review" && req.method === "POST") {
    const input = await body(req);
    sectorReviewRequired = true;
    sectorReviewAlsoMissingAudience = input.alsoMissingAudience === true;
    confirmedSector = null;
    return send(res, 200, { ok: true });
  }

  if (path === "/__e2e/presenter-state" && req.method === "GET") return send(res,200,{draft:presenterDraftFixture,lastWrite:presenterLastWrite});
  if (path === "/api/v1/brands/brand-1/presenter" && ["GET","PUT"].includes(req.method)) {
    if (req.method === "PUT") {
      presenterLastWrite = await body(req);
      presenterDraftFixture = {...presenterLastWrite,id:"presenter-1",version:(presenterDraftFixture?.version??0)+1,updatedAt:"2026-12-05T00:00:00.000Z"};
    }
    // Even when a test adapter advertises capability, preferences must not
    // display any pretend render or start a clip without a working route.
    return send(res,200,{presenter:presenterDraftFixture,capabilities:{providerConfigured:true,avatarRendering:true,testClip:true},
      eligibility:presenterDraftFixture?{status:"draft",reason:"Presenter profile is still a draft"}:null});
  }
  if (path === "/__e2e/sandbox-billing" && req.method === "POST") {
    const {state} = await body(req);
    if (["off","none","active","past_due","canceled"].includes(state)) sandboxBilling=state;
    return send(res,200,{ok:true});
  }
  if (path === "/api/v1/workspaces/ws-1/sandbox-billing" && req.method === "GET") return send(res,200,{
    mode:sandboxBilling==="off" ? "off":"sandbox",status:sandboxBilling==="off" ? "unavailable":sandboxBilling,
    paidThrough:sandboxBilling==="active" ? "2099-12-10T00:00:00Z":null,testEntitlement:sandboxBilling==="active",
    checkoutAvailable:["none","pending","canceled"].includes(sandboxBilling),portalAvailable:["active","past_due"].includes(sandboxBilling),
    cancelAtPeriodEnd:false
  });
  if (path === "/api/v1/workspaces/ws-1/sandbox-billing/checkout" && req.method === "POST") {
    sandboxBilling="pending";
    return send(res,409,{detail:"Waiting for the payment provider to confirm this test checkout."});
  }
  if (path === "/api/v1/workspaces/ws-1/sandbox-billing/portal" && req.method === "POST") {
    if (!["active","past_due"].includes(sandboxBilling)) return send(res,409,{detail:"No test subscription to manage."});
    return send(res,200,{url:"https://billing.stripe.com/p/session/test-fixture"});
  }
  if (path === "/api/v1/workspaces/ws-1/summary-export" && req.method === "GET") {
    if (teamMemberOnly) return send(res,404,{detail:"Workspace owner access is required."});
    return send(res,200,{exportType:"workspace-summary",workspace:{id:"ws-1",name:"Kairo E2E"},
      activeMembershipCounts:{owners:1,members:0},
      brands:brands.map(b=>({id:b.id,name:b.name,createdAt:"2026-12-01T00:00:00.000Z"})),
      truncated:false,exportedAt:"2026-12-10T00:00:00.000Z"});
  }
  if (path === "/api/v1/workspace-invitations/accept" && req.method === "POST") {
    const {code} = await body(req);
    if (code !== teamFixtureCode) return send(res,404,{detail:"Invitation not found."});
    return send(res,200,{workspaceId:"ws-1",role:"member"});
  }
  if (/^\/api\/v1\/workspaces\/ws-1\/members\/[^/]+$/.test(path) && req.method === "PATCH") {
    if (teamMemberOnly) return send(res,404,{detail:"Workspace owner access is required."});
    await body(req); return send(res,204,{});
  }
  if (path === "/api/v1/workspaces/ws-1/empty" && req.method === "DELETE") {
    const {confirmation} = await body(req);
    if (confirmation !== "Kairo E2E") return send(res,400,{detail:"Type the workspace name to confirm."});
    if (brands.length) return send(res,409,{detail:"Workspace still has Brands."});
    return send(res,204,{});
  }
  if (path === "/__e2e/team-member" && req.method === "POST") { teamMemberOnly = true; return send(res,200,{ok:true}); }
  if (path === "/api/v1/workspaces/ws-1/team" && req.method === "GET") return send(res, 200, {
    role: teamMemberOnly ? "member" : "owner", members: [{ accountId:"acct-1", displayName:"Kairo E2E",role:teamMemberOnly?"member":"owner",self:true }],
    invitations: teamMemberOnly?[]:teamInvitations, truncated:false,
  });
  if (path === "/api/v1/workspaces/ws-1/invitations" && req.method === "POST") {
    if (teamMemberOnly) return send(res,404,{detail:"Workspace owner access is required."});
    const {email} = await body(req);
    const invite = {id:"invite-1",email,expiresAt:"2099-12-10T00:00:00Z"};
    teamInvitations=[invite];
    return send(res,201,{...invite,code:teamFixtureCode});
  }
  if (path === "/api/v1/workspaces/ws-1/invitations/invite-1" && req.method === "DELETE") {
    teamInvitations=[];return send(res,204,{});
  }
  if (path === "/api/v1/account/alert-preferences" && req.method === "GET") return send(res,200,alertPrefs);
  if (path === "/api/v1/account/alert-preferences" && req.method === "PUT") {
    alertPrefs = await body(req);return send(res,200,alertPrefs);
  }

  if (path === "/api/v1/session" && req.method === "GET") {
    if (directoryDelaysRemaining > 0) {
      directoryDelaysRemaining--;
      await new Promise(resolve => setTimeout(resolve, directoryDelayMs));
    }
    if (shouldFailDirectory("session")) return send(res, 503, { detail: "Fixture: session unavailable" });
    return send(res, 200, {
      account: { id: "acct-1", email: "e2e@kairo.local", displayName: "Kairo E2E" },
      workspaces: [workspace]
    });
  }

  if (path === `/api/v1/workspaces/${workspace.id}/brands`) {
    if (req.method === "GET") return shouldFailDirectory("brands") ? send(res, 503, { detail: "Fixture: directory unavailable" }) : send(res, 200, brands);
    if (req.method === "POST") {
      const input = await body(req);
      const id = `brand-${brands.length + 1}`;
      const created = { id, name: input.brandName || "New Brand", workspaceId: workspace.id, publicSourceUrl: input.publicSourceUrl };
      brands.push(created);
      if (onboardingMode) {
        onboardingCreates++;
        if (onboardingMode === "journey") journeyBrandId = id;
        onboardingSources.set(id, { mode: onboardingMode, sources: [] });
        if (onboardingDelay) await new Promise(resolve => setTimeout(resolve, 750));
      }
      return send(res, 201, created);
    }
  }

  const brandId = brandIdFrom(path);
  const campaignBrandId = journeyBrandId ?? campaign.brandId;
  const activeChannelAccount = journeyBrandId
    ? { ...account, id: "channel-journey-instagram", accountRef: "ig-studio-north", displayName: "Studio North Instagram" }
    : account;
  if (journeyBrandId && path.startsWith("/api/v1/brands/") && brandId !== journeyBrandId &&
      /\/(?:campaigns\/|simple-creations(?:\/|$)|opportunities\/)/.test(path)) {
    return send(res, 404, { detail: "Not found for this Brand." });
  }
  if (path === `/api/v1/brands/${brandId}` && req.method === "GET") {
    const found = brands.find(brand => brand.id === brandId);
    return found ? send(res, 200, { workspaceId: workspace.id, ...found }) : send(res, 404, {});
  }

  if (path.endsWith("/brain/voice.tone") && req.method === "PUT") {
    const input = await body(req);
    const previous = brandKitVoice.get(brandId);
    if (!brands.some(brand => brand.id === brandId) || input.section !== "voice" || typeof input.value !== "string" || !input.value.trim()) {
      return send(res, 400, { detail: "Invalid Brand Kit voice" });
    }
    if (input.expectedVersion !== undefined && input.expectedVersion !== (previous?.version ?? 0)) return send(res, 409, { detail: "Brand Brain field changed; reload and retry" });
    const field = { fieldKey: "voice.tone", section: "voice", state: "confirmed", value: input.value, version: (previous?.version ?? 0) + 1, sourceIds: [], updatedAt: new Date().toISOString() };
    brandKitVoice.set(brandId, field);
    return send(res, 200, field);
  }

  if (firstWeekFixture && /\/brain\/(audience\.primary|identity\.products-services)$/.test(path) && req.method === "PUT") {
    const input = await body(req);
    const fieldKey = path.split("/brain/")[1];
    const field = { fieldKey, section: input.section, state: "confirmed", value: input.value, version: 2, sourceIds: ["src-1"], updatedAt: new Date().toISOString() };
    confirmedBrainFields.set(fieldKey, field);
    return send(res, 200, field);
  }
  if (path.endsWith("/brain/identity.sector-pack-id") && req.method === "PUT") {
    const input = await body(req);
    if (input.section !== "identity" || input.value !== "ai-technology") return send(res, 400, { detail: "Choose the sector matching this fixture's Brand context." });
    confirmedSector = input.value;
    return send(res, 200, activation(brandId).brain[0]);
  }

  if (/\/sources$/.test(path) && req.method === "POST") {
    const scopedSources = onboardingSources.get(brandId)?.sources ?? brandSources;
    const input = await body(req);
    const url = new URL(input.url);
    url.hash = "";
    if (scopedSources.some(source => source.sourceUrl === url.href)) return send(res, 409, { detail: "This website is already saved for this Brand. Use its existing source row." });
    const source = { id: `source-${scopedSources.length+1}`, type: "website", status: "active", title: url.hostname, sourceUrl: url.href,
      updatedAt: "2026-12-04T20:00:00Z" };
    scopedSources.push(source);
    return send(res, 201, source);
  }
  const statusSource = path.match(/\/sources\/([^/]+)\/(enable|disable)$/);
  if (statusSource && req.method === "POST") {
    const source = brandSources.find(row => row.id === statusSource[1]);
    if (!source) return send(res, 404, {});
    source.status = statusSource[2] === "enable" ? "active" : "disabled";
    return send(res, 200, source);
  }
  if (/\/brain\/bootstrap$/.test(path) && req.method === "POST") {
    const input = await body(req);
    if (!input.publicReferenceSourceId) {
      const fixture = onboardingSources.get(brandId);
      if (fixture && !(fixture.mode === "partial" || fixture.mode === "partial-becomes-ready")) {
        fixture.sources = [{ id: "onboarded-source", type: "website", status: "active", title: new URL(input.publicReferenceUrl).hostname, sourceUrl: input.publicReferenceUrl }];
      }
      const unavailable = fixture?.mode.startsWith("partial");
      return send(res, 200, { generatorStatus: unavailable ? "unavailable" : "generated", sourceIds: fixture?.sources.map(source => source.id) ?? ["src-1"] });
    }
    const source = (onboardingSources.get(brandId)?.sources ?? brandSources).find(row => row.id === input.publicReferenceSourceId && row.status === "active");
    const fixture = onboardingSources.get(brandId);
    const available = !!source && !source.sourceUrl.includes("unavailable") && fixture?.mode !== "partial-retry-fails";
    if (available && (fixture?.mode === "partial-becomes-ready" || fixture?.mode === "partial-stored-becomes-ready")) fixture.mode = "ready";
    return send(res, 200, { sourceIds: available ? [source.id] : [], generatorStatus: available ? "generated" : "unavailable" });
  }
  if (/\/brain\/activation$/.test(path) && req.method === "GET") return activationUnavailable ? send(res, 503, { detail: "Fixture activation unavailable" }) : send(res, 200, activation(brandId));
  if (/\/hunter-runs\/latest$/.test(path) && req.method === "GET") {
    if (brandId !== campaignBrandId || (journeyBrandId && !journeyHunterRan)) return send(res, 200, null);
    return send(res, 200, {
      runId: "hunter-run-1",
      trigger: "manual",
      status: "succeeded",
      startedAt: "2026-10-02T00:00:00Z",
      completedAt: "2026-10-02T00:00:10Z",
      evidenceCount: 8,
      candidateCount: hunterZeroResult ? 4 : 5,
      opportunityCount: hunterZeroResult ? 0 : opportunitiesFor(brandId).length,
      sourcesScanned: ["web"],
      degradedSources: [],
      ...(hunterZeroResult ? { diagnostics: zeroDiagnostics } : {})
    });
  }

  if (/\/recommendations$/.test(path) && req.method === "POST") {
    if (journeyBrandId) {
      if (brandId !== journeyBrandId || !(onboardingSources.get(brandId)?.sources.length)) {
        return send(res, 409, { detail: "Set up this Brand before finding ideas." });
      }
      journeyHunterRan = true;
    }
    return send(res, 200, hunterZeroResult
      ? { evidenceCount: 8, candidateCount: 4, opportunityCount: 0, degradedSources: [], diagnostics: zeroDiagnostics }
      : { evidenceCount: 8, candidateCount: 5, opportunityCount: opportunitiesFor(brandId).length, degradedSources: [] });
  }

  if (/\/opportunities$/.test(path) && req.method === "GET") return send(res, 200, hunterZeroResult ? [] : opportunitiesFor(brandId).slice(0, limitHomeOpportunities));
  if (path === "/api/v1/brands/brand-1/performance/instagram-insights/metric-job-1/retry" && req.method === "POST") {
    if (metricRetryState !== "failed") return send(res, 409, {});
    metricRetryState = "queued";
    return send(res, 202, { queued: true });
  }
  if (/\/performance\/instagram-insights$/.test(path) && req.method === "GET") {
    return send(res, 200, brandId === "brand-1" ? [{
      id: "metric-job-1",
      publishedPostId: "post-ai",
      assetId: asset.id,
      versionId: version.id,
      publishedUrl: "https://www.instagram.com/p/E2EPublishReceipt/",
      window: "24h",
      scheduledFor: "2026-10-01T12:00:00Z",
      status: metricRetryState ?? "complete",
      ...(metricRetryState === "failed" ? { failureCode: "provider-400", retryEligible: true } : {}),
      attempt: 1,
      permission: "granted",
      freshness: lateMetricFixture ? "delayed" : "fresh",
      completedAt: lateMetricFixture ? "2026-10-01T14:00:00Z" : "2026-10-01T12:00:10Z"
    }] : []);
  }
  if (/\/performance\/insights-data$/.test(path) && req.method === "GET") return send(res, 200, metricRetryState ? [] : liveMetricsFor(brandId));

  const opportunityMatch = path.match(/\/opportunities\/([^/]+)\/(develop|development)$/);
  if (opportunityMatch && req.method === "POST") {
    const [, opportunityId, action] = opportunityMatch;
    if (action === "develop") {
      opportunityStatus.set(opportunityId, "developing");
      return send(res, 200, opportunities().find((item) => item.id === opportunityId));
    }
    return send(res, 200, { ideaId: "idea-ai" });
  }

  const opportunityFeedbackAction = path.match(/\/opportunities\/([^/]+)\/(save|ignore)$/);
  if (opportunityFeedbackAction && req.method === "POST") {
    const [, id, action] = opportunityFeedbackAction;
    if (!opportunitiesFor(brandId).some(item => item.id === id)) return send(res, 404, { detail: "Opportunity not found." });
    opportunityStatus.set(id, action === "save" ? "saved" : "ignored");
    return send(res, 200, opportunitiesFor(brandId).find(item => item.id === id));
  }

  if (/\/opportunities\/[^/]+\/feedback\/[^/]+$/.test(path) && req.method === "POST") {
    return send(res, 200, { ok: true });
  }

  if (path === "/api/v1/brands/brand-1/home-link-analysis" && req.method === "POST") {
    const input = await body(req);
    if (req.headers.authorization !== "Bearer e2e-token") return send(res, 401, { detail: "Sign in." });
    if (input.url === "https://example.com/guide") return send(res, 200, {
      status: "read", source: { url: input.url, label: "example.com", retrievedAt: "2026-12-07T08:00:00Z" },
      evidence: { kind: "page-text", excerpt: "Compare the light before changing the camera settings." },
      suggestion: { format: "carousel", title: "Turn one takeaway from this page into a Brand checklist", reason: "Build around a specific point from the page text." },
    });
    if (input.url === "https://www.instagram.com/p/") return send(res, 200, { status: "unavailable", message: "Paste a direct Instagram post or video link, not a profile or home page." });
    if (input.url === "https://www.instagram.com/p/locked") return send(res, 200, { status: "unavailable", message: "Kairo couldn’t read this Instagram post." });
    return send(res, 400, { detail: "Use a public link." });
  }
  if (/\/simple-creations$/.test(path) && req.method === "POST") {
    if (journeyBrandId && !journeyHunterRan) return send(res, 409, { detail: "Find an idea for this Brand first." });
    const request = await body(req);
    creationPosts++;
    if (creationBusy) return send(res, 429, { detail: "Model provider returned 429" });
    plannedAssetCount = request.plannedAssetCount;
    editorialEvidenceRequested = typeof request.input === "string" &&
      request.input.includes('Restrictions: {"omitDates":true,"omitAnnouncements":true,"excludedTerms":["BYOK","launch price"]}') &&
      request.input.includes("Second evidence link: https://example.com/second-model-guide") &&
      request.source === "https://www.ktm.com/en-gb/models/naked-bike/2026-ktm-390-duke/technical-specifications.html";
    creationStarted = true;
    return send(res, 202, {
      id: "creation-ai",
      status: "queued",
      progress: { message: "Starting content generation…" }
    });
  }

  if (/\/simple-creations\/creation-ai$/.test(path) && req.method === "GET") {
    if (creationStatusLost) {
      creationStatusLost = false;
      return send(res, 502, { detail: "The creation status could not be checked." });
    }
    return send(res, 200, {
      id: "creation-ai",
      status: "ready",
      progress: { message: "Content ready for review." },
      campaignId: campaign.id,
      assetId: asset.id
    });
  }

  if (/\/manual-draft-sources$/.test(path) && req.method === "GET") {
    const sources = brandId === "brand-1" ? [{
      campaignId: campaign.id, campaignName: campaign.name, claimId: "current-workflow-claim",
      text: "The documented workflow has a review step.",
      links: [{ title: "Workflow documentation", url: "https://example.com/workflow" }],
    }] : [];
    return send(res, 200, { sources });
  }
  if (/\/manual-drafts$/.test(path) && req.method === "POST") {
    const input = await body(req);
    if (firstWeekFixture) {
      // Each render takes 400ms: serial save-all would take >=1.2s,
      // parallel save-all finishes in ~0.4s.
      await new Promise((r) => setTimeout(r, 400));
      return send(res, 201, { campaignId: campaign.id, assetId: asset.id, templateMedia: { engine: "satori", format: input.format } });
    }
    manualDraftRequests.push(input.requestId);
    if (!["image", "carousel", "reel"].includes(input.format)) return send(res, 400, { detail: "Choose an image, carousel, or Reel draft." });
    // Mirror the real manual-draft contract: artwork is optional, but any
    // uploaded media must match the format (video for a Reel, image
    // otherwise) and non-carousel drafts take at most one item.
    const mediaIds = Array.isArray(input.mediaAssetIds) ? [...new Set(input.mediaAssetIds)] : [];
    if (mediaIds.length) {
      if (!uploadComplete || mediaIds.some((id) => id !== TEST_UPLOAD_ID)) return send(res, 400, { detail: "Select the uploaded artwork." });
      if (currentUploadedMedia().kind !== (input.format === "reel" ? "video" : "image") || (input.format !== "carousel" && mediaIds.length > 1)) {
        return send(res, 400, { detail: "Choose artwork that matches this format." });
      }
    }
    const libraryAssetRefs = mediaIds.map((id) => ({ kind: currentUploadedMedia().kind, libraryAssetId: id }));
    if (input.format === "carousel") {
      if (input.claimId && (input.claimId !== "current-workflow-claim" || input.sourceCampaignId !== campaign.id)) return send(res, 400, { detail: "Choose current evidence." });
      manualDraftState = input;
      creationStarted = true;
      versions = [{ ...version, actor: "user", content: input.caption, libraryAssetRefs }];
      return send(res, 201, { campaignId: campaign.id, assetId: asset.id });
    }
    if (!manualDraftState) {
      manualDraftState = input;
      creationStarted = true;
      mediaDraft = true;
      versions = [{ ...version, actor: "user", content: input.caption, libraryAssetRefs }];
      return send(res, 502, { detail: "Kairo could not confirm the save. Retry to check the same draft." });
    }
    if (manualDraftState.requestId !== input.requestId) return send(res, 409, { detail: "Duplicate attempt used another ID." });
    return send(res, 201, { campaignId: campaign.id, assetId: asset.id });
  }

  if (/\/campaigns$/.test(path) && req.method === "GET") {
    if (contentUnavailable) return send(res, 500, { detail: "content unavailable" });
    const campaigns = creationStarted && (!journeyBrandId || brandId === journeyBrandId) ? [{ ...campaign, brandId: campaignBrandId }] : [];
    if (secondCalendarCampaign && brandId === campaignBrandId) campaigns.push({ ...campaign, brandId: campaignBrandId, id: "campaign-photo", name: "Rider Photography" });
    return send(res, 200, campaigns);
  }

  if (path.endsWith("/campaigns/campaign-photo") && req.method === "GET" && secondCalendarCampaign && brandId === campaignBrandId) {
    return send(res, 200, {
      campaign: { ...campaign, brandId: campaignBrandId, id: "campaign-photo", name: "Rider Photography" },
      assets: [{ asset: { ...asset, id: "asset-photo", campaignId: "campaign-photo", topic: "Find better light at a familiar stop" },
        versions: [{ ...version, id: "version-photo-1", assetId: "asset-photo", content: "Try a frame with light from the side." }] }]
    });
  }

  if (path.endsWith(`/campaigns/${campaign.id}/private-drafts`) && req.method === "POST") {
    const input = await body(req);
    if (brandId !== campaignBrandId || !creationStarted) return send(res, 404, { detail: "Campaign not found" });
    if (!input.requestId || !input.topic || !input.content) return send(res, 400, { detail: "Draft details required" });
    if (campaignAddedDrafts.has(input.requestId)) return send(res, 201, { assetId: campaignAddedDrafts.get(input.requestId).asset.id });
    const assetId = `asset-draft-${campaignAddedDrafts.size + 1}`;
    campaignAddedDrafts.set(input.requestId, {
      asset: { ...asset, id: assetId, channel: "instagram", format: input.format, topic: input.topic, audience: input.audience, cta: input.cta, currentVersion: 1 },
      versions: [{ ...version, id: `${assetId}-v1`, assetId, action: "manual-edit", actor: "user", content: input.content }],
    });
    return send(res, 201, { assetId });
  }

  if (path.endsWith(`/campaigns/${campaign.id}/bookmark`) && req.method === "PUT") {
    const input = await body(req);
    if (brandId !== campaignBrandId || !creationStarted) return send(res, 404, { detail: "Campaign not found" });
    if (typeof input.saved !== "boolean") return send(res, 400, {detail:"Invalid bookmark"});
    campaignBookmarked = input.saved;
    return send(res, 200, { saved: campaignBookmarked });
  }

  if (path.endsWith(`/campaigns/${campaign.id}`) && req.method === "GET") {
    return brandId === campaignBrandId && creationStarted ? send(res, 200, campaignDetail()) : send(res, 404, { detail: "Campaign not found" });
  }

  if (/\/ideas$/.test(path) && req.method === "GET") return send(res, 200, []);
  if (/\/learnings$/.test(path) && req.method === "GET") return send(res, 200, []);
  if (/\/calendar$/.test(path) && req.method === "GET") return send(res, 200, !journeyBrandId || brandId === journeyBrandId ? commands : []);
  if (/\/content\/assets\/[^/]+\/archive$/.test(path) && req.method === "POST") return send(res, 200, { assetId: path.split("/").at(-2), status: "archived" });
  if (path.endsWith("/content/duplicates/keep-one") && req.method === "POST") return send(res, 200, { keptAssetId: "keep", archivedAssetIds: ["dup"], skipped: [] });
  if (path.endsWith("/channels/meta/instagram-analysis-summary") && req.method === "GET") return send(res, 200, {
    username: "dukeman390", retrievedAt: "2026-12-15T17:34:00.000Z", limitations: [],
    ranking: { importLimit: 50, importedPosts: 30, analysisLimit: 24, analysedPosts: 20, topPerformerPosts: 12,
      highestViewed: { count: 4, posts: [{ id: "m1", caption: "Waterfront winner with a deliberately long caption to check wrapping", mediaType: "reels", permalink: "https://www.instagram.com/reel/m1/", viewCount: 216, likeCount: 20, commentsCount: 3 }] },
      mostLiked: { count: 10, posts: [{ id: "m2", caption: "Most liked post", mediaType: "image", likeCount: 99, commentsCount: 5 }] },
      mostDiscussed: { count: 5, posts: [{ id: "m3", caption: "Most discussed post", mediaType: "image", likeCount: 10, commentsCount: 42 }] },
      recent: { count: 10, posts: [{ id: "m4", caption: "Recent post", mediaType: "image", likeCount: 1, commentsCount: 0 }] },
      viewsAvailablePosts: 4, viewsMissingPosts: 26 },
  });
  if (/\/channel-accounts$/.test(path) && req.method === "GET") return send(res, 200, [matrixFixture ? { ...account, channel:matrixFixture.channel, capabilities:matrixFixture.capabilities } : staleClaimDraft ? { ...account, channel: "linkedin", displayName: "Acme LinkedIn", accountRef: "li-acme", capabilities: ["publish-text"] } : contentItemsFixture ? { ...account, displayName: "@_dukeman390", authMethod: "instagram-login" } : brandId === campaignBrandId || !journeyBrandId ? activeChannelAccount : account]);

  if (path.endsWith("/content-asset-libraries") && req.method === "GET") return send(res, 200, []);
  if (path.endsWith("/content-assets") && req.method === "GET") return send(res, 200, uploadComplete ? [currentUploadedMedia()] : []);
  if (path.endsWith("/carousel-thumbnails") && req.method === "GET") return send(res, 200, contentItemsFixture ? [{ assetId: "asset-long-carousel", previewUrl: "/malta-harbour.webp", slideCount: 5 }] : []);
  if (path.endsWith("/home-media") && req.method === "GET") return send(res, 200, uploadComplete ? [{ id: TEST_UPLOAD_ID, name: currentUploadedMedia().name, kind: currentUploadedMedia().kind, mimeType: currentUploadedMedia().mimeType, previewUrl: currentUploadedMedia().previewRef }] : []);
  if (path.endsWith("/home-media/uploads") && req.method === "POST") {
    const input = await body(req);
    const mimeType = typeof input.mimeType === "string" ? input.mimeType.trim().toLowerCase() : "";
    const kind = ["image/jpeg", "image/png", "image/webp"].includes(mimeType) ? "image"
      : ["video/mp4", "video/quicktime", "video/webm"].includes(mimeType) ? "video" : null;
    if (!kind || typeof input.name !== "string" || !input.name.trim() || !Number.isInteger(input.sizeBytes) || input.sizeBytes < 1) {
      return send(res, 400, { detail: "Unsupported media type. Use JPEG, PNG, WebP, MP4, MOV, or WebM." });
    }
    pendingUpload = { id: TEST_UPLOAD_ID, name: input.name.trim(), kind, mimeType, libraryId: "private-media", previewRef: uploadedImage.previewRef };
    uploadReceived = false;
    return send(res, 201, { mediaAssetId: TEST_UPLOAD_ID, uploadUrl: `http://127.0.0.1:${PORT}/__e2e/upload`, expiresInSeconds: 600, headers: { "content-type": mimeType } });
  }
  if (path.endsWith(`/home-media/uploads/${TEST_UPLOAD_ID}/complete`) && req.method === "POST") {
    if (!uploadReceived) return send(res, 400, { detail: "Upload not found." });
    uploadComplete = true;
    uploadedMedia = pendingUpload ?? uploadedImage;
    return send(res, 200, { id: TEST_UPLOAD_ID, name: uploadedMedia.name, kind: uploadedMedia.kind, source: "uploaded", mimeType: uploadedMedia.mimeType, previewUrl: uploadedMedia.previewRef });
  }
  if (path.endsWith(`/campaigns/${campaign.id}/assets/${asset.id}/generate-image`) && req.method === "POST") {
    const input = await body(req);
    if (input.expectedVersion !== latestVersion().version) return send(res, 409, { detail: "Content Version is stale" });
    if (latestVersion().libraryAssetRefs.some(ref => ref.kind === "image")) return send(res, 400, { detail: "Remove the old image first." });
    const id = `generated-fixture-${input.expectedVersion + 1}`;
    appendDraft(latestVersion().content, [{ kind: "image", libraryAssetId: id, previewRef: "/malta-drive.webp" }]);
    return send(res, 201, { mediaAssetId: id, source: "generated", mimeType: "image/png", contentVersion: latestVersion().version });
  }
  if (path.endsWith(`/campaigns/${campaign.id}/assets/${asset.id}/library-assets`) && req.method === "POST") {
    const input = await body(req);
    if (input.expectedVersion !== latestVersion().version) return send(res, 409, { detail: "Content Version is stale" });
    if (Array.isArray(input.libraryAssetIds) && input.libraryAssetIds.length === 0) {
      appendDraft(latestVersion().content, []);
      return send(res, 200, campaignDetail());
    }
    if (!uploadComplete || input.libraryAssetIds?.join() !== TEST_UPLOAD_ID) return send(res, 400, { detail: "Select the uploaded artwork." });
    appendDraft(latestVersion().content, [{ kind: currentUploadedMedia().kind, libraryAssetId: TEST_UPLOAD_ID }]);
    return send(res, 200, campaignDetail());
  }
  if (path.endsWith(`/campaigns/${campaign.id}/assets/${asset.id}/versions`) && req.method === "POST") {
    const input = await body(req);
    if (input.expectedVersion !== latestVersion().version) return send(res, 409, { detail: "Content Version is stale" });
    appendDraft(input.content, latestVersion().libraryAssetRefs);
    return send(res, 200, campaignDetail());
  }

  if (path.endsWith(`/campaigns/${campaign.id}/assets/${asset.id}/claim-recovery`) && staleClaimDraft) {
    if (req.method === "GET") return send(res, 200, {
      version: latestVersion().version, clearsMedia: false,
      replacements: [{ id: "fresh-claim", text: "The current price list separates labour from parts." }],
    });
    if (req.method === "POST") {
      const input = await body(req);
      if (input.expectedVersion !== latestVersion().version) return send(res, 409, { detail: "Content Version is stale" });
      if (input.mode !== "replace" || input.claimId !== "fresh-claim") return send(res, 400, { detail: "Choose fresh evidence." });
      appendDraft("The current price list separates labour from parts.", []);
      return send(res, 201, campaignDetail());
    }
  }

  if (contentManyFixture && /\/assets\/asset-many-\d+\/review-status$/.test(path) && req.method === "GET") {
    return send(res, 200, { review: null, approval: null });
  }
  if (contentItemsFixture && path.includes("/assets/asset-draft-reel/review-status") && req.method === "GET") {
    return send(res, 200, { review: null, approval: null });
  }
  if (contentItemsFixture && /\/assets\/asset-(?:long|reel)-[^/]+\/review-status$/.test(path) && req.method === "GET") {
    const fixtureAssetId = path.split("/assets/")[1].split("/")[0];
    return send(res, 200, { review: null, approval: { versionId: `${fixtureAssetId}-v12`, destination: { channel: "instagram", accountRef: account.accountRef } } });
  }
  if (path.endsWith(`/assets/${asset.id}/review-status`) && req.method === "GET") {
    return send(res, 200, { review, approval });
  }

  if (path.endsWith(`/campaigns/${campaign.id}/assets/${asset.id}/review`) && req.method === "POST") {
    const input = await body(req);
    if (input.expectedVersion !== latestVersion().version) return send(res, 409, { detail: "Content Version is stale" });
    if (staleClaimDraft && latestVersion().version === 1) {
      review = {
        versionId: latestVersion().id, status: "revision-required",
        truth: { findings: [{ code: "stale-evidence", severity: "hard-fail", claimId: "old-claim", message: "Claim evidence is outside freshness policy", evidence: { text: "The service costs ten euros.", freshness: "stale", sources: [{ sourceTitle: "Archived dealer fee list", sourceUrl: "https://example.com/archive", retrievedAt: "2026-04-04T10:00:00Z" }] } }] }
      };
      return send(res, 200, review);
    }
    review = {
      versionId: latestVersion().id,
      status: "passed",
      truth: { findings: [], ...(editorialEvidenceRequested ? { editorialClaims: [{
        claimId: "editorial-claim-fixture", text: "The fixture guide lists what readers can check.", freshness: "fresh", verificationState: "supported",
        sources: [{ sourceTitle: "Fixture manufacturer guide", sourceUrl: "https://example.com/fixture-manufacturer-guide", retrievedAt: "2026-10-02T00:00:00Z" }],
      }] } : {}) },
      critic: { score: 0.96, findings: staleClaimDraft ? [{ code: "cta", severity: "advisory", message: "Consider a clearer call to action." }] : [] }
    };
    return send(res, 200, review);
  }

  if (path.endsWith(`/campaigns/${campaign.id}/assets/${asset.id}/approve`) && req.method === "POST") {
    const input = await body(req);
    if (input.expectedVersion !== latestVersion().version || review?.versionId !== latestVersion().id) return send(res, 409, { detail: "Content Version is stale" });
    if (journeyBrandId && input.destination?.accountRef !== activeChannelAccount.accountRef) {
      return send(res, 409, { detail: "Wrong Brand destination." });
    }
    approval = {
      versionId: latestVersion().id,
      approvedAt: "2026-10-02T00:10:00Z",
      destination: input.destination ?? { channel: activeChannelAccount.channel, accountRef: activeChannelAccount.accountRef }
    };
    return send(res, 200, approval);
  }

  if (path.endsWith(`/campaigns/${campaign.id}/assets/${asset.id}/schedule`) && req.method === "POST") {
    const input = await body(req);
    if (journeyBrandId && input.channelAccountId !== activeChannelAccount.id) {
      return send(res, 409, { detail: "Wrong Brand destination." });
    }
    publishingRequests.push({expectedVersion:input.expectedVersion,channelAccountId:input.channelAccountId,
      contentType:input.contentType,scheduledFor:input.scheduledFor,publishNowFrom:input.publishNowFrom});
    if (input.expectedVersion !== latestVersion().version || approval?.versionId !== latestVersion().id) {
      return send(res,409,{detail:"Only the exact approved content version can be published."});
    }
    const existing = commands.find(c=>c.versionId===latestVersion().id);
    if (input.publishNowFrom) {
      const expected = input.publishNowFrom;
      if (input.scheduledFor || !existing || expected.commandId !== existing.id || expected.status !== existing.status ||
          expected.scheduledFor !== existing.scheduledFor || existing.attemptCount !== 0 ||
          !["cancelled", "scheduled"].includes(existing.status)) return send(res,409,{detail:"The original publish request changed."});
      existing.scheduledFor = new Date().toISOString();
      existing.status = "scheduled";
      return send(res,200,existing);
    }
    if (existing) return send(res,200,existing);
    const command = {
      id: "command-ai",
      contentType: input.contentType,
      attemptCount: 0,
      assetId: asset.id,
      versionId: latestVersion().id,
      scheduledFor: input.scheduledFor ?? "2026-10-02T00:12:00Z",
      status: input.scheduledFor || queueImmediatePublish ? "scheduled" : "published",
      ...(input.scheduledFor || queueImmediatePublish ? {} : { publishedUrl: "https://www.instagram.com/p/E2EPublishReceipt/" }),
      createdAt: "2026-10-02T00:12:00Z"
    };
    commands.splice(0, commands.length, command);
    return send(res, 200, command);
  }

  const move = /^\/api\/v1\/brands\/brand-1\/publish-commands\/command-ai\/(reschedule|cancel)$/.exec(path);
  if (move && req.method === "POST") {
    const input = await body(req);
    const command = commands[0];
    if (!command || command.scheduledFor !== input.expectedScheduledFor || (move[1] === "reschedule" && command.status !== input.expectedStatus)) return send(res, 409, { detail: "Schedule changed. Refresh Calendar." });
    if (move[1] === "cancel") command.status = "cancelled";
    else { command.status = "scheduled"; command.scheduledFor = input.scheduledFor; }
    return send(res, 200, command);
  }

  return send(res, 404, { detail: `Unhandled E2E stub route: ${req.method} ${path}` });
});

server.listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`Kairo E2E stub listening on http://127.0.0.1:${PORT}\n`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
