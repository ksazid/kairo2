"use client";

import {
  Bookmark,
  ImageMinus,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Facebook,
  Heart,
  ImagePlus,
  Instagram,
  Linkedin,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Send,
  Lightbulb,
} from "lucide-react";
import { instagramReelShortcode } from "@kairo/contracts";
import Link from "next/link";
import { ProcessingSpark } from "../../../../components/kairo-spark";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ClaimRecoveryOptionsView, ContentReviewStatusView, ExternalInstagramPostLink, PublishCommandView } from "../../../../lib/api";
import type { ContentItem } from "../../../../lib/content";
import { contentReviewFindings, evidenceLink, type ContentPreviewActionContext, type ContentPreviewSnapshot } from "../../../../lib/content-preview";
import { ALT_TEXT_LIMIT, altTextNeedsSave, captionNeedsSave, captionWithoutStockAttribution, contentWithCaptionAltAndReelPlan, needsStockPhotoPrompt, publishingStatusLabel, reelPlanFrom, reelPlanNeedsSave, sanitizeStockAttribution, stockAttributionFromCaption, stockPublishPromptOptions } from "../../../../lib/content";
import { captionPhrases } from "@kairo/domain/reel-plan";
import { TimezoneSelect } from "../../../timezone-select";
import { activePublishNotice, isImmediateCommand, providerFailureExplanation, reconcilePublishCommand, type PublishNotice } from "../../../../lib/publishing-state";
import { fromWallTime, publishingTimeError, readPublishingZone, zonedWallTime } from "../../../../lib/publishing-time";
import { ManualDraftComposer } from "../../manual-draft-composer";
import { nextStepFor, scheduleConfirmation } from "../../../../lib/consumer-next-step";
import { refineDraftCaption } from "../../../../lib/draft-refine";
import { CarouselStudio, type CarouselReadiness } from "./carousel-studio";
import { InstagramEditorialPanel } from "./instagram-editorial-panel";
import { QualityRubricPanel } from "./quality-rubric-panel";
import { ReelPlanPanel } from "../../reel-plan-panel";

type LibraryAsset = { id: string; name: string; kind: string; mimeType: string; previewRef?: string; libraryId: string };
type MediaLibraryResponse = { libraries: Array<{ id: string; name: string; status: string; provider: string }>; assets: LibraryAsset[]; uploadsAvailable?: boolean };

type ContentAction = "save" | "review" | "approve" | "schedule" | "publish-now" | "resume-instagram-reel" | "resume-instagram-carousel" | "generate-image" | "remove-draft-image" | "link-external-reel" | "claim-recovery-options" | "recover-claim" | "resolve-unknown";

