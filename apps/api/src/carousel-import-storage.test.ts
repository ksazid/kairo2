import {createHash} from "node:crypto";
import {describe,expect,it,vi} from "vitest";
import {createPrivateCarouselStorage} from "./carousel-import-storage";

const hash=(value:string|Uint8Array)=>createHash("sha256").update(value).digest("hex");
const scope={accountId:"account",workspaceId:"workspace",brandId:"brand",projectId:"carousel"};
const bundleId="a".repeat(64);
const prefix=`generated/${hash("workspace\u0000brand").slice(0,24)}/carousel-import/${bundleId}/`;
const storage={provider:"neon-import-private",bucket:"import-proof",endpoint:"https://storage.example.invalid",
  region:"eu-central-1",accessKeyId:"fixture-access",secretAccessKey:"fixture-secret"};
const objects=["carousel-01.jpg","carousel-02.jpg","thumbnail.png","manifest.json"].map((name,i)=>{
  const bytes=Buffer.from(`object#${i}`);
  return {objectKey:prefix+name,bytes,sha256:hash(bytes),mimeType:["image/jpeg","image/jpeg","image/png","application/json"][i]!};
});
function fixture(){
  const data=new Map<string,Buffer>();
  const fetcher=vi.fn<typeof fetch>(async (source,init)=>{
    const target=new URL(String(source));
    const key=target.pathname.replace(/^\/import-proof\//,"");
    expect(target.origin).toBe(storage.endpoint);
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeTruthy();
    if(init?.method==="PUT"){
      expect(new Headers(init.headers).get("authorization")).toMatch(/^AWS4-HMAC-SHA256/);
      expect(new Headers(init.headers).get("x-amz-content-sha256")).toBe(hash(init.body as Buffer));
      data.set(key,Buffer.from(init.body as Buffer));
      return new Response(null,{status:200});
    }
    expect(target.searchParams.has("X-Amz-Signature")).toBe(true);
    const bytes=data.get(key);
    return bytes?new Response(Uint8Array.from(bytes),{headers:{"content-length":String(bytes.length)}}):new Response(null,{status:404});
  });
  const verified=vi.fn(async()=>true);
  const service=createPrivateCarouselStorage({storage,scope,bundleId,verifyFreePrivateStorage:verified,fetch:fetcher});
  return {service,fetcher,verified,data};
}
describe("bounded private carousel storage",()=>{
  it("writes exact bytes once, verifies readback, and skips writes on replay",async()=>{
    const {service,fetcher,data}=fixture();
    await service.ensurePrivateBatch(scope,objects);
    expect(data.size).toBe(4);
    await service.ensurePrivateBatch(scope,objects);
    expect(fetcher.mock.calls.filter(([,init])=>init?.method==="PUT")).toHaveLength(4);
    const first=objects[0]!;
    expect(await service.readBounded({objectKey:first.objectKey,maxBytes:first.bytes.length})).toEqual(first.bytes);
  });
  it("blocks scope, mismatched bytes, incomplete batch and an unverified budget before network",async()=>{
    const {service,fetcher,verified}=fixture();
    await expect(service.ensurePrivateBatch({...scope,accountId:"other"},objects)).rejects.toThrow("scope");
    await expect(service.ensurePrivateBatch(scope,objects.map((o,i)=>i?o:{...o,bytes:Buffer.from("changed")}))).rejects.toThrow("bytes changed");
    await expect(service.ensurePrivateBatch(scope,objects.map((o,i)=>i?o:{...o,objectKey:prefix+"carousel-03.jpg"}))).rejects.toThrow("Incomplete");
    verified.mockResolvedValue(false);
    await expect(service.ensurePrivateBatch(scope,objects)).rejects.toThrow("not verified free");
    await expect(service.readBounded({objectKey:objects[0]!.objectKey,maxBytes:8})).rejects.toThrow("not verified free");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("rejects a corrupt existing object without overwriting it", async()=>{
    const {service,fetcher,data}=fixture();
    data.set(objects[0]!.objectKey,Buffer.from("altered!"));
    await expect(service.ensurePrivateBatch(scope,objects)).rejects.toThrow("does not match");
    expect(fetcher.mock.calls.map(([,init])=>init?.method)).toEqual(["GET"]);
  });
  it("rejects oversized streamed bytes even without Content-Length",async()=>{
    const {service,fetcher}=fixture();
    fetcher.mockResolvedValueOnce(new Response(new ReadableStream({
      start(c){c.enqueue(new Uint8Array(4));c.enqueue(new Uint8Array(6));c.close();}
    })));
    await expect(service.readBounded({objectKey:objects[0]!.objectKey,maxBytes:8})).rejects.toThrow("verified size");
  });
});
