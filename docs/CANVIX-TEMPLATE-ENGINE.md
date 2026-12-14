# Canvix template engine

Canvix (MIT, pilot pinned at commit `d0c249a`, v0.36.0) renders Kairo
templates as editable layered designs behind the truth gate. Kairo owns the
template layouts (`apps/api/src/canvix-templates.ts`), brand facts, approval
and publishing; Canvix only renders. No bundled Canvix templates, fonts or
media are redistributed — keep the MIT notice with any Canvix deployment.

## Safety defaults

- **Disabled unless configured.** Without the env vars below, template
  rendering uses the built-in Satori+Sharp renderer. Deploying this code
  without a Canvix host cannot break production rendering.
- **Truth gate first.** Unsupported claims, prices without channel+date
  provenance, and owner-prohibited wording are rejected before either
  engine renders. Only owner-confirmed Brand fields provenance copy.
- **Fallback is honest.** If Canvix is configured but fails, rendering falls
  back to Satori and the API response reports
  `templateMedia.engine: "satori"` with `fallbackReason`.
- **Private photos stay in Kairo.** Canvix `add_image` only accepts public
  https URLs, so owner/AI photos are composited locally into the reserved
  photo slot after export. AI imagery is labelled on the artwork.

## Enable in production

1. Host Canvix (Node + Postgres) somewhere the Kairo API can reach over
   https — e.g. a small Render/Fly/Hetzner service. It needs its own
   database; never point it at the Kairo production database.
2. Create a **per-workspace scoped API key** in Canvix (personal key with
   `mcp` scope, `cvx_…`). Do **not** use the unscoped operator token
   (`CANVIX_MCP_TOKEN`) for multi-tenant production.
3. Set on the Kairo API service (Render `kairo-api`):
   - `KAIRO_CANVIX_BASE_URL=https://<canvix-host>`
   - `KAIRO_CANVIX_MCP_TOKEN=<scoped cvx_ key>`
   - optional `KAIRO_CANVIX_TIMEOUT_MS` (default 20000)
4. Redeploy the API, save a templated draft from Template Studio, and check
   the response/URL reports `engine=canvix` and the artwork visibly shows
   brand row, photo, headline and CTA (including in the grid crop).

## Cost shape

Canvix itself is free (MIT). Cost is hosting only: one small Node service +
Postgres. Render/Fly starter tiers are roughly $7/month each for service
and database; a single Hetzner CX22-class VPS (~€4–5/month) can run both.
Verify current pricing before committing. No per-render or AI-provider
cost: Kairo never calls Canvix `generate_design`.

## Template pool + Brand DNA (dynamic)

Pool: 38 Kairo-owned templates (16 Post 1080×1350, 12 Carousel 1080×1080,
10 Reel cover 1080×1920), 14 layouts, each with goal, sectors, badge,
server-safe font pair (Poppins/Inter/Montserrat, DejaVu-aliased in the
Canvix container) and slot rules. Studio gallery shows real-render
thumbnails (`apps/ui/public/template-pool/`, regenerate with
`POOL_PROOF=1 npx vitest run apps/api/src/template-pool-proof.test.ts`).

Dynamic Brand DNA (`packages/domain/src/brand-template-dna.ts`):
confirmed Brand Brain + Brand Kit → `selectTemplatesForBrand` scores the
pool by goal/sector/photo/proof/price availability → `fillTemplateWithDna`
fills slots in brand voice, CTA by objective, palette from brand colours,
price/badge only with provenance → truth gate → Canvix creates a per-brand
layered design from the pool JSON. Unconfirmed fields never enter DNA.
