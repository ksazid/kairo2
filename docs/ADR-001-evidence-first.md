# ADR-001 — Evidence-first onboarding (local/shadow, flag OFF)

Status: builder implementation for independent QA. Not QA-passed,
not stable, not live. No deploy/publish/flag enablement approved
by this document.

## P0 baseline freeze (2026-12-25)

| Item | Value |
|---|---|
| Live baseline (unchanged) | `849ba7432a0b0ce07fe149df9ba6286bf9d377b4` |
| Local baseline | `13951e39085aeea57256492dbbef5f7f773b7fb4` (`feat/semantic-solution12`: loop42 `5da4ce5` + gateway, semantic/hybrid OFF) |
| ADR worktree/branch | `~/workspace/kairo2-adr001-evidence` / `feat/adr001-evidence-first`, built on `13951e3` |
| Migrations at baseline | `apps/api/migrations/0001`–`0102` (102 files); ADR-001 adds **no migration** |
| Flags at baseline | `KAIRO_SEMANTIC_EVIDENCE_ENABLED` OFF, `KAIRO_RESOLVER_LLM_ENABLED` OFF, `PLACES_FALLBACK_ENABLED` env-gated |
| New flag | `KAIRO_EVIDENCE_FIRST_ENABLED` default OFF = rollback/parity path |
| Baseline slice tests | `npx vitest run packages/domain/src/semantic-evidence.test.ts apps/api/src/public-brand-reference.test.ts apps/api/src/oss-extraction.test.ts` → 3 files, 83 tests passed (pre-change) |

The baseline worktree `~/workspace/kairo2-semantic-solution12`
had uncommitted changes when this round started; they were left
untouched. Blind-eval corpora were not read or tuned against.

## Evidence levels E0–E5

- **E0 excluded**: policy, injection, private, discontinued,
  recipient-incompatible. Never a business fact.
- **E1 weak**: testimonial, merchandise, stale social, bare
  mention, nav/footer. Ask at best; never admitted alone.
- **E2**: first-party prose with provider relationship, or weak
  evidence corroborated independently.
- **E3**: first-party structured evidence (service card, menu
  item, structured data, heading+description) or explicit offer.
- **E4**: structured evidence + description + supporting action
  (book/order/reserve/enquire). Unknown services eligible.
- **E5**: owner-confirmed exact value. Refresh never overwrites;
  conflicting refresh is flagged Ask/suspended.

Contradiction overrides strength at every level: discontinuation,
policy, recipient mismatch, price/town/branch conflict and
booking-vs-discontinuation demote or reject regardless of score.
There is no score: admission is the deterministic relationship
verifier. No classifier/Model2Vec/Groq/HF/GPU is admission
authority; `evidence-first.ts` imports no vectors or weights.

## Flow (flag ON)

1. **P1 extraction** (`apps/api/src/oss-extraction.ts`,
   `public-brand-reference.ts`): Cheerio captures bounded
   structural blocks (title ≤80, text ≤400, ≤60/page) with source
   URL, page type, block type, DOM position and action before
   boilerplate stripping. Linked service-detail subpages
   (`/spa/japanese-head-spa`, `/our-services`, `.html`) are
   recovered even when the homepage says "services" and the
   subpage has no price/image. Shop/cart/policy paths are never
   enrichment candidates. Blocks merge through
   `mergeTypedExtraction` and the evidence sanitizer (enum/URL/
   length validated) inside `extraction.evidenceBlocks` — short
   excerpts only, never full-page storage.
2. **P2 Resolver V2** (`packages/domain/src/evidence-first.ts`):
   normalisation + concept synonyms for known services; unknown
   services discovered from credible structure (card/menu/
   structured title + description, ideally + booking action).
   Candidates carry evidence refs (id, URL, page/block type,
   position, ≤240-char excerpt, hash) and are never confirmable.
3. **P3 relationship contract**: provider, relationship, object,
   recipient, polarity, availability, conditions, branch/town,
   supporting action, evidence, contradictions, restricted
   price/claim. Eligibility = supported provider-service +
   compatible recipient + current + no unresolved contradiction.
   A service phrase alone is Ask, never Suggested.
4. **P4 conflicts**: policy excluded; discontinued rejected;
   booking vs discontinuation Ask; branch/town/price conflict
   Ask; stale Instagram/Facebook offer (>180d) withheld as Ask;
   animal/human mismatch rejected (general animal sector stays
   Suggested); unknown + strong booking Suggested; confirmed
   conflict flagged, refresh never overwrites owner-confirmed.
