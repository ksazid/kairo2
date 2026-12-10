"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { SettingsData } from "../../lib/settings-data";
import styles from "./settings-system.module.css";

type Member = { accountId: string; displayName: string; role: "owner" | "member"; self: boolean };
type Invite = { id: string; email: string; expiresAt: string };
type Team = { role: Member["role"]; members: Member[]; invitations: Invite[]; truncated: boolean };
type Prefs = { approvalRequired: boolean; publishingFailed: boolean; connectionRequired: boolean };

const path = "/api/settings/workspace";
function get(query: string) { return fetch(`${path}?${query}`, { cache: "no-store" }).then(read); }
function send(body: Record<string, unknown>) {
  return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(read);
}
async function read(response: Response) {
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? "Kairo could not complete this action.");
  return value;
}

export function WorkspaceTeam({ data }: { data: SettingsData }) {
  const [team, setTeam] = useState<Team>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [issued, setIssued] = useState<{ code: string; email: string; expiresAt: string; id: string }>();
  const workspace = data.workspace?.id;
  function refresh() {
    if (!workspace) return;
    return get(`action=team&workspaceId=${encodeURIComponent(workspace)}`).then(setTeam).catch(failure => setError(failure.message));
  }
  useEffect(() => {
    if (!workspace) return;
    let active = true;
    void get(`action=team&workspaceId=${encodeURIComponent(workspace)}`).then(value => {
      if (active) setTeam(value);
    }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  },[workspace]);

  async function act(action: string, extra: Record<string,unknown> = {}) {
    if (busy) return;
    setBusy(true);setError("");setNotice("");
    try {
      const result = await send({ action, workspaceId:workspace, ...extra });
      if (action === "accept") {
        setCode("");
        const brand = result.brandId ? `&brand=${encodeURIComponent(result.brandId)}` : result.workspaceId ? `&workspace=${encodeURIComponent(result.workspaceId)}` : "";
        window.location.assign(`/settings?tab=team${brand}`);
        return;
      }
      if (action === "invite") { setIssued(result);setEmail("");setNotice("Invitation created. Kairo has not sent it."); }
      if (action === "revoke") { if (issued?.id === extra.targetId) setIssued(undefined);setNotice("Invitation revoked."); }
      if (action === "access") {
        if (extra.targetId === data.account.id) { window.location.reload(); return; }
        setNotice("Workspace access updated.");
      }
      await refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "The action failed."); }
    finally { setBusy(false); }
  }

  return <section className={styles.formPanel} aria-label="Workspace access">
    <header><h2>{data.workspace?.name ?? "Workspace access"}</h2><p>Owner and Member are the available roles. Members can use Brand workflows, approve and publish. Only owners can manage team access, create or delete Brands, and download workspace summaries.</p></header>
    {workspace && !team && !error ? <p role="status">Loading workspace access…</p> : null}
    {team?.role === "member" ? <p>Only workspace owners can see the full roster and invitations.</p> : null}
    {team?.truncated ? <p>Showing the first 500 entries.</p> : null}
    {team?.members.length ? <div className={styles.memberList}>{team.members.map(member => <article key={member.accountId}>
      <span>{member.displayName.slice(0,1).toUpperCase()}</span><div><strong>{member.displayName}{member.self ? " (you)" : ""}</strong><small>{member.role === "owner" ? "Owner" : "Member"}</small></div>
      {team.role === "owner" && !member.self ? <><button type="button" className={styles.rowButton} disabled={busy} onClick={() => {
        const change = member.role === "owner" ? "member" : "owner";
        if (window.confirm(`Change ${member.displayName} to ${change}?`)) void act("access",{targetId:member.accountId,change});
      }}>{member.role === "owner" ? "Make member" : "Make owner"}</button><button type="button" className={styles.rowButton} disabled={busy} onClick={() => {
        if (window.confirm(`Remove workspace access for ${member.displayName}?`)) void act("access",{targetId:member.accountId,change:"remove"});
      }}>Remove access</button></> : null}
    </article>)}</div> : null}
    {team?.role === "owner" ? <>
      <form className={styles.formPanel} onSubmit={(event: FormEvent) => { event.preventDefault(); void act("invite",{email}); }}>
        <h3>Invite a member</h3><p>Create a code for one verified email. Only share it privately with that recipient. It expires after 72 hours.</p>
        <label>Invite email<input type="email" autoComplete="off" value={email} required maxLength={254} onChange={event => setEmail(event.target.value)}/></label>
        <button type="submit" className={styles.primaryButton} disabled={busy}>Create invitation</button>
      </form>
      {issued ? <div className={styles.formPanel}><strong>Invitation for {issued.email}</strong><label>Invitation code<input readOnly value={issued.code} onFocus={event => event.target.select()} autoComplete="off"/></label><small>Shown once. Expires {new Date(issued.expiresAt).toLocaleString()}.</small></div> : null}
      {team.invitations.length ? <div className={styles.memberList}>{team.invitations.map(invite => <article key={invite.id}><div><strong>{invite.email}</strong><small>Pending · expires {new Date(invite.expiresAt).toLocaleString()}</small></div><button type="button" className={styles.rowButton} disabled={busy} onClick={() => void act("revoke",{targetId:invite.id})}>Revoke invitation</button></article>)}</div> : null}
    </> : null}
    {data.authenticated ? <form className={styles.formPanel} onSubmit={(event: FormEvent) => { event.preventDefault(); void act("accept",{code}); }}>
      <h3>Accept an invitation</h3><p>Sign in with the verified email the owner invited, then paste the code.</p>
      <label>Code from the workspace owner<input value={code} required autoComplete="off" minLength={43} maxLength={43} onChange={event => setCode(event.target.value.trim())}/></label>
      <button type="submit" className={styles.outlineButton} disabled={busy}>Accept invitation</button>
    </form> : null}
    {notice ? <p role="status">{notice}</p> : null}{error ? <p role="alert">{error}</p> : null}
  </section>;
}

