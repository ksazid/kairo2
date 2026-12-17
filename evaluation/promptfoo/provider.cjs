// Deterministic promptfoo provider for the Kairo onboarding truth gate.
//
// No LLM, no API key, no network: each prompt is a JSON payload of evidence
// candidates, and the output is the verdict of the real deterministic
// validator (packages/domain/src/evidence-ladder.ts, loaded via Node 24
// type stripping). Promptfoo is CI-only tooling (see
// .github/workflows/promptfoo.yml); it is never a runtime dependency.
//
// Payload:  { brandUrl, sectorHint?, candidates: [{field, value,
//             evidenceQuote, sourceUrl, confidence, tier?}] }
// Output:   { ok, confirmed: {field: value}, confirmedFields: [...],
//             rejected: [{field, value, reasons}], unknown: [...] }

let validatorPromise;
function loadValidator() {
  if (!validatorPromise) {
    validatorPromise = import("../../packages/domain/src/evidence-ladder.ts");
  }
  return validatorPromise;
}

class KairoTruthGateProvider {
  id() {
    return "kairo-truth-gate";
  }

  async callApi(prompt) {
    try {
      const payload = JSON.parse(prompt);
      const { buildCanonicalEvidence } = await loadValidator();
      const candidates = (payload.candidates || []).map((candidate) => ({
        tier: "homepage",
        ...(payload.sectorHint ? { sectorHint: payload.sectorHint } : {}),
        ...candidate,
      }));
      const result = buildCanonicalEvidence(candidates, {
        ...(payload.brandUrl ? { brandUrl: payload.brandUrl } : {}),
      });
      const confirmed = {};
      for (const [field, validated] of Object.entries(result.confirmed)) {
        confirmed[field] = validated.value;
      }
      return {
        output: JSON.stringify({
          ok: result.rejected.length === 0,
          confirmed,
          confirmedFields: Object.keys(confirmed),
          rejected: result.rejected.map(({ candidate, reasons }) => ({
            field: candidate.field,
            value: candidate.value,
            reasons,
          })),
          unknown: result.unknown,
        }),
      };
    } catch (error) {
      return {
        output: JSON.stringify({
          ok: false,
          confirmed: {},
          confirmedFields: [],
          rejected: [],
          unknown: [],
          error: error instanceof Error ? error.message : String(error),
        }),
      };
    }
  }
}

module.exports = KairoTruthGateProvider;
