"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SettingsData } from "../../lib/settings-data";
import styles from "./settings-system.module.css";

type Brand = { id: string; name: string };
type Pending = { kind: "single"; brand: Brand; action: "archive-brand" | "delete-brand" }
  | { kind: "bulk"; brands: Brand[]; label: string; expected: string };

export function isTestBrand(name: string) {
  return /(?:^|[\s_-])test(?:\s?\d+)?$/i.test(name.trim());
}

/**
 * Extra copies of the same Brand name (repeated onboarding can leave
 * dozens). Keeps the current Brand when it is in the group, otherwise the
 * first copy; every other copy is returned for optional bulk archiving.
 * Nothing is archived without the typed confirmation below.
 */
export function duplicateBrandCopies(brands: Brand[], currentBrandId?: string): Brand[] {
  const groups = new Map<string, Brand[]>();
  for (const brand of brands) {
    const key = brand.name.trim().toLowerCase().replace(/\s+/g, " ");
    groups.set(key, [...(groups.get(key) ?? []), brand]);
  }
  const copies: Brand[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keep = group.find((brand) => brand.id === currentBrandId) ?? group[0]!;
    copies.push(...group.filter((brand) => brand.id !== keep.id));
  }
  return copies;
}

export function BrandControls({ data, onNotice, onBrandsChange }: { data: SettingsData; onNotice: (message: string) => void; onBrandsChange?: (count: number) => void }) {
  const owner = data.workspace?.role === "owner";
  const [brands, setBrands] = useState<Brand[]>(data.brands ?? (data.brand ? [data.brand] : []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [typed, setTyped] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const testBrands = brands.filter((brand) => isTestBrand(brand.name));
  const duplicateCopies = duplicateBrandCopies(brands, data.brand?.id);

  useEffect(() => { if (pending) inputRef.current?.focus(); }, [pending]);
  if (!data.workspace) return null;

  const expected = pending?.kind === "single" ? pending.brand.name : pending?.expected ?? "";
  const verb = pending?.kind === "bulk" ? `archive ${pending.brands.length} ${pending.label}` : pending?.action === "delete-brand" ? "permanently delete" : "archive";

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
    const remaining = brands.filter((brand) => !done.includes(brand.id));
    setBrands(remaining);
    onBrandsChange?.(remaining.length);
    setBusy(false);
    if (failed.length) { setError(`${done.length} done. Failed: ${failed.join("; ")}`); return; }
    setPending(null); setTyped("");
    onNotice(pending.kind === "bulk" ? `${done.length} ${pending.label} archived and hidden.` : action === "archive-brand" ? `${targets[0]!.name} archived and hidden.` : `${targets[0]!.name} deleted.`);
  }

  function open(next: Pending) { setPending(next); setTyped(""); setError(""); }
  function close() { if (!busy) { setPending(null); setTyped(""); } }

  return <section className={styles.formPanel} aria-label="Manage Brands">
    <header><h2>Brands ({brands.length} active)</h2><p>{owner ? "Archive hides a Brand everywhere. Delete is permanent. Both ask you to type the Brand name." : "Only workspace owners can archive or delete Brands."}
      {duplicateCopies.length ? ` ${duplicateCopies.length} duplicate cop${duplicateCopies.length === 1 ? "y" : "ies"} of the same Brand name ${duplicateCopies.length === 1 ? "is" : "are"} counted in usage below.` : ""}</p>
      {owner ? <Link className={styles.primaryButton} href="/brands/new">+ Add Brand</Link> : null}</header>
    {error && !pending ? <p role="alert" className={styles.emptyState}>{error}</p> : null}
    {owner && testBrands.length ? <div className={styles.actionRow}>
      <span><strong>{testBrands.length} test Brand{testBrands.length === 1 ? "" : "s"}</strong><small>{testBrands.map((brand) => brand.name).join(", ")}</small></span>
      <button type="button" className={styles.rowButton} disabled={busy} onClick={() => open({ kind: "bulk", brands: testBrands, label: "test Brands", expected: "ARCHIVE TEST BRANDS" })}>Archive all test Brands</button>
    </div> : null}
    {owner && duplicateCopies.length ? <div className={styles.actionRow}>
      <span><strong>{duplicateCopies.length} duplicate Brand cop{duplicateCopies.length === 1 ? "y" : "ies"}</strong><small>Keeps one copy of each name (your current Brand where it applies) and archives the rest: {duplicateCopies.map((brand) => brand.name).join(", ")}</small></span>
      <button type="button" className={styles.rowButton} disabled={busy} onClick={() => open({ kind: "bulk", brands: duplicateCopies, label: "duplicate Brand copies", expected: "ARCHIVE DUPLICATES" })}>Archive duplicate copies</button>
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
        <h2 id="brand-confirm-title">{pending.kind === "bulk" ? `Archive ${pending.label}?` : pending.action === "delete-brand" ? `Delete ${pending.brand.name}?` : `Archive ${pending.brand.name}?`}</h2>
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
