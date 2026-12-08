import { cookies } from "next/headers";

const apiBase=(process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/,"");
const safeHeaders={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const safeId=(value:string)=>/^[a-zA-Z0-9._-]{1,200}$/.test(value) && value!=="." && value!=="..";
export async function GET(request:Request) {
  const token=(await cookies()).get("kairo_access_token")?.value;
  if(!token) return new Response(null,{status:401,headers:safeHeaders});
  const q=new URL(request.url).searchParams;
  const brand=q.get("brandId")??"", project=q.get("projectId")??"", version=q.get("versionId")??"", position=q.get("position")??"";
  if(![brand,project].every(safeId) ||
      !/^carousel-import-[a-f0-9]{64}$/.test(version) || !/^[0-9]$/.test(position)) {
    return new Response(null,{status:400,headers:safeHeaders});
  }
  try{
    const upstream=await fetch(`${apiBase}/api/v1/brands/${brand}/carousel-projects/${project}/import-preview/${version}/${position}`,
      {cache:"no-store",redirect:"error",headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(10_000)});
    if(!upstream.ok) return new Response(null,{status:[401,403,404].includes(upstream.status)?upstream.status:502,headers:safeHeaders});
    const bytes=Number(upstream.headers.get("content-length"));
    if(upstream.headers.get("content-type")!=="image/jpeg" || !upstream.body || !Number.isInteger(bytes) || bytes<1 || bytes>2_000_000) {
      return new Response(null,{status:502,headers:safeHeaders});
    }
    return new Response(upstream.body,{headers:{...safeHeaders,"content-type":"image/jpeg","content-length":String(bytes)}});
  }catch{return new Response(null,{status:502,headers:safeHeaders})}
}


// One opt-in operator path for original files. Keep the token server-side and
// let the API enforce the pinned identities, exact bytes and storage allowance.
const maxImportBytes=4_000_000;
export async function POST(request:Request) {
  const local=new URL(request.url);
  const origin=request.headers.get("origin");
  // Next can normalize the local hostname; use the actual HTTP Host when present.
  const host=request.headers.get("host");
  const fetchSite=request.headers.get("sec-fetch-site");
  if(!origin || origin!==(host ? `${local.protocol}//${host}` : local.origin) ||
     (fetchSite && fetchSite!=="same-origin") || request.headers.get("content-type")!=="application/json")
    return new Response(null,{status:403,headers:safeHeaders});
  const token=(await cookies()).get("kairo_access_token")?.value;
  if(!token) return new Response(null,{status:401,headers:safeHeaders});
  const brand=local.searchParams.get("brandId")??"", project=local.searchParams.get("projectId")??"";
  if(![brand,project].every(safeId) || !request.body) return new Response(null,{status:400,headers:safeHeaders});
  if(Number(request.headers.get("content-length"))>maxImportBytes) return new Response(null,{status:413,headers:safeHeaders});
  try {
    const reader=request.body.getReader(), chunks:Uint8Array[]=[];
    let length=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>maxImportBytes){await reader.cancel();return new Response(null,{status:413,headers:safeHeaders})}
      chunks.push(value);
    }
    const body=Buffer.concat(chunks,length).toString("utf8");
    const result=await fetch(`${apiBase}/api/v1/brands/${brand}/carousel-projects/${project}/import-preview`,{
      method:"POST",body,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(45_000),
      headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
    });
    const status=result.status===201?201:[400,401,403,404,409,413,422].includes(result.status)?result.status:502;
    return new Response(null,{status,headers:safeHeaders});
  }catch{return new Response(null,{status:502,headers:safeHeaders})}
}
