import { createHash } from "node:crypto";
import { S3PrivateCreativeObjectStore, S3TemporaryObjectSigner } from "./private-object-storage";
import type { S3PrivateObjectStorageConfig } from "./private-object-storage";

type Scope=Readonly<{accountId:string;workspaceId:string;brandId:string;projectId:string}>;
type ObjectInput=Readonly<{objectKey:string;bytes:Uint8Array;sha256:string;mimeType:string}>;
const maxObjectBytes=2_000_000;
const maxBatchBytes=13_000_000;
const hash=(value:string|Uint8Array)=>createHash("sha256").update(value).digest("hex");
const slug=/^(?:carousel-(?:0[1-9]|10)\.jpg|thumbnail\.png|manifest\.json)$/;
const scopeIds=["accountId","workspaceId","brandId","projectId"] as const;

/** A single registered import, separate from ordinary Kairo asset storage. */
export function createPrivateCarouselStorage(input:{
  storage:S3PrivateObjectStorageConfig;
  scope:Scope;
  bundleId:string;
  verifyFreePrivateStorage:()=>Promise<boolean>;
  fetch?:typeof fetch;
}) {
  const {storage,bundleId,verifyFreePrivateStorage}=input,scope={...input.scope};
  if(!/^[a-f0-9]{64}$/.test(bundleId)||scopeIds.some(k=>!scope[k]||scope[k]!==scope[k].trim())) {
    throw new Error("Missing registered private carousel storage scope.");
  }
  const prefix=`generated/${hash(`${scope.workspaceId}\u0000${scope.brandId}`).slice(0,24)}/carousel-import/${bundleId}/`;
  const fetcher=input.fetch??fetch;
  const fetchOnce:typeof fetch=(url,init)=>fetcher(url,{...init,redirect:"error",signal:AbortSignal.timeout(10_000)});
  const writer=new S3PrivateCreativeObjectStore(storage,{fetch:fetchOnce});
  const signer=new S3TemporaryObjectSigner(storage);
  function checkedKey(key:string){
    if(!key.startsWith(prefix)||!slug.test(key.slice(prefix.length))) throw new Error("Object is outside the registered import.");
    return key;
  }
  async function requireFree(){
    if(await verifyFreePrivateStorage()!==true) throw new Error("Private object storage is not verified free.");
  }
  async function get(key:string,maxBytes:number){
    checkedKey(key);
    if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>maxObjectBytes) throw new Error("Invalid private object size bound.");
    const url=await signer.sign({objectKey:key,storageProvider:storage.provider,expiresInSeconds:60});
    const result=await fetchOnce(url,{method:"GET",cache:"no-store"});
    if(result.status===404){await result.body?.cancel(); return null}
    if(result.status!==200||!result.body){await result.body?.cancel();throw new Error("Private object fetch failed.");}
    const declared=result.headers.get("content-length");
    if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes)){
      await result.body.cancel();
      throw new Error("Private object exceeds verified size.");
    }
    const reader=result.body.getReader(),chunks:Buffer[]=[];
    let size=0;
    try{
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.length;
        if(size>maxBytes)throw new Error("Private object exceeds verified size.");
        chunks.push(Buffer.from(value));
      }
    }finally{await reader.cancel();reader.releaseLock()}
    if(!size||(declared!==null&&size!==Number(declared)))throw new Error("Private object length mismatch.");
    return Buffer.concat(chunks,size);
  }
  return {
    provider:storage.provider,
    async ensurePrivateBatch(requested:Scope,objects:readonly ObjectInput[]){
      if(scopeIds.some(k=>scope[k]!==requested[k])) throw new Error("Private import scope changed.");
      if(objects.length<4||objects.length>12||new Set(objects.map(o=>o.objectKey)).size!==objects.length)
        throw new Error("Invalid private object batch.");
      let size=0;
      const snapshot=objects.map(obj=>{
        const key=checkedKey(obj.objectKey);
        const mime=key.endsWith(".jpg")?"image/jpeg":key.endsWith(".png")?"image/png":"application/json";
        if(obj.mimeType!==mime||!obj.bytes.length||obj.bytes.length>maxObjectBytes||
            (size+=obj.bytes.length)>maxBatchBytes) throw new Error("Invalid private object size or format.");
        const bytes=Buffer.from(obj.bytes);
        if(hash(bytes)!==obj.sha256)throw new Error("Private object bytes changed.");
        return {...obj,bytes};
      });
      const names=snapshot.map(obj=>obj.objectKey.slice(prefix.length));
      if(!names.includes("manifest.json")||!names.includes("thumbnail.png")||
          Array.from({length:objects.length-2},(_,i)=>`carousel-${String(i+1).padStart(2,"0")}.jpg`).some(name=>!names.includes(name)))
        throw new Error("Incomplete private object batch.");
      await requireFree();
      for(const obj of snapshot){
        let saved=await get(obj.objectKey,obj.bytes.length);
        if(saved===null){
          await writer.putPrivateObject({workspaceId:scope.workspaceId,brandId:scope.brandId,objectKey:obj.objectKey,
            contentType:obj.mimeType,bytes:obj.bytes,contentHash:obj.sha256});
          saved=await get(obj.objectKey,obj.bytes.length);
        }
        if(!saved||saved.length!==obj.bytes.length||hash(saved)!==obj.sha256)
          throw new Error("Stored private object does not match the import.");
      }
    },
    async readBounded({objectKey,maxBytes}:{objectKey:string;maxBytes:number}){
      checkedKey(objectKey);
      await requireFree();
      const bytes=await get(objectKey,maxBytes);
      if(!bytes)throw new Error("Private object not found.");
      return bytes;
    },
  };
}
