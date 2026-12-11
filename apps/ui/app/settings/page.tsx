import { readBrandDiscoveryActivation } from "../../lib/brand-brain-api";
import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { DiscoveryReadinessNotice } from "../../components/discovery-readiness-notice";
import { getSettingsData } from "../../lib/api";
import { isSettingsTabId } from "../../lib/settings";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { SettingsClient } from "./settings-client";
import styles from "./settings-page-header.module.css";

export const metadata = { title: "Settings · Kairo" };

type SearchParams = Promise<{ brand?: string; workspace?: string; authError?: string; error?: string; notice?: string; tab?: string }>;

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getSettingsData(params.brand, params.workspace), "/settings");
  if (!data) return <WorkspaceUnavailable />;

  const activation = await readBrandDiscoveryActivation(data.authenticated, data.brand?.id);
  const readiness = describeDiscoveryReadiness({ authenticated: data.authenticated, brandId: data.brand?.id, activation, pathname: "/settings" });
  return <KairoShell
    active="Settings"
    authenticated={data.authenticated}
    brandId={data.brand?.id}
    brandName={data.brand?.name ?? data.account.displayName}
    workspaceClassName="settings-avatar-workspace"
    discoveryReadiness={readiness}
  >
    {params.authError || params.error ? <p className="auth-error" role="alert">{params.authError ?? params.error}</p> : null}
    {params.notice ? <p className="auth-notice" role="status">{params.notice}</p> : null}
    <div className={styles.settingsPage}>
      <header className={styles.pageHeader}>
        <h1>Settings</h1>
        <p>Account, workspace, channels and team</p>
      </header>
      <DiscoveryReadinessNotice readiness={readiness}/>
      <div className={styles.client}>
        <SettingsClient data={data} initialTab={params.tab && isSettingsTabId(params.tab) ? params.tab : "account"}/>
      </div>
    </div>
  </KairoShell>;
}
