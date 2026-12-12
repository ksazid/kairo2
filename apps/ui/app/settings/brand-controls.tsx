"use client";

import { useState } from "react";
import type { SettingsData } from "../../lib/settings-data";
import styles from "./settings-system.module.css";

export function BrandControls({ data, onNotice }: { data: SettingsData; onNotice: (message: string) => void }) {
  const owner = data.workspace?.role === "owner";
  const [brands, setBrands] = useState(data.brands ?? (data.brand ? [data.brand] : []));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  if (!data.workspace) return null;

  async function act(brand: { id: string; name: string }, action: "archive-brand" | "delete-brand") {
    const verb = action === "archive-brand" ? "archive" : "permanently delete";
    const confirmation = window.prompt(`Type the Brand name to ${verb} it. Archived Brands are hidden everywhere.\n\n${brand.name}`);
    if (confirmation === null) return;
    if (confirmation !== brand.name) { setError(`Type “${brand.name}” exactly to confirm.`); return; }
    setBusy(brand.id); setError("");
    try {
      const response = await fetch("/api/settings/workspace", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, workspaceId: data.workspace!.id, brandId: brand.id, confirmation }),
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(value.error ?? "Kairo could not complete this action.");
      setBrands((current) => current.filter((item) => item.id !== brand.id));
      onNotice(action === "archive-brand" ? `${brand.name} archived and hidden.` : `${brand.name} deleted.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Kairo could not complete this action.");
    } finally { setBusy(""); }
  }

  return <section className={styles.formPanel} aria-label="Manage Brands">
    <header><h2>Brands</h2><p>{owner ? "Archive hides a Brand everywhere. Delete is permanent. Both ask you to type the Brand name." : "Only workspace owners can archive or delete Brands."}</p></header>
    {error ? <p role="alert">{error}</p> : null}
    {brands.length ? brands.map((brand) => <div key={brand.id} className={styles.actionRow}>
      <span><strong>{brand.name}</strong><small>{brand.id === data.brand?.id ? "Current Brand" : "Brand"}</small></span>
      {owner ? <span>
        <button type="button" className={styles.rowButton} disabled={busy === brand.id} onClick={() => void act(brand, "archive-brand")}>Archive</button>{" "}
        <button type="button" className={styles.rowButton} disabled={busy === brand.id} onClick={() => void act(brand, "delete-brand")}>Delete</button>
      </span> : null}
    </div>) : <p className={styles.emptyState}>No active Brands in this workspace.</p>}
  </section>;
}
