"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import {
  ArrowLeft,
  BellRing,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  CloudCog,
  CreditCard,
  Download,
  Eye,
  Globe2,
  ImageIcon,
  Instagram,
  KeyRound,
  Languages,
  Linkedin,
  LockKeyhole,
  Mail,
  Pencil,
  Plus,
  Send,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  UsersRound,
  Video,
  Youtube,
} from "lucide-react";
import { SETTINGS_TABS, type SettingsTabId } from "../../lib/settings";
import { canPublish, channelSettingsHref, type SettingsData } from "../../lib/settings-data";
import { WorkspaceTeam, WorkspaceDataActions, AccountAlertPreferences } from "./workspace-team";
import { WorkspaceBilling } from "./workspace-billing";
import { AvatarSettingsClient } from "./avatar-settings-client";
import styles from "./settings-system.module.css";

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
      <button className={styles.outlineButton} type="button" disabled title="Profile photos are not available yet"><ImageIcon aria-hidden="true"/>Photo unavailable</button>
    </section>

    <div className={styles.accountColumns}>
      <div>
        <section className={styles.sectionBlock}>
          <header><h2>Personal information</h2><p>From your sign-in</p></header>
          <ReadOnlyRow icon={UserRound} label="Display name" value={name}/>
          <ReadOnlyRow icon={Mail} label="Email" value={email}/>
          <ReadOnlyRow icon={Globe2} label="Timezone" value="Not configured"/>
          <ReadOnlyRow icon={Languages} label="Language" value="Not configured"/>
        </section>
        <section className={styles.sectionBlock}>
          <header><h2>Security</h2><p>Protect access to your Kairo account</p></header>
          <ActionRow icon={KeyRound} title="Password" detail="Handled where you sign in" action="Managed for you" disabled onAction={() => onNotice("Your password is handled where you sign in.")}/>
          <ActionRow icon={ShieldCheck} title="Two-factor authentication" detail="Handled where you sign in" action="Managed for you" disabled onAction={() => onNotice("Two-factor authentication is handled where you sign in.")}/>
        </section>
      </div>

      <div>
        <section className={styles.sectionBlock}>
          <header><h2>Notifications</h2><p>Your in-app alerts</p></header>
          {data.authenticated ? <AccountAlertPreferences/> : null}
        </section>
        <section className={styles.sectionBlock}>
          <header><h2>Privacy & Data</h2><p>Control access to your information</p></header>
          <ActionRow icon={Download} title="Personal data export" detail="A workspace owner can download a workspace summary from Workspace instead." action="Unavailable" disabled onAction={() => onNotice("Data export is not enabled.")}/>
          <ActionRow icon={LockKeyhole} title="Connected-source permissions" detail="Manage connections under Channels." action="Open Channels" disabled={!ready} onAction={onOpenChannels}/>
          <ActionRow icon={Trash2} title="Delete account" detail="Account deletion is not available yet." tone="danger" action="Unavailable" disabled onAction={() => onNotice("Account deletion is not enabled.")}/>
        </section>
      </div>
    </div>
    <footer className={styles.actionBar}><span>These details come from your sign-in.</span><div><button className={styles.primaryButton} type="button" disabled><Check aria-hidden="true"/>No editable account fields</button></div></footer>
  </div>;
}

function WorkspacePanel({ data, onNotice }: { data: SettingsData; onNotice: (message: string) => void }) {
  const workspaceName = data.workspace?.name ?? "No workspace";
  const owner = data.workspace?.role === "owner";
  return <div className={styles.workspacePanel} role="tabpanel">
    <section className={styles.summaryBand}><span><Building2 aria-hidden="true"/></span><div><small>Workspace</small><h2>{workspaceName}</h2><p>{owner ? "Owner access" : data.workspace ? "Member access" : "No active membership"}</p></div><b data-connected={Boolean(data.workspace)}>{data.workspace ? <><CheckCircle2 aria-hidden="true"/>Active</> : "Unavailable"}</b></section>
    <div className={styles.twoColumns}>
      <section className={styles.formPanel}><header><h2>Workspace details</h2><p>Details for this workspace</p></header><ReadOnlyRow icon={UsersRound} label="Workspace name" value={workspaceName}/><ReadOnlyRow icon={Globe2} label="Workspace URL" value="Not set"/><ReadOnlyRow icon={CloudCog} label="Default timezone" value="Not configured"/><ReadOnlyRow icon={CreditCard} label="Billing currency" value="Not configured"/></section>
      <div>
        <WorkspaceBilling key={data.workspace?.id ?? "none"} workspaceId={data.workspace?.id} owner={owner}/>
        <section className={styles.formPanel}><header><h2>Workspace ownership</h2><p>Your role: {owner ? "Owner" : data.workspace ? "Member" : "No membership"}</p></header><WorkspaceDataActions data={data}/></section>
      </div>
    </div>
    <ReadOnlyFooter text="Workspace details are read-only here."/>
  </div>;
}

