import type { DiscoveryReadiness } from "../lib/discovery-readiness";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  BarChart3,
  BrainCircuit,
  CalendarDays,
  Compass,
  FileText,
  Home as HomeIcon,
  Megaphone,
  MoreHorizontal,
  Settings2,
} from "lucide-react";
import { getShellContext } from "../lib/shell-data";
import { readBrandDiscoveryActivation } from "../lib/brand-brain-api";
import { describeDiscoveryReadiness } from "../lib/discovery-readiness";
import { BrandSwitcher } from "./brand-switcher";
import { UserMenu } from "./user-menu";
import { Notifications } from "./notifications";

const PAGE_PURPOSE: Record<string,string> = { Home:"This week: approve what Kairo made for you.", Discover:"Ideas: pick one idea to turn into a post.", Content:"Posts: review, change design, approve.", Campaigns:"Campaigns: a named set of posts.", Calendar:"Calendar: when approved posts go out.", Insights:"Results: enquiries, leads and what worked.", "Brand Kit":"Brand look: logo, colours and photos.", Brain:"Brand: the facts Kairo writes from.", Settings:"Settings: connect, plan and team." };
type ActiveDestination = "Home" | "Discover" | "Content" | "Campaigns" | "Calendar" | "Insights" | "Brand Kit" | "Brain" | "Settings";

export async function KairoShell({
  active,
  authenticated,
  brandId,
  brandName,
  children,
  workspaceClassName = "",
  discoveryReadiness,
}: {
  active: ActiveDestination;
  authenticated: boolean;
  brandId?: string;
  brandName: string;
  children: ReactNode;
  workspaceClassName?: string;
  discoveryReadiness?: DiscoveryReadiness;
}) {
  const discoverQuery = brandId ? `?brand=${encodeURIComponent(brandId)}` : "";
  const shell = authenticated ? await getShellContext() : { brands: [], accountName: "Account" };
  // Single readiness source of truth: every page (This week, Posts/
  // Studio, Brand, Calendar…) shows the same activation-derived label.
  // Pages may pass it when already loaded; otherwise the shell loads it.
  // Never fall back to an invented "Brand ready".
  const readiness = discoveryReadiness ?? describeDiscoveryReadiness({
    authenticated, brandId,
    activation: await readBrandDiscoveryActivation(authenticated, brandId),
    pathname: "/",
  });
  const nav = [
    { label: "Home" as const, display: "This week", Icon: HomeIcon, href: brandId ? `/?brand=${encodeURIComponent(brandId)}` : "/" },
    { label: "Discover" as const, display: "Ideas", Icon: Compass, href: `/discover${discoverQuery}` },
    { label: "Content" as const, display: "Posts", Icon: FileText, href: brandId ? `/content?brand=${encodeURIComponent(brandId)}` : "/content" },
    { label: "Campaigns" as const, Icon: Megaphone, href: brandId ? `/campaigns?brand=${encodeURIComponent(brandId)}` : "/campaigns" },
    { label: "Calendar" as const, Icon: CalendarDays, href: brandId ? `/calendar?brand=${encodeURIComponent(brandId)}` : "/calendar" },
    { label: "Insights" as const, display: "Results", Icon: BarChart3, href: brandId ? `/insights?brand=${encodeURIComponent(brandId)}` : "/insights" },
    { label: "Brain" as const, display: "Brand", Icon: BrainCircuit, href: brandId ? `/brand?brand=${encodeURIComponent(brandId)}` : "/brand" },
    { label: "Settings" as const, Icon: Settings2, href: brandId ? `/settings?brand=${encodeURIComponent(brandId)}` : "/settings" },
  ];

  return <div className="app-shell">
    <aside className="sidebar">
      <Link className="brand-logo" href={brandId ? `/?brand=${encodeURIComponent(brandId)}` : "/"}><Image src="/kairo-logo.svg" alt="" width="48" height="48" priority/><span>Kairo</span></Link>
      <nav aria-label="Primary navigation">
        {nav.map(({ label, Icon, href, ...rest }) => <Link key={label} className={`${active === label ? "active" : ""}${["Campaigns", "Settings"].includes(label) ? " nav-secondary" : ""}`.trim()} data-destination={label} aria-current={active === label ? "page" : undefined} href={href}><Icon aria-hidden="true"/><span>{rest.display ?? label}</span></Link>)}
        <details className="nav-more">
          <summary className={["Campaigns", "Settings"].includes(active) ? "active" : ""} aria-label="More destinations"><MoreHorizontal aria-hidden="true"/><span>More</span></summary>
          <div className="nav-more-panel">
            {nav.filter(({ label }) => ["Campaigns", "Settings"].includes(label)).map(({ label, Icon, href, ...rest }) => <Link key={label} className={active === label ? "active" : ""} data-destination={label} aria-current={active === label ? "page" : undefined} href={href}><Icon aria-hidden="true"/><span>{rest.display ?? label}</span></Link>)}
          </div>
        </details>
      </nav>
    </aside>
    <main>
      <header className="topbar">
        <BrandSwitcher authenticated={authenticated} brandId={brandId} brandName={brandName} brands={shell.brands}/>
        <span className={`ready-dot${readiness.canRun ? " is-ready" : ""}`}><i aria-hidden="true"/>{readiness.label}</span>
        <div className="top-spacer"/>
        <Notifications key={brandId ?? "none"} brandId={authenticated ? brandId : undefined}/>
        {authenticated ? <UserMenu brandId={brandId} accountName={shell.accountName}/> : <a className="profile auth-profile" href="/auth/login"><span aria-hidden="true">K</span><strong>Sign in</strong></a>}
      </header>
      <div className={`workspace ${workspaceClassName}`.trim()}><p className="page-purpose">{PAGE_PURPOSE[active]}</p>{["Brain","Brand Kit"].includes(active) && <nav className="brand-tabs" aria-label="Brand sections"><Link className={active==="Brain"?"active":""} href={brandId?`/brand?brand=${encodeURIComponent(brandId)}`:"/brand"}>Facts &amp; voice</Link><Link className={active==="Brand Kit"?"active":""} href={`/brand-kit${discoverQuery}`}>Look &amp; photos</Link></nav>}{children}</div>
    </main>
  </div>;
}
