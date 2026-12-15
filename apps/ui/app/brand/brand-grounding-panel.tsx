"use client";

import { useMemo, useState } from "react";
import {
  brandGroundingReport, RESEARCH_SOURCE_KINDS,
} from "@kairo/domain/brand-grounding";
import { brandExamplePosts } from "@kairo/domain/brand-examples";
import type { BrandBrainRuntimeData, BrandSourceUi } from "../../lib/brand-brain-runtime";
import { cardDisplayText } from "../../lib/ai-presentation";
import type { InstagramConnectionStatus } from "../../lib/instagram-connection-status";
import { instagramRefreshNotice, type InstagramAnalysisRefreshResult, type InstagramAnalysisSummary, type InstagramRankingCategory } from "../../lib/instagram-refresh";

/**
 * Deep brand grounding: research routes (official / owner-supplied only),
 * depth tier + quality gate, and ready example Post/Carousel/Reel built
 * deterministically from confirmed Brand DNA. Examples are a preview —
 * nothing is drafted, scheduled or published from here.
 */
export function BrandGroundingPanel({ runtime, sources, brandName, onOpenTab, instagram, instagramAnalysis, brandId, onRefreshed }: {
  instagramAnalysis?: InstagramAnalysisSummary | null;
  brandId?: string;
  onRefreshed?: () => void;
  instagram?: InstagramConnectionStatus;
  runtime?: BrandBrainRuntimeData;
  sources: BrandSourceUi[];
  brandName?: string;
  onOpenTab: (tab: "dna" | "sources") => void;
}) {
  const [format, setFormat] = useState<"post" | "carousel" | "reel">("post");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState("");
  const [analysis, setAnalysis] = useState<InstagramAnalysisSummary | null>(instagramAnalysis ?? null);
  async function refreshInstagram() {
    if (!brandId || !instagram?.channelId || refreshing) return;
    setRefreshing(true); setRefreshNotice("Refreshing Instagram analysis from authorised posts…");
    try {
      const res = await fetch("/api/channels", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "refresh-instagram-analysis", brandId, channelAccountId: instagram.channelId }) });
      const body = await res.json().catch(() => null) as (InstagramAnalysisRefreshResult & { error?: string }) | null;
      if (!res.ok || !body) throw new Error(body?.error ?? "Could not refresh Instagram analysis. The previous analysis was kept.");
      setRefreshNotice(instagramRefreshNotice(body));
      if (body.ranking) setAnalysis({ username: body.username, retrievedAt: body.retrievedAt, ranking: body.ranking, limitations: body.limitations });
      onRefreshed?.();
    } catch (e) { setRefreshNotice(e instanceof Error ? e.message : "Could not refresh Instagram analysis."); }
    finally { setRefreshing(false); }
  }
  const brain = useMemo(() => runtime?.brain ?? [], [runtime]);
  const report = useMemo(() => brandGroundingReport(brain), [brain]);
  const examples = useMemo(
    () => brandExamplePosts(brain, brandName?.trim() || "Your brand"),
    [brain, brandName],
  );
  const example = examples.find((item) => item.format === format) ?? examples[0]!;

  const sourceStatus = (kindId: string): string => {
    const text = sources.map((source) => `${source.type} ${source.sourceUrl ?? ""} ${source.title}`.toLowerCase()).join(" ");
    if (kindId === "instagram-official") {
      // Same channel_accounts truth as Settings/Setup, never source text.
      if (instagram) return instagram.warning ?? instagram.label;
      return text.includes("instagram") ? "Link added — not connected" : "Connect in Settings";
    }
    if (kindId === "website") return sources.some((source) => ["url", "website"].includes(source.type)) ? "Added" : "Add your URL";
    if (kindId === "menu-price-list") return /menu|price/.test(text) ? "Added" : "Paste link or text";
    if (kindId === "reviews-owner-supplied") return /review|testimonial/.test(text) ? "Added" : "Paste your reviews";
    return report.deep.find((item) => item.field.fieldKey === "voice.examples")?.state === "confirmed"
      ? "Added" : "Paste best captions";
  };

  return (
    <section className="brand-grounding" aria-labelledby="brand-grounding-heading">
      <header className="brand-grounding-head">
        <div>
          <span>Deep brand grounding</span>
          <h2 id="brand-grounding-heading">{report.tierLabel}</h2>
          <p>
            Research from official connects and sources you supply fills your
            Brand DNA — language, signature phrases, offers, place, pains —
            so generation sounds like you. No scraping, no passwords.
          </p>
        </div>
        <span className="brand-grounding-score" aria-label={`Grounding depth ${report.depthScore} percent`}>
          {report.depthScore}% deep
        </span>
      </header>

      <ol className="brand-grounding-sources">
        {RESEARCH_SOURCE_KINDS.map((kind) => (
          <li key={kind.id}>
            <div>
              <strong>{kind.label}</strong>
              <small>{kind.route}</small>
              <small className="brand-grounding-never">{kind.never}</small>
            </div>
            <span className="brand-grounding-status">{sourceStatus(kind.id)}</span>
          </li>
        ))}
      </ol>
      <div className="brand-grounding-actions">
        {instagram?.channelId ? <button type="button" disabled={refreshing || !brandId} aria-busy={refreshing} onClick={refreshInstagram}>{refreshing ? "Refreshing…" : "Refresh Instagram analysis"}</button> : null}
        <button type="button" onClick={() => onOpenTab("sources")}>Add research sources</button>
        <button type="button" onClick={() => onOpenTab("dna")}>Confirm deep brand fields</button>
      </div>

      {refreshNotice ? <p role="status" aria-live="polite">{refreshNotice}</p> : null}
      {analysis ? <InstagramRankingSection analysis={analysis} /> : instagram?.channelId ? (
        <p className="brand-grounding-note">No Instagram ranking yet — refresh analysis to import up to 50 authorised posts and rank highest-viewed, most-liked, most-discussed and recent posts (analysis cap 24).</p>
      ) : null}
      <ul className="brand-grounding-fields" aria-label="Deep brand fields">
        {report.deep.map(({ field, state }) => (
          <li key={field.fieldKey} className={`state-${state}`}>
            <strong>{field.label}</strong>
            <span>{state === "confirmed" ? "Confirmed" : state === "suggested" ? "Suggested — confirm it" : "Missing"}</span>
            <small>{field.why}</small>
          </li>
        ))}
      </ul>

      {report.missingQuestions.length ? (
        <div className="brand-grounding-questions">
          <h3>Ask, don’t invent</h3>
          <ul>{report.missingQuestions.map((question) => <li key={question}>{question}</li>)}</ul>
        </div>
      ) : null}

      <div className="brand-examples">
        <header>
          <div>
            <h3>Example posts from your Brand DNA</h3>
            <p>Preview only — built from confirmed fields, placeholders where research is missing. Nothing is published.</p>
          </div>
          <div className="brand-examples-tabs" role="group" aria-label="Example format">
            {(["post", "carousel", "reel"] as const).map((item) => (
              <button key={item} type="button" aria-pressed={format === item}
                className={format === item ? "selected" : ""}
                onClick={() => setFormat(item)}>
                {item === "post" ? "Post" : item === "carousel" ? "Carousel" : "Reel"}
              </button>
            ))}
          </div>
        </header>
        <article className={`brand-example format-${example.format}`} aria-label={example.title}>
          <span className="brand-example-kicker" title={example.title}>{cardDisplayText(example.title, 80)}</span>
          <strong className="brand-example-hook" title={example.hook}>{cardDisplayText(example.hook, 120)}</strong>
          <ul>{example.body.map((line) => <li key={line} title={line}>{cardDisplayText(line, 180)}</li>)}</ul>
          <p className="brand-example-caption" title={example.caption}>{cardDisplayText(example.caption, 240)}</p>
          <p className="brand-example-cta" title={example.cta}>{cardDisplayText(example.cta, 80)}</p>
          <small>
            {example.missing.length
              ? `Still to confirm: ${example.missing.join(", ")}.`
              : "Built entirely from confirmed Brand DNA."}
          </small>
        </article>
      </div>
    </section>
  );
}

