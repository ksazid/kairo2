"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./workspace-unavailable.module.css";

const AUTO_RETRY_KEY = "kairo.workspace-recovery.last-request";
const AUTO_RETRY_WINDOW = 120_000;
const RETRY_DELAY = 2_500;

export function WorkspaceUnavailable({ retryOnSessionTimeout = false }: { retryOnSessionTimeout?: boolean }) {
  const [checking, setChecking] = useState(false);
  const retryTimer = useRef<number | undefined>(undefined);
  const reloading = useRef(false);

  function reload() {
    if (reloading.current) return;
    reloading.current = true;
    window.clearTimeout(retryTimer.current);
    try { sessionStorage.setItem(AUTO_RETRY_KEY, String(Date.now())); } catch {
      // Manual recovery must still work when browser storage is unavailable.
    }
    window.location.reload();
  }

  useEffect(() => {
    if (!retryOnSessionTimeout || document.visibilityState !== "visible") return;
    function canRetry() {
      try {
        const previous = Number(sessionStorage.getItem(AUTO_RETRY_KEY));
        return !(previous > 0 && Math.abs(Date.now() - previous) < AUTO_RETRY_WINDOW);
      } catch {
        return false;
      }
    }
    if (!canRetry()) return;
    setChecking(true);
    retryTimer.current = window.setTimeout(() => {
      if (reloading.current || document.visibilityState !== "visible" || !canRetry()) {
        setChecking(false);
        return;
      }
      // reload persists the guard before navigation, so another timeout cannot auto-loop.
      reload();
    }, RETRY_DELAY);
    return () => window.clearTimeout(retryTimer.current);
  }, [retryOnSessionTimeout]);

  return (
    <main className={styles.workspaceRetry}>
      <section className="hero" aria-labelledby="workspace-retry-title">
        <h1 id="workspace-retry-title">Workspace temporarily unavailable</h1>
        {checking
          ? <p role="status">Kairo is checking for your workspace again. You don’t need to sign in again.</p>
          : <p>Kairo couldn’t load your workspace. Try again in a moment. You don’t need to sign in again.</p>}
        <button type="button" onClick={reload}>Try again</button>
      </section>
    </main>
  );
}