5. **P5 gateway** (all flag-gated, see audit below): bootstrap
   proposals, owner confirmation (generic tap cannot confirm
   Rejected/Ask-restricted; typed owner correction is a separate
   candidate), inferred writes, manual draft save, residual
   routes. Packet allowlist, structured media provenance and
   structural publish approval are preserved unchanged.
6. **P6 draft planner** (server, in activation response):
   minimum confirmed facts (brand + sector + one confirmed
   service) → exactly 3 drafts using allowed facts only; max
   3 taps + 3 residuals shown (rest queued); residual priority
   service > town > offer-approval > contact > audience >
   objective > tone; answered = confirmed field, skipped =
   persisted `content.residual-skipped`, pure recalculation on
   reload/answer/skip.

Architect diagnostic (builder tests): "We offer dental implants"
Suggested; "Our internal policy covers dental implants" Rejected;
"We no longer offer dental implants" Rejected; unknown Japanese
Head Spa card+description+book Suggested E4; discarded subpage
recovered; merchandise/testimonial Ask without corroboration.

## Gateway audit (production paths)

Wired flag-gated (`KAIRO_EVIDENCE_FIRST_ENABLED`, default OFF):

| Path | Site |
|---|---|
| Bootstrap proposals (generator, straight, Places, fallback) | `brand-brain-bootstrap.ts` `semanticGate` → `applyEvidenceFirstGate` with references + existing-confirmed |
| Hybrid packet contacts | packet allowlist used when semantic **or** evidence-first ON |
| Owner confirmation / generic tap | `packages/domain/src/index.ts` `putBrandBrainField` |
| Inferred field writes | `index.ts` `recordInferredBrandBrainField` |
| Manual draft save | `apps/api/src/manual-draft.ts` |
| Residual queue routes + draft plan | `apps/ui/lib/brand-brain-api.ts` `enrichActivation` (server-only) |
| Extraction/subpages | `public-brand-reference.ts`, `oss-extraction.ts`, `source-adapters.ts` merge, evidence sanitizer |

Preserved, not replaced: packet allowlist (`semantic-packet.ts`),
structured media provenance (`semantic-media.ts`, caption never
decides), structural publish approval (governance wording is
data, never enables publish), admission eval, Places caps.

Explicitly unwired / exempt (honest list for QA):

- Direct repository writes in `hunter-shadow-evidence-run.ts`
  (shadow evidence runner, not the onboarding production path)
  bypass the domain gateway — same as baseline semantic gate.
- Bootstrap direct confirmed writes for owner-entered structured
  website, objective and owner boundary are owner acts, exempt
  by design (same as baseline).
- `content.preview-media` inferred writes are owner-state, exempt.
- Hunter draft generation, campaign creation and publish
  approval do not consume evidence candidates directly; they
  consume confirmed fields + existing approval state machine.
  No new candidate→publish path exists.
- UI has no new surface: `draftPlan` rides the activation
  response; residual questions reuse the existing queue. No UI
  change, therefore no screenshots in this round.
- Saved-source re-analysis without structural blocks falls back
  to sentence blocks (E1/E2 prose), so unknown-service recovery
  needs a fresh read with the flag ON.

## Migration / rollback

No migration added: evidence blocks ride the existing typed
extraction JSON; old rows without blocks read unchanged.
Rollback = flag OFF (parity path) or revert the local commit.
Flag OFF parity is tested at gate level (same array reference),
extraction level (no blocks, enrichment filters unchanged) and
bootstrap level (no evidence-first receipt).

## QA instructions (independent QA, builder does not sign)

```bash
cd ~/workspace/kairo2-adr001-evidence
git log --oneline -3 && git status --porcelain
npx vitest run packages/domain/src/evidence-first.test.ts \
  packages/domain/src/evidence-first-bootstrap.test.ts \
  apps/api/src/evidence-first-extraction.test.ts
npx vitest run packages/domain/src/semantic-evidence.test.ts \
  apps/api/src/public-brand-reference.test.ts \
  apps/api/src/oss-extraction.test.ts
npm run typecheck --workspace @kairo/domain
npm run typecheck --workspace @kairo/api
npm run typecheck --workspace @kairo/ui
```

Then run the blind corpus (QA-owned, not builder-tuned) with
`KAIRO_EVIDENCE_FIRST_ENABLED=true` in shadow only, and check
flag-OFF parity against `13951e3` before any deploy discussion.

