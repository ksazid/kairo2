import { describe, expect, it, vi } from "vitest";
import { StripeSandboxBillingProvider, sandboxBillingConfig } from "./sandbox-billing-provider";
const ws="be3018de-c612-4a63-8503-6eb2517b8baa", attempt="a1534596-2bf3-4706-9344-95a2114cd18e";
const settings = {
  KAIRO_SANDBOX_BILLING:"true", KAIRO_STRIPE_TEST_KEY: "sk_test_" + "0".repeat(12),
  KAIRO_STRIPE_TEST_PRICE:"price_fixture", KAIRO_STRIPE_TEST_WEBHOOK_SECRET: "whsec_" + "0".repeat(12),
  KAIRO_SANDBOX_BILLING_WORKSPACES:ws, KAIRO_SANDBOX_BILLING_RETURN_ORIGIN:"https://kairo-two-plum.vercel.app",
};
describe("Stripe sandbox adapter", () => {
  it("fails closed unless test mode, an exact workspace and approved return origin are configured",()=>{
    expect(sandboxBillingConfig({})).toBeNull();
    expect(sandboxBillingConfig({...settings,KAIRO_STRIPE_TEST_KEY: "sk_live_" + "0".repeat(12)})).toBeNull();
    expect(sandboxBillingConfig({...settings,KAIRO_SANDBOX_BILLING_WORKSPACES:"*"})).toBeNull();
    expect(sandboxBillingConfig({...settings,KAIRO_SANDBOX_BILLING_RETURN_ORIGIN:"https://example.test"})).toBeNull();
    expect(sandboxBillingConfig(settings)?.workspaceIds.has(ws)).toBe(true);
  });

  it("builds one provider checkout bound to its attempt and rejects non-test responses",async()=>{
    const fixture={id:"cs_test_session",object:"checkout.session",mode:"subscription",livemode:false,status:"open",
      url:"https://checkout.stripe.com/c/pay/cs_test_session"};
    const request=vi.fn<typeof fetch>();
    request.mockImplementationOnce(async()=>Response.json(fixture)).mockImplementationOnce(async()=>Response.json({...fixture,livemode:true}));
    const provider=new StripeSandboxBillingProvider(sandboxBillingConfig(settings)!,request);
    expect(await provider.createCheckout(ws,attempt)).toMatchObject({id:fixture.id,url:fixture.url});
    const [url,args]=request.mock.calls[0]!;
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(args).toMatchObject({redirect:"error",headers:{"stripe-version":"2024-06-20","idempotency-key":"kairo-sandbox-"+attempt}});
    const form=new URLSearchParams(String(args?.body));
    expect(form.get("line_items[0][price]")).toBe("price_fixture");
    expect(form.get("subscription_data[metadata][kairo_workspace]")).toBe(ws);
    expect(form.get("success_url")).toBe("https://kairo-two-plum.vercel.app/settings?tab=workspace&workspace="+ws);
    await expect(provider.checkout(fixture.id)).rejects.toThrow("Non-sandbox");
  });

  it("requires a matching price and paid test invoice before recognizing active coverage",async()=>{
    const invoice={object:"invoice",livemode:false,id:"in_test",status:"paid",paid:true,customer:"cus_test",subscription:"sub_test"};
    const sub={object:"subscription",id:"sub_test",livemode:false,status:"active",customer:"cus_test",
      metadata:{kairo_workspace:ws,kairo_attempt:attempt},latest_invoice:invoice,current_period_end:2_499_999_999,
      items:{has_more:false,data:[{quantity:1,price:{id:"price_fixture",livemode:false}}]}};
    const request=vi.fn<typeof fetch>()
      .mockImplementationOnce(async()=>Response.json(sub))
      .mockImplementationOnce(async()=>Response.json({...sub,latest_invoice:{...invoice,paid:false,status:"open"}}))
      .mockImplementationOnce(async()=>Response.json({...sub,items:{has_more:false,data:[{quantity:1,price:{id:"price_wrong",livemode:false}}]}}));
    const provider=new StripeSandboxBillingProvider(sandboxBillingConfig(settings)!,request);
    expect(await provider.subscription("sub_test")).toMatchObject({state:"active",workspaceId:ws,paidThrough:new Date(sub.current_period_end*1000)});
    expect(await provider.subscription("sub_test")).toMatchObject({state:"past_due",paidThrough:null});
    await expect(provider.subscription("sub_test")).rejects.toThrow("configured plan");
  });
});
