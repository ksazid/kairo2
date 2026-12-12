"use client";

import { useEffect, useRef, useState } from "react";
import type { SettingsData } from "../../lib/settings-data";
import styles from "./settings-system.module.css";

type Brand = { id: string; name: string };
type Pending = { kind: "single"; brand: Brand; action: "archive-brand" | "delete-brand" } | { kind: "bulk"; brands: Brand[] };

export function isTestBrand(name: string) {
  return /(?:^|[\s_-])test(?:\s?\d+)?$/i.test(name.trim());
}

export function BrandControls({ data, onNotice }: { data: SettingsData; onNotice: (message: string) => void }) {
  const owner = data.workspace?.role === "owner";
  const [brands, setBrands] = useState<Brand[]>(data.brands ?? (data.brand ? [data.brand] : []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [typed, setTyped] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const testBrands = brands.filter((brand) => isTestBrand(brand.name));

  useEffect(() => { if (pending) inputRef.current?.focus(); }, [pending]);
  if (!data.workspace) return null;

  const expected = pending?.kind === "single" ? pending.brand.name : "ARCHIVE TEST BRANDS";
  const verb = pending?.kind === "bulk" ? `archive ${pending.brands.length} test Brands` : pending?.action === "delete-brand" ? "permanently delete" : "archive";

  async function post(brand: Brand, action: "archive-brand" | "delete-brand") {
    const response = await fetch("/api/settings/workspace", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, workspaceId: data.workspace!.id, brandId: brand.id, confirmation: brand.name }),
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error ?? `Kairo could not update ${brand.name}.`);
  }

  async function confirm() {
    if (!pending || typed !== expected || busy) return;
    setBusy(true); setError("");
    const targets = pending.kind === "bulk" ? pending.brands : [pending.brand];
    const action = pending.kind === "bulk" ? "archive-brand" : pending.action;
    const done: string[] = []; const failed: string[] = [];
    for (const brand of targets) {
      try { await post(brand, action); done.push(brand.id); }
      catch (caught) { failed.push(caught instanceof Error ? caught.message : brand.name); }
    }
    setBrands((current) => current.filter((brand) => !done.includes(brand.id)));
    setBusy(false);
    if (failed.length) { setError(`${done.length} done. Failed: ${failed.join("; ")}`); return; }
    setPending(null); setTyped("");
    onNotice(pending.kind === "bulk" ? `${done.length} test Brands archived and hidden.` : action === "archive-brand" ? `${targets[0]!.name} archived and hidden.` : `${targets[0]!.name} deleted.`);
  }

  function open(next: Pending) { setPending(next); setTyped(""); setError(""); }
  function close() { if (!busy) { setPending(null); setTyped(""); } }

  return <section className={styles.formPanel} aria-label="Manage Brands">
    <header><h2>Brands</h2><p>{owner ? "Archive hides a Brand everywhere. Delete is permanent. Both ask you to type the Brand name." : "Only workspace owners can archive or delete Brands."}</p></header>
    {error && !pending ? <p role="alert" className={styles.emptyState}>{error}</p> : null}
    {owner && testBrands.length ? <div className={styles.actionRow}>
      <span><strong>{testBrands.length} test Brand{testBrands.length === 1 ? "" : "s"}</strong><small>{testBrands.map((brand) => brand.name).join(", ")}</small></span>
      <button type="button" className={styles.rowButton} disabled={busy} onClick={() => open({ kind: "bulk", brands: testBrands })}>Archive all test Brands</button>
    </div> : null}
    {brands.length ? brands.map((brand) => <div key={brand.id} className={styles.actionRow}>
      <span><strong>{brand.name}</strong><small>{brand.id === data.brand?.id ? "Current Brand" : isTestBrand(brand.name) ? "Test Brand" : "Brand"}</small></span>
      {owner ? <span>
        <button type="button" className={styles.rowButton} disabled={busy} onClick={() => open({ kind: "single", brand, action: "archive-brand" })}>Archive</button>{" "}
        <button type="button" className={styles.rowButton} disabled={busy} onClick={() => open({ kind: "single", brand, action: "delete-brand" })}>Delete</button>
      </span> : null}
    </div>) : <p className={styles.emptyState}>No active Brands in this workspace.</p>}

    {pending ? <div className={styles.modalBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="brand-confirm-title" onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
        <h2 id="brand-confirm-title">{pending.kind === "bulk" ? "Archive test Brands?" : pending.action === "delete-brand" ? `Delete ${pending.brand.name}?` : `Archive ${pending.brand.name}?`}</h2>
        <p>{pending.kind === "bulk" ? `This archives and hides: ${pending.brands.map((brand) => brand.name).join(", ")}.` : pending.action === "delete-brand" ? "This permanently deletes the Brand and cannot be undone." : "Archived Brands are hidden everywhere."}</p>
        <label>Type <strong>{expected}</strong> to {verb}.
          <input ref={inputRef} value={typed} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void confirm(); }} autoComplete="off" aria-label={`Type ${expected} to confirm`} />
        </label>
        {error ? <p role="alert">{error}</p> : null}
        <div className={styles.modalActions}>
          <button type="button" className={styles.secondaryButton} disabled={busy} onClick={close}>Cancel</button>
          <button type="button" className={styles.primaryButton} disabled={busy || typed !== expected} onClick={() => void confirm()}>{busy ? "Working…" : pending.kind === "bulk" ? "Archive all" : pending.action === "delete-brand" ? "Delete" : "Archive"}</button>
        </div>
      </div>
    </div> : null}
  </section>;
}
