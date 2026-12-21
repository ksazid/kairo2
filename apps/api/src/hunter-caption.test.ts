import { describe, expect, it } from "vitest";
import { cleanHunterTitle, deterministicHunterCaption, deterministicHunterHeadline, polishHunterCaption, providerUnavailable } from "./hunter-caption";
describe("hunter caption", () => {
  it("strips creative brief labels, keeps hook/cta/attribution", () => {
    const out = polishHunterCaption("Creative brief:\nFormat: image\nHook: Your first dental visit, explained\nVisual direction: bright clinic\nCTA: Message us to book\n\nSample imagery · Photo by Jane Doe on Unsplash", { title: "Dental check-ups in Malta" });
    expect(out).not.toMatch(/creative brief|visual direction|format:/i);
    expect(out).toContain("Your next dental check-up, explained simply."); expect(out).not.toContain("Your first dental visit");
    expect(out).toContain("Photo by Jane Doe on Unsplash");
  });
  it("rebuilds brief echo deterministically, no invented price/proof", () => {
    const out = polishHunterCaption("Creative brief:\nTurn signal into post", { title: "Dental check-ups and hygiene in Malta", attribution: "Photo by Ozkan Guner on Unsplash" });
    expect(out).not.toContain("Dental check-ups and hygiene in Malta"); expect(out).toContain("dental check-up");
    expect(out).toContain("Sample imagery · Photo by Ozkan Guner on Unsplash");
    expect(out).not.toMatch(/€|%|rating|guarantee/i);
  });
  it("fallback caption polished", () => {
    expect(deterministicHunterCaption({ title: "Questions to ask at your check-up" })).toContain("Save this post");
  });
  it("garbled offer splice rebuilds from clean title only", () => {
    const out = polishHunterCaption("Dental check-ups and hygiene in Malta: what happens at your first visit Our clinic is only... full equipped, need to know. Book today for a brighter smile and friendly care.", { title: "Dental check-ups and hygiene in Malta: what happens at your first visit", attribution: "Photo by Ozkan Guner on Unsplash" });
    expect(out).not.toContain("what happens at your first visit");
    expect(out).not.toMatch(/full equipped|need to know|Our clinic is only/i);
    expect(out).toContain("Sample imagery · Photo by Ozkan Guner on Unsplash");
  });
  it("clean title drops ellipsis and offer splice tails", () => {
    expect(cleanHunterTitle("Dental check-ups... what Our clinic is only... full equipped, need to know")).toBe("Dental check-ups");
    expect(cleanHunterTitle("Dental check-ups in Malta Our clinic is fully equipped, need to know")).toBe("Dental check-ups in Malta");
    expect(cleanHunterTitle("Dental check-ups and hygiene in Malta: what In order to obtain such excellent results, on…")).toBe("Dental check-ups and hygiene in Malta");
    expect(cleanHunterTitle("Dental check-ups and hygiene in Malta: what happens at your first visit")).toBe("Dental check-ups and hygiene in Malta: what happens at your first visit");
    expect(deterministicHunterCaption({ title: "Dental check-ups... full equipped, need to know" })).not.toMatch(/equipped|need to know/i);
  });
  it("strips source-section suffix from title and caption", () => {
    expect(cleanHunterTitle("The Mobile Dental Unit - On the Road to Better Oral Health | Research")).toBe("The Mobile Dental Unit - On the Road to Better Oral Health");
    expect(deterministicHunterCaption({ title: "Check-ups explained | Blog" })).not.toMatch(/Research|Blog/);
  });
  it("provider unavailable detection", () => {
    expect(providerUnavailable(Object.assign(new Error("x"), { providerCode: "model-unavailable" }))).toBe(true);
    expect(providerUnavailable(new Error("Writing provider unavailable"))).toBe(true);
    expect(providerUnavailable(new Error("validation"))).toBe(false);
  });
  it("confirmed locality mentioned once in draft copy", () => {
    const out = deterministicHunterCaption({ title: "Implants explained", locality: "Sliema, Malta" });
    expect(out).toContain("📍 Sliema, Malta");
    expect(deterministicHunterCaption({ title: "Implants in Sliema", locality: "Sliema, Malta" }).match(/Sliema/g)).toHaveLength(1);
    expect(deterministicHunterCaption({ title: "Implants explained" })).not.toContain("📍");
  });
});

describe("WebSite leak",()=>{
 it("schema type never in headline/caption",()=>{
  expect(cleanHunterTitle("Dental implants explained | WebSite")).not.toMatch(/WebSite/);
  expect(deterministicHunterCaption({title:"WebSite Hair colour guide for salon clients in Malta this season"})).not.toMatch(/WebSite/);
  expect(polishHunterCaption("WebSite\n\nHair colour guide with enough body text to pass the thin check easily today.",{title:"Hair colour guide"})).not.toMatch(/WebSite/);
 });
});

