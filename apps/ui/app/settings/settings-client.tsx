"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import {
  ArrowLeft,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Globe2,
  ImageIcon,
  Instagram,
  KeyRound,
  Languages,
  Linkedin,
  LockKeyhole,
  Mail,
  Plus,
  Settings2,
  ShieldCheck,
  UserRound,
  UsersRound,
  Video,
} from "lucide-react";
import { SETTINGS_TABS, type SettingsTabId } from "../../lib/settings";
import { canPublish, channelSettingsHref, type SettingsData } from "../../lib/settings-data";
import { INSTAGRAM_PROFESSIONAL_GUIDANCE, instagramConnectionStatus } from "../../lib/instagram-connection-status";
import { instagramRefreshNotice, type InstagramAnalysisRefreshResult } from "../../lib/instagram-refresh";
import { WorkspaceTeam, WorkspaceDataActions, AccountAlertPreferences } from "./workspace-team";
import { WorkspaceBilling } from "./workspace-billing";
import { BrandControls } from "./brand-controls";
import { AvatarSettingsClient } from "./avatar-settings-client";
import styles from "./settings-system.module.css";
import { TimezoneSelect } from "../timezone-select";

const tabCopy: Record<Exclude<SettingsTabId, "avatar">, { title: string; description: string }> = {
  account: { title: "Account & Profile", description: "Your details, security and notifications" },
  workspace: { title: "Workspace", description: "Workspace defaults, billing and ownership" },
  channels: { title: "Channels & Publishing", description: "Connected accounts and publishing safeguards" },
  providers: { title: "AI & Media Providers", description: "The services Kairo uses to write and make media" },
  team: { title: "Team & Permissions", description: "Who can review, publish and manage this workspace" },
};

type EditableKey = "name" | "email" | "timezone" | "language";

export function SettingsClient({ data, initialTab = "account" }: { data: SettingsData; initialTab?: SettingsTabId }) {
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const [notice, setNotice] = useState(`${SETTINGS_TABS.find((item) => item.id === initialTab)?.label ?? "Settings"} opened.`);

  function chooseTab(tab: SettingsTabId) {
    setActiveTab(tab);
    const label = SETTINGS_TABS.find((item) => item.id === tab)?.label ?? "Settings";
    setNotice(`${label} opened.`);
  }

  if (activeTab === "avatar") return <AvatarSettingsClient data={data} onSectionChange={chooseTab}/>;

  const copy = tabCopy[activeTab];
  return <section id="settings-content" className={styles.page} aria-labelledby="settings-title">
    <div className={styles.breadcrumb}><ArrowLeft aria-hidden="true"/>Settings</div>
    <header className={styles.pageHeader}>
      <h1 id="settings-title">{copy.title}</h1>
      <p>{copy.description}</p>
    </header>
    <SettingsNav activeTab={activeTab} ready={ready} onChange={chooseTab}/>
    {data.workspaces && data.workspaces.length > 1 ? <label>Settings workspace <select value={data.workspace?.id ?? ""} onChange={event => {
      if(event.target.value) window.location.assign(`/settings?tab=${encodeURIComponent(activeTab)}&workspace=${encodeURIComponent(event.target.value)}`);
    }}><option value="" disabled>Choose workspace</option>{data.workspaces.map(workspace => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select></label> : null}

    <p className={styles.srStatus} role="status" aria-live="polite">{notice}</p>
    {!data.authenticated ? <p className={styles.runtimeNotice}><LockKeyhole aria-hidden="true"/>Sign in to load your account and workspace settings.</p> : null}
    {activeTab === "account" ? <AccountPanel data={data} ready={ready} onNotice={setNotice} onOpenChannels={() => chooseTab("channels")}/> : null}
    {activeTab === "workspace" ? <WorkspacePanel data={data} onNotice={setNotice}/> : null}
    {activeTab === "channels" ? <ChannelsPanel data={data} onNotice={setNotice}/> : null}
    {activeTab === "providers" ? <ProvidersPanel data={data} onNotice={setNotice}/> : null}
    {activeTab === "team" ? <WorkspaceTeam key={data.workspace?.id ?? "none"} data={data}/> : null}
  </section>;
}

function SettingsNav({ activeTab, ready, onChange }: { activeTab: SettingsTabId; ready: boolean; onChange: (tab: SettingsTabId) => void }) {
  return <div className={styles.tabs} role="tablist" aria-label="Settings sections">
    {SETTINGS_TABS.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} disabled={!ready} onClick={() => onChange(tab.id)}>{tab.label}</button>)}
  </div>;
}

