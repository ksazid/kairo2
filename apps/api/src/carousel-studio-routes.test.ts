import{describe,expect,it,vi}from"vitest";
import{ResourceNotFoundError}from"@kairo/domain";
import type{ExternalIdentity}from"@kairo/contracts";
import{buildApp}from"./app";
import type{IdentityVerifier}from"./auth";
import{MemoryKairoRepository}from"./store";
import{registerCarouselStudioRoutes}from"./carousel-studio-routes";
import type{PgCarouselStudioStore}from"./carousel-studio-postgres";
class Verifier implements IdentityVerifier{async verify(value:string|undefined):Promise<ExternalIdentity|null>{return value?.startsWith("Bearer test:")?{provider:"test",subject:value.slice(12)}:null}}
describe("VS-77 Carousel Studio routes",()=>{
 it("bootstraps a missing Carousel project from its current Content Asset",async()=>{const core=new MemoryKairoRepository(),verifier=new Verifier(),store={bootstrap:vi.fn().mockResolvedValue({id:"project-1",assetVersion:1})}as unknown as PgCarouselStudioStore,app=buildApp({store:core,identityVerifier:verifier});registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store});const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers:{authorization:"Bearer test:alice"},payload:{workspaceName:"Studio",brandName:"Brand"}}),brandId=setup.json().brand.id,response=await app.inject({method:"POST",url:`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review/bootstrap`,headers:{authorization:"Bearer test:alice"}});expect(response.statusCode).toBe(201);expect(store.bootstrap).toHaveBeenCalledWith(expect.any(String),brandId,"c","a");await app.close()});
 it("forwards the opt-in template and rejects an unknown choice before calling the store",async()=>{
  const core=new MemoryKairoRepository(),verifier=new Verifier(),bootstrap=vi.fn().mockResolvedValue({templateId:"kairo-editorial-v1"}),app=buildApp({store:core,identityVerifier:verifier});
  registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store:{bootstrap} as unknown as PgCarouselStudioStore});
  const headers={authorization:"Bearer test:alice"};
  const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers,payload:{workspaceName:"Studio",brandName:"Brand"}});
  const brandId=setup.json().brand.id;
  const url=`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review/bootstrap`;
  expect((await app.inject({method:"POST",url,headers,payload:{templateId:"unknown"}})).statusCode).toBe(400);
  const response=await app.inject({method:"POST",url,headers,payload:{templateId:"kairo-editorial-v1"}});
  expect(response.statusCode).toBe(201);
  expect(bootstrap).toHaveBeenCalledExactlyOnceWith(expect.any(String),brandId,"c","a","kairo-editorial-v1");
  await app.close();
 });
 it("keeps Carousel Studio routes available when the production renderer is not configured",async()=>{const core=new MemoryKairoRepository(),verifier=new Verifier(),store={getReview:vi.fn().mockResolvedValue({id:"project-1"})}as unknown as PgCarouselStudioStore,app=buildApp({store:core,identityVerifier:verifier});registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store});const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers:{authorization:"Bearer test:alice"},payload:{workspaceName:"Studio",brandName:"Brand"}}),brandId=setup.json().brand.id,headers={authorization:"Bearer test:alice"},review=await app.inject({method:"GET",url:`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review`,headers}),render=await app.inject({method:"POST",url:`/api/v1/brands/${brandId}/carousel-projects/project-1/render`,headers,payload:{expectedAssetVersion:1}});expect(review.statusCode).toBe(200);expect(render.statusCode).toBe(400);expect(render.json().detail).toBe("Production Carousel rendering is not configured");await app.close()});
 it("keeps review routes authenticated and forwards optimistic asset versions",async()=>{const core=new MemoryKairoRepository(),verifier=new Verifier(),store={getReview:vi.fn().mockResolvedValue({id:"project-1"}),editText:vi.fn().mockResolvedValue({assetVersion:3})} as unknown as PgCarouselStudioStore,app=buildApp({store:core,identityVerifier:verifier});registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store});expect((await app.inject({method:"GET",url:"/api/v1/brands/x/campaigns/c/assets/a/carousel-review"})).statusCode).toBe(401);const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers:{authorization:"Bearer test:alice"},payload:{workspaceName:"Studio",brandName:"Brand"}}),brandId=setup.json().brand.id;const headers={authorization:"Bearer test:alice"};expect((await app.inject({method:"GET",url:`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review`,headers})).statusCode).toBe(200);const edit=await app.inject({method:"PATCH",url:`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review/slides/s1/text`,headers,payload:{expectedAssetVersion:2,headline:"Hook",body:"Body"}});expect(edit.statusCode).toBe(200);expect((store.editText as any).mock.calls[0].slice(1)).toEqual([brandId,"c","a","s1",2,{expectedAssetVersion:2,headline:"Hook",body:"Body"}]);await app.close()});
 it("rejects missing optimistic concurrency input before persistence",async()=>{const core=new MemoryKairoRepository(),verifier=new Verifier(),store={editText:vi.fn()}as unknown as PgCarouselStudioStore,app=buildApp({store:core,identityVerifier:verifier});registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store});const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers:{authorization:"Bearer test:bob"},payload:{workspaceName:"Studio",brandName:"Brand"}}),brandId=setup.json().brand.id;const response=await app.inject({method:"PATCH",url:`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review/slides/s1/text`,headers:{authorization:"Bearer test:bob"},payload:{headline:"Hook",body:"Body"}});expect(response.statusCode).toBe(400);expect(store.editText).not.toHaveBeenCalled();await app.close()});
 it("adds a slide only on a signed-in request with a current revision",async()=>{
  const core=new MemoryKairoRepository(),verifier=new Verifier();
  const addSlide=vi.fn().mockResolvedValue({assetVersion:5,slides:[{id:"added"}]});
  const app=buildApp({store:core,identityVerifier:verifier});
  registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store:{addSlide} as unknown as PgCarouselStudioStore});
  const headers={authorization:"Bearer test:alice"};
  const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers,payload:{workspaceName:"Studio",brandName:"Brand"}});
  const brandId=setup.json().brand.id,url=`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review/slides`;
  const payload={expectedAssetVersion:4,headline:"Details",body:"Label the part."};
  expect((await app.inject({method:"POST",url,payload})).statusCode).toBe(401);
  expect((await app.inject({method:"POST",url,headers,payload:{...payload,expectedAssetVersion:0}})).statusCode).toBe(400);
  expect(addSlide).not.toHaveBeenCalled();
  expect((await app.inject({method:"POST",url,headers,payload})).statusCode).toBe(201);
  expect(addSlide).toHaveBeenCalledWith(expect.any(String),brandId,"c","a",4,payload);
  await app.close();
 });

 it("validates the signed-in Brand photo before changing a slide and permits explicit removal",async()=>{
  const core=new MemoryKairoRepository(),verifier=new Verifier(),app=buildApp({store:core,identityVerifier:verifier});
  const replaceImage=vi.fn().mockResolvedValue({assetVersion:5});
  const requirePhoto=vi.fn(async (_account:string,_brand:string,id:string)=>{if(id!=="owned-photo")throw new ResourceNotFoundError("Photo unavailable");});
  registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store:{replaceImage} as unknown as PgCarouselStudioStore,requirePhoto});
  const headers={authorization:"Bearer test:alice"};
  const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers,payload:{workspaceName:"Studio",brandName:"Brand"}});
  const brandId=setup.json().brand.id,url=`/api/v1/brands/${brandId}/campaigns/c/assets/a/carousel-review/slides/cover/image`;
  const change=(imageAssetId:string|null,expectedAssetVersion=4)=>app.inject({method:"PATCH",url,headers,payload:{imageAssetId,expectedAssetVersion}});
  expect((await change("unavailable-photo")).statusCode).toBe(404);
  expect((await change("owned-photo",0)).statusCode).toBe(400);
  expect(replaceImage).not.toHaveBeenCalled();
  expect((await change("owned-photo")).statusCode).toBe(200);
  expect(requirePhoto).toHaveBeenLastCalledWith(expect.any(String),brandId,"owned-photo");
  expect(replaceImage).toHaveBeenLastCalledWith(expect.any(String),brandId,"c","a","cover",4,"owned-photo");
  expect((await change(null,5)).statusCode).toBe(200);
  expect(requirePhoto).toHaveBeenCalledTimes(2);
  expect(replaceImage).toHaveBeenLastCalledWith(expect.any(String),brandId,"c","a","cover",5,null);
  await app.close();
 });

});