describe("competitor/source title leak",()=>{
 it("caption never evidence title",()=>{
  const t="Rival Dental Malta: Best Implants Guide 2026";
  expect(deterministicHunterCaption({title:t,sector:"clinics"})).not.toContain("Rival");
  expect(polishHunterCaption("Rival Dental Malta: Best Implants Guide 2026. Book with them today for great care and friendly service.",{title:t,sector:"clinics"})).not.toContain("Rival");
  expect(polishHunterCaption("Source: Rival Dental\nGreat care for everyone who visits us this week, message us today.",{title:t,sector:"clinics"})).not.toContain("Rival");
 });
});

describe("artwork headline sector-lock",()=>{
 it("never competitor/evidence title, sector decides",()=>{
  expect(deterministicHunterHeadline({title:"Home - DaVinci Health | Best Clinic Malta",sector:"clinics"})).not.toContain("DaVinci");
  expect(deterministicHunterHeadline({title:"GoToBeach Malta — St Julian's Beach guide",sector:"hotels-experiences"})).toBe("A stay worth slowing down for");
  expect(deterministicHunterHeadline({title:"BeCammo Sliema | Beauty salon",sector:"salons-spas"})).not.toContain("BeCammo");
  expect(deterministicHunterHeadline({title:"Malta Property Guide: Buying Property in Malta (2026)",sector:"real-estate"})).toBe("Buying a home, made simpler");
  expect(deterministicHunterHeadline({title:"Hair colour trends",sector:"clinics"})).toMatch(/clinic appointment/);
  expect(deterministicHunterHeadline({title:"Skin treatment guide",sector:"clinics"})).toMatch(/Skin care/);
 });
});
describe("batch2 brief echo",()=>{
 it("imperative brief never caption; pending detector",async()=>{
  const {isPendingOrBriefContent}=await import("./hunter-caption");
  const out=polishHunterCaption("Turn the Hunter signal into a practical carousel for local diners, with a warm tone and a booking call to action at the end.",{title:"Seasonal menu",sector:"hospitality"});
  expect(out).not.toMatch(/Hunter signal|carousel|call to action/i); expect(out).toMatch(/Seasonal dishes/);
  expect(isPendingOrBriefContent("Creative brief:\nTurn signal into post")).toBe(true);
  expect(isPendingOrBriefContent("Draft generation pending.")).toBe(true);
  expect(isPendingOrBriefContent("Good food, made to be shared.")).toBe(false);
 });
});

describe("clinic subsector headline", () => {
  it("GP brand never dental headline", () => {
    expect(deterministicHunterHeadline({ title: "Dental check-ups", sector: "clinics", brandName: "Dr Borg GP", offer: "Clinic appointments" })).toBe("Your GP appointment, explained simply");
    expect(deterministicHunterHeadline({ title: "Guide", sector: "clinics", brandName: "City Clinic" })).toBe("Your clinic appointment, explained simply");
  });
});
describe("salon headline/caption alignment",()=>{
 it("alias sector, no audience leak, no truncation",()=>{
  const h=deterministicHunterHeadline({title:"Hair guide for hotel guests and car buyers in Malta this season",sector:"salons-spas-fitness",audience:"hotel guests"});
  expect(h).toBe("Fresh hair, styled your way"); expect(h.length).toBeLessThanOrEqual(42);
 });
 it("caption mismatch Hunter topic rebuilds sector topic",()=>{
  const out=polishHunterCaption("Book your hotel stay with pool breakfast and late check-out for a relaxing weekend away today.",{title:"Hair colour guide",sector:"salons-spas"});
  expect(out).toMatch(/Hair colour/); expect(out).not.toMatch(/hotel|pool|breakfast/i);
 });
});

describe("caption topic aligns Hunter evergreen pillar",()=>{
 it("sub-flavour phrases, never generic mismatch",()=>{
  expect(deterministicHunterCaption({title:"Teeth whitening and smile care in Malta",sector:"clinics"})).toMatch(/Teeth whitening/);
  expect(deterministicHunterCaption({title:"Buying guide in Malta",sector:"real-estate"})).toMatch(/Buying a home/);
  expect(deterministicHunterCaption({title:"Hair consultation guide",sector:"salons-spas"})).toMatch(/Hair colour/);
  expect(deterministicHunterCaption({title:"Seasonal menu highlights",sector:"hospitality"})).toMatch(/Seasonal dishes/);
 });
});