function ChannelsPanel({ data, onNotice }: { data: SettingsData; onNotice: (message: string) => void }) {
  const canonicalHref = data.brand ? channelSettingsHref(data.brand.id) : undefined;
  const instagramConnectHref = data.brand && data.workspace?.role === "owner" ? `/channels/instagram/start?brand=${encodeURIComponent(data.brand.id)}` : undefined;
  const channels = data.channels;
  return <div className={styles.stackPanel} role="tabpanel">
    <section className={styles.formPanel}><header className={styles.panelHeader}><div><h2>Connected channels</h2><p>Accounts Kairo can publish to for this brand</p></div>{instagramConnectHref ? <a className={styles.primaryButton} href={instagramConnectHref}><Plus aria-hidden="true"/>Connect Instagram</a> : <button className={styles.primaryButton} type="button" disabled><Plus aria-hidden="true"/>{data.brand ? "Owner access required" : "Choose a Brand"}</button>}</header>{channels.length ? <div className={styles.channelList}>{channels.map((channel) => {
      const Icon = channel.channel === "instagram" ? Instagram : channel.channel === "linkedin" ? Linkedin : Globe2;
      const status = channel.status === "connected" ? "Connected" : channel.status === "reconnect-required" ? "Reconnect required" : "Disabled";
      return <article key={channel.id}><span><Icon aria-hidden="true"/></span><div><strong>{channel.displayName || channel.channel}</strong><small>{channel.accountRef}</small></div><b data-connected={channel.status === "connected"}>{status}</b><small>{canPublish(channel) ? "Publishing available" : "Publishing unavailable"}</small>{canonicalHref ? <Link className={styles.rowButton} href={canonicalHref}>View</Link> : <button className={styles.rowButton} type="button" disabled>Unavailable</button>}</article>;
    })}</div> : <p className={styles.emptyState}>No connected accounts for this brand yet.</p>}</section>
    <div className={styles.twoColumns}>
      <section className={styles.formPanel}><header><h2>Publishing safeguards</h2><p>Checks that always run before anything is published</p></header><ToggleRow icon={ShieldCheck} label="Require approval before publishing" detail="Always on — nothing publishes without your approval." checked disabled onChange={() => undefined}/><ToggleRow icon={CloudCog} label="Use best-time recommendations" detail="Not available yet." checked={false} disabled onChange={() => undefined}/><ActionRow icon={CircleAlert} title="Failure handling" detail="Problems stay visible in your notifications." action="Managed by Kairo" disabled onAction={() => onNotice("Kairo handles publishing problems and tells you about them.")}/></section>
      <section className={styles.formPanel}><header><h2>Content defaults</h2><p>Defaults are set when you schedule each post</p></header><SelectRow label="Instagram default" value="Human approval required" options={["Human approval required"]} disabled/><SelectRow label="LinkedIn default" value="Human approval required" options={["Human approval required"]} disabled/><SelectRow label="Default link tracking" value="Not configured" options={["Not configured"]} disabled/><SelectRow label="Publishing timezone" value="Chosen per post" options={["Chosen per post"]} disabled/></section>
    </div><ReadOnlyFooter text="To change who can publish, reconnect the account above."/>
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
    <section className={styles.formPanel}><header><h2>Provider rules</h2><p>These safeguards cannot be switched off</p></header><ToggleRow icon={ShieldCheck} label="Require approved providers" detail="Always on. Anything not set up stays off." checked disabled onChange={() => undefined}/><ActionRow icon={CreditCard} title="Monthly provider budget" detail="Budgets are not available yet." action="Unavailable" disabled onAction={() => onNotice("Provider budgets are not enabled.")}/><ActionRow icon={Eye} title="Generation history" detail="A history of what Kairo generated is not available here yet." action="Unavailable" disabled onAction={() => onNotice("Generation history is not available yet.")}/></section>
    <ReadOnlyFooter text="Kairo chooses and manages these services for you."/>
  </div>;
}

