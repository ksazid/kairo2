import Link from "next/link";
import { redirect } from "next/navigation";
import { createBrand } from "../../../lib/api";
import { SubmitButton } from "./submit-button";

type SearchParams = Promise<{ error?: string; runtime?: string }>;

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
    let runtime: string | undefined;
    let enrichmentIncomplete = false;
    try {
      const brand = await createBrand({ brandName, publicSourceUrl });
      brandId = brand.id;
      runtime = brand.runtime;
      enrichmentIncomplete = brand.enrichmentIncomplete === true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kairo could not create this Brand.";
      redirect(`/brands/new?error=${encodeURIComponent(message.slice(0, 180))}`);
    }
    redirect(`/brand?brand=${encodeURIComponent(brandId)}&setup=${enrichmentIncomplete ? "created-needs-enrichment" : "created"}${runtime ? `&runtime=${encodeURIComponent(runtime)}` : ""}`);
  }

  return <main className="onboarding-page">
    <section className="onboarding-card" aria-labelledby="new-brand-title">
      <p className="onboarding-eyebrow">New Brand</p>
      <h1 id="new-brand-title">Build a Brand Brain in Kairo v2.</h1>
      <p>Name your Brand and give Kairo a public website or social profile to analyse.</p>
      {params.error ? <p className="auth-error" role="alert">{params.error}</p> : null}
      {params.runtime ? <p role="status">Brand Brain runtime: {params.runtime}</p> : null}
      <form action={submit} className="onboarding-form">
        <label>Brand name<input name="brandName" required maxLength={120} placeholder="e.g. Dukeman" autoComplete="organization"/></label>
        <label>Public website or profile URL<input name="publicSourceUrl" required type="url" placeholder="https://example.com" autoComplete="url"/></label>
        <p className="onboarding-help">Use a profile or website that represents this Brand.</p>
        <SubmitButton />
      </form>
      <Link href="/">Cancel</Link>
    </section>
  </main>;
}