it("serves carousel list thumbnails only to a signed-in account, privately",async()=>{
  const core=new MemoryKairoRepository(),verifier=new Verifier();
  const listContentThumbnails=vi.fn().mockResolvedValue([{assetId:"asset-1",previewUrl:"https://cdn.example.com/thumb.png?sig=1",slideCount:5}]);
  const app=buildApp({store:core,identityVerifier:verifier});
  registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store:{listContentThumbnails} as unknown as PgCarouselStudioStore});
  const headers={authorization:"Bearer "+"test"+":alice"};
  const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers,payload:{workspaceName:"Studio",brandName:"Brand"}});
  const brandId=setup.json().brand.id,url=`/api/v1/brands/${brandId}/carousel-thumbnails`;
  expect((await app.inject({url})).statusCode).toBe(401);
  expect(listContentThumbnails).not.toHaveBeenCalled();
  const response=await app.inject({url,headers});
  expect(response.statusCode).toBe(200);
  expect(response.headers["cache-control"]).toBe("private, no-store");
  expect(response.json()).toEqual([{assetId:"asset-1",previewUrl:"https://cdn.example.com/thumb.png?sig=1",slideCount:5}]);
  expect(listContentThumbnails).toHaveBeenCalledWith(expect.any(String),brandId);
  await app.close();
});

