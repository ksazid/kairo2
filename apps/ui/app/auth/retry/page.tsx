import { safeSignInDestination } from "../../../lib/auth-retry";
import { loginPath } from "../../../lib/route-auth";
import styles from "../../../components/workspace-unavailable.module.css";

type RetryParams = Promise<{ reason?: string; returnTo?: string }>;

export default async function SignInRetryPage({ searchParams }: { searchParams: RetryParams }) {
  const params = await searchParams;
  const returnTo = safeSignInDestination(typeof params.returnTo === "string" ? params.returnTo : null);
  const detail = params.reason === "expired" ? "This sign-in attempt expired. Start a new one to continue." :
    params.reason === "failed" ? "Kairo couldn’t finish signing you in. Try again to continue." :
    "The sign-in service isn’t responding. Wait a moment and try again.";
  return (
    <main className={styles.workspaceRetry}>
      <section className="hero" aria-labelledby="sign-in-retry-title">
        <h1 id="sign-in-retry-title">Can’t sign in right now</h1>
        <p>{detail}</p>
        <a href={loginPath(returnTo)}>Try signing in again</a>
      </section>
    </main>
  );
}