function AccountPanel({ data, ready, onNotice, onOpenChannels }: { data: SettingsData; ready: boolean; onNotice: (message: string) => void; onOpenChannels: () => void }) {
  const name = data.account.displayName;
  const email = data.account.email ?? "Not provided";
  const role = data.workspace?.role === "owner" ? "Owner" : data.workspace ? "Member" : "No workspace";
  return <div className={styles.accountPanel} role="tabpanel">
    <section className={styles.identityBand}>
      <div className={styles.accountInitial} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</div>
      <div><h2>{name}</h2><p>{email}</p><span>Role <b>{role}</b></span></div>
    </section>

    <div className={styles.accountColumns}>
      <div>
        <section className={styles.sectionBlock}>
          <header><h2>Personal information</h2><p>From your sign-in</p></header>
          <ReadOnlyRow icon={UserRound} label="Display name" value={name}/>
          <ReadOnlyRow icon={Mail} label="Email" value={email}/>
          <ReadOnlyRow icon={Languages} label="Language" value="English (UK)"/>
        </section>
        <section className={styles.sectionBlock}>
          <header><h2>Security</h2><p>Protect access to your Kairo account</p></header>
          <ReadOnlyRow icon={KeyRound} label="Password" value="Handled where you sign in"/>
          <ReadOnlyRow icon={ShieldCheck} label="Two-factor authentication" value="Handled where you sign in"/>
        </section>
      </div>

      <div>
        <section className={styles.sectionBlock}>
          <header><h2>Notifications</h2><p>Your in-app alerts</p></header>
          {data.authenticated ? <AccountAlertPreferences/> : null}
        </section>
        <section className={styles.sectionBlock}>
          <header><h2>Privacy & Data</h2><p>Control access to your information</p></header>
          <ActionRow icon={LockKeyhole} title="Connected-source permissions" detail="Manage connections under Channels. A workspace owner can download a workspace summary from Workspace." action="Open Channels" disabled={!ready} onAction={onOpenChannels}/>
        </section>
      </div>
    </div>
    <footer className={styles.actionBar}><span>These details come from your sign-in.</span></footer>
  </div>;
}

function WorkspacePanel({ data, onNotice }: { data: SettingsData; onNotice: (message: string) => void }) {
  const workspaceName = data.workspace?.name ?? "No workspace";
  const owner = data.workspace?.role === "owner";
  const [brandCount, setBrandCount] = useState(data.brands?.length ?? (data.brand ? 1 : 0));
  return <div className={styles.workspacePanel} role="tabpanel">
    <section className={styles.summaryBand}><span><Building2 aria-hidden="true"/></span><div><small>Workspace</small><h2>{workspaceName}</h2><p>{owner ? "Owner access" : data.workspace ? "Member access" : "No active membership"}</p></div><b data-connected={Boolean(data.workspace)}>{data.workspace ? <><CheckCircle2 aria-hidden="true"/>Active</> : "Unavailable"}</b></section>
    <div className={styles.twoColumns}>
      <section className={styles.formPanel}><header><h2>Workspace details</h2><p>Details for this workspace</p></header><ReadOnlyRow icon={UsersRound} label="Workspace name" value={workspaceName}/></section>
      <div>
        <WorkspaceBilling key={data.workspace?.id ?? "none"} workspaceId={data.workspace?.id} owner={owner} brandCount={brandCount}/>
        <section className={styles.formPanel}><header><h2>Workspace ownership</h2><p>Your role: {owner ? "Owner" : data.workspace ? "Member" : "No membership"}</p></header><WorkspaceDataActions data={data}/></section>
      </div>
    </div>
    <BrandControls data={data} onNotice={onNotice} onBrandsChange={setBrandCount}/>
    <ReadOnlyFooter text="Workspace details are read-only here."/>
  </div>;
}