it("serves pending import previews privately only when the reviewed reader is configured",async()=>{
  const core=new MemoryKairoRepository(),verifier=new Verifier();
  const versionId="carousel-import-"+"a".repeat(64), raw=Buffer.from([255,216,255,217]);
  const readPendingSlide=vi.fn().mockResolvedValue({bytes:raw,mimeType:"image/jpeg",cacheControl:"private, no-store"});
  const store={getReview:vi.fn().mockResolvedValue({id:"project",status:"rendering",renderVersionId:versionId})} as unknown as PgCarouselStudioStore;
  const app=buildApp({store:core,identityVerifier:verifier});
  registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store,readPendingSlide});
  const headers={authorization:"Bearer test:alice"};
  const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers,payload:{workspaceName:"Studio",brandName:"Brand"}});
  const brandId=setup.json().brand.id;
  const base=`/api/v1/brands/${brandId}`,url=`${base}/carousel-projects/project/import-preview/${versionId}/0`;
  expect((await app.inject({url})).statusCode).toBe(401);
  expect(readPendingSlide).not.toHaveBeenCalled();
  expect((await app.inject({url:`${base}/campaigns/c/assets/a/carousel-review`,headers})).json().privateImport).toBe(true);
  for(let i=0;i<2;i++){
    const result=await app.inject({url,headers});
    expect(result.statusCode).toBe(200);
    expect(result.rawPayload).toEqual(raw);
    expect(result.headers["content-type"]).toBe("image/jpeg");
    expect(result.headers["cache-control"]).toBe("private, no-store");
  }
  expect((await app.inject({url:`${url}1`,headers})).statusCode).toBe(400);
  const inactive=buildApp({store:core,identityVerifier:verifier});
  registerCarouselStudioRoutes(inactive,{coreStore:core,identityVerifier:verifier,store});
  expect((await inactive.inject({url,headers})).statusCode).toBe(404);
  expect((await inactive.inject({url:`${base}/campaigns/c/assets/a/carousel-review`,headers})).json().privateImport).toBeUndefined();
  await Promise.all([app.close(),inactive.close()]);
});

