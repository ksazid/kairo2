import { cookies } from "next/headers";

const apiBase=(process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/,"");
const safeHeaders={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
export async function GET(request:Request) {
  const token=(await cookies()).get("kairo_access_token")?.value;
  if(!token) return new Response(null,{status:401,headers:safeHeaders});
  const q=new URL(request.url).searchParams;
  const brand=q.get("brandId")??"", project=q.get("projectId")??"", version=q.get("versionId")??"", position=q.get("position")??"";
  if(![brand,project].every(s=>/^[a-zA-Z0-9._-]{1,200}$/.test(s) && s!=="." && s!=="..") ||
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