function EditableRow({ icon: Icon, label, fieldKey, value, editing, draft, setDraft, onEdit, onSave, onCancel }: { icon: ComponentType<{ "aria-hidden": "true" }>; label: string; fieldKey: EditableKey; value: string; editing: boolean; draft: string; setDraft: (value: string) => void; onEdit: (key: EditableKey) => void; onSave: (key: EditableKey) => void; onCancel: () => void }) {
  return <div className={styles.editableRow}><Icon aria-hidden="true"/><span><strong>{label}</strong>{editing ? <input aria-label={`Edit ${label}`} value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus/> : <small>{value}</small>}</span>{editing ? <div><button type="button" onClick={() => onSave(fieldKey)}>Save</button><button type="button" onClick={onCancel}>Cancel</button></div> : <button className={styles.textButton} type="button" onClick={() => onEdit(fieldKey)}><Pencil aria-hidden="true"/>Edit</button>}</div>;
}

function ReadOnlyRow({ icon: Icon, label, value }: { icon: ComponentType<{ "aria-hidden": "true" }>; label: string; value: string }) {
  return <div className={styles.editableRow}><Icon aria-hidden="true"/><span><strong>{label}</strong><small>{value}</small></span><b className={styles.readOnlyBadge}>Read only</b></div>;
}

function ActionRow({ icon: Icon, title, detail, action, tone, disabled = false, onAction }: { icon: ComponentType<{ "aria-hidden": "true" }>; title: string; detail: string; action: string; tone?: "good" | "danger"; disabled?: boolean; onAction: () => void }) {
  return <div className={styles.actionRow}><Icon aria-hidden="true"/><span><strong>{title}</strong><small data-tone={tone}>{detail}</small></span><button type="button" data-tone={tone} disabled={disabled} onClick={onAction}>{action}{disabled ? null : <ChevronRight aria-hidden="true"/>}</button></div>;
}

function ToggleRow({ icon: Icon, label, detail, checked, disabled = false, onChange, delivery, onDeliveryChange }: { icon: ComponentType<{ "aria-hidden": "true" }>; label: string; detail: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void; delivery?: string; onDeliveryChange?: (value: string) => void }) {
  return <div className={styles.toggleRow} data-delivery={Boolean(delivery)}><Icon aria-hidden="true"/><span><strong>{label}</strong><small>{detail}</small></span><button className={styles.switch} type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}><span/></button>{delivery && onDeliveryChange ? <select aria-label={`${label} delivery`} value={delivery} disabled={disabled} onChange={(event) => onDeliveryChange(event.target.value)}><option>Email, In-app</option><option>Email</option><option>In-app</option></select> : null}</div>;
}

function InlineField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  return <div className={styles.inlineField}><span><strong>{label}</strong>{editing ? <input aria-label={`Edit ${label}`} value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus/> : <small>{value}</small>}</span>{editing ? <div><button type="button" onClick={() => { onChange(draft); setEditing(false); }}>Save</button><button type="button" onClick={() => { setDraft(value); setEditing(false); }}>Cancel</button></div> : <button className={styles.textButton} type="button" onClick={() => setEditing(true)}><Pencil aria-hidden="true"/>Edit</button>}</div>;
}

function SelectRow({ label, value, options, disabled = false }: { label: string; value: string; options: string[]; disabled?: boolean }) {
  const [selected, setSelected] = useState(value);
  return <label className={styles.selectRow}><span>{label}</span><select value={selected} disabled={disabled} onChange={(event) => setSelected(event.target.value)}>{options.map((option) => <option key={option}>{option}</option>)}</select></label>;
}

function ProviderCard({ icon: Icon, title, status, good, description, value }: { icon: ComponentType<{ "aria-hidden": "true" }>; title: string; status: string; good?: boolean; description: string; value: string }) {
  return <section className={styles.providerCard}><header><span><Icon aria-hidden="true"/></span><b data-good={good}>{status}</b></header><h2>{title}</h2><p>{description}</p><label><span>Status</span><select value={value} disabled><option>{value}</option></select></label><button className={styles.outlineButton} type="button" disabled><Settings2 aria-hidden="true"/>Managed by Kairo</button></section>;
}

function ReadOnlyFooter({ text }: { text: string }) {
  return <footer className={styles.actionBar}><span>{text}</span><div><button className={styles.primaryButton} type="button" disabled><LockKeyhole aria-hidden="true"/>No editable preferences</button></div></footer>;
}