function metricLabel(post: InstagramRankingCategory["posts"][number]): string {
  const parts = [
    post.viewCount !== undefined ? `${post.viewCount.toLocaleString("en-GB")} views` : "views unavailable",
    post.likeCount !== undefined ? `${post.likeCount.toLocaleString("en-GB")} likes` : "likes unavailable",
    post.commentsCount !== undefined ? `${post.commentsCount.toLocaleString("en-GB")} comments` : "comments unavailable",
  ];
  return parts.join(" · ");
}
function RankingCategory({ label, category }: { label: string; category: InstagramRankingCategory }) {
  return (
    <div className="ig-ranking-category">
      <strong>{label} · {category.count}</strong>
      {category.posts.length ? (
        <ol>{category.posts.map((post) => (
          <li key={post.id}>
            {post.permalink
              ? <a href={post.permalink} target="_blank" rel="noreferrer">{cardDisplayText(post.caption || post.mediaType || "Instagram post", 90)}</a>
              : <span>{cardDisplayText(post.caption || post.mediaType || "Instagram post", 90)}</span>}
            <small>{metricLabel(post)}</small>
          </li>))}
        </ol>
      ) : <small>No posts with this metric in the import — missing metrics are excluded, never counted as zero.</small>}
    </div>
  );
}
export function InstagramRankingSection({ analysis }: { analysis: InstagramAnalysisSummary }) {
  const r = analysis.ranking;
  return (
    <section className="ig-ranking" aria-label="Instagram import ranking">
      <header>
        <strong>Instagram import ranking{analysis.username ? ` · @${analysis.username}` : ""}</strong>
        <small>
          Imported {r.importedPosts}/{r.importLimit} authorised posts · analysed {r.analysedPosts} (cap {r.analysisLimit}) ·
          {" "}{r.topPerformerPosts} top performers in analysis · views available {r.viewsAvailablePosts}, missing {r.viewsMissingPosts}
          {analysis.retrievedAt ? ` · updated ${new Date(analysis.retrievedAt).toLocaleString("en-GB")}` : ""}
        </small>
      </header>
      <div className="ig-ranking-grid">
        <RankingCategory label="Highest-viewed" category={r.highestViewed} />
        <RankingCategory label="Most-liked" category={r.mostLiked} />
        <RankingCategory label="Most-discussed" category={r.mostDiscussed} />
        <RankingCategory label="Recent" category={r.recent} />
      </div>
      {r.viewsMissingPosts ? <p className="brand-grounding-note">View counts are reels/video insights only where Meta returns them. Posts without views are excluded from highest-viewed, never treated as zero.</p> : null}
    </section>
  );
}
