# Kairo — controlled evaluation of five WondelAI skills

**Status: PREPARED, NOT RUN** — as of 2026-12-09. No production skill has been installed, no real brand data accessed, no publishing attempted, no model-backed experiment run, and no experimental performance benefit demonstrated.

## Purpose

Preserve Kairo's approved business thesis: **Brand Context × Live Signals × Content Judgment × Performance Memory**. Determine whether external advisory skills improve research, messaging and usability with *less* creation complexity.

Upstream repository: `wondelai/skills`, pinned commit `436074a61568d7805e94607bdedec4a73784a6da`. MIT licence — retain notices if copying substantial original material. This package **links** to the skill sources and tracks immutable file blob SHA values; it does not install or embed source scripts. External instructions must be reviewed as untrusted inputs and must not override Kairo governance.

## Separate evaluation tracks

| Skill | Study type | Use | Must not do |
| --- | --- | --- | --- |
| Mom Test | Customer evidence | Ten interviews about recent real pain and purchase behavior | Score IVF or lead interviewees |
| Jobs to Be Done | Problem evidence | Customer jobs, circumstances, competing alternatives | Invent demand |
| StoryBrand | Content A/B/C/D | Customer-centered angle/hook/caption | Fabricate product benefits |
| Made to Stick | Content A/B/C/D | Clear, concrete and credible explanations | Optimize manipulative engagement |
| 37signals Way | UX observation | Remove decision points in Discover → Create → Edit → Approve | Add a complex feature picker |

**Do not install all 66 skills.** No changes to IVF v1.1, Founder Council authority, Kairo Truth/Claims Gate, source rights, tenant isolation or publishing approvals.

## Content experiment

Evaluate four variants on the **same input**: baseline Kairo current creation workflow; baseline + StoryBrand; baseline + Made to Stick; baseline + both. Keep brand context, signal/evidence, model, parameters, token cap, format and review conditions constant. Limit enhanced arms to one structured generation pass. Randomize outputs and show the two independent human reviewers only blind IDs, not skill names.

Prepared dataset: 9 **explicitly fictional** brand/signal cases (3 sectors × 3 scenarios). They test procedure, not real brand relevance. After consent, run another set with at least three genuine brands and 3–4 source-verified Hunter signals each. Never present fictional prompts as discovered live opportunities.

Ratings (1–5): Brand fit 25%; evidence accuracy 25%; clarity 15%; editability 15%; originality 10%; structural simplicity 10%. Record actual measured *editing seconds*, *model latency*, and *token cost* separately. Binary factual accuracy, source rights, brand-scope boundaries and safety must pass regardless of average score. Do not equate WondelAI's internal self-evaluation checklists with IVF evidence.

Proposed directional improvement thresholds, **not approved gates**: blind mean quality gain ≥0.4/5, median human edit time decrease ≥20%, content cost increase ≤20%, zero additional claim/permission failures, and simpler observed editing. An improvement in one metric must not conceal a regression elsewhere.

## Consent and spend preflight

Run `npm run skills:validate` to validate the pinned skill manifest and `npm run pilot:readiness` to show the current recruitment, consent and zero-spend blockers. Both commands are local and never make an LLM call. Actual participant records must stay in the ignored `evaluations/wondel-five-skills/private/` directory, not in GitHub or CI artifacts. See [Consent-first pilot procedure](WONDEL-PILOT-CONSENT.md). The user has approved preparing the limited paid pilot but has **not set a numeric budget cap**; the effective limit is **€0** until specified.

## Research and UX

- Mom Test/JTBD: interview 10 operators about the last actual content decision, what it took, alternatives used, mistakes/rework and existing spend. Obtain consent, separate claimed pain from observed actions and document counterevidence.
- 37signals: observe at least five users completing an existing Discover → Draft → Edit → Review workflow; log screen count, decisions, confusion, completion time, edit iterations and errors. The goal is to **remove** complexity, not add knobs.

## Evidence integrity

`evaluations/wondel-five-skills/manifest.json` contains source pins and 9 fictional scenarios. `node scripts/wondel-skill-evaluation.mjs` validates the plan without calling an LLM or the network. `node scripts/wondel-skill-evaluation.mjs --results <file>` checks measurement completeness and **never grants approval**. `npm test` exercises the deterministic checks.

No real outcome scores, timings, costs, edit distances, user consent, interview records or skills adoption decisions have been collected in this preparation. A complete *synthetic* report can only validate the measurement procedure and is **never** proof of production benefit.

## Go / no-go

Proceed to the next research stage only after consent for real customer interviews and rights-cleared brand contexts. After blind review and human UX trials, Innovation Hub applies the existing Revenue Evidence Gate and Founder Council review. Skill adoption, production prompts and build/publish changes require separate governed approval through PES.

**NEXT EXECUTION ROUTE**
**Next:** Recruit eligible pilot participants and collect consented real brand contexts/signals for blinded comparison.
**Run in:** CHAT → CODEX (controlled offline generation) → CI/PLAYWRIGHT (contract/evidence checks).
**Reason:** Prepared fixtures cannot establish whether skills improve real customer outcomes.
**Approval:** REQUIRED before real customer data or paid generation.


## Oracle Always Free offline model path (selected)

The pilot's chosen no-provider-API-cost runner is documented in [Oracle Always Free + Qwen](ORACLE-ALWAYS-FREE-LLM.md). As of December 2026, Oracle A1 Always Free is **2 OCPUs / 12 GB RAM total**. Use only a free-eligible Ubuntu ARM64 VM; start with `qwen3.5:2b`. The runner is default dry-run, fictional-only, loopback-only and outside production, and no Oracle VM has yet been provisioned. The model workload must be measured before judging usefulness. **Real participant data and any paid services remain separately gated.**