export function ContentPreviewClient({ item: serverItem, brandName = "Brand", authenticated, actionContext: serverContext, externalPost }: { item: ContentItem; brandName?: string; authenticated: boolean; actionContext?: ContentPreviewActionContext; externalPost?: ExternalInstagramPostLink | null }) {
  const router = useRouter();
  const [transitionPending, startTransition] = useTransition();
  const [snapshot, setSnapshot] = useState<ContentPreviewSnapshot>({ item: serverItem, actionContext: serverContext });
  const { item, actionContext } = snapshot;
  const [busy, setBusy] = useState(false);
  const [editorReady, setEditorReady] = useState(false);
  useEffect(() => { setEditorReady(true); }, []);
  const [needsLatest, setNeedsLatest] = useState(false);
  const requestInFlight = useRef(false);
  const publishDialog = useRef<HTMLDialogElement>(null);
  const publishIntent = useRef<string>(null);
  const [presentedIntent, setPresentedIntent] = useState<string>();
  const [submittingPublish, setSubmittingPublish] = useState(false);
  const [showErrorByPublish, setShowErrorByPublish] = useState(false);
  const serverAdvanced = serverItem.currentVersion > item.currentVersion;
  const pending = !editorReady || busy || transitionPending || needsLatest || serverAdvanced;
  const [slide, setSlide] = useState(0);
  const [caption, setCaption] = useState(item.caption);
  const [altText, setAltText] = useState(item.altText ?? "");
  const [reelPlan, setReelPlan] = useState(() => reelPlanFrom(item.rawContent));
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [confirmingSchedule, setConfirmingSchedule] = useState(false);
  const [generalNotice, setNotice] = useState("");
  const [publishNotice, setPublishNotice] = useState<PublishNotice>();
  const [error, setError] = useState("");
  const [approved, setApproved] = useState(item.status === "published" || item.status === "scheduled" || Boolean(actionContext?.approved));
  const [publishCommand, setPublishCommand] = useState(item.publishCommand);
  const currentPublishNotice = activePublishNotice(publishNotice, publishCommand);
  const notice = generalNotice || currentPublishNotice?.message || "";
  useEffect(() => {
    if (!publishNotice) return;
    if (!currentPublishNotice) {
      setPublishNotice(undefined);
      return;
    }
    const timer = window.setTimeout(() => setPublishNotice(undefined), 8_000);
    return () => window.clearTimeout(timer);
  }, [publishNotice, currentPublishNotice]);
  const [demoScheduled, setDemoScheduled] = useState(false);
  const scheduled = publishCommand ? publishCommand.status === "scheduled" : item.status === "scheduled" || demoScheduled;
  const [reviewStatus, setReviewStatus] = useState(actionContext?.reviewStatus ?? null);
  const [accountId, setAccountId] = useState(actionContext?.approvedAccountId ?? actionContext?.eligibleAccounts[0]?.id ?? "");
  const [scheduledFor, setScheduledFor] = useState("");
  const [publishingZone, setPublishingZone] = useState<string>();
  const publishingBrand = actionContext?.brandId;
  useEffect(() => {
    const { zone } = readPublishingZone(publishingBrand);
    setPublishingZone(zone);
    setScheduledFor(zonedWallTime(new Date(Date.now() + 60 * 60 * 1000), zone));
  }, [publishingBrand]);
  const [reviewFindings, setReviewFindings] = useState(actionContext?.findings ?? []);
  const [editorialClaims, setEditorialClaims] = useState(actionContext?.editorialClaims);
  const [recovery, setRecovery] = useState<ClaimRecoveryOptionsView | null>(null);
  const [recoveryChoice, setRecoveryChoice] = useState("");
  const staleClaimBlocks = reviewFindings.some(({ code, severity }) => code === "stale-evidence" && severity === "hard-fail");
  const [mediaLibrary, setMediaLibrary] = useState<MediaLibraryResponse | null>(null);
  const [selectedMedia, setSelectedMedia] = useState<string[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [stockPromptDismissed, setStockPromptDismissed] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [carouselImages, setCarouselImages] = useState<string[]>([]);
  const [carouselReadiness, setCarouselReadiness] = useState<CarouselReadiness>();
  const [editorialSlides, setEditorialSlides] = useState<{ versionId: string; slides: readonly { headline: string; body: string }[] }>();
  const carouselHeading = useRef<HTMLHeadingElement>(null);
  const sourceRecoveryButton = useRef<HTMLButtonElement>(null);
  const staleEvidenceHeading = useRef<HTMLHeadingElement>(null);
  const [lockedCarousel, setLockedCarousel] = useState<{ key: string; urls: string[] }>();
  const [companionCaption, setCompanionCaption] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [checkedDestination, setCheckedDestination] = useState(false);
  const [liveUrl, setLiveUrl] = useState("");
  const [linkedPost, setLinkedPost] = useState(externalPost ?? null);
  const identity = actionContext?.eligibleAccounts.find(account => account.id === accountId)?.displayName ?? brandName;
  const publishingLocked = Boolean(publishCommand) || scheduled || item.status === "published";
  const editableCarousel = authenticated && Boolean(actionContext) && item.format === "carousel" && !approved && !publishingLocked;
  const needsCarouselSource = editableCarousel && Boolean(actionContext?.ownerCarouselNeedsEvidence);
  const sourceKey=needsCarouselSource&&actionContext?.brandId
    ?new URLSearchParams({brandId:actionContext.brandId,campaignId:item.campaignId,assetId:item.id,action:"verified-source"}).toString():null;
  const [registeredSource,setRegisteredSource]=useState<string>();
  const sourceRequestInFlight=useRef(false);
  useEffect(()=>{
    if(!sourceKey)return;
    const controller=new AbortController();
    fetch(`/api/content/carousel?${sourceKey}`,{cache:"no-store",signal:controller.signal}).then(response=>{
      if(!controller.signal.aborted&&response.ok)setRegisteredSource(sourceKey);
    }).catch(()=>undefined);
    return ()=>controller.abort();
  },[sourceKey]);
  async function attachRegisteredSource(){
    if(!sourceKey||registeredSource!==sourceKey||!actionContext||sourceRequestInFlight.current)return;
    sourceRequestInFlight.current=true;setBusy(true);setError("");
    try {
      const response=await fetch("/api/content/carousel",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({brandId:actionContext.brandId,campaignId:item.campaignId,assetId:item.id,action:"verified-source"})});
      if(!response.ok)throw new Error("Kairo could not attach the verified source. Reload before trying again.");
      const saved=await response.json() as {version?:number};
      if(await bindAppendedVersion(saved.version,false))setNotice("Verified source saved. Nothing was approved or published.");
    } catch (failure) {setError(failure instanceof Error?failure.message:"Kairo could not attach the source.");}
    finally {sourceRequestInFlight.current=false;setBusy(false)}
  }
  const carouselStatus = carouselReadiness?.version === item.currentVersion ? carouselReadiness.status : "checking";
  const carouselSlidesReady = editableCarousel && !needsCarouselSource && carouselStatus === "ready";
  const savedSlidesFinding = reviewFindings.some(finding => finding.code === "missing-approved-carousel-slides");
  const showCarouselReview = editableCarousel && (needsCarouselSource || carouselStatus !== "ready" || savedSlidesFinding || staleClaimBlocks);
  function focusReviewTarget(target: HTMLElement | null) {
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }
  const lockedCarouselScope = authenticated && approved && item.format === "carousel" && item.channel === "Instagram" && actionContext?.brandId && item.versionId
    ? new URLSearchParams({ brandId: actionContext.brandId, campaignId: item.campaignId, assetId: item.id,
      ...(publishCommand?.approvedAssetVersionId ? { approvedRenderVersionId: publishCommand.approvedAssetVersionId } : {}) }).toString()
    : undefined;
  const carouselContentVersion = item.versionId;
  const expectedCarouselRender = publishCommand?.approvedAssetVersionId;
  const lockedCarouselKey = lockedCarouselScope ? `${lockedCarouselScope}:${carouselContentVersion}` : undefined;
  useEffect(() => {
    if (!lockedCarouselScope || !lockedCarouselKey) return;
    const controller = new AbortController();
    async function readPreview() {
      try {
        const response = await fetch(`/api/content/carousel?${lockedCarouselScope}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Carousel preview unavailable");
        const review = await response.json() as { contentVersionId?: string; renderVersionId?: string; status?: string; slides?: Array<{ renderedUrl?: string }> };
        const urls = review.slides?.map(({ renderedUrl }) => renderedUrl ?? "") ?? [];
        if (review.contentVersionId !== carouselContentVersion || review.status !== "approved" || !review.renderVersionId ||
          (expectedCarouselRender && review.renderVersionId !== expectedCarouselRender) || urls.length < 2 || urls.length > 10 ||
          urls.some(url => !/^https:\/\//i.test(url))) throw new Error("Approved carousel preview unavailable");
        if (!controller.signal.aborted) setLockedCarousel({ key: lockedCarouselKey!, urls });
      } catch {
        if (!controller.signal.aborted) setLockedCarousel({ key: lockedCarouselKey!, urls: [] });
      }
    }
    void readPreview();
    // The existing signed preview expires after 15 minutes.
    const renewal = window.setInterval(() => void readPreview(), 10 * 60 * 1000);
    return () => { controller.abort(); window.clearInterval(renewal); };
  }, [lockedCarouselScope, lockedCarouselKey, carouselContentVersion, expectedCarouselRender]);
  const previewCarouselImages = lockedCarouselKey
    ? lockedCarousel?.key === lockedCarouselKey ? lockedCarousel.urls : []
    : carouselImages;
  const missingMedia = !previewCarouselImages.length &&
    (Boolean(lockedCarouselKey) || !item.media.some(ref => ref !== "/kairo-media-placeholder.svg"));
  const lockedPreviewMessage = lockedCarouselKey && missingMedia
    ? lockedCarousel?.key === lockedCarouselKey ? "Approved slides preview unavailable. The publishing status below is unchanged." : "Loading approved carousel slides…"
    : undefined;
  const publishStatus = publishCommand?.status;
  const publishMessage = publishingStatusLabel(publishCommand) ?? (scheduled ? "Scheduled" : null);
  const failureCode = publishCommand?.failureReason;
  const canResumeOriginalReel = item.format === "reel" && item.channel === "Instagram" && authenticated && !linkedPost
    && Boolean(publishCommand?.id) && publishCommand?.attemptCount === 3
    && (publishStatus === "failed" || publishStatus === "unknown") && failureCode === "provider-media-processing-pending";
  const canRetryCarousel = authenticated && item.format === "carousel" && item.channel === "Instagram"
    && Boolean(publishCommand?.id) && publishCommand?.attemptCount === 3 && publishStatus === "failed"
    && failureCode === "instagram-carousel-parent-unavailable";
  const publishDetail = failureCode === "instagram-carousel-recovery-queued"
    ? "Kairo will retry the same approved carousel once. It is not live yet."
    : failureCode === "instagram-carousel-parent-unavailable"
      ? "Kairo timed out while preparing the carousel. The final publish was not sent."
    : item.format === "reel" && (failureCode === "provider-media-processing-pending" || failureCode === "instagram-reel-recovery-queued")
    ? publishStatus === "scheduled" || publishStatus === "dispatching"
      ? "Instagram is still processing the video. Kairo will check the same upload again; it is not live yet."
      : "Instagram did not confirm the video was ready. Check the account before trying again."
    : publishStatus === "failed"
    ? failureCode === "carousel-jpeg-rerender-required"
      ? "This older approval uses PNG slides. Make a new version, render the slides as JPEG, and approve them before publishing."
      : failureCode?.startsWith("instagram-carousel-child-")
        ? "Instagram could not accept a slide. Check the rendered slide files before trying again."
        : failureCode?.startsWith("instagram-carousel-readiness-") || failureCode?.includes("carousel-processing-")
          ? "Instagram did not finish preparing the carousel. No publish was confirmed."
          : providerFailureExplanation(failureCode, item.channel) ?? "Kairo could not publish this post."
    : publishStatus === "unknown"
      ? `${item.channel} has not confirmed the result. Check the account before sending a second copy.`
      : publishStatus === "manual-required"
        ? "Check the connected destination before trying again."
        : publishStatus === "cancelled" ? "This publishing request was cancelled."
          : publishStatus === "dispatching" ? `Sending to ${item.channel}. No publish is confirmed yet.`
            : publishStatus === "scheduled" && publishCommand && isImmediateCommand(publishCommand)
              ? "Waiting to send. This post is not live yet."
              : publishStatus === "published" ? `${item.channel} confirmed this post.` : null;
  const safeFailureCode = failureCode && /^[a-z][a-z0-9_-]{1,79}$/u.test(failureCode) ? failureCode : undefined;
  const liveLink = publishStatus === "published" && publishCommand?.publishedUrl && /^https:\/\/(?:www\.)?instagram\.com\//u.test(publishCommand.publishedUrl) ? publishCommand.publishedUrl : undefined;
  const copyChanged = captionNeedsSave(item.rawContent, caption) || altTextNeedsSave(item.rawContent, altText) || (item.format === "reel" && reelPlanNeedsSave(item.rawContent, reelPlan));
  const captionDraftKey = actionContext ? `kairo:caption-draft:${actionContext.brandId}:${item.id}:v${item.currentVersion}` : undefined;
  useEffect(() => {
    if (!captionDraftKey || approved) return;
    try {
      const saved = window.localStorage.getItem(captionDraftKey);
      if (saved && captionNeedsSave(item.rawContent, saved)) { setCaption(saved); setRestoredDraft(true); }
    } catch { /* storage unavailable: editing still works */ }
    // Restore once per item/version; later edits are handled by the save effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captionDraftKey]);
  useEffect(() => {
    if (!captionDraftKey) return;
    try {
      if (copyChanged) window.localStorage.setItem(captionDraftKey, caption);
      else window.localStorage.removeItem(captionDraftKey);
    } catch { /* storage unavailable */ }
  }, [caption, captionDraftKey, copyChanged]);
  const altDraftKey = actionContext ? `kairo:alt-draft:${actionContext.brandId}:${item.id}:v${item.currentVersion}` : undefined;
  useEffect(() => {
    if (!altDraftKey || approved) return;
    try {
      const saved = window.localStorage.getItem(altDraftKey);
      if (saved && altTextNeedsSave(item.rawContent, saved)) { setAltText(saved); setRestoredDraft(true); }
    } catch { /* storage unavailable: editing still works */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [altDraftKey]);
  useEffect(() => {
    if (!altDraftKey) return;
    try {
      if (altTextNeedsSave(item.rawContent, altText)) window.localStorage.setItem(altDraftKey, altText);
      else window.localStorage.removeItem(altDraftKey);
    } catch { /* storage unavailable */ }
  }, [altText, altDraftKey, item.rawContent]);
  useEffect(() => {
    if (!copyChanged) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [copyChanged]);
  const media = previewCarouselImages.length ? previewCarouselImages : lockedCarouselKey ? [] : item.media.length ? item.media : [item.image];
  const currentMedia = media[Math.min(slide, media.length - 1)] ?? item.image;
  const reelMedia = item.format === "reel" && item.mediaKind === "video";
  const mediaKind = item.format === "reel" ? "video" : "image";
  const ChannelIcon = item.channel === "Facebook" ? Facebook : item.channel === "LinkedIn" ? Linkedin : Instagram;

  // Server refreshes can update a receipt, but must not silently replace the working
  // version/caption. Explicit rebind below commits media, version, and review together.
  useEffect(() => {
    if (serverItem.currentVersion !== item.currentVersion) return;
    if (serverItem.publishCommand) {
      setPublishCommand(current => reconcilePublishCommand(current, serverItem.publishCommand, item.id, item.versionId));
    }
    if (externalPost) setLinkedPost(externalPost);
  }, [serverItem.currentVersion, serverItem.publishCommand, externalPost, item.currentVersion, item.id, item.versionId]);

  useEffect(() => {
    if (serverAdvanced && !requestInFlight.current) setNeedsLatest(true);
  }, [serverAdvanced]);

  function beginRequest(recovery = false) {
    if (!editorReady || requestInFlight.current || transitionPending || (!recovery && (needsLatest || serverAdvanced))) return false;
    requestInFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setPublishNotice(undefined);
    return true;
  }

  function endRequest() {
    requestInFlight.current = false;
    setBusy(false);
  }

  function requireLatest(message: string) {
    setNeedsLatest(true);
    setError(message);
  }

  async function loadSnapshot(): Promise<ContentPreviewSnapshot> {
    if (!actionContext) throw new Error("Choose a Brand before continuing.");
    const query = new URLSearchParams({ brandId: actionContext.brandId, campaignId: item.campaignId, assetId: item.id });
    const res = await fetch(`/api/content/snapshot?${query}`, { cache: "no-store" });
    const result = await res.json().catch(() => null) as ContentPreviewSnapshot | null;
    if (!res.ok || !result || result.item?.id !== item.id || result.item.campaignId !== item.campaignId ||
      result.actionContext?.brandId !== actionContext.brandId || !Number.isSafeInteger(result.item.currentVersion) ||
      result.item.currentVersion < item.currentVersion) throw new Error("Could not load the current version. Your caption is still here.");
    return result;
  }

  function acceptSnapshot(next: ContentPreviewSnapshot, preserveCaption: boolean) {
    const nextItem = next.item;
    const context = next.actionContext;
    setSnapshot(next);
    if (!preserveCaption) { setCaption(nextItem.caption); setAltText(nextItem.altText ?? ""); setReelPlan(reelPlanFrom(nextItem.rawContent)); }
    setReviewStatus(context?.reviewStatus ?? null);
    setReviewFindings(context?.findings ?? []);
    setEditorialClaims(context?.editorialClaims);
    setRecovery(null);
    setRecoveryChoice("");
    setApproved(nextItem.status === "published" || nextItem.status === "scheduled" || Boolean(context?.approved));
    setAccountId((current) => context?.approvedAccountId ??
      (context?.eligibleAccounts.some(({ id }) => id === current) ? current : context?.eligibleAccounts[0]?.id ?? ""));
    setPublishCommand(nextItem.publishCommand);
    if (nextItem.currentVersion !== item.currentVersion) {
      setLinkedPost(null);
      setCarouselImages([]);
      setSlide(0);
    }
    setNeedsLatest(false);
  }

  async function bindAppendedVersion(version: number | undefined, preserveCaption: boolean) {
    if (!Number.isSafeInteger(version) || version !== item.currentVersion + 1) {
      requireLatest("Kairo saved the change but could not confirm the new version. Load the latest version before continuing.");
      return false;
    }
    try {
      const current = await loadSnapshot();
      if (current.item.currentVersion !== version) {
        requireLatest("The draft changed again before this update finished. Load the latest version before continuing.");
        return false;
      }
      acceptSnapshot(current, preserveCaption);
      return true;
    } catch {
      requireLatest("Kairo saved the change but could not load the new version. Load the latest version before continuing.");
      return false;
    }
  }

  async function recoverVersion() {
    if (!beginRequest(true)) return;
    try {
      acceptSnapshot(await loadSnapshot(), copyChanged);
      setMediaLibrary(null);
      setSelectedMedia([]);
      setNotice(copyChanged ? "Latest version loaded. Your unsaved caption was kept; review it before saving." : "Latest version loaded. Review it before continuing.");
    } catch (failure) { requireLatest(failure instanceof Error ? failure.message : "The latest version could not be loaded."); }
    finally { endRequest(); }
  }

  const receiptCommandId = publishCommand?.id;
  const receiptDue = publishCommand?.scheduledFor;
  const receiptPending = publishStatus === "scheduled" || publishStatus === "dispatching" || publishStatus === "unknown";
  useEffect(() => {
    const { id: assetId, campaignId, currentVersion, versionId } = item;
    if (!publishingBrand || !receiptPending || !receiptCommandId || !receiptDue || !versionId ||
      Date.parse(receiptDue) > Date.now() + 120_000) return;
    const query = new URLSearchParams({ brandId: publishingBrand, campaignId, assetId });
    const abort = new AbortController();
    let checks = 0;
    let timer: number;
    async function checkReceipt() {
      if (abort.signal.aborted) return;
      try {
        const response = await fetch(`/api/content/snapshot?${query}`, { cache: "no-store", signal: abort.signal });
        if (response.ok) {
          const next = await response.json() as ContentPreviewSnapshot;
          const incoming = next?.item?.publishCommand;
          if (!abort.signal.aborted && incoming && next?.actionContext?.brandId === publishingBrand &&
              next.item?.id === assetId && next.item.campaignId === campaignId && next.item.currentVersion === currentVersion &&
              next.item.versionId === versionId && incoming.id === receiptCommandId) {
            setPublishCommand(current => current?.id === receiptCommandId
              ? reconcilePublishCommand(current, incoming, assetId, versionId)
              : current);
            if (!["scheduled", "dispatching", "unknown"].includes(incoming.status)) router.refresh();
          }
        }
      } catch {
        // A temporary read failure is not a publishing failure. Never submit another publish request here.
      } finally {
        if (!abort.signal.aborted && ++checks < 24) timer = window.setTimeout(checkReceipt, 5000);
      }
    }
    timer = window.setTimeout(checkReceipt, 5000);
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [publishingBrand, item.campaignId, item.currentVersion, item.id, item.versionId, receiptCommandId, receiptDue, receiptPending, router]);

  function refine(action: "add-cta" | "first-sentence") {
    if (!authenticated || !actionContext || approved || publishingLocked || pending) return;
    const result = refineDraftCaption(caption, action, item.cta);
    if (result.changed) setCaption(result.caption);
    // A no-op (placeholder CTA, already added, single sentence) says why
    // instead of silently doing nothing or claiming an update.
    setNotice(result.message);
    setError("");
    setShowErrorByPublish(false);
  }

  async function perform(action: ContentAction, extra: Record<string, unknown> = {}) {
    if (!actionContext) return;
    setError("");
    setNotice("");
    const response = await fetch("/api/content/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, brandId: actionContext.brandId, campaignId: item.campaignId, assetId: item.id, expectedVersion: item.currentVersion, ...extra }),
    }).catch((failure: unknown) => {
      if (action !== "publish-now") throw failure;
      return null;
    });
    if (!response || (action === "publish-now" && response.status >= 500)) {
      requireLatest("Kairo could not confirm whether it received the publish request. Load the latest version and check the destination before trying again.");
      return;
    }
    const result = await response.json().catch(() => null) as { message?: string; error?: string; version?: number; recovery?: ClaimRecoveryOptionsView; command?: PublishCommandView; link?: ExternalInstagramPostLink; review?: ContentReviewStatusView["review"] } | null;
    if (response.status === 409 && action !== "resume-instagram-reel" && action !== "resume-instagram-carousel") {
      requireLatest("This content changed in another tab or session. Load the latest version before continuing.");
      return;
    }
    if (!response.ok) throw new Error(result?.error ?? "Kairo could not update this content.");
    if (action === "claim-recovery-options") {
      if (result?.recovery?.version !== item.currentVersion) {
        requireLatest("Content changed before the recovery options loaded. Load the latest version to continue.");
        return;
      }
      setRecovery(result.recovery);
      setRecoveryChoice("");
      return;
    }
    if ((action === "save" || action === "generate-image" || action === "remove-draft-image" || action === "recover-claim") && !(await bindAppendedVersion(result?.version, (action === "generate-image" || action === "remove-draft-image") && copyChanged))) return;
    if (action === "review") { setReviewStatus(result?.review?.status ?? null); setReviewFindings(contentReviewFindings(result?.review)); setEditorialClaims(result?.review?.truth?.editorialClaims); }
    if (action === "approve") {
      setApproved(true);
      setSnapshot((current) => ({ ...current, actionContext: current.actionContext ? { ...current.actionContext, approved: true, approvedAccountId: accountId } : undefined }));
    }
    if (action === "schedule" || action === "publish-now" || action === "resume-instagram-reel" || action === "resume-instagram-carousel" || action === "resolve-unknown") {
      const command = result?.command;
      if (!command?.id || command.assetId !== item.id || command.versionId !== item.versionId) {
        if (action === "publish-now") requireLatest("Kairo could not confirm this publish request. Load the latest version and check the destination before trying again.");
        else setError("Kairo could not verify the publishing command for this version. Refresh before trying again.");
        router.refresh();
        return;
      }
      setPublishCommand(command);
      if (command.id && result?.message && command.status === "scheduled") {
        setPublishNotice({ commandId: command.id, versionId: command.versionId, message: result.message });
      }
      router.refresh();
      return;
    }
    if (action === "link-external-reel" && result?.link) setLinkedPost(result.link);
    setNotice(action === "save" || action === "remove-draft-image"
      ? `${result?.message ?? "Content updated."} Readiness resets for this new version — check readiness again before approving.`
      : result?.message ?? "Content updated.");
    router.refresh();
  }

  async function run(action: ContentAction, extra: Record<string, unknown> = {}) {
    if (!beginRequest()) return;
    setShowErrorByPublish(action === "publish-now");
    try { await perform(action, extra); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Kairo could not update this content."); }
    finally { endRequest(); }
  }

  function approve() {
    if (authenticated && actionContext) {
      run("approve", { channelAccountId: accountId });
      return;
    }
    setApproved(true);
    setNotice("Preview approved and locked.");
  }

  function schedule() {
    if (!approved || publishingLocked) return;
    if (authenticated && actionContext) {
      if (!publishingZone) return;
      const result = fromWallTime(scheduledFor, publishingZone);
      const problem = publishingTimeError(result);
      if (problem || result.status !== "ok") {
        setError(problem ?? "Choose a future date and time.");
        return;
      }
      if (!confirmingSchedule) { setConfirmingSchedule(true); return; }
      setConfirmingSchedule(false);
      run("schedule", { channelAccountId: actionContext.approvedAccountId ?? accountId, scheduledFor: result.iso });
      return;
    }
    setDemoScheduled(true);
    setNotice("Preview scheduled for the next available slot.");
  }

  const previousForPublishNow = publishCommand?.id && publishCommand.attemptCount === 0 &&
    (publishCommand.status === "cancelled" || (publishCommand.status === "scheduled" && Date.parse(publishCommand.scheduledFor) > Date.now()))
    ? { commandId: publishCommand.id, scheduledFor: publishCommand.scheduledFor, status: publishCommand.status } : undefined;
  const canPublishNow = authenticated && approved && !linkedPost && (!publishingLocked || Boolean(previousForPublishNow));
  const showFormatRecovery = authenticated && Boolean(actionContext) && !linkedPost && item.rawChannel === "instagram" &&
    ((Boolean(actionContext?.formatRecovery) && !publishCommand) ||
      (publishStatus === "failed" && /^provider-http-4\d\d(?:-meta-\d+(?:-\d+)?)?$/.test(failureCode ?? "")));

  const publishDestination = actionContext?.eligibleAccounts.find(({ id }) => id === actionContext.approvedAccountId);
  const blockingFindings = reviewFindings.filter((finding) => finding.severity && finding.severity !== "advisory");
  const suggestionFindings = reviewFindings.filter((finding) => finding.severity === "advisory");
  // Unsaved edits mean the previous readiness result no longer describes
  // this caption; do not keep showing "Ready to approve" for stale copy.
  const effectiveReviewStatus = copyChanged ? null : reviewStatus;
  const nextStep = nextStepFor({
    approved, publishStatus, copyChanged, reviewStatus: effectiveReviewStatus, hasAccount: Boolean(accountId),
    publishingBlock: actionContext?.publishingBlock, missingMedia: missingMedia && !editableCarousel,
    blockingFindings: blockingFindings.length, channel: item.channel,
    destinationName: publishDestination?.displayName ?? identity,
  });
  const approveHint = approved ? undefined
    : actionContext?.approveBlocked ? "Fix the publishing problem above first — approving now would lock a version that cannot be published."
    : copyChanged ? "Save your caption first."
    : !accountId ? `Connect ${item.channel} in Settings first.`
    : effectiveReviewStatus !== "passed" ? "Check readiness first — Approve unlocks when it passes."
    : undefined;
  const scheduleHint = !approved ? "Approve this version first."
    : publishingLocked ? undefined
    : authenticated && !actionContext?.approvedAccountId ? "The approved account is unavailable."
    : undefined;
  const intentKey = canPublishNow && !actionContext?.publishingBlock && item.versionId && publishDestination
    ? JSON.stringify([actionContext?.brandId, item.campaignId, item.id, item.versionId, item.currentVersion,
      item.format, publishDestination.id, publishDestination.accountRef, previousForPublishNow])
    : undefined;

  function openPublishConfirmation() {
    if (!intentKey || pending || !publishDialog.current || publishDialog.current.open) return;
    publishIntent.current = intentKey;
    setPresentedIntent(intentKey);
    publishDialog.current.showModal();
  }

  async function confirmPublish() {
    if (!publishDialog.current?.open || !intentKey || publishIntent.current !== intentKey || !publishDestination || pending) return;
    // Consume this confirmation before any asynchronous work. The server independently checks
    // the approved version, account, and (if present) exact unsent command.
    publishIntent.current = null;
    publishDialog.current.close();
    setSubmittingPublish(true);
    try {
      await run("publish-now", { channelAccountId: publishDestination.id,
        ...(previousForPublishNow ? { publishNowFrom: previousForPublishNow } : {}) });
    } finally { setSubmittingPublish(false); }
  }

  async function recoverFormat() {
    if (!actionContext || !beginRequest()) return;
    try {
      const response = await fetch("/api/content/action", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "recover-format", brandId: actionContext.brandId, campaignId: item.campaignId, assetId: item.id, expectedVersion: item.currentVersion }),
      });
      const result = await response.json().catch(() => null) as { destination?: string; error?: string } | null;
      if (!response.ok || !result?.destination?.startsWith("/content/")) throw new Error(result?.error ?? "Kairo could not create the corrected copy.");
      router.push(result.destination);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Kairo could not create the corrected copy."); }
    finally { endRequest(); }
  }

  async function openMediaLibrary() {
    if (!actionContext) return;
    setShowErrorByPublish(false);
    setMediaLoading(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/content/media?brandId=${encodeURIComponent(actionContext.brandId)}&kind=${mediaKind}`);
      const result = await response.json() as MediaLibraryResponse & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Kairo could not load the Brand media library.");
      setMediaLibrary(result);
      setSelectedMedia([]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Kairo could not load media."); }
    finally { setMediaLoading(false); }
  }

  async function attachMedia() {
    if (!actionContext || !selectedMedia.length || (mediaKind === "video" && selectedMedia.length !== 1) || !beginRequest()) return;
    setShowErrorByPublish(false);
    setMediaLoading(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/content/media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brandId: actionContext.brandId, campaignId: item.campaignId, assetId: item.id, expectedVersion: item.currentVersion, libraryAssetIds: selectedMedia }) });
      const result = await response.json() as { error?: string; message?: string; version?: number };
      if (response.status === 409) {
        requireLatest("This content changed in another tab or session. Load the latest version before attaching media.");
        return;
      }
      if (!response.ok) throw new Error(result.error ?? "Kairo could not attach these assets.");
      if (!(await bindAppendedVersion(result.version, copyChanged))) return;
      setMediaLibrary(null); setSelectedMedia([]);
      setNotice(result.message ?? "Media attached.");
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Kairo could not attach media."); }
    finally { setMediaLoading(false); endRequest(); }
  }

  async function uploadMedia(file?: File) {
    if (!file || !actionContext) return;
    setShowErrorByPublish(false);
    setMediaLoading(true); setError(""); setNotice("");
    try {
      const begun = await fetch("/api/content/media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "beginUpload", brandId: actionContext.brandId, name: file.name, mimeType: file.type, sizeBytes: file.size }) });
      const upload = await begun.json() as { error?: string; mediaAssetId?: string; uploadUrl?: string; headers?: Record<string, string> };
      if (!begun.ok || !upload.mediaAssetId || !upload.uploadUrl) throw new Error(upload.error ?? "Kairo could not start the upload.");
      const sent = await fetch(upload.uploadUrl, { method: "PUT", headers: upload.headers ?? { "content-type": file.type }, body: file });
      if (!sent.ok) throw new Error("Kairo’s private media storage did not accept the upload.");
      const completed = await fetch("/api/content/media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "completeUpload", brandId: actionContext.brandId, mediaAssetId: upload.mediaAssetId }) });
      const done = await completed.json() as { error?: string };
      if (!completed.ok) throw new Error(done.error ?? "Kairo could not verify the uploaded media.");
      const refreshed = await fetch(`/api/content/media?brandId=${encodeURIComponent(actionContext.brandId)}&kind=${mediaKind}`);
      const result = await refreshed.json() as MediaLibraryResponse & { error?: string };
      if (!refreshed.ok) throw new Error(result.error ?? "Kairo uploaded the media but could not refresh the library.");
      setMediaLibrary(result); setSelectedMedia([upload.mediaAssetId]); setNotice(`${item.format === "reel" ? "Video" : "Image"} uploaded to Kairo’s private Brand library. Attach it to this content version to continue.`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Kairo could not upload this media."); }
    finally { setMediaLoading(false); }
  }

  /* Stock publish prompt (Sazid 2026-12-23; Loop24 Slice D
     three options): labelled stock is the default. "Add your
     photo" uploads privately and attaches as the draft's
     production media (new version; server strips the "Sample
     imagery" line in that version) — the only owner path.
     "Generate AI" runs the existing explicit generate-image
     path, which generates first and only then swaps the stock
     refs, so a provider failure leaves the stock photo intact;
     the result is labelled "AI image", never "Your photo".
     "Publish stock" dismisses and the existing approve/publish
     flow continues unblocked with the labelled stock photo.
     After either replacement the owner re-checks readiness and
     approves the exact new frame/caption before publish. */
  async function replaceStockWithUpload(file?: File) {
    if (!file || !actionContext || mediaLoading || pending) return;
    setShowErrorByPublish(false);
    setMediaLoading(true); setError(""); setNotice("");
    try {
      const begun = await fetch("/api/content/media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "beginUpload", brandId: actionContext.brandId, name: file.name, mimeType: file.type, sizeBytes: file.size }) });
      const upload = await begun.json() as { error?: string; mediaAssetId?: string; uploadUrl?: string; headers?: Record<string, string> };
      if (!begun.ok || !upload.mediaAssetId || !upload.uploadUrl) throw new Error(upload.error ?? "Kairo could not start the upload.");
      const sent = await fetch(upload.uploadUrl, { method: "PUT", headers: upload.headers ?? { "content-type": file.type }, body: file });
      if (!sent.ok) throw new Error("Kairo’s private media storage did not accept the upload.");
      const completed = await fetch("/api/content/media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "completeUpload", brandId: actionContext.brandId, mediaAssetId: upload.mediaAssetId }) });
      const done = await completed.json() as { error?: string };
      if (!completed.ok) throw new Error(done.error ?? "Kairo could not verify the uploaded media.");
      const attached = await fetch("/api/content/media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brandId: actionContext.brandId, campaignId: item.campaignId, assetId: item.id, expectedVersion: item.currentVersion, libraryAssetIds: [upload.mediaAssetId] }) });
      const result = await attached.json() as { error?: string; message?: string; version?: number };
      if (attached.status === 409) { requireLatest("This content changed in another tab or session. Load the latest version before adding your photo."); return; }
      if (!attached.ok) throw new Error(result.error ?? "Kairo could not attach your photo.");
      if (!(await bindAppendedVersion(result.version, false))) return;
      setCaption((current) => captionWithoutStockAttribution(current));
      setStockPromptDismissed(false);
      setNotice("Your photo replaced the stock photo. Check readiness and approve this exact version before publishing.");
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Kairo could not add your photo."); }
    finally { setMediaLoading(false); }
  }
  async function generateAiForStock() {
    if (generatingAi || mediaLoading || pending || copyChanged) return;
    setGeneratingAi(true);
    try { await run("generate-image"); }
    finally { setGeneratingAi(false); }
  }
  // Structured mediaSource from the persisted version wins;
  // caption regex is legacy derivation only (Slice 2).
  /* Recomputed mediaSource only (QA e78a852 B.2): caption text
     never resurrects a stock label over zero/owner media. */
  const stockAttribution = item.mediaSource === "stock"
    ? sanitizeStockAttribution(
        item.mediaAttribution ?? stockAttributionFromCaption(caption))
    : undefined;
  const showStockPhotoPrompt = !stockPromptDismissed
    && needsStockPhotoPrompt({ caption, format: item.format, approved, publishingLocked, authenticated,
      mediaSource: item.mediaSource, mediaAttribution: item.mediaAttribution,
      hasMedia: Boolean(item.hasLibraryImage),
      instagramConnected: Boolean(actionContext?.eligibleAccounts.length),
      approveDisabled: Boolean(actionContext?.approveBlocked) || !accountId,
      actionable: Boolean(actionContext) });
  const stockPromptOptions = stockPublishPromptOptions({ rawChannel: item.rawChannel });
  const stockPromptGenerateReason = stockPromptOptions.find((option) => option.reason)?.reason;

  return <>
    <div className="content-preview-grid">
      <section className="content-preview-panel" aria-labelledby="preview-heading">
        <header><div><h2 id="preview-heading">Preview</h2><p>Review how your content will look across platforms.</p></div><span>Mobile preview</span></header>
        <nav className="content-destination-tabs" aria-label="Content destinations"><button type="button" aria-pressed="true"><ChannelIcon aria-hidden="true"/>{item.channel}</button></nav>

        <div className="social-preview-wrap">
          <article className="social-preview-card" aria-label={`${item.channel} ${item.formatLabel} preview`}>
            <header><span className="social-brand-avatar">{identity.charAt(0)}</span><strong>{identity}</strong><MoreHorizontal aria-hidden="true"/></header>
            <div className={`social-media-stage format-${item.format}`}>
              {missingMedia ? <div className="social-media-concept" aria-label={lockedPreviewMessage ?? "Text concept preview; production media is missing"}><span>{lockedPreviewMessage ? "APPROVED CAROUSEL" : "TEXT CONCEPT"}</span><strong>{item.title}</strong><p>{caption}</p><small>{lockedPreviewMessage ?? "Attach approved media to complete this preview."}</small></div> : <>{reelMedia ? <video src={currentMedia} controls preload="metadata" aria-label={`${item.title} Reel preview`}/> : <img src={currentMedia} alt={altText.trim() || `${item.title}${media.length > 1 ? ` card ${slide + 1}` : ""}`}/>}</>}
              {item.format === "reel" && (reelPlan.hookText.trim() || captionPhrases(reelPlan.overlayCaptions).length) ? <div className="reel-overlay" aria-hidden="true">{reelPlan.hookText.trim() ? <span className="reel-overlay-hook">{reelPlan.hookText.trim()}</span> : null}{captionPhrases(reelPlan.overlayCaptions)[0] ? <span className="reel-overlay-caption">{captionPhrases(reelPlan.overlayCaptions)[0]}</span> : null}</div> : null}
              {item.mediaLabel && !missingMedia ? <span className="media-source-label social-media-label" data-media-source={item.mediaSource} title={item.mediaLabel}>{item.mediaLabel}</span> : null}{media.length > 1 ? <><button className="media-previous" type="button" disabled={slide === 0} onClick={() => setSlide((value) => Math.max(0, value - 1))} aria-label="Previous card"><ChevronLeft aria-hidden="true"/></button><button className="media-next" type="button" disabled={slide === media.length - 1} onClick={() => setSlide((value) => Math.min(media.length - 1, value + 1))} aria-label="Next card"><ChevronRight aria-hidden="true"/></button><span className="media-count">{slide + 1}/{media.length}</span></> : null}
            </div>
            <div className="social-actions" aria-hidden="true"><Heart/><MessageCircle/><Send/><Bookmark className="push-right"/></div>
            <div className="social-caption"><strong>Likes unavailable</strong>{authenticated ? <label htmlFor="caption-editor"><b>{identity}</b><textarea id="caption-editor" aria-label="Content caption" value={caption} disabled={!editorReady || busy || transitionPending || approved} maxLength={20_000} onChange={(event) => { setCaption(event.target.value); setNotice(""); setError(""); }}/></label> : <p><b>{identity}</b> {caption}</p>}</div>
          </article>
          {media.length > 1 ? <div className="social-dots" aria-label="Carousel position">{media.map((_, index) => <button type="button" key={index} aria-label={`Show card ${index + 1}`} aria-pressed={slide === index} onClick={() => setSlide(index)}/>)}</div> : null}
        </div>

        {authenticated && actionContext && item.channel === "Instagram" && !approved && !publishingLocked ? <InstagramEditorialPanel
          caption={caption}
          media={item.format === "carousel"
            ? { format: "carousel", slides: editorialSlides && editorialSlides.versionId === item.versionId ? editorialSlides.slides : undefined }
            : item.format === "reel" ? { format: "reel" } : { format: "image", hasImage: !missingMedia, altText }}/> : null}

        <section className="content-ai-assistance"><div><h3>Draft tools</h3><p>Edit this caption or find a new idea.</p></div>
        {authenticated && actionContext && item.format !== "reel" ? <div className="content-alt-text">
          <label htmlFor="alt-text-editor">Alt text <span>(image description for people who cannot see it)</span></label>
          <textarea id="alt-text-editor" aria-label="Alt text" aria-describedby="alt-text-hint" value={altText} disabled={!editorReady || busy || transitionPending || approved} maxLength={ALT_TEXT_LIMIT} rows={2} placeholder="Describe the image in a sentence or two…" onChange={(event) => { setAltText(event.target.value); setNotice(""); setError(""); }}/>
          <p id="alt-text-hint">{altText.trim() ? "Saved with this version when you save. It does not block approval." : "Recommended for accessibility — it never blocks approval. Saved with this version when you save."} <span aria-live="polite">{altText.length}/{ALT_TEXT_LIMIT}</span></p>
        </div> : null}<div>{authenticated && actionContext && !approved && !publishingLocked ? <><button type="button" disabled={pending} onClick={() => refine("add-cta")}><Check aria-hidden="true"/>Add call to action</button><button type="button" disabled={pending} onClick={() => refine("first-sentence")}><Check aria-hidden="true"/>Keep first sentence</button></> : null}{authenticated && actionContext ? <Link href={`/discover?brand=${encodeURIComponent(actionContext.brandId)}`} target="_blank" rel="noopener noreferrer" aria-label="Explore more ideas (opens in a new tab)"><Lightbulb aria-hidden="true"/>Explore more ideas</Link> : null}{authenticated && copyChanged ? <button className="save-content-version" type="button" disabled={pending} aria-busy={busy} onClick={() => run("save", { content: contentWithCaptionAltAndReelPlan(item.rawContent, caption, altText, reelPlan) })}>{busy ? <ProcessingSpark/> : <Check/>}{busy ? "Saving…" : "Save version"}</button> : null}{authenticated && actionContext && missingMedia && !item.hasLibraryImage && item.format === "image" && !approved && !publishingLocked ? <button className="save-content-version" type="button" disabled={pending || copyChanged} aria-busy={busy} onClick={() => run("generate-image")}>{busy ? <ProcessingSpark/> : <ImagePlus aria-hidden="true"/>}{busy ? "Generating…" : "Generate image"}</button> : null}{authenticated && actionContext && item.format === "image" && item.hasLibraryImage && !approved && !publishingLocked && ["instagram", "facebook"].includes(item.rawChannel) ? <button className="save-content-version" type="button" disabled={pending} onClick={() => run("remove-draft-image")}><ImageMinus aria-hidden="true"/>Remove image from draft</button> : null}</div>{authenticated && missingMedia && !item.hasLibraryImage && item.format === "image" ? <p>Generated images are saved to Brand media and need your review before approval.</p> : null}{copyChanged ? <p role="status" className="content-unsaved">Unsaved changes — kept on this device{restoredDraft ? " (restored from your last visit)" : ""}. Save version to keep them.</p> : null}{notice ? <p role="status">{notice}</p> : null}{error && !showErrorByPublish ? <p className="content-action-error" role="alert">{error}</p> : null}{!showErrorByPublish && (needsLatest || serverAdvanced) ? <button type="button" disabled={busy || transitionPending} onClick={() => void recoverVersion()}>Load latest version</button> : null}</section>
      </section>

      <aside className="content-preview-rail" aria-label="Content context">
        <section><h2>Content details</h2><dl><div><dt>Type</dt><dd>{item.formatLabel}</dd></div><div><dt>Campaign</dt><dd>{item.campaignName}</dd></div><div><dt>Goal</dt><dd>{item.objective}</dd></div><div><dt>Audience</dt><dd>{item.audience}</dd></div><div><dt>Channel</dt><dd><ChannelIcon aria-hidden="true"/>{item.channel}</dd></div><div><dt>CTA</dt><dd>{item.cta}</dd></div>{item.mediaLabel ? <div><dt>Photo</dt><dd data-media-source={item.mediaSource} title={item.mediaLabel}><span className="media-source-label">{item.mediaLabel}</span></dd></div> : null}</dl></section>
        <QualityRubricPanel caption={caption} format={item.format} channel={item.channel} title={item.title}
          audience={item.audience} objective={item.objective} cta={item.cta} hasMedia={!missingMedia}
          slideCount={item.format === "carousel"
            ? (editorialSlides && editorialSlides.versionId === item.versionId ? editorialSlides.slides.length
              : media.length > 1 ? media.length : undefined)
            : undefined} altText={altText}
          reviewStatus={copyChanged ? null : reviewStatus}
          findings={copyChanged ? [] : reviewFindings}
          editorialClaimCount={copyChanged ? undefined : editorialClaims?.length} />
        {authenticated && item.format === "reel" ? <section aria-label="Native Reel plan"><ReelPlanPanel plan={reelPlan} onChange={(next) => { setReelPlan(next); setNotice(""); setError(""); }} caption={caption} authMethod={actionContext?.eligibleAccounts.find((account) => account.id === accountId)?.authMethod} disabled={!editorReady || busy || transitionPending || approved || publishingLocked} />{copyChanged ? <p role="status">Unsaved Reel plan changes — use Save version in Draft tools to lock them into this version.</p> : null}</section> : null}
        {media.length > 1 ? <section className="preview-cards-list"><h2>Cards ({media.length})</h2><ol>{media.map((image, index) => <li key={`${image}-${index}`}><button type="button" aria-pressed={slide === index} onClick={() => setSlide(index)}><img src={image} alt=""/><span><b>Card {index + 1}</b>{index === 0 ? item.title : `Supporting point ${index + 1}`}</span></button></li>)}</ol></section> : null}
      </aside>
    </div>

    {/* Publish photo prompt BEFORE the Instagram-connect /
        approve gate (Q14/Q17): visible even when IG is not
        connected or approve is disabled. */}
    {showStockPhotoPrompt ? <section className="content-review-findings stock-publish-prompt" aria-label="Photo for this post">
      <h2>Photo for this post</h2>
      <p>This draft uses a labelled stock photo{!item.mediaLabel && stockAttribution ? ` (${stockAttribution})` : ""}, not your own{item.mediaLabel ? <> — <span className="media-source-label" data-media-source={item.mediaSource} title={item.mediaLabel}>{item.mediaLabel}</span></> : null}. Replace it with your photo, generate an AI image (labelled AI image), or publish stock — your choice, nothing is blocked.</p>
      <div className="stock-publish-prompt-options">
        {stockPromptOptions.map((option) => option.id === "add-your-photo"
          ? <label key={option.id} className="stock-publish-prompt-option" aria-disabled={mediaLoading || pending || generatingAi || !actionContext || undefined}>{option.label}<input aria-label={option.label} type="file" accept="image/jpeg,image/png,image/webp" disabled={mediaLoading || pending || generatingAi || !actionContext} onChange={(event) => void replaceStockWithUpload(event.target.files?.[0])}/></label>
          : option.id === "generate-ai"
            ? <button key={option.id} type="button" className="stock-publish-prompt-option" disabled={option.disabled || mediaLoading || pending || generatingAi || copyChanged} aria-busy={generatingAi} title={option.reason ?? (copyChanged ? "Save your caption first, then Generate AI." : undefined)} onClick={() => void generateAiForStock()}>{generatingAi ? <ProcessingSpark/> : null}{option.label}</button>
            : <button key={option.id} type="button" className="stock-publish-prompt-option" disabled={mediaLoading || pending || generatingAi} onClick={() => setStockPromptDismissed(true)}>{option.label}</button>)}
      </div>
      {stockPromptGenerateReason ? <p>{stockPromptGenerateReason}</p> : null}
      {copyChanged ? <p>Save your caption first, then Generate AI.</p> : null}
      {mediaLoading ? <p role="status">Adding your photo…</p> : null}
      {generatingAi ? <p role="status">Generating AI image… the stock photo stays until the AI image is ready.</p> : null}
    </section> : null}
    {lockedCarouselKey && !publishingLocked && actionContext?.publishingBlock ? <section aria-label="Publishing requirements" className="content-review-findings"><p>{actionContext.publishingBlock}</p></section> : null}
    {authenticated && !lockedCarouselKey && (reviewFindings.length > 0 || showCarouselReview || (missingMedia && !editableCarousel) || !accountId || Boolean(actionContext?.publishingBlock) || copyChanged || (item.format === "reel" && !approved)) ? <section aria-label="Required changes" className="content-review-findings"><h2>{approved ? "Publishing problem" : "Before approval"}</h2><ul>
      {needsCarouselSource ? <li className="carousel-review-next-step">
        <p><strong>A supporting source is needed to start the slides.</strong> {sourceKey&&registeredSource===sourceKey?"A verified source is ready to attach.":"Choose an existing claim for a sourced copy."} The original caption stays unchanged.</p>
        <button type="button" className="editorial-toggle" onClick={() => focusReviewTarget(sourceRecoveryButton.current)}>Choose a source</button>
      </li> : editableCarousel && carouselStatus !== "ready" ? <li className="carousel-review-next-step">
        <p>{carouselStatus === "checking" ? "Checking whether this version’s slides are ready…" :
          carouselStatus === "unavailable" ? "Kairo could not check the slides. Retry in Carousel Studio." :
          carouselStatus === "needs-slides" ? "Start, render and approve the slides for this draft before content approval." :
          "Render and approve the slides for this draft. Content approval is a separate step."}</p>
        {carouselStatus !== "checking" ? <button type="button" className="editorial-toggle" onClick={() => focusReviewTarget(carouselHeading.current)}>Open Carousel Studio</button> : null}
      </li> : null}
      {carouselSlidesReady && savedSlidesFinding ? <li>Slides are approved. Run readiness again to update the previous review.</li> : null}
      {editableCarousel && staleClaimBlocks ? <li className="carousel-review-next-step">
        <p>A claim needs current evidence. The caption and slides must agree.</p>
        <button type="button" className="editorial-toggle" onClick={() => focusReviewTarget(staleEvidenceHeading.current)}>Review stale evidence</button>
      </li> : null}
      {blockingFindings.filter(finding => !editableCarousel || finding.code !== "missing-approved-carousel-slides").map((finding,index) => <li key={`${finding.code ?? "finding"}:${finding.claimId ?? index}:${index}`}><strong>{finding.severity === "advisory" ? "Suggestion" : finding.severity ? "Blocks approval" : "Review finding"}:</strong> {finding.message}{finding.evidence ? <div><p>{finding.evidence.text}</p><small>Evidence freshness: {finding.evidence.freshness}.{finding.code === "stale-evidence" ? " An exact expiry date was not recorded." : ""}</small>{finding.evidence.sources.length ? <ul aria-label="Recorded sources">{finding.evidence.sources.map((source,index) => {const link = evidenceLink(source.sourceUrl);return <li key={`${source.sourceUrl}:${index}`}>{link ? <a href={link} target="_blank" rel="noopener noreferrer">{source.sourceTitle}</a> : <span>{source.sourceTitle}</span>}{source.publishedAt ? <> · Published <time dateTime={source.publishedAt}>{source.publishedAt.slice(0,10)}</time></> : null} · Retrieved <time dateTime={source.retrievedAt}>{source.retrievedAt.slice(0,10)}</time></li>;})}</ul> : null}</div> : null}</li>)}{missingMedia && !editableCarousel ? <li>Production media is missing. Choose approved media from the Brand library to complete this post.</li> : null}{actionContext?.publishingBlock ? <li>{actionContext.publishingBlock}</li> : !accountId ? <li>Connect a publishing account in Settings before approving.</li> : null}{copyChanged ? <li>Unsaved changes — the previous readiness result no longer applies. Save as a new version, then check readiness again.</li> : null}</ul>{suggestionFindings.length ? <details className="content-suggestions"><summary>Suggestions ({suggestionFindings.length}) — optional, they don’t block approval</summary><ul>{suggestionFindings.map((finding, index) => <li key={`${finding.code ?? "suggestion"}:${index}`}><strong>Suggestion:</strong> {finding.message}</li>)}</ul></details> : null}{(missingMedia || item.format === "reel") && item.format !== "carousel" && actionContext && !approved ? <div className="content-media-picker"><button type="button" disabled={mediaLoading || pending} onClick={() => void openMediaLibrary()}><ImagePlus aria-hidden="true"/>{mediaLoading ? "Loading media…" : missingMedia ? "Choose media" : "Replace video"}</button><label>Upload an approved {mediaKind}<input aria-label={`Upload an approved ${mediaKind}`} type="file" accept={mediaKind === "video" ? "video/mp4" : "image/jpeg,image/png,image/webp"} disabled={mediaLoading || pending} onChange={(event) => void uploadMedia(event.target.files?.[0])}/></label>{mediaLibrary ? <><p>{mediaLibrary.assets.length ? `Select production ${mediaKind}${mediaLibrary.assets.length === 1 ? "" : "s"} from the Brand library.` : `No indexed ${mediaKind} assets are available in the Brand library.`}</p><div role="group" aria-label="Production media library">{mediaLibrary.assets.filter((asset) => asset.kind === mediaKind && asset.previewRef).map((asset) => <label key={asset.id}><input type="checkbox" checked={selectedMedia.includes(asset.id)} disabled={mediaLoading || pending} onChange={(event) => setSelectedMedia((current) => event.target.checked ? [...current, asset.id] : current.filter((id) => id !== asset.id))}/>{asset.previewRef ? (mediaKind === "video" ? <video src={asset.previewRef} preload="metadata" aria-label={asset.name}/> : <img src={asset.previewRef} alt=""/>) : null}<span>{asset.name}</span></label>)}</div>{mediaLibrary.libraries.length === 0 ? <small>No media libraries are configured. Upload approved media or connect Google Drive from Settings.</small> : null}{mediaLibrary.assets.some((asset) => asset.kind === mediaKind && asset.previewRef) ? <button type="button" disabled={mediaLoading || pending || selectedMedia.length === 0 || (mediaKind === "video" ? selectedMedia.length !== 1 : selectedMedia.length > 12)} onClick={() => void attachMedia()}>{mediaLoading ? "Attaching…" : `Attach ${selectedMedia.length || "selected"} ${mediaKind}${selectedMedia.length === 1 ? "" : "s"}`}</button> : null}</> : null}{mediaLibrary?.uploadsAvailable === false ? <small>Private media uploads are unavailable right now.</small> : null}</div> : null}</section> : null}
    {authenticated && editorialClaims ? <section className="content-review-findings" aria-label="Editorial evidence">
      <h2>Sources for this draft</h2>
      <p>These are the claims recorded for this reviewed version, not citations for every sentence. Text labelled “Illustrative example” is not presented as a fact.</p>
      {editorialClaims.length ? <ul>{editorialClaims.map((claim) => <li key={claim.claimId}><p>{claim.text}</p><small>{claim.verificationState} · Evidence freshness: {claim.freshness}</small>{claim.sources.length ? <ul>{claim.sources.map((source, index) => {
        const link = evidenceLink(source.sourceUrl);
        return <li key={`${source.sourceUrl}:${index}`}>{link ? <a href={link} target="_blank" rel="noopener noreferrer">{source.sourceTitle}</a> : <span>{source.sourceTitle}</span>}</li>;
      })}</ul> : null}</li>)}</ul> : <p>No factual claims were cited for this version.</p>}
    </section> : null}
    {authenticated && staleClaimBlocks && !approved ? <section className="content-review-findings" aria-label="Fix stale claim">
      <h2 ref={staleEvidenceHeading} tabIndex={-1} className="review-focus-target">Fix stale claims</h2>
      {item.format !== "image" ? <p>This draft uses Studio media. Review the recorded source and update the underlying slides or video before requesting approval; changing the caption alone is not enough.</p> : <>
        <p>Start a new version with a supported claim already in this research, or start with copy that makes no factual claim. The old version is kept.</p>
        {copyChanged ? <p>Save your current caption and run readiness again before using recovery.</p> : null}
        {recovery?.version !== item.currentVersion ? <button type="button" disabled={pending || copyChanged} onClick={() => void run("claim-recovery-options")}>See recovery options</button> : <>
          <fieldset disabled={pending || copyChanged}><legend>Choose the basis of the new draft</legend>
            <label><input type="radio" name="claim-recovery" checked={recoveryChoice === "remove"} onChange={() => setRecoveryChoice("remove")}/> Start a draft without factual claims</label>
            {recovery.replacements.map((claim) => <label key={claim.id}><input type="radio" name="claim-recovery" checked={recoveryChoice === "replace:" + claim.id} onChange={() => setRecoveryChoice("replace:" + claim.id)}/> {claim.text}</label>)}
          </fieldset>
          <p>Recovery replaces the old copy.{recovery.clearsMedia ? " It also detaches the old media, which may contain the claim; the files stay in the Brand library." : ""} Nothing is approved or published automatically.</p>
          <button type="button" disabled={pending || copyChanged || !recoveryChoice} onClick={() => void run("recover-claim", recoveryChoice === "remove" ? { mode: "remove" } : { mode: "replace", claimId: recoveryChoice.slice("replace:".length) })}>Create recovery version</button>
        </>}
      </>}
    </section> : null}
    {authenticated && actionContext && item.status === "published" && item.channel === "Instagram" ? <section className="content-review-findings" aria-label="Campaign companion"><h2>Carousel companion</h2><p>Create a new carousel within this campaign and its reviewed Claim lineage.</p><textarea aria-label="Companion caption" value={companionCaption} onChange={event => setCompanionCaption(event.target.value)} placeholder="Write the carousel caption" maxLength={5000}/><button type="button" disabled={pending || !companionCaption.trim()} onClick={() => startTransition(async () => { try { setError(""); const response = await fetch("/api/content/companion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brandId: actionContext.brandId, campaignId: item.campaignId, caption: companionCaption }) }); const result = await response.json() as { assetId?: string; error?: string }; if (!response.ok || !result.assetId) throw new Error(result.error ?? "Carousel creation failed."); router.push(`/content/${encodeURIComponent(item.campaignId)}/${encodeURIComponent(result.assetId)}?brand=${encodeURIComponent(actionContext.brandId)}`); } catch (failure) { setError(failure instanceof Error ? failure.message : "Carousel creation failed."); } })}>Create carousel companion</button>{error && !showErrorByPublish ? <p role="alert">{error}</p> : null}</section> : null}
    {authenticated && actionContext && item.format === "carousel" && !approved && !publishingLocked ? actionContext.ownerCarouselNeedsEvidence ? <section className="content-review-findings" aria-label="Carousel Studio">
      <h2>Carousel Studio</h2>{sourceKey&&registeredSource===sourceKey?<><p>Attach the verified source to this draft. The caption stays unchanged and nothing is published.</p>
        <button ref={sourceRecoveryButton} type="button" disabled={pending||copyChanged} onClick={()=>void attachRegisteredSource()}>
          Attach verified source to this draft
        </button></>:<><p>This caption is saved. To start slides, create a sourced copy using a claim from an existing campaign. The original draft stays here. Only the caption and draft details are copied.</p>
        <ManualDraftComposer brandId={actionContext.brandId} openerRef={sourceRecoveryButton} label="Create sourced copy" requireSource initial={{ format: "carousel", title: item.title, audience: item.audience, cta: item.cta, caption: item.caption }}/></>}
    </section> : <CarouselStudio key={item.currentVersion} brandId={actionContext.brandId} campaignId={item.campaignId} assetId={item.id} contentVersion={item.currentVersion} contentVersionId={item.versionId} headingRef={carouselHeading} onImages={setCarouselImages} onReadiness={setCarouselReadiness} onEditorialSlides={setEditorialSlides}/> : null}
    {authenticated && actionContext && item.format === "reel" && item.channel === "Instagram" && item.status !== "published" && publishStatus !== "published" ? <section className="content-review-findings" aria-label="Existing Instagram post"><h2>Existing Instagram Reel</h2>{linkedPost ? <><a href={linkedPost.published_url} target="_blank" rel="noopener noreferrer">View the linked Reel</a><p>Kairo recorded the supplied Instagram link. Kairo did not verify or publish it, and performance metrics are unavailable.</p></> : <><p>Already posted through Meta? Link the live Reel here to avoid publishing it twice.</p><label>Instagram Reel URL <input type="url" value={externalUrl} onChange={event => setExternalUrl(event.target.value)} placeholder="https://www.instagram.com/reel/…/"/></label><button type="button" disabled={pending || !instagramReelShortcode(externalUrl)} onClick={() => run("link-external-reel", { publishedUrl: externalUrl, channelAccountId: accountId })}>Link existing Reel</button></>}</section> : null}
    {showFormatRecovery ? <section className="content-review-findings" aria-label="Publishing recovery">
      <h2>{publishStatus === "failed" ? "Create a corrected copy to try again" : "This version cannot be published as saved"}</h2>
      <p>{actionContext?.publishingBlock ?? publishDetail} The saved format of this version cannot be changed, and {approved ? "it is already approved and locked" : "approving it would lock it"} without a way to publish. Create a corrected copy instead: Kairo copies the caption and attached media into a new draft in a supported Instagram format. Nothing is approved, scheduled or published automatically, and this version stays here unchanged.</p>
      <button type="button" className="editorial-toggle" disabled={pending} onClick={() => void recoverFormat()}>Create corrected copy</button>
    </section> : null}
    {authenticated ? <section className="content-next-step" aria-label="Next step"><h2>Next step</h2><p>{nextStep.message}</p>{publishStatus === "unknown" && publishCommand?.id ? <div><p>Do not schedule or publish this again until you have checked {item.channel}. Kairo will not retry on its own.</p><label><input type="checkbox" checked={checkedDestination} onChange={event => setCheckedDestination(event.target.checked)}/> I checked {item.channel} for this post</label><label>Live post link (only if it is live)<input type="url" value={liveUrl} onChange={event => setLiveUrl(event.target.value)} placeholder="https://…"/></label><div><button type="button" disabled={pending || !checkedDestination || !liveUrl.trim()} onClick={() => run("resolve-unknown", { commandId: publishCommand.id, outcome: "published", confirmedCheckedDestination: true, publishedUrl: liveUrl.trim() })}>It is live — record it</button><button type="button" disabled={pending || !checkedDestination} onClick={() => { if (window.confirm("Confirm this post is not on the destination. Kairo will mark it not published; nothing will be sent until you retry explicitly.")) run("resolve-unknown", { commandId: publishCommand.id, outcome: "not-published", confirmedCheckedDestination: true }); }}>It is not there</button></div></div> : null}</section> : null}
    {confirmingSchedule && approved && !publishingLocked ? <section className="content-schedule-confirmation" aria-label="Confirm schedule"><p>{scheduleConfirmation({ destinationName: publishDestination?.displayName ?? identity, channel: item.channel, localTime: scheduledFor.replace("T", " "), zone: publishingZone ?? "local time" })}</p><button type="button" disabled={pending} onClick={schedule}>Confirm schedule</button><button type="button" onClick={() => setConfirmingSchedule(false)}>Cancel</button></section> : null}
    <section className="content-approval-bar" id="approval" aria-label="Approval actions"><div><span><Lock aria-hidden="true"/></span><p><span className="content-publish-status" role="status"><strong>{linkedPost ? "Linked to live Reel" : submittingPublish ? "Submitting publish request" : publishMessage ?? (approved ? "Approved & locked" : copyChanged ? "Unsaved changes" : effectiveReviewStatus === "passed" ? "Ready to approve" : effectiveReviewStatus === "revision-required" ? "Changes needed" : "Needs review")}</strong><small>{linkedPost ? "This Reel was published outside Kairo. Do not schedule it again." : submittingPublish ? "Waiting for Kairo to acknowledge the request." : publishDetail ?? (scheduled ? "Kairo has accepted the publishing request. It is not live yet." : approved ? "This exact version is locked for its destination." : copyChanged ? "Save this version, then check readiness again — the previous result no longer applies." : effectiveReviewStatus === "passed" ? "Readiness passed for this exact version." : effectiveReviewStatus === "revision-required" ? "Make the required changes and run the review again." : "Run readiness review before approval.")}{safeFailureCode ? ` (${safeFailureCode})` : ""}</small></span>{scheduled && publishCommand?.scheduledFor && publishingZone ? <time dateTime={publishCommand.scheduledFor}>{zonedWallTime(publishCommand.scheduledFor, publishingZone).replace("T", " ")} ({publishingZone})</time> : null}{liveLink ? <a href={liveLink} target="_blank" rel="noopener noreferrer">View on {item.channel}</a> : null}</p></div><div className="content-approval-controls">{canResumeOriginalReel ? <button type="button" disabled={pending || serverAdvanced} onClick={() => {
      if (publishCommand?.id && window.confirm(`Check the original upload and publish to ${identity} only if Instagram says it is ready?`)) {
        void run("resume-instagram-reel", { commandId: publishCommand.id });
      }
    }}><Send/>Resume original Reel</button> : null}{canRetryCarousel ? <button type="button" disabled={pending || serverAdvanced} onClick={() => {
      if (publishCommand?.id && window.confirm(`Retry the exact approved carousel once on ${identity}?`)) {
        void run("resume-instagram-carousel", { commandId: publishCommand.id });
      }
    }}><Send/>Retry approved carousel</button> : null}{authenticated && !approved ? <button type="button" disabled={pending || serverAdvanced || copyChanged || Boolean(linkedPost)} title={copyChanged ? "Save your changes first, then check readiness" : undefined} onClick={() => run("review")}><Check aria-hidden="true"/>{effectiveReviewStatus === "passed" || effectiveReviewStatus === "revision-required" ? "Check again" : "Check readiness"}</button> : null}{authenticated && !approved && actionContext && actionContext.eligibleAccounts.length > 1 ? <select aria-label="Publishing destination" value={accountId} disabled={pending} onChange={(event) => setAccountId(event.target.value)}>{actionContext.eligibleAccounts.map((account) => <option key={account.id} value={account.id}>{account.displayName}</option>)}</select> : null}<button className="approve" type="button" disabled={pending || serverAdvanced || approved || Boolean(linkedPost) || (authenticated && (effectiveReviewStatus !== "passed" || !accountId || copyChanged || Boolean(actionContext?.approveBlocked)))} onClick={approve}>{approved ? <Check/> : <Lock/>}{approved ? "Approved & Locked" : "Approve & Lock"}</button>{authenticated && approved && !publishingLocked && !linkedPost ? <><label className="content-publishing-time">Publishing time ({publishingZone ?? "loading time zone"})<input aria-label="Publishing time" type="datetime-local" value={scheduledFor} disabled={pending || !publishingZone} onChange={(event) => setScheduledFor(event.target.value)}/></label><TimezoneSelect brandId={publishingBrand} value={publishingZone} disabled={pending} onChange={(zone) => setPublishingZone(zone)}/></> : null}{canPublishNow ? <button type="button" disabled={pending || !intentKey} aria-busy={submittingPublish} onClick={openPublishConfirmation}>{submittingPublish ? <ProcessingSpark/> : <Send/>}{submittingPublish ? "Publishing…" : "Publish now"}</button> : null}<button type="button" disabled={pending || !approved || publishingLocked || Boolean(linkedPost) || Boolean(actionContext?.publishingBlock) || (authenticated && !actionContext?.approvedAccountId)} onClick={schedule}><CalendarDays/>{scheduled ? "Scheduled" : "Schedule"}</button>{approveHint ? <small className="content-button-hint">{approveHint}</small> : null}{scheduleHint ? <small className="content-button-hint">{scheduleHint}</small> : null}</div></section>
    {showErrorByPublish && (error || needsLatest || serverAdvanced) ? <div className="content-publish-recovery">
      {error ? <p className="content-action-error" role="alert">{error}</p> : null}
      {needsLatest || serverAdvanced ? <button type="button" disabled={busy || transitionPending} onClick={() => void recoverVersion()}>Load latest version</button> : null}
    </div> : null}
    <dialog ref={publishDialog} className="content-publish-confirmation" aria-labelledby="publish-now-title" aria-describedby="publish-now-description">
      <h2 id="publish-now-title">Publish now?</h2>
      <p id="publish-now-description">Kairo will send this approved version to the account below. This can make the post public.</p>
      <dl>
        <div><dt>Post</dt><dd>{item.title}</dd></div>
        <div><dt>Version</dt><dd>{item.currentVersion} · Approved and locked</dd></div>
        <div><dt>Format</dt><dd>{item.formatLabel}</dd></div>
        <div><dt>Destination</dt><dd>{publishDestination?.displayName} · {item.channel}</dd></div>
        {item.mediaLabel ? <div><dt>Photo</dt><dd data-media-source={item.mediaSource} title={item.mediaLabel}><span className="media-source-label">{item.mediaLabel}</span>{item.mediaSource === "stock" ? " — Publish stock: this approved version publishes with the labelled stock photo. Cancel to keep it unpublished; changing the photo needs a new version, readiness check and approval." : item.mediaSource === "ai" ? " — AI image, not your photo." : ""}</dd></div> : null}
      </dl>
      {previousForPublishNow?.status === "scheduled" ? <p>This sends the scheduled post early instead of keeping its original time.</p> : null}
      {presentedIntent && intentKey !== presentedIntent ? <p role="status">The approved post or its destination changed. Cancel and review it again.</p> : null}
      <div className="content-publish-confirmation-actions">
        <button type="button" onClick={() => publishDialog.current?.close()}>Cancel</button>
        <button type="button" disabled={!intentKey || pending || Boolean(presentedIntent && intentKey !== presentedIntent)} aria-busy={submittingPublish} onClick={() => void confirmPublish()}>{submittingPublish ? <><ProcessingSpark/>Publishing…</> : "Confirm publish"}</button>
      </div>
    </dialog>
  </>;
}
