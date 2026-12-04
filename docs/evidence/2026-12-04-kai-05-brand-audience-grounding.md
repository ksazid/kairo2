# KAI-05: Ground Brand Brain audience in primary evidence

The [Linear homepage](https://linear.app/) describes a product development system for teams and agents. Its embedded issue demo also describes a car appearing to disappear. The prior broad automotive match could confuse the demo with the company’s audience.

Website-derived core fields now share a category decision. Explicit software product context takes priority over isolated vehicle language. The model path can correct unsupported vehicle or hospitality labels on high-signal product software pages; source references and owner-confirmed edits retain separate provenance. Ambiguous pages show an audience needing confirmation rather than inventing a buyer group.

A Discovery Plan topic now explicitly records whether it inherits Brand audience or has a topic override. Owner confirmation updates inherited audiences after reload and later intake, while explicit topic choices and legacy customized topics without provenance remain untouched. Unknown placeholders are not added as retrieval search terms. Stored topic JSON is backward compatible; no schema migration.

Verification: 41 focused tests (bootstrap, plan, retrieval and API readiness) plus one isolated migrated PostgreSQL integration test. The regression covers the real public Linear page’s context represented by a fixed fixture, both fallback and wrong-model paths, hospitality and motorcycles, unknown audience, owner confirmation surviving source intake, preserved topic override and reloaded persisted plan. The main release checks independently validate live sources. The unrelated pgvector migration was omitted from the embedded PostgreSQL runtime used for the integration test.
