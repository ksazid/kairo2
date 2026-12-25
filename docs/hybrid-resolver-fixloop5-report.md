# Hybrid resolver — fix-loop5 builder report (LOCAL, flag default OFF)

Base: `8a72518` (kairo2-onboarding-batch) · Branch: `fix/fixloop5-hybrid`
Worktree: `~/workspace/kairo2-fixloop5-hybrid`
No deploy / live / Places / publish / spend. No real Groq call made
(production key `humaz-resolver-shadow` already prompt-tested 10/10
elsewhere; value never in code/chat/env files). Render env is a later
Sazid-approval step. Builder does not sign QA.

## Verdict
Implemented locally behind flag default OFF. Awaiting independent QA.
No deploy without QA PASS + Sazid approval.

## Implemented
- `packages/domain/src/hybrid-resolver.ts` (new): deterministic
  synonyms first, exact canonical (`resolveTerminology` unchanged).
  Synonyms hit (primary cluster + ≥1 concept) = 0 AI calls. Groq AI
  only on miss / ambiguous / conflict (identity-sector-mismatch) /
  low-coverage (primary, 0 concepts); ≤1 call per brand resolution,
  no retries; cache + in-flight dedupe by sha256 of normalized,
  PII-scrubbed identity/evidence/Places hash (process-local, 500 cap;
  transient failures not cached). Bot-check or injection-flagged
  evidence never reaches AI. Settled identity vs contradictory body
  copy is not a trigger (no flip risk, 0 calls).
- AI proposal untrusted; deterministic verifier
  (`verifyAiProposal`, pure/exported): exact evidence quote verbatim
  substring of PII-scrubbed source; matched term word-boundary inside
  quote; sector/cluster/concept allowed for loaded sector pack only
  (AI sector must equal deterministic sector except the
  identity-sector-mismatch conflict; unknown-sector miss may propose
  a known sector, verified against that pack); contradictory identity
  / canonical-term remap rejected; injection/PII in proposal rejected;
  any town/offer/price/confirmed assertion rejects whole proposal.
  Confidence < 0.7, malformed JSON/response, timeout, 429, HTTP error,
  no key, non-Groq provider, non-HTTPS base URL → fail-closed
  deterministic residual, rejection named in `rejected[]`.
- Accepted: sector/cluster/concept Suggested, owner-confirm only
  (`basis: "ai-hybrid-suggested"`, confidence capped 0.8,
  `offerConfirmable: false`); offer residual always present;
  price/town residuals untouched; town never from AI
  (Places/structured/owner only). Packet hygiene: injection stripped,
  PII scrubbed, evidence capped 4,000 chars, evidence labelled data.
- Synonym promotion: accepted mapping recorded as
  `hybrid.synonymCandidate` only. It becomes a pack synonym solely
  via the existing owner-confirm path (owner confirms → reviewed pack
  data edit). No auto-write of packs anywhere.
- Wiring: `BrandBrainBootstrapService` takes injected
  `HybridResolverService` (default `hybridResolverFromEnv()`, mirrors
  Places fallback pattern); bootstrap resolver call is now awaited
  hybrid resolve; AI-accepted provenance labelled on resolver receipt.
  Flag off: deterministic result object returned untouched
  (byte-identical, tested), receipt unchanged. Reload/residual-queue
  sync path (`terminologyFromFields`) unchanged — AI Suggested
  sector/cluster persists via existing bootstrap gap-fill proposals.
- `terminology-resolver.ts`: type-only basis union extension.
  `packages/domain/package.json`: `./hybrid-resolver` export.

## Flow
identity/evidence/Places → deterministic resolver → synonyms hit?
yes → return (0 calls). no (miss/ambiguous/conflict/low-coverage,
not bot-check/injection) → flag on + key? → 1 Groq chat-completions
call (temperature 0, JSON object, timeout abort) → verifier →
accept: Suggested upgrade + offer residual / reject-or-fail:
deterministic residual stands.

## Env names (values by operator only; none set by this change)
- `KAIRO_RESOLVER_LLM_ENABLED` — default off; only `true`/`1` enables
- `KAIRO_RESOLVER_LLM_PROVIDER` — default `groq` (only value accepted)
- `KAIRO_RESOLVER_LLM_BASE_URL` — default `https://api.groq.com/openai/v1`
- `KAIRO_RESOLVER_LLM_MODEL` — default `openai/gpt-oss-120b`
- `KAIRO_RESOLVER_LLM_API_KEY` — env only, no default, never in code
- `KAIRO_RESOLVER_LLM_TIMEOUT_MS` — default 8000, clamped 1000–30000
- `KAIRO_RESOLVER_LLM_MAX_TOKENS` — default 600, clamped 64–2000

## Tests (mock LLM, counted; no real Groq call)
`packages/domain/src/hybrid-resolver.test.ts` — 39 tests:
per sector (5) synonyms hit 0 calls + miss exactly 1 call Suggested;
cafeteria/taverna miss→AI, trattoria/bistro canonical 0 calls;
ambiguous 1, low-coverage 1, settled-identity-contradiction 0,
bot-check/injection 0; flag off 0 + byte-identical vs deterministic
(all 5 sectors hit+miss); cache second brand same evidence 0,
concurrent dedupe 1; packet PII scrub asserted; verifier rejects
fabricated quote, wrong cluster/sector, unknown concept,
concept/cluster mismatch, low confidence, malformed, town,
offer-confirm, price, canonical remap, contradictory flip,
injection/PII in proposal; malformed JSON, 429, timeout, no-key,
non-Groq provider all fail-closed residual; env config defaults/clamps.

Results (builder-run, not QA):
- Targeted: hybrid 39/39; hybrid+terminology+fixloop1–4 resolver+
  bootstrap+wiring 8 files / 279 tests pass.
- Domain full: 147 files / 1652 tests pass.
- Typecheck: `tsc -p packages/domain/tsconfig.json --noEmit` OK.

## Missing / partial (explicit)
- Independent QA not run — builder cannot sign own QA.
- Real Groq end-to-end untested here by design (mock only); quota/
  latency/JSON-mode behavior on `openai/gpt-oss-120b` needs the
  approved Render-env step + fresh proof before any live claim.
- Cache is process-local (lost on restart/deploy); persistent cache
  is a follow-up if QA/Sazid want it.
- AI proposes ONE concept mapping per call (by design, ≤1 call);
  multi-concept enrichment stays deterministic/owner residual.
- Reload path does not re-run AI (sync deterministic recompute);
  only bootstrap-persisted Suggested proposals carry AI result.
- Flag remains OFF everywhere; nothing deployed/published/spent.

## Next decision
Independent QA on this branch → if PASS, Sazid decision on Render env
(names above, key `humaz-resolver-shadow`) + deploy + fresh proof.
