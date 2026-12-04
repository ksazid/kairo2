import Link from "next/link";
import type { DiscoveryReadiness } from "../lib/discovery-readiness";

export function DiscoveryReadinessNotice({ readiness }: { readiness: DiscoveryReadiness }) {
  return <section aria-label="Discovery readiness" className={"kairo-data-mode-notice discovery-readiness-notice" + (readiness.state === "unavailable" ? " is-unavailable" : "")}>
    <div><p>{readiness.detail}</p></div>
    {readiness.action ? readiness.action.reload
      ? <a href={readiness.action.href}>{readiness.action.label}</a>
      : <Link href={readiness.action.href}>{readiness.action.label}</Link>
    : null}
  </section>;
}
