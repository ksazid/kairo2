import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

export type GuidedStep = 1 | 2 | 3;

const steps: Array<{ step: GuidedStep; label: string; hint: string; href: (brandId?: string) => string }> = [
  { step: 1, label: "Brand facts", hint: "Audience, voice, topics", href: (brandId) => `/brand${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}` },
  { step: 2, label: "Ideas", hint: "Find and pick an idea", href: (brandId) => `/discover${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}` },
  { step: 3, label: "Draft", hint: "Create and review content", href: (brandId) => `/content${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}` },
];

/** Guided flow C: one visible path Brand facts → Ideas → Draft on both pages. */
export function GuidedFlowStrip({ current, brandId }: { current: GuidedStep; brandId?: string }) {
  return <nav className="guided-flow" aria-label="Guided flow">
    <ol>
      {steps.map(({ step, label, hint, href }) => {
        const state = step === current ? "is-current" : step < current ? "is-done" : "is-next";
        return <li key={step} className={state}>
          <Link href={href(brandId)} aria-current={step === current ? "step" : undefined}>
            <span className="guided-flow-number" aria-hidden="true">{step < current ? <Check/> : step}</span>
            <span className="guided-flow-copy"><strong>{label}</strong><small>{hint}</small></span>
          </Link>
          {step < 3 ? <ArrowRight className="guided-flow-arrow" aria-hidden="true"/> : null}
        </li>;
      })}
    </ol>
  </nav>;
}

export interface BrandContextSummary {
  audience?: string;
  voice?: string;
  topics: string[];
  gaps: string[];
}

const gapLabels: Record<string, string> = {
  business: "Business basics",
  sector: "Brand sector",
  offerings: "Products & services",
  audience: "Audience",
  positioning: "Positioning",
  topics: "Search topics",
  boundaries: "Boundaries",
  "voice tone": "Voice",
  "content pillars": "Content focus",
  "preferred topics": "Search topics",
  "visual direction": "Visual direction",
};

export function gapLabel(gap: string): string {
  return gapLabels[gap] ?? gap.replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase());
}

/** Inline checklist of what still needs confirming, each item linking to Brand. */
export function GapChecklist({ gaps, brandId, title = "Still to confirm" }: { gaps: string[]; brandId?: string; title?: string }) {
  const unique = [...new Set(gaps.map(gapLabel))];
  if (!unique.length) return null;
  const brandHref = `/brand${brandId ? `?brand=${encodeURIComponent(brandId)}&section=dna` : "?section=dna"}`;
  return <section className="guided-gaps" aria-label={title}>
    <strong>{title}</strong>
    <ul>
      {unique.map((label) => <li key={label}><Link href={brandHref}>{label}</Link></li>)}
    </ul>
  </section>;
}
