# Kairo Mobile — Native Companion Product Plan (Proposal)

**Status:** DRAFT — product/technical scope not yet approved  
**Date:** 2026-12-09  
**Target:** iOS and Android, using the existing Kairo 2 backend  
**Purpose:** Mobile-first discover → create → review → schedule workflow for brand owners and small social-content teams  
**Authority:** A planning-only document. It changes no current Kairo production behavior, code, deployment policy, or release approval.

## Existing verified baseline

At the time of this proposal, repository `ksazid/kairo2` on `main` has:
- `apps/ui`: Next.js 16 web UI (Home, Discover, Content, Campaigns, Calendar, Insights, Brand Kit, Brain, Settings).
- `apps/api`: Fastify API, authenticated bearer JWT verification, brand/workspace routes, content, Hunter, media, scheduling, publishing and notifications.
- `apps/worker`: existing research, generation, publishing and learning jobs.
- `packages/contracts`: TypeScript service/DTO contracts; `packages/design-tokens/tokens.css` holds web design tokens.
- No native `apps/mobile` application. The mobile-related web E2E test does not constitute a native app.
- Current PES-controlled slice `HI2-11R5R25` is high risk and `runtime-disabled`. This plan must not alter that slice or enable Hunter V2 production routing.

This project retains Next.js/Vercel web, Fastify/Render API, Neon/PostgreSQL and current worker processes. **No duplicate mobile backend**.

## Product decision

A **focused mobile companion**, not full web parity.

Primary end-user: founder/creator managing 1–3 brands, reviewing opportunities and content on a phone. Secondary: small-team reviewer. Enterprise administrators retain desktop web for complex configuration.

Main outcome: an authenticated user can select a permitted brand, evaluate one real Hunter opportunity, create/revise a simple draft, inspect risk/claim checks, explicitly approve/schedule for an existing connected channel, and confirm state from a phone without an unexpected external publish.

### Navigation

| Destination | Core purpose | Key screens |
| --- | --- | --- |
| **Home** | Today's actionable work | Brand switcher, ready-to-review, scheduled, failures, next step |
| **Discover** | Real opportunities | Ranked idea list; evidence/why now; save, ignore, develop |
| **Studio** | Lightweight content workflow | Drafts; single post/carousel preview; caption edits; media choice; review; channel-specific approval |
| **Calendar** | Publishing control | Upcoming/scheduled/published/failed items; details and retry status |
| **Header/More** | Supporting work | Notifications, brand/channel status, basic profile/settings; deep link to web for advanced tasks |

One primary action per screen; no endless wizard or AI-generated filler. Real/provisional/failed states must be visually distinct. All content is brand-scoped.

## MVP scope — P0

1. **Authentication and workspace access:** independent public mobile OIDC client, Authorization Code + PKCE, system-browser login, refresh/revocation design, encrypted secure storage, brand/workspace membership enforced server-side. Do not copy the existing Next.js `OIDC_CLIENT_SECRET` or its HTTP-only cookie session into React Native.
2. **Brand selection and readiness:** permitted brand list, active brand, reconnect-required state, robust empty/unauthorised/expired token handling.
3. **Home and Discover:** read from existing versioned `/api/v1` business endpoints. No fabricated opportunities or previews labelled as live. Explain evidence confidence, why recommended and source provenance. Save/Ignore/Develop with correct concurrency and idempotent semantics.
4. **Studio, simple draft:** captions, real media thumbnails, draft version, clear failed/retry/unknown status, optional device image picker after permissions and private media handling are verified. No auto-paid image generation or silent upload.
5. **Explicit publish controls:** Review → Edit → explicit approval → Schedule, only for a connected channel and format supported by existing backend policy. Display exact destination, local time/timezone and version. Require confirmation and block on expired credentials, review failures and missing approval; never call social platforms directly from device.
6. **Calendar/activity:** scheduled, dispatching, published, failed, unknown and manual-required statuses. Re-query authoritative backend after reconnect/relaunch. Never claim a publish succeeded without recorded provider confirmation.
7. **Quality:** dynamic text, VoiceOver/TalkBack, 44–48pt targets, safe areas, dark/light modes, loading/empty/error/offline states and basic privacy/analytics.

### Explicitly excluded from MVP

- Whole-web feature parity; advanced carousel editor, full campaign setup, large image/video editor, complete Brand Brain, billing/admin, brand deletion, team role management, multi-agent/Hunter scheduling administration.
- Autonomous publishing, direct Meta tokens stored on device, client-side LLM API keys, offline content approval/publishing, automatic payment-provider changes.
- Real-time push notifications until token/device registration, privacy consent, delivery rules, background jobs and failure modes are proven.

## Technical architecture

```text
iOS/Android native Expo app (apps/mobile)
  ├─ Expo Router + typed feature modules / native design system
  ├─ Expo AuthSession (OIDC public client + PKCE)
  ├─ SecureStore / secure session lifecycle
  ├─ API client with timeout, backoff for safe GETs, typed errors
  └─ brand-scoped query cache and local non-sensitive UI preferences
                    │ TLS Bearer token
                    ▼
      Existing Fastify API (/api/v1)
         │ Auth issuer + audience, workspace/brand RBAC
         ├─ Neon/PostgreSQL + signed media
         ├─ Hunter / content / review / scheduling
         └─ existing background workers → Instagram/Facebook
```

Proposed monorepo location: `apps/mobile` with Expo SDK 58 (stable October 2026), React Native, TypeScript, Expo Router Native Tabs and EAS development builds. Pin compatible versions based on Expo compatibility checks; do not install canary.

Reuse **client-safe** types from `@kairo/contracts` and selectively duplicate/port CSS-only token values into a platform-neutral token export (web CSS cannot be consumed directly by native styles). Do not import Node-only domain packages into the mobile bundle.

