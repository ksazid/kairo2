"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { contentPreviewHref } from "../../../lib/content";

export function CampaignNewDraft({ brandId, campaignId, audience }: { brandId: string; campaignId: string; audience: string }) {
  const router = useRouter();
  const opener = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const last = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  // Client-only opener: disabled until hydration so an early click on the
  // server-rendered button is not silently lost.
  const [clientReady, setClientReady] = useState(false);
  useEffect(() => { setClientReady(true); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    // Even if the caption is edited after an ambiguous error, keep the same
    // identity so the server cannot silently create a second draft.
    last.current ??= crypto.randomUUID();
    inFlight.current = true;
    setWorking(true);
    setError("");
    try {
      const result = await fetch("/api/campaigns/private-drafts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...data, brandId, campaignId, requestId: last.current }),
      });
      const body = await result.json() as { assetId?: string; error?: string };
      if (!result.ok || !body.assetId) throw new Error(body.error ?? "Kairo could not confirm the save. Retry to check the same draft.");
      router.push(contentPreviewHref({ campaignId, id: body.assetId }, brandId));
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Kairo could not confirm the save. Retry to check the same draft.");
      inFlight.current = false;
      setWorking(false);
    }
  }

  return <>
    <button ref={opener} className="campaign-add-asset" type="button" aria-expanded={open} aria-controls="campaign-new-draft" onClick={() => {setOpen(true);requestAnimationFrame(() => title.current?.focus());}} disabled={!clientReady || open}><Plus aria-hidden="true"/>Add asset</button>
    {open ? <form id="campaign-new-draft" className="campaign-draft-form" onSubmit={(event) => void submit(event)} aria-label="Add private draft to this campaign">
      <fieldset disabled={working}>
        <legend>Add private Instagram draft</legend>
        <p>This stays in the current campaign. No media upload or publishing happens here.</p>
        <label>Draft title<input ref={title} name="topic" required maxLength={120}/></label>
        <label>Instagram format<select name="format" defaultValue="image"><option value="image">Single image</option><option value="carousel">Carousel</option><option value="reel">Reel</option></select></label>
        <label>Audience<input name="audience" defaultValue={audience} required maxLength={500}/></label>
        <label>Call to action<input name="cta" required maxLength={500}/></label>
        <label>Draft caption<textarea name="content" required maxLength={2200} rows={4}/></label>
        <div><button type="submit">{working ? "Saving…" : "Save private draft"}</button><button type="button" onClick={() => {setOpen(false);setError("");last.current=null;requestAnimationFrame(() => opener.current?.focus());}}>Cancel</button></div>
      </fieldset>
      {error ? <p role="alert">{error}</p> : null}
    </form> : null}
  </>;
}
