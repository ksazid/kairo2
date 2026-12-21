"use client";
import { useEffect, useState } from "react";
export interface StockPhoto { id:string; url:string; attribution:string; photographer?:string }
export function useStockPhotos(brandId?:string,refreshKey?:unknown){
 const [state,setState]=useState<{connected:boolean;assets:StockPhoto[]}>({connected:false,assets:[]});
 useEffect(()=>{ if(!brandId) return; let live=true;
  fetch(`/api/content/stock-photos?brandId=${encodeURIComponent(brandId)}`).then(r=>r.json()).then(d=>{if(live)setState({connected:!!d.connected,assets:Array.isArray(d.assets)?d.assets:[]});}).catch(()=>{});
  return ()=>{live=false}; },[brandId,refreshKey]);
 return state;
}
