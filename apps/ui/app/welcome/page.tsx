import Link from "next/link";
import { QUOTA_LABELS, SANDBOX_PLANS, type QuotaKey } from "@kairo/domain/billing-roi";
import styles from "./welcome.module.css";
import { cookies } from "next/headers";

export const metadata = {
  title: "Kairo — your AI social media team, you approve",
  description: "Kairo learns your brand, drafts a week of posts from real facts, and publishes only what you approve. Join the pilot.",
};

/**
 * Public landing page. Honest claims only: no guaranteed leads, no autopilot
 * by default, sandbox/indicative pricing, publishing subject to the owner's
 * connected accounts and Meta permissions.
 */
export default async function WelcomePage() {
  const signedIn = Boolean((await cookies()).get("kairo_access_token")?.value);
  const ctaHref = signedIn ? "/" : "/auth/login";
  return <main className={styles.page}>
    <div className={styles.wrap}>
      <nav className={styles.nav} aria-label="Kairo">
        <Link className={styles.brand} href="/welcome">
          {/* eslint-disable-next-line @next/next/no-img-element -- bundled logo, no optimizer needed */}
          <img src="/kairo-logo.svg" alt="" />Kairo
        </Link>
        <div className={styles.navLinks}>
          <a href="#how">How it works</a>
          <a href="#plans">Pilot plans</a>
          <a href="#honest">Honest limits</a>
          <Link className={styles.signIn} href={ctaHref}>{signedIn ? "Open Kairo" : "Sign in"}</Link>
        </div>
      </nav>

      <header className={styles.hero}>
        <span className={styles.eyebrow}>Now onboarding pilot businesses</span>
        <h1>Your AI social media team — you approve every post.</h1>
        <p>Kairo learns your brand from your website and socials, checks the facts with you, then drafts
          a week of posts, carousels and reels in your voice. Nothing publishes until you tap approve.
          It is not another editor you have to drive, and it never invents your prices or offers.</p>
        <div className={styles.ctas}>
          <Link className={styles.primary} href={ctaHref}>{signedIn ? "Continue in Kairo" : "Start the pilot — sign in"}</Link>
          <a className={styles.secondary} href="#demo">See how a week works</a>
        </div>
        <p className={styles.ctaNote}>See your first 3 draft posts before connecting any social account.
          No card required for the pilot preview.</p>
      </header>
    </div>

    <section className={styles.section} id="how">
      <div className={styles.wrap}>
        <h2>How it works</h2>
        <p className={styles.lede}>Built for owners who know their business but do not have hours for content.</p>
        <div className={styles.grid}>
          <article className={styles.card}><span className={styles.step}>1</span>
            <h3>Kairo learns your brand</h3>
            <p>Your products, prices, audience, voice and never-say rules — gathered from your website
              and profiles, then confirmed by you. A price without a source does not go in a post.</p></article>
          <article className={styles.card}><span className={styles.step}>2</span>
            <h3>A week of drafts, ready to approve</h3>
            <p>Ideas from what is actually happening around your business, written and designed as
              posts, carousels and reel plans. Steer any draft: more like this, different, calmer.</p></article>
          <article className={styles.card}><span className={styles.step}>3</span>
            <h3>Publish, reply, measure enquiries</h3>
            <p>Approved posts publish to your connected accounts. Comments and reviews get reply drafts
              you send yourself, and the ROI report tracks enquiries and cost per lead — not vanity reach.</p></article>
        </div>
      </div>
    </section>

    <section className={styles.section} id="demo">
      <div className={styles.wrap}>
        <h2>A pilot week, honestly</h2>
        <p className={styles.lede}>Day one: connect or paste your website, confirm your brand facts, and review
          your first drafts. During the week you approve from your phone in minutes; Kairo schedules and
          publishes what you approved, drafts replies to comments, and at week&apos;s end shows what went
          live, what it cost, and how many enquiries you counted. If a draft is generic, you decline it —
          that feedback is the product working, not failing.</p>
        <div className={styles.ctas}>
          <Link className={styles.primary} href={ctaHref}>{signedIn ? "Open your workspace" : "Try it with your brand"}</Link>
        </div>
      </div>
    </section>

    <section className={styles.section} id="plans">
      <div className={styles.wrap}>
        <h2>Pilot plans</h2>
        <p className={styles.lede}>Indicative pilot pricing while we onboard the first businesses.
          Billing is not live yet — no card is collected on this page, and final pricing, taxes and
          terms will be confirmed with you before anything is charged.</p>
        <div className={styles.grid}>
          {SANDBOX_PLANS.map(plan => <article key={plan.id} className={styles.card}>
            <h3>{plan.name}</h3>
            <p className={styles.price}>€{plan.indicativeMonthlyEur}<small>/month, indicative</small></p>
            <p>{plan.summary}</p>
            <ul>{(Object.keys(QUOTA_LABELS) as QuotaKey[]).map(key =>
              <li key={key}><span>{QUOTA_LABELS[key]}</span><strong>{plan.quotas[key].toLocaleString("en")}</strong></li>)}</ul>
          </article>)}
        </div>
      </div>
    </section>

    <section className={styles.section} id="honest">
      <div className={styles.wrap}>
        <h2>What Kairo does — and does not — promise</h2>
        <div className={styles.honest}>
          <article className={styles.card}><h3>It does</h3>
            <ul>
              <li>Ground drafts in facts you confirmed, with sources</li>
              <li>Keep you as approver of every post by default</li>
              <li>Draft replies to leads and reviews for you to send</li>
              <li>Report enquiries, leads and cost per lead from your counts</li>
            </ul></article>
          <article className={styles.card}><h3>It does not</h3>
            <ul>
              <li>Guarantee leads, sales or follower growth</li>
              <li>Post on autopilot without your approval</li>
              <li>Invent prices, offers, reviews or testimonials</li>
              <li>Bypass Meta&apos;s rules — publishing uses your connected accounts and their permissions</li>
            </ul></article>
        </div>
        <div className={styles.faq}>
          <details><summary>Do I need to connect Instagram to look around?</summary>
            <p>No. Sign in, add your website, confirm what Kairo learned, and review draft posts first.
              Connecting accounts is only needed when you are ready to publish.</p></details>
          <details><summary>Who approves posts?</summary>
            <p>You do, every time by default. Kairo drafts and schedules; nothing goes live on its own.</p></details>
          <details><summary>What does the pilot cost?</summary>
            <p>Plans above are indicative pilot pricing. Billing is not live and no card is collected here;
              we confirm price and terms with you before any charge.</p></details>
          <details><summary>What if a draft sounds nothing like us?</summary>
            <p>Decline or steer it — more like this, different, calmer. Your confirmed facts, examples and
              never-say rules are what make the next draft sound like you.</p></details>
        </div>
      </div>
    </section>

    <div className={styles.wrap}>
      <footer className={styles.footer}>
        <span>Kairo — AI social media team, you approve.</span>
        <span><Link href={ctaHref}>{signedIn ? "Open Kairo" : "Sign in"}</Link> · <a href="#plans">Pilot plans</a></span>
      </footer>
    </div>
  </main>;
}
