"use client";

import { useMemo, useState } from "react";
import { compareCompetitors, type CompetitorProfileInput } from "@kairo/domain/competitor-analysis";

/**
 * Competitor analysis v1: manual entries only. The owner types what they
 * observed (pillars, cadence, Reel share, example hooks); Kairo compares
 * it with their own profile. Nothing is scraped and no follower counts or
 * engagement numbers are invented.
 */
interface Row {
  name: string;
  pillars: string;
  postsPerWeek: string;
  reelShare: string;
  hooks: string;
}

const emptyRow = (): Row => ({ name: "", pillars: "", postsPerWeek: "", reelShare: "", hooks: "" });

function toProfile(id: string, row: Row): CompetitorProfileInput {
  return {
    id,
    name: row.name.trim(),
    pillars: row.pillars.split(",").map((pillar) => pillar.trim()).filter(Boolean),
    postsPerWeek: Number(row.postsPerWeek) || 0,
    formatMix: { reel: Number(row.reelShare) || 0 },
    hooks: row.hooks.split("\n").map((hook) => hook.trim()).filter(Boolean),
  };
}

export function CompetitorPanel({ brandName }: { brandName?: string }) {
  const [own, setOwn] = useState<Row>({ ...emptyRow(), name: brandName ?? "Your brand" });
  const [rows, setRows] = useState<Row[]>([emptyRow()]);

  const comparison = useMemo(() => {
    const competitors = rows.filter((row) => row.name.trim());
    if (!competitors.length || !own.pillars.trim()) return undefined;
    try {
      return compareCompetitors(
        toProfile("own", own),
        competitors.map((row, index) => toProfile(`competitor-${index}`, row)),
      );
    } catch {
      return undefined;
    }
  }, [own, rows]);

  const fields = (row: Row, update: (next: Row) => void, label: string) => (
    <fieldset>
      <legend>{label}</legend>
      <label>Name
        <input value={row.name} onChange={(event) => update({ ...row, name: event.target.value })}
          placeholder="e.g. Rival restaurant" />
      </label>
      <label>Content pillars (comma separated)
        <input value={row.pillars} onChange={(event) => update({ ...row, pillars: event.target.value })}
          placeholder="menu, offers, behind the scenes" />
      </label>
      <label>Posts per week
        <input inputMode="numeric" value={row.postsPerWeek}
          onChange={(event) => update({ ...row, postsPerWeek: event.target.value })} placeholder="4" />
      </label>
      <label>Reels as % of posts
        <input inputMode="numeric" value={row.reelShare}
          onChange={(event) => update({ ...row, reelShare: event.target.value })} placeholder="60" />
      </label>
      <label>Example hooks you saw (one per line)
        <textarea rows={3} value={row.hooks}
          onChange={(event) => update({ ...row, hooks: event.target.value })}
          placeholder={"€10 biryani until Friday\nHow to book a table"} />
      </label>
    </fieldset>
  );

  return <section className="leads-reviews-panel competitor-panel" aria-label="Competitor analysis">
    <header>
      <h2>Competitors</h2>
      <p>Add competitors by hand from what you have seen them post. Kairo compares pillars, cadence, Reel share and hooks — it does not scrape their accounts.</p>
    </header>
    {fields(own, setOwn, "Your brand")}
    {rows.map((row, index) => (
      <div key={index}>
        {fields(row, (next) => setRows(rows.map((candidate, i) => (i === index ? next : candidate))),
          `Competitor ${index + 1}`)}
        {rows.length > 1
          ? <button type="button" onClick={() => setRows(rows.filter((_, i) => i !== index))}>Remove competitor</button>
          : null}
      </div>
    ))}
    <button type="button" onClick={() => setRows([...rows, emptyRow()])}>Add competitor</button>
    {comparison ? <div className="leads-reviews-result" aria-live="polite">
      <p><strong>Cadence:</strong> you {comparison.cadence.ownPerWeek}×/week vs competitor median {comparison.cadence.competitorMedianPerWeek}×/week</p>
      {comparison.pillarGaps.length
        ? <p><strong>Pillars they use that you do not:</strong> {comparison.pillarGaps.map((gap) => gap.pillar).join(", ")}</p>
        : null}
      {comparison.uniquePillars.length
        ? <p><strong>Only you:</strong> {comparison.uniquePillars.join(", ")}</p>
        : null}
      <ul>
        {comparison.recommendations.map((recommendation) => <li key={recommendation}>{recommendation}</li>)}
      </ul>
      <p>{comparison.basis}</p>
    </div> : <p>Fill in your pillars and at least one competitor to see the comparison.</p>}
  </section>;
}
