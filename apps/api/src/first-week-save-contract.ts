import { createHash } from "node:crypto";
import type { FirstWeekSelection } from "@kairo/domain/campaign";

const hash=(v:unknown)=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
export function firstWeekRequestId(revision:string,cardId:string){
  const raw=hash([revision,cardId]).slice(0,32).split("");raw[12]="4";raw[16]="8";
  const s=raw.join("");return [s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join("-");
}
export function parseFirstWeekSelection(brandId:string,raw:Record<string,unknown>):FirstWeekSelection|undefined{
  if(Object.keys(raw).some(k=>!["brandId","requestId","firstWeek"].includes(k))||(raw.brandId!==undefined&&raw.brandId!==brandId))return;
  const ref=raw.firstWeek;
  if(!ref||typeof ref!=="object"||Array.isArray(ref))return;
  const s=ref as Record<string,unknown>;
  if(Object.keys(s).length!==2||typeof s.revision!=="string"||! /^[a-f0-9]{64}$/.test(s.revision)||
     typeof s.cardId!=="string"||!["service-intro","why-visit","book-enquire"].includes(s.cardId)||
     raw.requestId!==firstWeekRequestId(s.revision,s.cardId))return;
  return {requestId:raw.requestId as string,revision:s.revision,cardId:s.cardId};
}
export function selectionPayload(brandId:string,s:FirstWeekSelection){
  return {brandId,requestId:s.requestId,firstWeek:{revision:s.revision,cardId:s.cardId}};
}
export function manualDraftIds(accountId:string,workspaceId:string,brandId:string,requestId:string){
  const token=hash([accountId,workspaceId,brandId,requestId.toLowerCase()]);
  return {token,campaignId:"manual-"+token,assetId:"asset-"+token,versionId:"version-"+token};
}
/** Distinct from legacy owner-written/manual preview request IDs. */
export function firstWeekDraftIds(accountId:string,workspaceId:string,brandId:string,requestId:string){
  const token=hash(["first-week-v1",accountId,workspaceId,brandId,requestId.toLowerCase()]);
  return {token,campaignId:"manual-"+token,assetId:"asset-"+token,versionId:"version-"+token};
}
export interface FirstWeekReceipt {
  campaignId:string;assetId:string;versionId:string;
  templateMedia:{coverMediaId:string;attached:true;format:"post";engine:"satori";brandPhotoUsed:false};
}
export function firstWeekReceipt(ids:{campaignId:string;assetId:string;versionId:string},mediaId:string):FirstWeekReceipt{
  return {...ids,templateMedia:{coverMediaId:mediaId,attached:true,format:"post",engine:"satori",brandPhotoUsed:false}};
}
export interface FirstWeekPersistence {
  withFirstWeekSaveLock<T>(accountId:string,workspaceId:string,brandId:string,selection:FirstWeekSelection,run:()=>Promise<T>):Promise<{acquired:true;value:T}|{acquired:false;reason?:"busy"|"session-pool-required"}>;
  findFirstWeekReceipt(accountId:string,workspaceId:string,brandId:string,selection:FirstWeekSelection):Promise<FirstWeekReceipt|undefined>;
}
