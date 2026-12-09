/** Read-only editorial hints. Never use these as publishing or factual approval. */
type EditorialMedia =
  | { format: "image"; hasImage?: boolean; altText?: string }
  | { format: "carousel"; slides?: readonly { headline?: string; body?: string }[] }
  | { format: "reel"; planned?: { opening?: string; containsSpeech?: boolean; hasCaptions?: boolean }; hasVideo?: boolean };

type HintCode = "caption-empty" | "opener-wraps" | "multiple-actions" | "hashtag-repeated" | "image-missing" | "alt-text-empty"
  | "slides-incomplete" | "cover-copy-empty" | "slide-copy-repeated"
  | "video-missing" | "reel-opening-empty" | "speech-captions-missing";

type Hint = { code: HintCode; message: string; slideNumbers?: readonly number[] };
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const feedPreviewLength = 125;
const captionActions = [
  /\bsave (?:this|it)\b/i,
  /\bshare (?:this|it)\b/i,
  /\bfollow (?:me|us|for)\b/i,
  /\b(?:dm|message) (?:me|us)\b/i,
  /\blink in (?:the |my |our )?bio\b/i,
];

function copyKey(text = "") {
  return text.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

/** Undefined means unavailable, not missing: do not infer missing assets from incomplete metadata. */
export function reviewInstagramEditorial(caption: string, media: EditorialMedia) {
  const hints: Hint[] = [];
  let end = 0;
  let truncated = false;
  let graphemes = 0;
  for (const part of segmenter.segment(caption)) {
    if (graphemes === feedPreviewLength) {
      truncated = true;
      break;
    }
    end = part.index + part.segment.length;
    graphemes++;
  }
  const preview = caption.slice(0, end);
  if (!caption.trim()) {
    hints.push({ code: "caption-empty", message: "Add a caption if it helps the reader understand the post." });
  } else if (truncated && !/[\r\n]/u.test(preview)) {
    hints.push({ code: "opener-wraps", message: "Check that the main point comes through before the caption is shortened." });
  }
  if (captionActions.filter(action => action.test(caption)).length > 1) {
    hints.push({ code: "multiple-actions", message: "Choose one main action for the reader." });
  }
  const hashtags = Array.from(caption.matchAll(/(?:^|[^\p{L}\p{M}\p{N}_#])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)/gu), match => copyKey(match[1]));
  if (new Set(hashtags).size !== hashtags.length) {
    hints.push({ code: "hashtag-repeated", message: "Remove repeated hashtags." });
  }

  if (media.format === "image") {
    if (media.hasImage === false) hints.push({ code: "image-missing", message: "Add the image you want people to see." });
    if (media.hasImage === true && media.altText !== undefined && !media.altText.trim()) {
      hints.push({ code: "alt-text-empty", message: "Describe the image for people who can’t see it." });
    }
  } else if (media.format === "carousel" && media.slides !== undefined) {
    if (media.slides.length < 2) hints.push({ code: "slides-incomplete", message: "Add another slide or use a single image." });
    if (media.slides[0] && !media.slides[0].headline?.trim() && !media.slides[0].body?.trim()) {
      hints.push({ code: "cover-copy-empty", message: "Check whether the cover makes the value of swiping clear without text." });
    }
    const seen = new Map<string, number>();
    media.slides.forEach((slide, i) => {
      const headline = copyKey(slide.headline);
      const body = copyKey(slide.body);
      if (!headline && !body) return;
      const key = JSON.stringify([headline, body]);
      const first = seen.get(key);
      if (first === undefined) seen.set(key, i + 1);
      else hints.push({ code: "slide-copy-repeated", message: "Check that each slide adds something useful.", slideNumbers: [first, i + 1] });
    });
  } else if (media.format === "reel") {
    if (media.hasVideo === false) hints.push({ code: "video-missing", message: "Add or render the video before reviewing the final Reel." });
    if (media.planned?.opening !== undefined && !media.planned.opening.trim()) {
      hints.push({ code: "reel-opening-empty", message: "Decide what the viewer sees or hears first." });
    }
    if (media.planned?.containsSpeech === true && media.planned.hasCaptions === false) {
      hints.push({ code: "speech-captions-missing", message: "Add captions for the spoken audio." });
    }
  }
  return { preview, truncated, hints };
}
