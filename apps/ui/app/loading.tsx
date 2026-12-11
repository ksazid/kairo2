import styles from "./loading.module.css";

export default function Loading() {
  return (
    <main className={styles.loading} aria-busy="true">
      <section aria-labelledby="workspace-loading-title">
        <h1 id="workspace-loading-title">Loading your workspace</h1>
        <p role="status">
          If Kairo has been quiet for a while, the first load can take a little
          longer while it wakes up. You don’t need to sign in again.
        </p>
      </section>
    </main>
  );
}