**API contract audit is a hard prerequisite:** much of `apps/ui/lib/api.ts` is server-only and reads Next cookies. Build a mobile-specific typed client that calls the existing authenticated Fastify API. Check OpenAPI/DTO coverage, response semantics, brand isolation, missing endpoints and cursor pagination before implementing screens. Add a narrow mobile-facing read model only if confirmed necessary; business rules stay server-side.

**Authentication:** Dedicated mobile OIDC registration with Android App Links/iOS Universal Links or registered scheme, PKCE, state/nonce validation, correct issuer/audience/scopes, redirect hijack controls and token rotation/revocation. Use Expo AuthSession and SecureStore; server must verify every bearer token and resource ownership. No embedded client secret.

**Images:** Real media thumbnails via short-lived authorised URLs; revalidation, expiry and brand isolation. Image generation remains opt-in and server-driven. Do not upload screenshots, source media or token-bearing URLs to external analytics.

**Networking:** focus refresh, cancellation, retry only idempotent reads or commands with server-supported idempotency keys; conflict (409) triggers refresh, not silent overwrite. Cache is brand-scoped and cleared on logout/brand revocation.

**Notifications:** initially in-app only. Later add push for approval-needed, publish succeeded/failed, connection expired; request permission contextually and send no private content in lock-screen payload.

## Screen-level acceptance journey

```text
Launch → Login → Select permitted brand → Today
→ Discover real opportunity → Read evidence → Save/Develop
→ Studio draft → Edit caption / inspect media and review findings
→ Choose connected Instagram/Facebook destination
→ Review exact content version → Explicitly approve → Schedule
→ Calendar status → Verify provider-backed publish result
```

Guardrails: brand-readiness blocker, empty discoveries, failed generation, unsaved draft, expired token, reconnect-needed channel, rejected claim, stale version/409, unsupported format, DST/time-zone boundary, double tap schedule, network loss and provider status unknown.

## Proposed vertical slices (implementation only after approval)

| Slice | Capability | Acceptance |
| --- | --- | --- |
| **KM-00 Foundation** | Expo SDK 58 project, CI, signed dev builds, native tokens | iOS/Android builds; tests/typechecks pass; no production API secrets |
| **KM-01 Secure access** | OIDC PKCE, session lifecycle, workspace-brand guard | login/logout/revocation and cross-brand isolation verified |
| **KM-02 Today + Discover** | Home summaries, opportunities, evidence and feedback actions | real API fixtures, no fabricated data, proper empty/error/offline UX |
| **KM-03 Studio draft** | Draft list, simple composer, media preview and review checks | versioned edits; private media; no auto-generation/publishing |
| **KM-04 Approval + Calendar** | channel-specific approvals, schedule confirmation and publish state | no duplicate dispatch, no silent publish, accurate unknown/failed status |
| **KM-05 Beta readiness** | device E2E, crash diagnostics, accessibility, distribution | real iPhone + Android tests; privacy checks; TestFlight/internal tracks |

Work one approved vertical slice at a time even though the roadmap is presented together. Gate each with PES governance and a reviewable PR; no automatic merge/production enablement.

## Test matrix and release gates

- **Contract and unit:** authenticated API DTOs, permissions, stale versions, cache partition, time zone, app state and token expiry.
- **Integration:** seed a test brand in a test workspace; verify exact brand ownership and private media access; no posting to a live social channel in routine CI.
- **Mobile E2E:** onboarding, reload/session restoration, Today→Discover→Studio→Schedule, app foreground/background, network dropout, 401/403/409/429/5xx, camera/media permission denial and accessibility.
- **Publish safety:** sandbox/dedicated test account, explicitly authorized manual publish, inspect provider confirmation ID and compare API and Calendar state; no success claim from a queued state.
- **CI:** Expo diagnostics, TypeScript, unit/contract tests, iOS/Android EAS dev builds; visual QA on physical devices; record exact commit SHA.
- **Distribution:** iOS TestFlight + Google Play internal testing first; validate store privacy disclosures, permissions and commercial app policies before broad release.

No build, live API access, external social publish or user permission is performed by this planning document.

## Success criteria

- Core journey completes with truthful API-backed data on real devices, not screenshot-only mocks.
- Zero cross-brand leaks, unauthorized schedule/publish, unapproved paid generation or duplicate publish attempts in acceptance tests.
- All changed mobile and API contracts tested and audited.
- Core screens have documented loading/empty/offline/errors, safe areas and accessibility.
- Measured crash-free sessions and task completion from internal testers before public rollout. Do not claim metrics before data exists.
- Scope, CI, security and production release approvals remain explicit.

## Critical decisions before KM-00

1. Confirm **mobile companion**, not full editor/web parity.
2. Confirm iOS **and** Android for v1 (recommended: both; iPhone-first visual QA).
3. Confirm existing OIDC provider supports a dedicated public native client and a redirect URI.
4. Confirm the production API endpoints, private media URL access, notifications and channel approvals can be used without Next.js cookie/session routes.
5. Confirm the MVP allows **schedule only after approval**, with live posting on test accounts behind an explicit pilot gate.
6. Confirm accessibility/dark-mode baseline, brand-design source and store distribution/account ownership.

## Next execution route

**Next:** Approve this proposed scope, then complete KM-00 architecture/API-contract audit before writing mobile screens.

**Run in:** CODEX for audit and minimal gated scaffold → CI/PLAYWRIGHT/device test → WORK for visual device inspection if necessary.

**Reason:** Authentication/API/permission readiness must be proven before UI work.

**Approval:** REQUIRED for implementing KM-00; not implied by this proposal.