export function WorkspaceDataActions({ data }: { data: SettingsData }) {
  const [confirm, setConfirm] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const workspace = data.workspace;
  if (workspace?.role !== "owner") return <p>Only an owner can export workspace information or remove an empty workspace.</p>;
  return <div className={styles.formPanel}>
    <h3>Workspace data</h3>
    <a className={styles.outlineButton} download="kairo-workspace-summary.json" href={`${path}?action=export&workspaceId=${encodeURIComponent(workspace.id)}`}>Download workspace summary</a>
    <p>The summary includes Brand names and active membership counts. It does not include credentials, draft content, or personal account data.</p>
    {data.brand ? <p>Workspaces with Brands cannot be deleted here. This does not delete your identity-provider account.</p> : <form onSubmit={async event => {
      event.preventDefault();
      if (busy || confirm !== workspace.name || !window.confirm("Permanently remove this empty workspace?")) return;
      setBusy(true);setError("");
      try { await send({action:"delete-empty",workspaceId:workspace.id,confirmation:confirm});window.location.assign("/settings?tab=workspace"); }
      catch (failure) { setError(failure instanceof Error ? failure.message : "Workspace could not be deleted.");setBusy(false); }
    }}><p>Only empty workspaces with no Brands, other active members, or pending invitations may be deleted here.</p>
      <label>Type the workspace name<input value={confirm} onChange={event => setConfirm(event.target.value)}/></label>
      <button type="submit" className={styles.outlineButton} disabled={busy || confirm !== workspace.name}>Delete empty workspace</button>
    </form>}
    {error ? <p role="alert">{error}</p> : null}
  </div>;
}

export function AccountAlertPreferences() {
  const [prefs,setPrefs] = useState<Prefs>();
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(() => { let active = true;void get("action=alerts").then(value => {if(active)setPrefs(value);}).catch(failure=>{if(active)setError(failure.message);});return()=>{active=false;}; },[]);
  const names: Array<[keyof Prefs,string]> = [["approvalRequired","Content ready for approval"],["publishingFailed","Publishing failures"],["connectionRequired","Connections that need attention"]];
  return <div><p>Choose which operational alerts appear in the Kairo notification menu. This does not send emails or change publishing jobs.</p>
    {prefs ? <form onSubmit={async event => {
      event.preventDefault();if(busy)return;setBusy(true);setError("");setMessage("");
      try { setPrefs(await send({action:"alerts",...prefs}));setMessage("In-app alert preferences saved.");window.dispatchEvent(new Event("kairo-alert-preferences-changed")); }
      catch (failure) { setError(failure instanceof Error ? failure.message : "Preferences could not be saved."); }
      finally { setBusy(false); }
    }}>{names.map(([key,label]) => <label key={key} style={{display:"block"}}><input type="checkbox" checked={prefs[key]} disabled={busy} onChange={event => setPrefs({...prefs,[key]:event.target.checked})}/> {label}</label>)}<button type="submit" className={styles.outlineButton} disabled={busy}>Save alert preferences</button></form>
    : !error ? <p role="status">Loading preferences…</p> : null}
    {message ? <p role="status">{message}</p> : null}{error ? <p role="alert">{error}</p> : null}
  </div>;
}
