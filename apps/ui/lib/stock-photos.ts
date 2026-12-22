"use client";
import { useEffect, useState } from "react";
export interface StockPhoto { id:string; url:string; attribution:string; photographer?:string }
export function useStockPhotos(brandId?:string,refreshKey?:unknown){
 const [state,setState]=useState<{connected:boolean;assets:StockPhoto[];loading:boolean}>({connected:false,assets:[],loading:true});
 useEffect(()=>{ if(!brandId){setState({connected:false,assets:[],loading:false});return;} let live=true;
  // One retry on empty/failed stock (reload placeholder 5/5: single
  // silent fetch, no ok check, no retry). Persisted preview-media
  // on the server makes this non-fatal; retry covers first load.
  const load=(attempt:number):Promise<void>=>fetch(`/api/content/stock-photos?brandId=${encodeURIComponent(brandId)}`)
   .then(async r=>{const d=await r.json().catch(()=>null);const assets=Array.isArray(d?.assets)?d.assets:[];
     if(live&&assets.length)setState({connected:!!d.connected,assets,loading:false});
     else if(attempt<1)return new Promise<void>(res=>setTimeout(()=>{if(live)void load(1).then(res);else res();},1200));
     else if(live)setState({connected:!!d?.connected,assets:[],loading:false});})
   .catch(()=>{if(attempt<1)return new Promise<void>(res=>setTimeout(()=>{if(live)void load(1).then(res);else res();},1200));
     if(live)setState(s=>({...s,loading:false}));});
  void load(0);
  return ()=>{live=false}; },[brandId,refreshKey]);
 return state;
}
