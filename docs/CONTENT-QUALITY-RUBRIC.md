# Content quality rubric

The visible quality bar for every draft, from the saleable backlog §7.
Shown in the draft/content preview rail as **Content quality**, scored by
`packages/domain/src/quality-rubric.ts` (`scoreQualityRubric`).

## The bar

Seven dimensions, 0–2 each: **Truth, Specificity, Hook, Native format,
Voice, Usefulness, Cleanliness**.

**Ship bar: total ≥ 11/14, Truth must be 2, Hook at least 1.**
Below the bar means revise or human-edit, not approve. The rubric advises;
approval stays gated by the readiness review, and a person always approves.

## Honesty rule — no invented scores

A dimension is only scored when deterministic data in hand can check it:

- **Truth** is unscored ("Needs human QA") until a readiness review has run
  or, in the free eval, until claims are cited to supplied evidence.
  Blocking truth findings score 0; advisory unsupported numbers/claims score 1.
- **Voice** is unscored until a review has run or confirmed voice evidence
  (tone, vocabulary, approved examples) exists. A passed review without voice
  evidence scores 1, not 2 — it proves nothing off-brand was flagged, not
  that tone was judged.
- Specificity, Hook, Native format, Usefulness and Cleanliness are checked
  from the caption, media, format and channel rules in plain en-GB, each
  with one concrete fix when below 2.
- Editing the caption resets Truth/Voice to unchecked: the review judged the
  saved version, not the unsaved edit.

"Ask, don't invent" questions replace invented facts: who it is for, what
the reader should do next, what evidence supports a flagged claim, what
starting price/offer may be published, what real example can be named.

Hook guidance by format (Post/Reel/Carousel) and niche template packs
(clinic, salon, restaurant, real estate, coaching, D2C, local service,
creator/rider) live in the same module (`FORMAT_HOOK_GUIDANCE`,
`NICHE_TEMPLATES`) and are shown in the panel: hook formulas, shape, call
to action, and claims never to make for that niche.

## Free eval

`node scripts/content-quality-eval.mjs` — deterministic stub, no network, no
cost. The golden set (`evaluation/content-quality/briefs.json`) now has 26
briefs: post/carousel/reel plus clinic, salon, restaurant, real estate,
coaching, D2C, local service and creator briefs. Each draft also gets a
rubric score; the summary reports `rubricAverageTotal` and
`rubricShipBar`. Stub scores verify the harness only — they say nothing
about live model quality. Live A/B stays paid and opt-in
(`KAIRO_EVAL_LIVE=1`, explicit budget approval).

## Acceptance metrics (instrumentation definitions)

Defined in code as `ACCEPTANCE_METRICS` in `quality-rubric.ts`, with a pure
`summariseAcceptance` scorecard. These name what to measure and the event
shape; wiring them to stored events is a separate step and is not claimed
as done.

| Metric | Target (rolling 4 weeks) | Source |
|---|---|---|
| Drafts approval-ready or light-edit only | ≥70% | editor/owner rating per draft |
| Rejected for truth/voice/generic quality | <10% | reject reason tags |
| Invented claims published | 0, always | post-publish audit vs cited claims |
| Median client approval time | <24 hours | draft-ready → approval timestamps |
| Human QA time per client | ≤30 min/week after onboarding month | editor time log |
| Drafts meeting the rubric ship bar | track trend; investigate <50% | rubric snapshot at approval |

If acceptance is below 50%, stop adding departments; fix inputs, templates,
media or QA, or narrow the niche (backlog §7.8).
