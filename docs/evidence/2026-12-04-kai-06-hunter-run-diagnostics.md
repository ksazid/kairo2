# KAI-06: Hunter zero-result diagnostics

Hunter can finish a useful scan yet save zero opportunities. Discover previously showed generic advice and the last run's high-level counters, without distinguishing missing evidence, unavailable judgment, no model candidates, deterministic filters, ranking, or final record gating.

The worker now captures search hits, scored candidates, filter counts and safe grouped exclusion reasons from existing stages. It does not expose provider messages, search text or URLs and makes no ranking/threshold change. Discover displays the run timestamp, coverage, stale context, explanation and suggested next action. When there are older saved opportunities, an empty new run is not misrepresented as an empty workspace. Samples remain non-actionable; older runs without new telemetry do not show invented totals.

Migration 0050 adds a nullable JSONB column to hunter_run_records. Existing schemas still read and write the original counters; the new column records structured diagnostics only for new terminal runs. The production database owner must apply the exact checked-in migration through the certified release path. Do not write to an unrelated database or use guessed connection details.

Verification: 46 focused tests and an isolated PostgreSQL integration test passed. The PostgreSQL test checks historical compatibility, schema application, retained diagnostics after a new repository read, and one-account isolation. Browser regression distinguishes genuine zero results from sample/filtered views and exercises refresh, no actions and persistence after reload. Report real production evidence separately.
