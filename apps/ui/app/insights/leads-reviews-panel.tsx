"use client";

import { useMemo, useState } from "react";
import { draftLeadReply, leadLogCsv, type LeadLogEntry } from "@kairo/domain/leads-reviews";

/**
 * Leads & reviews v1: paste a comment, DM or review; Kairo triages it and
 * drafts a reply for the owner to copy and send. Nothing is auto-sent or
 * auto-posted, and no price/number is invented.
 */
export function LeadsReviewsPanel({ brandName }: { brandName?: string }) {
  const [message, setMessage] = useState("");
  const [source, setSource] = useState("Instagram comment");
  const [rating, setRating] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [log, setLog] = useState<LeadLogEntry[]>([]);
  const result = useMemo(
    () => message.trim()
      ? draftLeadReply({
          brandName: brandName ?? "your brand",
          message,
          ...(rating ? { rating: Number(rating) } : {}),
          ...(whatsapp.trim() ? { whatsappNumber: whatsapp } : {}),
        })
      : undefined,
    [message, rating, whatsapp, brandName],
  );

  const saveToLog = () => {
    if (!result) return;
    setLog((entries) => [...entries, {
      at: new Date().toISOString(), source, intent: result.triage.intent, message: message.trim(), draft: result.draft,
    }]);
    setMessage("");
  };
  const downloadCsv = () => {
    const blob = new Blob([leadLogCsv(log)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "kairo-leads-reviews.csv"; anchor.click();
    URL.revokeObjectURL(url);
  };

  return <section className="leads-reviews-panel" aria-label="Leads and reviews">
    <header>
      <h2>Leads &amp; reviews</h2>
      <p>Paste a comment, DM or review. Kairo sorts it and drafts a reply — you copy, check and send. Nothing is sent automatically.</p>
    </header>
    <label>Source
      <select value={source} onChange={(event) => setSource(event.target.value)}>
        <option>Instagram comment</option><option>Instagram DM</option><option>Facebook comment</option>
        <option>Google review</option><option>WhatsApp</option><option>Other</option>
      </select>
    </label>
    <label>Message
      <textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={3}
        placeholder="e.g. How much is the chicken biryani? Can I book for Friday?" />
    </label>
    <label>Star rating (reviews only)
      <select value={rating} onChange={(event) => setRating(event.target.value)}>
        <option value="">No rating</option><option value="5">5</option><option value="4">4</option>
        <option value="3">3</option><option value="2">2</option><option value="1">1</option>
      </select>
    </label>
    <label>Your WhatsApp number (optional, for handoff link)
      <input value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} inputMode="tel" placeholder="+356 …" />
    </label>
    {result ? <div className="leads-reviews-result" role="status">
      <p><strong>{result.triage.intent}</strong>{result.triage.escalate ? " · owner reply needed" : ""} — {result.triage.reason}</p>
      {result.draft ? <><label>Draft reply<textarea readOnly rows={4} value={result.draft} /></label>
      <button type="button" onClick={() => void navigator.clipboard?.writeText(result.draft)}>Copy draft</button></>
        : <p>Do not reply to spam.</p>}
      <button type="button" onClick={saveToLog}>Save to lead log</button>
    </div> : null}
    {log.length ? <div className="leads-reviews-log">
      <p>{log.length} saved · {log.filter((entry) => entry.intent === "lead").length} leads · {log.filter((entry) => entry.intent === "complaint").length} complaints</p>
      <button type="button" onClick={downloadCsv}>Download CSV</button>
    </div> : null}
  </section>;
}
