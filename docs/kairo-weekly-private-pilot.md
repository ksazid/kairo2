# Private weekly Instagram pilot

The preview is disabled unless the API and UI each have
`KAIRO_WEEKLY_INSTAGRAM_PREVIEW=1` and the same valid
`KAIRO_WEEKLY_INSTAGRAM_PILOT` tuple:
`<workspace UUID>,<brand UUID>,<Instagram channel UUID>,<Monday YYYY-MM-DD>,Europe/Malta`.
Only one tuple is accepted. Do not copy fixture IDs or enable the flag globally.
Pick the exact DukeMan Studio brand, its connected Instagram carousel-capable
destination, and one week. The API filters both authenticated actions and background
brief claims. The pilot has no legacy plan-creation endpoint or publishing action.

Before enabling, require exact-release evidence, verify each participating
provider's remaining free capacity and enforce usage ceilings outside the app.
The switch is not a billing limit. Hunter and caption providers can still incur
costs, and rendered files go to private object storage. Do not run if any required
provider or storage budget is unknown. Use one live brief and no provider retries
during the first pilot. After a caught transient failure the weekly caption worker
stops on the saved item instead of requeueing it automatically. Do not use the
manual item retry in the first live run. When an expired lease exposes a weekly
caption job already in progress, the worker preserves it for review rather than
replaying the unknown provider outcome. Weekly Hunter and caption work use a
scoped transport restriction: no automatic retry in the direct model or
standard source retry wrappers, no extra Hunter judgment after an empty result,
no model fallback, and no unverified Hermes
bridge. If both runtimes are configured, weekly scope stays blocked on the
Hermes path by default. After external zero-cost controls are independently
verified, the API can explicitly select its existing direct runtime for weekly
scope with `KAIRO_WEEKLY_INSTAGRAM_DIRECT_MODEL=1`. This does not enable the
pilot, change ordinary routing, or introduce a fallback. The direct model
still blocks configured nonzero token prices. These
are application checks, not account billing caps: verify zero actual cost,
storage and any other provider or job paths before activation.
Disable the switch in both
deployments to stop new weekly work; already-started shared jobs may finish, so
verify the shared worker ledger and provider usage before declaring the pilot
stopped. Do not cancel unrelated jobs.

Confirm that two distinct evidence-backed carousel drafts, or an honestly surfaced
shortfall, appear after one request. Verify the source, caption and each slide in
the reopened queue. Do not create approval records or publish commands during
the pilot. Record actual production results separately from fixture results.