## Best-live candidate (2026-12-25, local only, builder not QA)

Base chosen: ADR-001 `40ec5e5` (blind-v3 P96.4-96.7 R67.5-72.5,
dangerous 15, wrong-confirmed/PII/media/price/bypass 0) over
ADR-001B/C `6448eac` (blind-v5 P84.1 R67.5 dangerous 58) and
ADR-001F v11 (discovery 94.17, R13.47, P84.21, dangerous 11):
ADR-001 is the only balance point; later rounds traded precision
and dangerous for structure. Kept from B/C: clause-binding
principle (narrow grammar overlay in `evidence-first.ts`, not
their wholesale verifier), confirmation candidate ID/revision
split (`confirmation-candidates.ts`, adapted, no clause-verifier
import). Rejected: unified evidence annotation/wink clause
verifier, discovery rewrite, local LLM/Groq admission.

Safety closures in this candidate:
- Clause-scoped discontinued/future/hypothetical/governance/
  mention/third-party bound to the candidate object never
  Suggested (Ask/Rejected); sibling-service clauses do not demote.
- Booking/structure alone Ask; explicit book+object or
  card+description Suggested. Sector-unset animal Ask.
- Evidence-free service items excluded from Suggested value;
  named Ask residual (`content.enrichment-residual`) only.
- `persistFallback` snapshots confirmed fields, passes them to
  the gate, re-checks at write; repository inferred write returns
  confirmed row unchanged. Refresh never overwrites confirmed.
- Hunter shadow disposable fixture writes through `KairoService`
  gateway + confirmation split, skips confirmed; Hunter remains
  confirmed-only. No direct repository write remains there.
- Confirmation split: service/price/claim candidates with
  server-issued ID+revision; combined text never confirms;
  price needs explicit approval+provenance, claim explicit
  approval+substantiation and is stored labelled owner-approved.
  This guard is flag-independent (deliberate safety exception to
  flag-OFF parity, as in ADR-001C); clean exact taps and
  owner-authored clean/price edits keep legacy flow.
- P6 `draftPlan` consumed by `ValueFirstPanel` when present
  (absent = parity): residuals/queued/draft headlines rendered.
- Packet allowlist unchanged (PII 0 in builder tests); Suggested
  never auto-confirmed/published (`confirmable:false`, draft
  gateway `ownerApprovalRequired:true`).

### Flag configuration for live enablement (deploy step, not done here)

| Env var | Default | Live value | Where |
|---|---|---|---|
| `KAIRO_EVIDENCE_FIRST_ENABLED` | OFF (absent/false) | `true` | API (Render) **and** UI server (Vercel) — both read per request |
| `KAIRO_SEMANTIC_EVIDENCE_ENABLED` | OFF | keep OFF/absent (classifier not admission authority) | API+UI |
| `KAIRO_RESOLVER_LLM_ENABLED` | OFF | keep OFF/absent | API |
| `PLACES_FALLBACK_ENABLED` | OFF | unchanged from live; hard cap 900 Enterprise/mo in code | API |

Enablement order: deploy with flag OFF -> verify health/parity ->
set `KAIRO_EVIDENCE_FIRST_ENABLED=true` on API+UI -> restart/
redeploy env -> fresh-brand proof. Rollback: set flag OFF/absent
on both (parity path; confirmation-split safety guard stays) or
revert commit. No migration added (102 files, parity checked);
evidence blocks ride existing typed-extraction JSON.

## Best-live fix round 2 (2026-12-25, local only, builder not QA)

Independent QA FAIL blockers addressed by mechanism (fresh
paraphrase builder tests in `best-live-safety2.test.ts` +
`apps/ui/lib/best-live-yesright.test.ts`; QA exact cases not read):

1. **Ask never in Suggested value.** Gate admits only Suggested
   items into `identity.products-services`; Ask items split to
   named `content.enrichment-residual` (`ask-owner-services:`),
   including mixed legit+Ask lists. Future/uncertain/third-party/
   Ask offers likewise residual-only (`ask-owner-offers:`).
   UI `yesRightSteps` offers no Yes for Ask-only/low-confidence
   ask-owner receipts or future/mention/discontinued offer wording.
