import Link from "next/link";
import { redirect } from "next/navigation";
import { createBrand } from "../../../lib/api";
import { cardDisplayText, truncateDisplayText } from "../../../lib/ai-presentation";
import { SubmitButton } from "./submit-button";

type SearchParams = Promise<{ error?: string; connect?: string }>;

export default async function NewBrandPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;

  async function submit(formData: FormData) {
    "use server";
    const publicSourceUrl = String(formData.get("publicSourceUrl") ?? "").trim();
    if (!publicSourceUrl) redirect("/brands/new?error=Enter+a+public+website.");
    const brandName = String(formData.get("brandName") ?? "").trim();
    if (!brandName || brandName.length > 120) redirect("/brands/new?error=Enter+a+Brand+name+between+1+and+120+characters.");
    try {
      const url = new URL(publicSourceUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Unsupported protocol");
    } catch {
      redirect("/brands/new?error=Enter+a+valid+public+website+or+profile+URL.");
    }
    let brandId: string;
    let enrichmentIncomplete = false;
    try {
      const brand = await createBrand({ brandName, publicSourceUrl });
      brandId = brand.id;
      enrichmentIncomplete = brand.enrichmentIncomplete === true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kairo could not create this Brand.";
      redirect(`/brands/new?error=${encodeURIComponent(truncateDisplayText(message, 180))}`);
    }
    if (formData.get("connectInstagram") === "yes") {
      // Brand exists now, so the authorised connect flow can attach to it.
      // Optional and owner-started only; callback returns to guided setup.
      redirect(`/channels/instagram/start?brand=${encodeURIComponent(brandId)}&returnTo=${encodeURIComponent(`/setup?brand=${brandId}`)}`);
    }
    redirect(`/setup?brand=${encodeURIComponent(brandId)}&setup=${enrichmentIncomplete ? "created-needs-enrichment" : "created"}`);
  }

  return <main className="onboarding-page">
    <section className="onboarding-card" aria-labelledby="new-brand-title">
      <ol className="k-stepper" aria-label="Guided setup"><li className="is-current"><a href="/brands/new" aria-current="step"><b>1</b><span><strong>Link + Instagram (optional)</strong><small>Website link, or connect Instagram</small></span></a></li><li className="is-next"><a href="/setup"><b>2</b><span><strong>Confirm 2 things</strong><small>Audience and offer</small></span></a></li><li className="is-next"><a href="/setup"><b>3</b><span><strong>Your first week</strong><small>3 free posts</small></span></a></li><li className="is-next"><a href="/setup"><b>4</b><span><strong>Connect to publish</strong><small>Only if not connected at step 1</small></span></a></li></ol><p className="onboarding-eyebrow">Step 1 of 4</p>
      <h1 id="new-brand-title">Add your brand</h1>
      <p>Get 3 free posts — no card. Add a public link and Kairo learns your Brand DNA from it. Connecting Instagram is optional: if you connect, Kairo analyses your recent authorised posts and your highest-viewed and most-liked posts. No scraping, and nothing publishes without your approval.</p>
      {params.error ? <p className="auth-error" role="alert" title={params.error}>{cardDisplayText(params.error, 240)}</p> : null}
      <form action={submit} className="onboarding-form">
        <label>Brand name<input name="brandName" required maxLength={120} placeholder="e.g. Dukeman" autoComplete="organization"/></label>
        <label>Public website or profile URL<input name="publicSourceUrl" required type="url" placeholder="https://example.com" autoComplete="url"/></label>
        <p className="onboarding-help">Use a link anyone can open without signing in.</p>
        <label className="onboarding-connect"><input type="checkbox" name="connectInstagram" value="yes" defaultChecked={params.connect === "instagram"}/><span><strong>Connect Instagram after adding this link (optional)</strong><small>Kairo analyses your recent authorised posts plus your highest-viewed and most-liked posts — voice, pillars, formats and best performers — for Brand DNA. Leave this unticked to use the website only; you can connect later, and connecting is required only to publish. Instagram must be a Professional or Creator account linked to a Facebook Page — private or personal accounts cannot connect through Meta.</small></span></label>
        <SubmitButton />
      </form>
      <Link href="/">Cancel</Link>
    </section>
  </main>;
}
