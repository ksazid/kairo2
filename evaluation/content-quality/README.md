# Content-quality eval

Golden briefs (`briefs.json`, 26 briefs across post/carousel/reel and the pilot
niches: clinic, salon, restaurant, real estate, coaching, D2C, local service,
creator) scored by a
deterministic rubric: non-empty, channel length, CTA present, no prohibited
wording, cited claims exist, no unsupported numbers, no Markdown/claim IDs in
public copy, and no invented persuasion (social proof, testimonials, scarcity
or credentials without supporting evidence).

Marketing dimensions (30% of the score, advisory only) come from the shared
`packages/domain/src/marketing-frameworks.ts` module: STEPPS shareability
(social currency, triggers, emotion, public, practical value, stories) and
SUCCESs memorability (simple, unexpected, concrete, credible, emotional,
stories). Principles are encoded in Kairo's own words, adapted from the
frameworks reviewed in ksazid/skills-wondel; nothing is copied or vendored.
Grounding always wins: marketing scores never block approval, and proof,
scarcity or authority claims require supplied evidence.

## Stub run (default, free)

```sh
node scripts/content-quality-eval.mjs
```

Uses a deterministic fake generator. This verifies the harness only; it says
nothing about live model quality. Each draft also gets the visible quality
rubric (`packages/domain/src/quality-rubric.ts`): seven dimensions 0–2, ship
bar ≥11/14 with Truth 2 and Hook ≥1, reported as `rubricAverageTotal` and
`rubricShipBar`. Truth/Voice are only scored from cited-claim / voice
evidence — never invented. See `docs/CONTENT-QUALITY-RUBRIC.md`.

## Live A/B (paid — explicit opt-in)

```sh
KAIRO_EVAL_LIVE=1 \
KAIRO_LLM_BASE_URL=https://provider.example/v1 \
KAIRO_LLM_API_KEY=... \
node scripts/content-quality-eval.mjs --models model-a,model-b
```

Sends each brief once per model (26 calls per model) and prints average
score, marketing average and deterministic perfect count per model. To A/B
the marketing guidance itself, run the same model twice, once normally and
once with `--marketing=off`, and compare `marketingAverageScore` alongside
the deterministic checks. Keep the winner on this evidence, then set it via
`KAIRO_LLM_MODEL` or the per-role overrides `KAIRO_LLM_DRAFT_MODEL`,
`KAIRO_LLM_REVIEW_MODEL`, `KAIRO_LLM_STRATEGY_MODEL`.

Add briefs from real approved/rejected drafts as they accumulate; never put
credentials or private customer copy in `briefs.json`.
