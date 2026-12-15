import type { InstagramRecentMedia, InstagramSourceIntelligence } from "./instagram-connection";
import { INSTAGRAM_ANALYSIS_LIMIT, INSTAGRAM_IMPORT_LIMIT, selectInstagramAnalysisMedia } from "./instagram-media-selection";

const STOP_WORDS = new Set(["about","after","again","also","and","are","been","before","but","can","for","from","have","how","into","its","just","more","new","not","our","out","that","the","their","this","was","what","when","where","which","who","will","with","you","your"]);

export function analyzeInstagramSource(media: InstagramRecentMedia[]): InstagramSourceIntelligence {
  const imported = media.slice(0, INSTAGRAM_IMPORT_LIMIT);
  const selection = selectInstagramAnalysisMedia(imported);
  const sample = selection.analysisMedia;
  const patterns: InstagramSourceIntelligence["patterns"] = [];
  if (sample.length) {
    const types = group(sample, (item) => normalizedType(item));
    patterns.push({kind:"media-mix",label:"Top + recent format mix",observation:formatGroups(types),evidenceMediaIds:sample.map((item) => item.id)});

    const topics = topicGroups(sample);
    for (const [topic, items] of topics.slice(0, 3)) patterns.push({kind:"topic",label:`Recurring topic: ${topic}`,observation:`Appears in ${items.length} of ${sample.length} analysed top/recent captions.`,evidenceMediaIds:items.map((item) => item.id)});

    const recent = imported.slice(0, selection.recentMediaIds.length);
    const timed = recent.filter((item) => item.timestamp && Number.isFinite(Date.parse(item.timestamp)));
    if (timed.length >= 3) {
      const weekdays = group(timed, (item) => new Intl.DateTimeFormat("en", {weekday:"long",timeZone:"UTC"}).format(new Date(item.timestamp!)));
      const [day, items] = [...weekdays.entries()].sort(groupOrder)[0]!;
      patterns.push({kind:"timing",label:"Most-used publishing day",observation:`${day} appears most often in this ${timed.length}-post recent UTC sample. This is descriptive, not a performance recommendation.`,evidenceMediaIds:items.map((item) => item.id)});
    }

    const viewed = imported.filter((item) => item.viewCount !== undefined);
    if (viewed.length) {
      const leaders = [...viewed].sort((a,b) => (b.viewCount ?? 0)-(a.viewCount ?? 0)).slice(0, Math.min(5, viewed.length));
      patterns.push({kind:"engagement",label:"Highest-viewed posts",observation:`Ranks ${viewed.length} imported posts with available view counts; posts without view data are excluded, not treated as zero.`,evidenceMediaIds:leaders.map((item) => item.id)});
    }
    const liked = imported.filter((item) => item.likeCount !== undefined);
    if (liked.length) {
      const leaders = [...liked].sort((a,b) => (b.likeCount ?? 0)-(a.likeCount ?? 0) || (b.commentsCount ?? 0)-(a.commentsCount ?? 0)).slice(0, Math.min(5, liked.length));
      patterns.push({kind:"engagement",label:"Most-liked posts",observation:`Ranks ${liked.length} imported posts by likes, with comments as tie-break; missing metrics are excluded, not treated as zero.`,evidenceMediaIds:leaders.map((item) => item.id)});
    }
    const commented = imported.filter((item) => item.commentsCount !== undefined);
    if (commented.length >= 2) {
      const leaders = [...commented].sort((a,b) => (b.commentsCount ?? 0)-(a.commentsCount ?? 0)).slice(0, Math.min(3, commented.length));
      patterns.push({kind:"engagement",label:"Most-discussed posts",observation:`Ranks ${commented.length} imported posts by comments.`,evidenceMediaIds:leaders.map((item) => item.id)});
    }
  }
  const metricsSampleSize = imported.filter((item) => item.viewCount !== undefined || item.likeCount !== undefined || item.commentsCount !== undefined).length;
  const limitations = [`Patterns describe the top-performing and recent posts selected from ${imported.length} imported authorised posts and do not establish causation.`];
  if (!imported.some((item) => item.viewCount !== undefined)) limitations.push("View counts were unavailable, so highest-viewed ranking fell back to likes and comments.");
  if (!metricsSampleSize) limitations.push("Engagement counts were unavailable, so no engagement pattern was inferred and analysis used recent posts only.");
  if (!sample.some((item) => item.mediaUrl || item.thumbnailUrl)) limitations.push("Media previews were unavailable, so visual style was not inferred.");
  const byId = new Map(imported.map((item) => [item.id, item]));
  const rankedPost = (id: string) => { const item = byId.get(id)!; return {
    id: item.id,
    ...(item.caption?.trim() ? { caption: item.caption.trim().replace(/\s+/g, " ").slice(0, 140) } : {}),
    ...((item.mediaProductType ?? item.mediaType) ? { mediaType: (item.mediaProductType ?? item.mediaType)!.toLowerCase() } : {}),
    ...(item.permalink?.startsWith("https://") ? { permalink: item.permalink } : {}),
    ...(item.timestamp ? { timestamp: item.timestamp } : {}),
    ...(item.viewCount !== undefined ? { viewCount: item.viewCount } : {}),
    ...(item.likeCount !== undefined ? { likeCount: item.likeCount } : {}),
    ...(item.commentsCount !== undefined ? { commentsCount: item.commentsCount } : {}),
  }; };
  const category = (ids: string[], show = 5) => ({ count: ids.length, posts: ids.slice(0, show).map(rankedPost) });
  const viewsAvailablePosts = imported.filter((item) => item.viewCount !== undefined).length;
  const ranking = {
    importLimit: INSTAGRAM_IMPORT_LIMIT,
    importedPosts: imported.length,
    analysisLimit: INSTAGRAM_ANALYSIS_LIMIT,
    analysedPosts: sample.length,
    topPerformerPosts: selection.analysedMediaIds.filter((id) => selection.topPerformerMediaIds.includes(id)).length,
    highestViewed: category(selection.highestViewedMediaIds),
    mostLiked: category(selection.mostLikedMediaIds),
    mostDiscussed: category(selection.mostDiscussedMediaIds),
    recent: category(selection.recentMediaIds, 3),
    viewsAvailablePosts,
    viewsMissingPosts: imported.length - viewsAvailablePosts,
  };
  return {
    ranking,
    sampleSize: imported.length,
    analysisSampleSize: sample.length,
    metricsSampleSize,
    topPerformerMediaIds: selection.topPerformerMediaIds,
    recentMediaIds: selection.recentMediaIds,
    ...(selection.highestViewedMediaId ? { highestViewedMediaId: selection.highestViewedMediaId } : {}),
    ...(selection.mostLikedMediaId ? { mostLikedMediaId: selection.mostLikedMediaId } : {}),
    ...(selection.mostCommentedMediaId ? { mostCommentedMediaId: selection.mostCommentedMediaId } : {}),
    patterns,
    limitations,
  };
}

function normalizedType(item: InstagramRecentMedia) { return (item.mediaProductType ?? item.mediaType ?? "unknown").toLowerCase(); }
function group<T>(items:T[], key:(item:T)=>string) { const result=new Map<string,T[]>(); for(const item of items){const value=key(item);result.set(value,[...(result.get(value)??[]),item]);} return result; }
function groupOrder<T>(a:[string,T[]],b:[string,T[]]) { return b[1].length-a[1].length || a[0].localeCompare(b[0]); }
function formatGroups(groups:Map<string,InstagramRecentMedia[]>) { return [...groups.entries()].sort(groupOrder).map(([name,items])=>`${name}: ${items.length}`).join(", "); }
function topicGroups(media:InstagramRecentMedia[]) {
  const topics=new Map<string,InstagramRecentMedia[]>();
  for(const item of media){
    const words=new Set((item.caption?.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]{2,}/gu)??[]).filter((word)=>!STOP_WORDS.has(word)&&!/^\d+$/.test(word)));
    for(const word of words){const items=topics.get(word)??[];items.push(item);topics.set(word,items);}
  }
  return [...topics.entries()].filter(([,items])=>items.length>=2).sort(groupOrder);
}
