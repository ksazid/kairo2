import {describe,expect,it} from "vitest";
import {analyzeInstagramSource} from "./instagram-source-intelligence";

describe("Instagram source intelligence",()=>{
  it("derives inspectable patterns with bounded evidence and explicit limitations",()=>{
    const result=analyzeInstagramSource([
      {id:"m1",caption:"Duke performance for daily riders",mediaProductType:"REELS",timestamp:"2026-08-03T10:00:00Z",likeCount:20,commentsCount:3,thumbnailUrl:"https://cdn.example/m1.jpg"},
      {id:"m2",caption:"Daily performance setup",mediaType:"CAROUSEL_ALBUM",timestamp:"2026-08-10T12:00:00Z",likeCount:10,commentsCount:1},
      {id:"m3",caption:"Performance comparison",mediaType:"IMAGE",timestamp:"2026-08-17T13:00:00Z"},
    ]);
    expect(result).toMatchObject({sampleSize:3,analysisSampleSize:3,metricsSampleSize:2,mostLikedMediaId:"m1"});
    expect(result.patterns.find((pattern)=>pattern.kind==="topic")).toMatchObject({label:"Recurring topic: performance",evidenceMediaIds:["m1","m2","m3"]});
    expect(result.patterns.find((pattern)=>pattern.kind==="timing")?.observation).toContain("descriptive, not a performance recommendation");
    expect(result.patterns.find((pattern)=>pattern.label==="Most-liked posts")?.evidenceMediaIds).toEqual(["m1","m2"]);
    expect(result.limitations[0]).toContain("do not establish causation");expect(result.limitations.join(" ")).toContain("View counts were unavailable");
  });

  it("does not invent engagement or visual evidence when fields are missing",()=>{
    const result=analyzeInstagramSource([{id:"m1",caption:"A single post"}]);
    expect(result.patterns.some((pattern)=>pattern.kind==="engagement")).toBe(false);
    expect(result.limitations.join(" ")).toContain("Engagement counts were unavailable");
    expect(result.limitations.join(" ")).toContain("visual style was not inferred");
  });

  it("analyses highest-viewed and most-liked winners beyond the recent posts",()=>{
    const media=Array.from({length:30},(_,i)=>({id:`m${i}`,caption:`recent topic ${i}`,mediaType:"IMAGE",likeCount:i,commentsCount:0}));
    media[25]={id:"m25",caption:"winner topic",mediaType:"VIDEO",mediaProductType:"REELS",likeCount:5,commentsCount:50,viewCount:9999} as never;
    media[28]={id:"m28",caption:"liked topic",mediaType:"IMAGE",likeCount:500,commentsCount:2} as never;
    const result=analyzeInstagramSource(media as never);
    expect(result.sampleSize).toBe(30);
    expect(result.highestViewedMediaId).toBe("m25");
    expect(result.mostLikedMediaId).toBe("m28");
    expect(result.topPerformerMediaIds).toContain("m25");
    expect(result.recentMediaIds).toEqual(media.slice(0,10).map((m)=>m.id));
    expect(result.patterns.find((p)=>p.label==="Highest-viewed posts")?.evidenceMediaIds[0]).toBe("m25");
    expect(result.ranking).toMatchObject({importLimit:50,importedPosts:30,analysisLimit:24,viewsAvailablePosts:1,viewsMissingPosts:29});
    expect(result.ranking!.analysedPosts).toBeLessThanOrEqual(24);
    expect(result.ranking!.highestViewed.count).toBe(1);
    expect(result.ranking!.highestViewed.posts[0]).toMatchObject({id:"m25",viewCount:9999,likeCount:5,commentsCount:50});
    expect(result.ranking!.mostLiked.posts[0]).toMatchObject({id:"m28",likeCount:500});
    expect(result.ranking!.mostLiked.posts[0]).not.toHaveProperty("viewCount");
    expect(result.ranking!.recent.count).toBe(10);
  });
});
