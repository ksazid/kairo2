import { reviewInstagramEditorial } from "../../../../lib/instagram-editorial-review";

type Media = Parameters<typeof reviewInstagramEditorial>[1];

const formatTips: Record<Media["format"], string> = {
  carousel: "Make the cover worth a swipe. Check that each slide adds something useful.",
  reel: "Check what viewers see first. If there is speech, review the captions against the audio.",
  image: "Check the crop on a small screen and describe the image if alt text is available.",
};

export function InstagramEditorialPanel({ caption, media }: { caption: string; media: Media }) {
  const { preview, truncated, hints } = reviewInstagramEditorial(caption, media);
  // Existing readiness already handles missing production media, without duplicating alerts here.
  const suggestions = hints.filter(({ code }) => code !== "image-missing" && code !== "video-missing" && code !== "slides-incomplete");
  return <section className="instagram-editorial" aria-labelledby="instagram-editorial-heading">
    <h3 id="instagram-editorial-heading">Instagram draft tips</h3>
    <p>Optional suggestions. Approval and publishing checks are separate.</p>
    <h4>Caption preview <span>(approximate)</span></h4>
    <div className="instagram-editorial-caption" dir="auto">{preview.trim()
      ? <>{preview}{truncated ? <span>… more</span> : null}</>
      : "Write a caption to see how it starts."}</div>
    <p>{formatTips[media.format]}</p>
    {suggestions.length ? <ul aria-label="Draft suggestions">{suggestions.map(({ code, message, slideNumbers }) =>
      <li key={code + (slideNumbers?.join("-") ?? "")}>{slideNumbers ? `Slides ${slideNumbers.join(" and ")}: ` : ""}{message}</li>
    )}</ul> : null}
  </section>;
}
