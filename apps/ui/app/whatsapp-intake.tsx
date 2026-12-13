"use client";
import "./template-studio.css";
import { useRef, useState } from "react";
import { intakeBrief, normalizeWhatsAppNumber, whatsAppLink } from "../lib/template-studio";

/**
 * WhatsApp intake, honest version: Kairo is not connected to WhatsApp yet
 * (that needs Meta WhatsApp Business Platform setup + app review), so this
 * panel never sends or receives messages. It turns a photo / voice-note
 * description the owner types here into a draft brief via manual-draft, and
 * offers a wa.me handoff link to a number the owner enters themselves.
 */
export function WhatsAppIntake({ brandId, brand, onSaveBrief }: {
  brandId?: string; brand: string;
  onSaveBrief: (input: { title: string; caption: string; intent: string }) => Promise<void>;
}) {
  const [kind, setKind] = useState<"photo" | "voice" | "text">("photo");
  const [description, setDescription] = useState("");
  const [offer, setOffer] = useState("");
  const [price, setPrice] = useState("");
  const [cta, setCta] = useState("");
  const [ownerNumber, setOwnerNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);

  const brief = intakeBrief({ brand, kind, description, offer, price, cta });
  const link = whatsAppLink(ownerNumber, `Hi ${brand}, about this post idea: ${description.trim() || brief.title}`);
  const numberInvalid = ownerNumber.trim().length > 0 && !normalizeWhatsAppNumber(ownerNumber);

  async function saveBrief() {
    if (!brandId || pending.current || !description.trim()) return;
    pending.current = true; setSaving(true); setError(""); setSaved(false);
    try {
      await onSaveBrief({ title: brief.title, caption: brief.caption, intent: `WhatsApp intake · ${kind} brief (typed in Kairo, not received via WhatsApp)` });
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The draft brief could not be saved.");
    } finally { pending.current = false; setSaving(false); }
  }

  return <section className="value-first wa-panel" aria-label="WhatsApp intake">
    <header><strong>Send it like a WhatsApp</strong>
      <small>Describe a photo or voice note and Kairo turns it into a draft brief you approve. Nothing is sent or received on WhatsApp from here.</small></header>
    <p className="ts-note">WhatsApp is not connected yet: receiving real WhatsApp messages needs Meta WhatsApp Business
      Platform setup (business verification, a WhatsApp number, and app review). Until then, type the brief here —
      or use the handoff link below to open WhatsApp yourself.</p>
    <div className="ts-row" role="group" aria-label="Brief type">
      {([["photo", "Photo"], ["voice", "Voice note"], ["text", "Text idea"]] as const).map(([id, label]) =>
        <button key={id} type="button" className="ts-chip" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
    </div>
    <label>{kind === "photo" ? "What does the photo show?" : kind === "voice" ? "What did the voice note say?" : "What is the idea?"}
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3}
        placeholder={kind === "photo" ? "e.g. Fresh biryani just out of the oven, steam rising" : "Type it like you would say it"} /></label>
    <div className="ts-row">
      <label>Offer (optional)<input type="text" value={offer} onChange={(e) => setOffer(e.target.value)} /></label>
      <label>Price (optional, owner-stated)<input type="text" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. €10 in store" /></label>
      <label>Call to action (optional)<input type="text" value={cta} onChange={(e) => setCta(e.target.value)} placeholder="e.g. Message us to order" /></label>
    </div>
    {description.trim() ? <article className="value-first-preview" aria-label="Draft brief preview">
      <small>Draft brief preview</small><strong>{brief.title}</strong><p style={{ whiteSpace: "pre-wrap" }}>{brief.caption}</p>
    </article> : null}
    <div className="ts-row">
      <button type="button" className="ts-chip" disabled={!brandId || saving || !description.trim()}
        aria-busy={saving} onClick={saveBrief}>{saving ? "Saving…" : "Save as draft brief"}</button>
      {!brandId ? <small>Choose a brand first to save drafts.</small> : null}
      {saved ? <span role="status">Saved ✓ Find it in Content drafts.</span> : null}
    </div>
    <label>Your WhatsApp number for handoff (with country code)
      <input type="tel" value={ownerNumber} onChange={(e) => setOwnerNumber(e.target.value)} placeholder="+356 …" autoComplete="tel" /></label>
    {numberInvalid ? <p role="alert">That number does not look complete — include the country code.</p> : null}
    {link ? <p><a href={link} target="_blank" rel="noopener noreferrer">Open WhatsApp to send this yourself</a>
      <span className="ts-note"> — Kairo does not send it; the link only opens WhatsApp with the text filled in.</span></p> : null}
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}