it("accepts bytes only for one server-registered private importer, without approval or delivery",async()=>{
 const core=new MemoryKairoRepository(),verifier=new Verifier();
 const owner=await core.resolveAccount({provider:"test",subject:"alice"});
 const brand=await core.createWorkspaceWithBrand(owner.id,{workspaceName:"Private scope",brandName:"Fixture"});
 const scope={accountId:owner.id,workspaceId:brand.workspace.id,brandId:brand.brand.id,projectId:"carousel"};
 const importUrl=`/api/v1/brands/${scope.brandId}/carousel-projects/carousel/import-preview`;
 const stage=vi.fn().mockResolvedValue({id:"carousel-import-"+"a".repeat(64),version:1,status:"rendering"});
 const store={approve:vi.fn(),temporaryDelivery:vi.fn()} as unknown as PgCarouselStudioStore;
 const app=buildApp({store:core,identityVerifier:verifier});
 registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store,privateImport:{scope,stage}});
 const slides=[{slideId:"first",jpegBase64:"AQI="},{slideId:"second",jpegBase64:"AwQ="}];
 const submit=(payload:object,subject?:string,url=importUrl)=>app.inject({method:"POST",url,
   ...(subject?{headers:{authorization:`Bearer test:${subject}`}}:{}),payload});
 expect((await submit({slides})).statusCode).toBe(401);
 expect((await submit({slides},"bob")).statusCode).toBe(404);
 expect((await submit({slides},"alice",importUrl.replace("/carousel/","/other/"))).statusCode).toBe(404);
 expect((await submit({slides,approved:true},"alice")).statusCode).toBe(400);
 expect((await submit({slides:[slides[0],{...slides[1],jpegBase64:"AA--"}]},"alice")).statusCode).toBe(400);
 expect(stage).not.toHaveBeenCalled();
 const saved=await submit({slides},"alice");
 expect(saved.statusCode).toBe(201);
 expect(saved.headers["cache-control"]).toBe("private, no-store");
 expect(saved.json().status).toBe("rendering");
 expect(stage).toHaveBeenCalledExactlyOnceWith(scope,[
   {slideId:"first",bytes:Buffer.from([1,2])},{slideId:"second",bytes:Buffer.from([3,4])}]);
 expect(store.approve).not.toHaveBeenCalled();
 expect(store.temporaryDelivery).not.toHaveBeenCalled();
 await app.close();
 const disabled=buildApp({store:core,identityVerifier:verifier});
 registerCarouselStudioRoutes(disabled,{coreStore:core,identityVerifier:verifier,store});
 expect((await disabled.inject({method:"POST",url:importUrl,headers:{authorization:"Bearer test:alice"},payload:{slides}})).statusCode).toBe(404);
 await disabled.close();
});

it("attaches a source only for the registered signed-in owner and accepts no client evidence",async()=>{
 const core=new MemoryKairoRepository(),verifier=new Verifier();
 const owner=await core.resolveAccount({provider:"test",subject:"alice"});
 const brand=await core.createWorkspaceWithBrand(owner.id,{workspaceName:"Private scope",brandName:"Fixture"});
 const scope={accountId:owner.id,brandId:brand.brand.id,campaignId:"campaign",assetId:"asset"};
 const attach=vi.fn().mockResolvedValue({version:2});
 const app=buildApp({store:core,identityVerifier:verifier});
 registerCarouselStudioRoutes(app,{coreStore:core,identityVerifier:verifier,store:{} as PgCarouselStudioStore,verifiedSource:{scope,attach,prepareStudio:false}});
 const url=`/api/v1/brands/${scope.brandId}/campaigns/campaign/assets/asset/carousel-review/verified-source`;
 const auth={authorization:"Bearer test:alice"};
 expect((await app.inject({url})).statusCode).toBe(401);
 expect((await app.inject({url,headers:{authorization:"Bearer test:other"}})).statusCode).toBe(404);
 expect((await app.inject({url,headers:auth})).json()).toEqual({available:true});
 expect((await app.inject({url,method:"POST",headers:auth,payload:{sourceUrl:"https://example.invalid"}})).statusCode).toBe(400);
 expect(attach).not.toHaveBeenCalled();
 expect((await app.inject({url,method:"POST",headers:auth,payload:{}})).json()).toEqual({version:2});
 expect(attach).toHaveBeenCalledOnce();
 await app.close();
});
