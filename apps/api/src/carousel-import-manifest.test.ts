import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { readPinnedCarouselManifest } from "./carousel-import-manifest";

const hash=(value:Buffer)=>createHash("sha256").update(value).digest("hex");
const data=()=>({
  schemaVersion:1,
  draft:{workspaceId:"ws",brandId:"brand",projectId:"carousel",projectRevision:3,contentVersionId:"post-v3",channelAccountId:"ig"},
  destinationRef:"instagram-ref",captionSha256:"a".repeat(64),
  slides:[{slideId:"first",sha256:"b".repeat(64)},{slideId:"second",sha256:"c".repeat(64)}],
});
const encode=(value:unknown)=>Buffer.from(JSON.stringify(value));

describe("separately pinned server carousel manifest",()=>{
  it("preserves exact binding and order without reading URLs, paths or instructions",()=>{
    const expected=data();
    const buf=encode({...expected,extraPath:"not-a-path-to-read"});
    const {schemaVersion,...manifest}=expected;
    expect(readPinnedCarouselManifest(buf,hash(buf))).toEqual(manifest);
  });
  it("rejects a changed caption, destination or slide order even when otherwise valid",()=>{
    const original=data();
    const pin=hash(encode(original));
    for(const input of [{...original,destinationRef:"different"},{...original,captionSha256:"d".repeat(64)},
      {...original,slides:[...original.slides].reverse()}]) {
      expect(()=>readPinnedCarouselManifest(encode(input),pin)).toThrow("Invalid trusted carousel manifest");
    }
  });
  it("rejects malformed, oversized and structurally invalid manifests even with a matching pin",()=>{
    const original=data();
    for(const bytes of [
      Buffer.from([255]),Buffer.from("{"),Buffer.alloc(8193),
      encode({...original,draft:{...original.draft,projectRevision:0}}),
      encode({...original,slides:[original.slides[0],original.slides[0]]}),
      encode({...original,slides:[original.slides[0],{slideId:"second",sha256:"x"}]}),
    ]) expect(()=>readPinnedCarouselManifest(bytes,hash(bytes))).toThrow("Invalid trusted carousel manifest");
  });
});