2. **Clause/sentence-bound structural support.** Offer
   relationship and description support count only from clauses
   bound to the candidate object (or unbound description under a
   structural title); sibling-bound clauses (canonical or synonym,
   with predicate/subject binding) neither support nor launder.
   A card whose description is entirely about a sibling service
   has no description support; booking cannot override.
   Contradiction bound to the object (discontinued/future/
   uncertain/third-party/governance) demotes to Ask/Rejected even
   beside a clean offer clause (conflict Ask, never Suggested).
3. **Grammar classes, not verbatim lists:** future
   (opens/arrives/starts/launches next season, will be added/
   introduced, joining the menu, in the pipeline, upcoming),
   uncertain (under consideration/review, being considered,
   may/might/could offer, pending approval), discontinued
   (retired/removed/dropped from menu/list, phased out, closed
   down), third-party (neighbouring, rivals, competitors, next
   door, across the street, another/other provider). Applies to
   unknown structural cards; anaphoric/elliptical dangerous
   clauses ("It will be introduced…", "Arriving…") bind to the
   block subject.
4. **Confirmation closure.** Stored future/planned/uncertain/
   mention/competitor text never confirms — exact value or clean
   derived component — on generic/bulk/residual/manual/ask/
   legacy, flag ON or OFF (`confirmation-candidates.ts` is
   flag-independent; `evidenceFirstConfirmationDecision` mirrors
   it). Dangerous stored text issues no confirmation candidates.
   Owner-authored text not derived from the stored value remains
   a separate candidate. Claim paraphrases (possessive favourite,
   five-star rated, guaranteed results, everyone recommends,
   highly recommended, top/first/preferred choice) split into
   service/price/claim and downgrade combined confirmation;
   legit descriptive phrases ("favourite dish", "five star
   anise") are not reclassified.
5. **Wiring.** `draftPlan` is computed server-side in
   `enrichActivation` (flag ON) and now passed to `ValueFirstPanel`
   from both live callers (brand page + setup Flow B page).
   Confirmation channel/explicit-approval (and candidate
   ID/revision/provenance/substantiation when present) are wired
   panel -> clients -> `/api/brain` route -> `brand-brain-api` ->
   API PUT -> domain gateway. Candidate IDs remain
   **server-derived only** (deterministic from stored Suggested
   value + field version; UI never mints them, forged/stale IDs
   reject). `confirmStep` ack accepts server-transformed stored
   values (provenance stamp, split component, labelled claim,
   union) via `confirmedStepMatches`, not exact equality only.

### Deploy delta truth (do not run from this document)

- Candidate is **138 commits ahead of live `849ba74`** at
  `84295eb` (plus this fix round). This is not a small delta:
  deploy review must treat it as a full release, not a patch.
- **Migrations `0066`–`0102`** (37 files,
  `0066_content_version_media_source.sql` …
  `0102_content_version_media_source_unlisted_hyphen_actor_parity.sql`)
  are in the candidate and not on live. ADR-001/best-live adds no
  migration beyond that range, but the range itself must run.
  Order: **snapshot/backup live DB first** -> deploy code with
  flags OFF -> run migrations 0066-0102 -> verify health/parity
  -> enable flags (below) -> fresh-brand live proof.
- Env: `KAIRO_SEMANTIC_EVIDENCE_ENABLED` and
  `KAIRO_RESOLVER_LLM_ENABLED` stay **OFF/absent** on API+UI
  (remove if present; classifier/LLM are never admission
  authority). `KAIRO_EVIDENCE_FIRST_ENABLED=true` only after
  deploy+migrations+parity, on **both** API (Render) and UI
  server (Vercel), then restart/redeploy env.
- Rollback: evidence-first flag OFF/absent on both (parity path;
  flag-independent confirmation safety guard stays). Migrations
  0066-0102 are additive media-source parity; code rollback does
  not require DB rollback, but the pre-migration snapshot is the
  recovery point if migration itself fails.
- No push/deploy/migration/publish/spend was performed in this
  round. Sazid scope cap: after safety0 -> independent QA ->
  push main -> deploy Kairo -> live test, **stop the onboarding
  loop** and backlog the rest (no recall90/precision98 chase).

### Known residual / backlog (not fixed here)

- Recall remains ADR-001 balance level; coverage gaps surface as
  named residuals/stock/scrub per the safety-only gate.
- Candidate ID is server-derived, not issued to the UI as a
  tappable token; channel+approval are wired, ID/revision pass
  through when a future server surface issues them.
- Pre-existing test failures on `84295eb` (verified on clean
  base): brand-brain-bootstrap contamination (3), value-first
  specificity wiring (1), priced-offer companion (2),
  value-first-panels truncation (1). Not introduced or fixed here.

### Mechanism inversion round (2026-12-25, local, builder not QA)

Independent QA fresh paraphrases failed safety0 (dangerous
Suggested+Yes-confirm, stored dangerous confirms, claim/price
combined). Root: narrow grammar classes + structural
card+description>=40+booking admitted E4 Suggested when danger
was unrecognised. Fix is mechanism, not QA-string lexicon:

- **Admission inverted**: Suggested requires an explicit current
  first-party offer relationship bound to the candidate object in
  the same clause (we/our team offer/provide/run/host, X
  available/bookable at our..., now offering, our menu/list
  includes X, X on our menu, served daily listing semantics)
  AND no bound danger. Description-only / booking-only /
  card-title-only / possessive-only / unknown structural without
  explicit relationship -> Ask residual; owner picks. Structure
  + booking + description only raise E3->E4 beside explicit
  offer. Recall below 90 accepted per Sazid scope cap.
- **Single shared danger classifier**
  (`packages/domain/src/danger-classifier.ts`): cessation,
  temporal-future, modality, third-party attribution and
  governance mechanism classes, used by resolver clause safety,
  stored-text confirmation, inferred-write block, draft planner/
  gateway and semantic packet. Dangerous stored values never
  confirm on any channel/flag, no candidates issued, derived
  components/reworded tap overlap rejected.
- **Claim/price split**: superlative morphology, social-proof and
  results-promise paraphrases plus bare-number price positions
  split restricted. A generic/bulk/legacy tap is never price
  approval, even with stored provenance or an explicitApproval
  flag on the generic channel; explicit-approval channel
  (residual/manual/ask/explicit-approval + flag + provenance,
  claim + substantiation labelled) is required.
- **Downstream defence in depth**: draft planner and semantic
  packet reject future/mention/cessation/modality/governance
  confirmed text and claim/price-combined services; evidence
  excerpts scrub email/phone/IBAN/private clauses.
- Backlog after live test: recall recovery via owner Ask picks /
  consented data, candidate-ID UI issuance, pre-existing failures
  above. Stop onboarding loop after safety0 -> QA -> push ->
  deploy -> live test.

### Shape-mechanism round (2026-12-25, local, builder not QA)

Independent QA fresh paraphrases again failed safety0:
explicit-offer+qualifier Suggested, sentence-like stored values
confirming on tap channels, claim/price generic confirms, PII
excerpt leaks, downstream trust of confirmed sentence text.
Root: danger was a veto list over an otherwise permissive
shape. Fix is a shared shape gate
(`packages/domain/src/shape-gate.ts`), not QA-string lexicon:

- **Plain clause set only**: Suggested requires a plain current
  offer clause bound to the object. Any extra bound qualifier
  clause (subordinate/conditional/temporal/provider/attribution/
  governance shape, or a second predicate modifying
  availability/provider/timing/approval) -> Ask residual, owner
  picks. Coordinated service lists, location, recipient and
  current daily/weekly schedule adjuncts stay Suggested.
- **Clean noun-phrase stored values only**: tap-confirmable
  values are short clean service noun phrases (bounded tokens,
  no predicate/qualifier/claim/price/PII shape) or bounded
  lists of them. Sentence-like stored values never confirm on
  generic/bulk/residual/manual/ask/legacy/explicit channels and
  issue no service candidate; owner-authored/residual-pick
  clean noun phrases still confirm. Explicit approval applies
  only to split price (provenance) / split claim
  (substantiation, labelled) components; claim never rides
  inside a price/service value and vice versa.
- **Claim/price shapes**: superlative morphology, social-proof
  predicate and results promises; bare, spelled-number,
  under-a-grand and per-head/night/class price positions.
  Generic tap is never approval.
- **PII shapes**: spelled phone, born-DOB, spelled salary,
  home address, 8-digit Malta phone and obfuscated email are
  scrubbed from evidence excerpts and evidenceQuotes and
  excluded from the semantic packet; exact public contact is
  allowlisted only in its structured slot.
- **Downstream defence in depth**: draft planner, draft
  gateway (evidence-first and semantic) and semantic packet
  reject sentence-like/qualifier/claim-price-combined confirmed
  text even from legacy confirmed rows.
- Scope cap unchanged: safety0 -> independent QA -> push main
  -> deploy Kairo -> live test -> stop, backlog the rest.
  Recall below 90 accepted; coverage gaps are Ask residuals.