function ChannelsPanel({ data, onNotice }: { data: SettingsData; onNotice: (message: string) => void }) {
  const canonicalHref = data.brand ? channelSettingsHref(data.brand.id) : undefined;
  const owner = data.workspace?.role === "owner";
  const instagramConnectHref = data.brand && owner ? `/channels/instagram/start?brand=${encodeURIComponent(data.brand.id)}` : undefined;
  const [channels, setChannels] = useState(data.channels);
  const [busy, setBusy] = useState("");
  const instagram = instagramConnectionStatus({ channels, brandLink: data.brandLink });
  async function disconnect(channelId: string, label: string) {
    if (!data.brand || busy) return;
    if (!window.confirm(`Disconnect ${label}? Kairo will no longer be able to publish to it for this brand. You can reconnect later.`)) return;
    setBusy(channelId);
    try {
      const res = await fetch("/api/channels", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "disconnect", brandId: data.brand.id, channelAccountId: channelId }) });
      const body = await res.json().catch(() => null) as { error?: string } | null;
      if (!res.ok) throw new Error(body?.error ?? "Could not disconnect. Try again.");
      setChannels((prev) => prev.map((c) => c.id === channelId ? { ...c, status: "disabled" as const } : c));
      onNotice(`${label} disconnected.`);
    } catch (e) { onNotice(e instanceof Error ? e.message : "Could not disconnect."); }
    finally { setBusy(""); }
  }
  async function refreshInstagram(channelId: string) {
    if (!data.brand || busy) return;
    setBusy(`refresh:${channelId}`);
    onNotice("Refreshing Instagram analysis from authorised posts…");
    try {
      const res = await fetch("/api/channels", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "refresh-instagram-analysis", brandId: data.brand.id, channelAccountId: channelId }) });
      const body = await res.json().catch(() => null) as (InstagramAnalysisRefreshResult & { error?: string }) | null;
      if (!res.ok || !body) throw new Error(body?.error ?? "Could not refresh Instagram analysis. The previous analysis was kept.");
      onNotice(instagramRefreshNotice(body));
    } catch (e) { onNotice(e instanceof Error ? e.message : "Could not refresh Instagram analysis."); }
    finally { setBusy(""); }
  }
  return <div className={styles.stackPanel} role="tabpanel">
    <section className={styles.formPanel}><header className={styles.panelHeader}><div><h2>Connected channels</h2><p>Accounts Kairo can publish to for this brand</p></div>{instagramConnectHref ? <a className={styles.primaryButton} href={instagramConnectHref}><Plus aria-hidden="true"/>Connect Instagram</a> : <button className={styles.primaryButton} type="button" disabled><Plus aria-hidden="true"/>{data.brand ? "Owner access required" : "Choose a Brand"}</button>}</header>{channels.length ? <div className={styles.channelList}>{channels.map((channel) => {
      const Icon = channel.channel === "instagram" ? Instagram : channel.channel === "linkedin" ? Linkedin : Globe2;
      const status = channel.status === "connected" ? "Connected" : channel.status === "reconnect-required" ? "Reconnect required" : "Disabled";
      return <article key={channel.id}><span><Icon aria-hidden="true"/></span><div><strong>{channel.displayName || channel.channel}</strong><small>{channel.accountRef}</small></div><b data-connected={channel.status === "connected"}>{status}</b><small>{canPublish(channel) ? "Publishing available" : "Publishing unavailable"}</small>{canonicalHref ? <Link className={styles.rowButton} href={canonicalHref}>View</Link> : null}{owner && channel.channel === "instagram" && channel.status !== "disabled" ? <button className={styles.rowButton} type="button" disabled={Boolean(busy)} aria-busy={busy === `refresh:${channel.id}`} onClick={() => refreshInstagram(channel.id)}>{busy === `refresh:${channel.id}` ? "Refreshing…" : "Refresh Instagram analysis"}</button> : null}{owner && channel.status !== "disabled" && (channel.channel === "instagram" || channel.channel === "facebook") ? <button className={styles.rowButton} type="button" disabled={Boolean(busy)} aria-busy={busy === channel.id} onClick={() => disconnect(channel.id, channel.displayName || channel.channel)}>{busy === channel.id ? "Disconnecting…" : "Disconnect"}</button> : null}</article>;
    })}</div> : <p className={styles.emptyState}>No connected accounts for this brand yet.</p>}</section>
    <div className={styles.twoColumns}>
      <section className={styles.formPanel}><header><h2>Publishing safeguards</h2><p>Checks that always run before anything is published</p></header><ReadOnlyRow icon={ShieldCheck} label="Approval before publishing" value="Always required — nothing publishes without your approval"/><ReadOnlyRow icon={CircleAlert} label="Failure handling" value="Problems stay visible in your notifications"/></section>
      <section className={styles.formPanel}><header><h2>Content defaults</h2><p>Used when you schedule each post; you can still change it per post</p></header><TimezoneSelect brandId={data.brand?.id} label="Publishing time zone" onChange={() => onNotice("Publishing time zone saved for this brand.")}/><ReadOnlyRow icon={Instagram} label="Instagram default" value="Human approval required"/><ReadOnlyRow icon={Linkedin} label="LinkedIn default" value="Human approval required"/></section>
    </div>{instagram.warning ? <p role="alert">{instagram.warning}</p> : null}
    <p><small>Instagram: {instagram.label}. {INSTAGRAM_PROFESSIONAL_GUIDANCE}</small></p>
    <ReadOnlyFooter text="To change who can publish, disconnect the account above, then connect the correct one."/>
  </div>;
}

