import { cookies } from "next/headers";
import { NextResponse } from "next/server";
export async function GET(request: Request) {
  const brandId = new URL(request.url).searchParams.get("brandId")?.trim();
  if (!brandId || brandId.length > 200) return NextResponse.json({connected:false,assets:[],error:"Choose a Brand first."},{status:400});
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return NextResponse.json({connected:false,assets:[],error:"Sign in."},{status:401});
  const base=(process.env.KAIRO_API_URL??"http://127.0.0.1:4000").replace(/\/$/,"");
  try{const r=await fetch(`${base}/api/v1/brands/${encodeURIComponent(brandId)}/stock-photos?count=6`,{cache:"no-store",headers:{authorization:`Bearer ${token}`}});
  return NextResponse.json(await r.json().catch(()=>({connected:false,assets:[]})),{status:r.status});}
  catch{return NextResponse.json({connected:false,assets:[],error:"Stock unavailable."},{status:502});}
}
