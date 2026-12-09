import { readBrandDiscoveryActivation } from "../../lib/brand-brain-api";
import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { DiscoveryReadinessNotice } from "../../components/discovery-readiness-notice";
import { getSettingsData } from "../../lib/api";
import { isSettingsTabId } from "../../lib/settings";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { SettingsClient } from "./settings-client";
import styles from "./settings-page-header.module.css";

type SearchParams = Promise<{ brand?: string; workspace?: string; authError?: string; error?: string; notice?: string; tab?: string }>;

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getSettingsData(params.brand, params.workspace), "/settings");
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;

  const activation = await readBrandDiscoveryActivation(data.authenticated, data.brand?.id);
  const readiness = describeDiscoveryReadiness({ authenticated: data.authenticated, brandId: data.brand?.id, activation, pathname: "/settings" });
  return <KairoShell
    active="Settings"
    authenticated={data.authenticated}
    brandId={data.brand?.id}
    brandName={data.brand?.name ?? data.account.displayName}
    workspaceClassName="settings-avatar-workspace"
    proTip="Keep account, publishing, and provider access current so Kairo can work reliably in the background."
    proTipAction="Review settings"
    proTipHref="#settings-content"
    discoveryReadiness={readiness}
  >
    {params.authError || params.error ? <p className="auth-error" role="alert">{params.authError ?? params.error}</p> : null}
    {params.notice ? <p className="auth-notice" role="status">{params.notice}</p> : null}
    <div className={styles.settingsPage}>
      <header className={styles.pageHeader}>
        <h1>Settings</h1>
        <p>Manage your account, workspace, channels, AI providers, and team access.</p>
      </header>
      <DiscoveryReadinessNotice readiness={readiness}/>
      <div className={styles.client}>
        <SettingsClient data={data} initialTab={params.tab && isSettingsTabId(params.tab) ? params.tab : "account"}/>
      </div>
    </div>
  </KairoShell>;
}