function ProvidersPanel({ data, onNotice }: { data: SettingsData; onNotice: (message: string) => void }) {
  const avatar = data.presenter?.capabilities;
  return <div className={styles.stackPanel} role="tabpanel">
    <section className={styles.providerIntro}><span><ShieldCheck aria-hidden="true"/></span><div><h2>Kairo manages these services</h2><p>Keys and passwords are never shown here or stored in your browser.</p></div></section>
    <div className={styles.providerGrid}>
      <ProviderCard icon={Bot} title="Writing & ideas" status="Managed by Kairo" description="Finding ideas, writing captions and planning content." value="Managed by Kairo"/>
      <ProviderCard icon={ImageIcon} title="Avatar rendering" status={avatar?.avatarRendering ? "Available" : "Unavailable"} good={avatar?.avatarRendering} description={avatar?.reason ?? "Whether Kairo can render a presenter for you."} value={avatar?.providerConfigured ? "Set up" : "Not set up"}/>
      <ProviderCard icon={Video} title="Avatar test clips" status={avatar?.testClip ? "Available" : "Unavailable"} good={avatar?.testClip} description="Private test clips stay off until Kairo enables them." value={avatar?.testClip ? "Available" : "Not configured"}/>
    </div>
    <section className={styles.formPanel}><header><h2>Provider rules</h2><p>These safeguards cannot be switched off</p></header><ReadOnlyRow icon={ShieldCheck} label="Approved providers only" value="Always on. Anything not set up stays off."/></section>
    <ReadOnlyFooter text="Kairo chooses and manages these services for you."/>
  </div>;
}


function ReadOnlyRow({ icon: Icon, label, value }: { icon: ComponentType<{ "aria-hidden": "true" }>; label: string; value: string }) {
  return <div className={styles.editableRow}><Icon aria-hidden="true"/><span><strong>{label}</strong><small>{value}</small></span><b className={styles.readOnlyBadge}>Read only</b></div>;
}

function ActionRow({ icon: Icon, title, detail, action, tone, disabled = false, onAction }: { icon: ComponentType<{ "aria-hidden": "true" }>; title: string; detail: string; action: string; tone?: "good" | "danger"; disabled?: boolean; onAction: () => void }) {
  return <div className={styles.actionRow}><Icon aria-hidden="true"/><span><strong>{title}</strong><small data-tone={tone}>{detail}</small></span><button type="button" data-tone={tone} disabled={disabled} onClick={onAction}>{action}{disabled ? null : <ChevronRight aria-hidden="true"/>}</button></div>;
}




function ProviderCard({ icon: Icon, title, status, good, description, value }: { icon: ComponentType<{ "aria-hidden": "true" }>; title: string; status: string; good?: boolean; description: string; value: string }) {
  return <section className={styles.providerCard}><header><span><Icon aria-hidden="true"/></span><b data-good={good}>{status}</b></header><h2>{title}</h2><p>{description}</p><ReadOnlyRow icon={Settings2} label="Status" value={value}/></section>;
}

function ReadOnlyFooter({ text }: { text: string }) {
  return <footer className={styles.actionBar}><span>{text}</span></footer>;
}
