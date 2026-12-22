"use client";
export default function SetupError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="onboarding-page"><section className="onboarding-card" role="alert">
    <h1>Setup could not load</h1>
    <p>Your brand is saved. This is a loading failure, not a lost brand — retry setup.</p>
    {error.digest ? <p><small>Reference: {error.digest}</small></p> : null}
    <button type="button" onClick={reset}>Retry setup</button>
  </section></main>;
}
