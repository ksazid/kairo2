"use client";

import styles from "./workspace-unavailable.module.css";
export function WorkspaceUnavailable() {
  return (
    <main className={styles.workspaceRetry}>
      <section className="hero" aria-labelledby="workspace-retry-title">
        <h1 id="workspace-retry-title">Workspace temporarily unavailable</h1>
        <p>Kairo couldn’t load your workspace. Try again in a moment. You don’t need to sign in again.</p>
        <button type="button" onClick={() => window.location.reload()}>Try again</button>
      </section>
    </main>
  );
}
