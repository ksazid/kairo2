#!/usr/bin/env node
/* Media-source SQL generator (loop42 Slice B
 * unlisted hyphenated role/actor compounds;
 * loop41 hyphenated multi-word role actors;
 * loop39 unknown-actor replace/upload compounds;
 * loop38 third-party actor + replace compounds;
 * loop37 descriptive UNKNOWN scene compounds;
 * loop36 descriptive upload/generate compounds;
 * loop35 upload/brand media-tail compounds;
 * loop34 source/provider symmetry +
 * loop29 structured rule + loop31 exact stock
 * attribution kept).
 *
 * Caption provenance classification is REMOVED.
 * Caption text never decides media source, in domain
 * or SQL. Structured refs decide, symmetrically in
 * every structured field (source, provider, claimed
 * media_source, JSON ref keys mediaSource/sourceType/
 * providerName/generatedBy/origin, string or object
 * value): explicit upload = owner, explicit
 * generate/provider AI claim = ai, everything else
 * with media = labelled stock (attribution exactly
 * Licensed stock, mirroring sanitizeStockAttribution
 * in domain), zero refs = none. Explicit upload/
 * brand compounds with a media tail (photo_uploaded,
 * uploaded-image, owner-upload-photo, upload_by_
 * owner = owner; brand-uploaded-photo, brand-asset-
 * photo = brand) are the same claim as the exact
 * token, exactly as generate compounds are ai; a
 * customer/client/staff (third-party) upload stays
 * stock. Descriptive compounds carry a scene/
 * sector phrase around the signal symmetrically
 * (clinic-uploaded-photo, uploaded-treatment-
 * room, owner-uploaded-interior, uploaded-by-
 * owner-<descriptive> = owner; ai-generated-
 * interior, generated-treatment-image, ai-
 * created-photo, generated-by-ai-<descriptive>
 * = ai); customer/client/staff/third-party
 * upload stays stock and stock + bare-generated
 * is ambiguous-safe stock. Loop37: a single
 * UNKNOWN scene word counts wherever position
 * disambiguates it as object (uploaded-<unknown>-
 * photo, owner-uploaded-<unknown>, uploaded-by-
 * owner-<unknown> owner; generated-<unknown>-
 * image, ai-generated-<unknown>, generated-by-ai-
 * <unknown>, provider-<unknown> ai, glued/camel/
 * spaced); unknown-actor upload (uploaded-by-
 * visitor/guest/customer/client/staff/
 * photographer/influencer/partner, visitor-
 * uploaded-photo) stays stock, explicit ai/
 * provider generate with a guard-actor tail stays
 * ai, bare generated-by-visitor stays stock.
 * Loop38: a third-party/other actor upload/
 * replace/provided/supplied/photo compound
 * (third-party, external party, partner, vendor,
 * supplier, agency, photographer, guest,
 * customer, client, staff, influencer, creator,
 * contributor, freelancer, contractor, platform,
 * portal, glued/camel/spaced/label) is stock,
 * never owner/brand, even beside upload/replace/
 * owner words, and a bare third-party generate
 * is never ai, while an explicit ai/provider
 * generate keeps ai; an explicit owner replace
 * compound (owner-replaced-photo, replaced-by-
 * owner, owner replacement image, replace-with-
 * owner-photo) is owner, a structured brand
 * replace is brand, an ai/provider replace (and
 * provider creation) is ai, an unknown replace
 * is stock. Loop39: an unknown named/role actor
 * in actor position (replaced/uploaded-by-
 * <unknown>, <unknown>-replaced/uploaded/
 * replacement, swap by/with <unknown>, owner/
 * brand/ai-replaced-by-<unknown>, <unknown>-
 * brand-asset, role actors concierge/stylist/
 * editor/family/master/... in actor position,
 * glued/camel/spaced/label) is stock, never
 * owner/brand/ai, even beside an explicit
 * owner/brand/ai word, while a pure explicit
 * owner/brand/ai replace/upload, a descriptive
 * scene prefix/tail and an explicit ai/provider
 * generate guard tail keep their class.
 * Loop41: a hyphenated multi-word role phrase
 * (front-desk-manager, duty-manager, head-chef,
 * guest-relations-manager, sales-manager,
 * front-desk-team, house-keeping-supervisor,
 * social-media-manager, property/clinic/salon/
 * restaurant/hotel-manager, treatment-room-
 * supervisor, medical-director, customer-
 * service-manager, glued/camel/spaced/label)
 * collapses to its person-role head before the
 * position grammar runs, so actor position
 * (front-desk-manager-uploaded-photo, uploaded-
 * by-front-desk-manager, house-keeping-
 * supervisor-uploaded-by-owner, owner-replaced-
 * by-house-keeping-supervisor, <role>-brand-
 * asset, <role>-generated-by-ai) is stock,
 * never owner/brand/ai, even beside an explicit
 * owner/brand/ai word, while scene/guard
 * position keeps the head class (owner-
 * uploaded-house-keeping-supervisor owner,
 * brand-asset-head-chef brand, ai/midjourney-
 * generated-by-front-desk-manager and
 * generated-by-ai-front-desk-manager ai,
 * owner-uploaded-front-desk-manager stock
 * exactly as owner-uploaded-manager, customer-
 * service/social-media-ai-generated ai). A
 * scene phrase with no person head (family-
 * room, master-suite, concierge-desk, front-
 * desk, house-keeping) is never collapsed, and
 * an explicit owner/brand/ai modifier is not a
 * role phrase. Loop42: structural position
 * grammar for an UNLISTED hyphenated compound
 * carrying a token outside scene/guard/known
 * vocabulary (wellness-barber, property-
 * negotiator, department-head, senior-
 * optometrist, zorvane-velmora): actor
 * position (subject before upload/replace/
 * swap/creation/generate, a brand head or an
 * explicit owner/brand/ai/provider + signal;
 * by/with/from/via/through/using tail of one;
 * brand-<compound>-asset; glued/camel/spaced/
 * label) is stock, never owner/brand/ai, even
 * beside an explicit word, while an all-known
 * descriptive scene compound (family-room,
 * treatment-room, front-desk, sea-view-room,
 * food-beverage, house-keeping, customer-
 * service/social-media-ai-generated) and
 * scene/guard position (owner-uploaded-
 * <compound> owner, uploaded-<compound>-photo
 * owner, brand-asset-<compound> brand, ai/
 * provider-generated-by-<compound> and
 * generated-by-ai-<compound> ai) keep class.
 *
 * SINGLE SOURCE: the token lists in
 * packages/domain/src/media-source.ts
 * (AI_SOURCE_CANONICAL_TOKENS +
 * GENAI_PROVIDER_CANONICAL_TOKENS +
 * EXPLICIT_AI_* + STRUCTURED_AI_* +
 * NON_AI_PROVIDER_CANONICAL_TOKENS +
 * PERSON_NAME_TOKENS + OWNER/BRAND_SOURCE_* +
 * EXPLICIT_UPLOAD_* / EXPLICIT_BRAND_CONTEXT_* +
 * DESCRIPTIVE_* + UNKNOWN_SCENE_* +
 * THIRD_PARTY_* + REPLACE_* +
 * UNKNOWN_ACTOR_ROLE_TOKENS + HYPHEN_ROLE_* /
 * HYPHEN_LABEL_HEAD_TOKENS /
 * HYPHEN_GLUED_BOUNDARY_TOKENS +
 * UNLISTED_HYPHEN_ACTOR_*)
 * are parsed here and GENERATE migration 0102,
 * whose pg_temp.kairo_explicit_ai mirrors
 * isExplicitAiValue and pg_temp.kairo_explicit_
 * upload mirrors explicitUploadClass, both token-
 * for-token. No caption regex is emitted.
 *
 * Usage: node scripts/genai-media-source-sql.mjs [--check]
 * 0066-0101 are never edited (byte-identical).
 * approvedMigrations/approvedRanges live in
 * scripts/start-api.mjs (0102 + 0066..0102 range).
 * Hybrid flag OFF is a separate gate. */
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), "utf8");
const domain = read("packages/domain/src/media-source.ts");
const OUT =
  "apps/api/migrations/0102_content_version_media_source_unlisted_hyphen_actor_parity.sql";

function parseTokenArray(name) {
  const start = domain.indexOf(`export const ${name} = [`);
  if (start < 0) throw new Error(`missing ${name}`);
  const end = domain.indexOf("] as const;", start);
  /* Strip block comments first: a quoted word in a
     comment ("ai" in the NON_AI list) is not a token. */
  const body = domain.slice(start, end)
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens = [...body
    .matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]);
  if (!tokens.length) throw new Error(`empty ${name}`);
  return [...new Set(tokens)];
}
const union = [...new Set([
  ...parseTokenArray("AI_SOURCE_CANONICAL_TOKENS"),
  ...parseTokenArray("GENAI_PROVIDER_CANONICAL_TOKENS"),
  ...parseTokenArray("EXPLICIT_AI_EXACT_EXTRA_TOKENS"),
])].sort();
const generic = parseTokenArray("STRUCTURED_AI_GENERIC_TOKENS");
const prefix = parseTokenArray("STRUCTURED_AI_PREFIX_TOKENS");
const strong = parseTokenArray("EXPLICIT_AI_STRONG_SIGNAL_TOKENS");
const weak = parseTokenArray("EXPLICIT_AI_WEAK_SIGNAL_TOKENS");
const negation = parseTokenArray("STRUCTURED_AI_NEGATION_TOKENS");
const human = parseTokenArray("STRUCTURED_AI_HUMAN_TOKENS");
const humanVerb = parseTokenArray("STRUCTURED_AI_HUMAN_VERB_TOKENS");
const sentence = parseTokenArray("STRUCTURED_AI_SENTENCE_TOKENS");
const nameGuard = parseTokenArray("STRUCTURED_AI_NAME_GUARD_TOKENS");
const nonAi = parseTokenArray("NON_AI_PROVIDER_CANONICAL_TOKENS");
const person = parseTokenArray("PERSON_NAME_TOKENS");
const owner = parseTokenArray("OWNER_SOURCE_CANONICAL_TOKENS");
const brand = parseTokenArray("BRAND_SOURCE_CANONICAL_TOKENS");
const uploadSignal = parseTokenArray(
  "EXPLICIT_UPLOAD_SIGNAL_TOKENS");
const uploadOwner = parseTokenArray(
  "EXPLICIT_UPLOAD_OWNER_TOKENS");
const uploadBrand = parseTokenArray(
  "EXPLICIT_UPLOAD_BRAND_TOKENS");
const uploadMedia = parseTokenArray(
  "EXPLICIT_UPLOAD_MEDIA_TOKENS");
const brandContext = parseTokenArray(
  "EXPLICIT_BRAND_CONTEXT_TOKENS");
const uploadContext = parseTokenArray(
  "EXPLICIT_UPLOAD_CONTEXT_TOKENS");
const ownerVocab = [...new Set([
  ...uploadSignal, ...uploadOwner, ...uploadMedia,
  ...uploadContext])];
const brandVocab = [...new Set([
  ...ownerVocab, ...uploadBrand, ...brandContext])];
const aiFamily = [...new Set([...strong, ...weak])];
const providerTokens = parseTokenArray(
  "GENAI_PROVIDER_CANONICAL_TOKENS");
const descriptive = parseTokenArray(
  "DESCRIPTIVE_MEDIA_TOKENS");
const descriptiveGuard = parseTokenArray(
  "DESCRIPTIVE_GUARD_TOKENS");
const descriptiveAiExempt = parseTokenArray(
  "DESCRIPTIVE_AI_GUARD_EXEMPT_TOKENS");
const descriptiveAiExtraGuard = parseTokenArray(
  "DESCRIPTIVE_AI_EXTRA_GUARD_TOKENS");
const creationVerbs = parseTokenArray(
  "DESCRIPTIVE_CREATION_VERB_TOKENS");
const gluedExclude = parseTokenArray(
  "DESCRIPTIVE_GLUED_EXCLUDE_TOKENS");
const unknownUploadActors = parseTokenArray(
  "UNKNOWN_SCENE_UPLOAD_ACTOR_TOKENS");
const unknownAiActors = parseTokenArray(
  "UNKNOWN_SCENE_AI_ACTOR_TOKENS");
const unknownGuardActors = parseTokenArray(
  "UNKNOWN_SCENE_GUARD_ACTOR_TOKENS");
const unknownHumanPrefix = parseTokenArray(
  "UNKNOWN_SCENE_HUMAN_PREFIX_TOKENS");
const unknownNonScene = parseTokenArray(
  "UNKNOWN_SCENE_NON_SCENE_TOKENS");
const thirdPartyActors = parseTokenArray(
  "THIRD_PARTY_ACTOR_TOKENS");
const thirdPartyGluedActors = parseTokenArray(
  "THIRD_PARTY_GLUED_ACTOR_TOKENS");
const replaceSignals = parseTokenArray(
  "REPLACE_SIGNAL_TOKENS");
const replaceOwnerActors = parseTokenArray(
  "REPLACE_OWNER_ACTOR_TOKENS");
const replaceBrandActors = parseTokenArray(
  "REPLACE_BRAND_ACTOR_TOKENS");
const replaceAiActors = parseTokenArray(
  "REPLACE_AI_ACTOR_TOKENS");
const descriptiveGeneric = generic.filter((t) =>
  !descriptiveGuard.includes(t)
  && !gluedExclude.includes(t));
const descriptiveKnown = [...new Set([
  ...descriptive, ...uploadMedia, ...uploadContext,
  ...descriptiveGeneric, ...uploadOwner,
  ...uploadBrand])];
const descriptiveAiGuard = [...new Set([
  ...descriptiveGuard.filter((t) =>
    !descriptiveAiExempt.includes(t)),
  ...descriptiveAiExtraGuard])];
const uploadPrefixTokens = [...new Set([
  ...descriptive, ...uploadMedia, ...uploadContext,
  ...uploadOwner, ...uploadBrand])];
const aiPrefixTokens = [...new Set([
  ...descriptive, ...uploadMedia, ...uploadContext,
  ...descriptiveGeneric, ...uploadOwner,
  ...uploadBrand, "ai", "genai", "generative",
  "synthetic", "diffusion", "generate",
  "generation", "generator", ...creationVerbs,
  ...providerTokens])];
const gluedAiVocab = [...new Set([
  ...descriptive, ...uploadMedia,
  ...descriptiveGeneric, ...uploadOwner,
  ...uploadBrand, ...descriptiveGuard,
  "ai", "genai", "generative",
  "generated", "generate", "generation",
  "generator", "synthetic", "diffusion",
  ...creationVerbs])];

const arr = (tokens) =>
  `array[${tokens.map((t) => `'${t}'`).join(", ")}]`;
/* Compact token array for the descriptive helpers:
   tokens are [a-z0-9] only, so a space-joined
   string_to_array keeps migration 0098 under the
   100k size guard the earlier successors set. */
const arrCompact = (tokens) =>
  `string_to_array('${[...new Set(tokens)].join(" ")}', ' ')`;
const inList = (tokens) =>
  tokens.map((t) => `'${t}'`).join(", ");
/* Canonical generic/version tail, longest generic
   word first (mirrors isGenericTail segmentation). */
const tailRegex = `^(?:${[...generic]
  .sort((a, b) => b.length - a.length).join("|")}`
  + `|v[0-9]+[a-z]?|[0-9]+[a-z]?|[a-z][0-9]+)+$`;
const versionRegex = `^(?:v[0-9]+[a-z]?|[0-9]+[a-z]?|[a-z][0-9]+)$`;
const canonExpr = (expr) =>
  `lower(regexp_replace(${expr}, '[^a-zA-Z0-9]+', '', 'g'))`;
/* Whole-canonical upload/brand segmentation regex,
   longest word first (mirrors segmentsIntoVocab:
   vocabulary words and digit chunks only, so a
   customer/client/staff or unknown word anywhere
   breaks the match and the value stays stock). */
const vocabRegex = (vocab) => `^(?:${[...vocab]
  .sort((a, b) => b.length - a.length).join("|")}`
  + `|[0-9]+)+$`;
const ownerVocabRegex = vocabRegex(ownerVocab);
const brandVocabRegex = vocabRegex(brandVocab);
const mediaRegex = `(${[...uploadMedia]
  .sort((a, b) => b.length - a.length).join("|")})`;
const brandContextRegex = `(${brandContext.join("|")})`;
const brandActorRegex = `(${uploadBrand
  .filter((t) => t !== "brand").join("|")})`;
const descriptiveRegex = `(${[...descriptive]
  .sort((a, b) => b.length - a.length).join("|")})`;
const brandDescriptiveVocabRegex = vocabRegex(
  [...new Set([...brandVocab, ...descriptive])]);
const ownerDescriptiveVocabRegex = vocabRegex(
  [...new Set([...ownerVocab, ...descriptive])]);
const gluedAiVocabRegex = vocabRegex(gluedAiVocab);
/* Loop37 unknown-scene glued grammar, mirrored
   from unknownSceneGluedUploadClass /
   unknownSceneGluedAiValue in domain. */
const vocabAlt = (vocab) => `(?:${[...new Set(vocab)]
  .sort((a, b) => b.length - a.length).join("|")}`
  + `|[0-9]+)+`;
const actorAlt = (actors) => [...actors,
  ...actors.map((actor) => `the${actor}`),
  "accountowner", "enduser"]
  .sort((a, b) => b.length - a.length).join("|");
const uploadActorAlt = actorAlt(unknownUploadActors);
/* Provider by-actor shapes ride a provider-token
   loop in SQL instead of a 620-token alternation
   (migration size), same verdict as domain. */
const aiActorAlt = actorAlt(unknownAiActors);
const guardActorAlt = unknownGuardActors.join("|");
const uploadSignalAlt = [...uploadSignal]
  .sort((a, b) => b.length - a.length).join("|");
const sceneSuffixAlt = [...uploadMedia, ...descriptive]
  .sort((a, b) => b.length - a.length).join("|");
const uploadPrefixAlt = vocabAlt(uploadPrefixTokens);
const aiPrefixAlt = vocabAlt(aiPrefixTokens);
/* Loop38 third-party/replace regexes, identical
   construction to domain (same lists, same
   longest-first alternation, same boundaries). */
const thirdPartyActorAlt = [...thirdPartyActors]
  .sort((a, b) => b.length - a.length).join("|");
const thirdPartyGluedRegex =
  `(?:^|uploaded|upload|replacements|replacement|replaced|replaces|replacing|replace|swapped|swapping|swap|provided|supplied|generated|created|by|with|from|owners|owner|brand|business|company|merchant|assets|asset|library|gallery|photo|image|media|source|provider|origin|genai|ai)`
  + `(${thirdPartyActorAlt})`
  + `(?:uploaded|upload|replacements|replacement|replaced|replaces|replacing|replace|swapped|swapping|swap|provided|supplied|generated|created|photos|photo|images|image|media|assets|asset|library|gallery|owners|owner|brand|business|company|merchant|by|with|from|genai|ai|kit|$)`;
const replaceSignalAlt = [...replaceSignals]
  .sort((a, b) => b.length - a.length).join("|");
const replaceMediaAlt =
  "photograph|photo|image|picture|media|asset|visual|artwork|video|file";
const replaceVocabRegex = vocabRegex([...new Set([
  ...descriptive, ...uploadMedia, ...uploadContext,
  ...descriptiveGeneric, ...uploadOwner,
  ...uploadBrand])]);
const replacePrefixVocabRegex = vocabRegex(
  [...new Set([
    ...descriptive, ...uploadMedia, ...uploadContext,
    ...descriptiveGeneric, ...uploadOwner,
    ...uploadBrand, "source", "provider", "origin",
    "mediasource", "providername"])]);
const sceneCompoundVocabRegex = vocabRegex(
  [...new Set([
    ...descriptive, ...uploadMedia,
    ...uploadContext])]);
const replaceKnownTokens = [...new Set([
  ...descriptiveKnown, ...replaceSignals,
  ...replaceOwnerActors, ...replaceBrandActors,
  ...replaceAiActors, ...providerTokens,
  ...creationVerbs, ...uploadSignal,
  "generated", "generate", "generation",
  "generator", "by", "with", "from", "via",
  "through", "for", "to", "of", "the", "a", "an",
  "s", "account", "end", "first", "party",
  "source", "provider", "origin", "provenance",
  "credit", "attribution", "type", "kind",
  "value", "name", "media"])];
const unknownActorRoles = parseTokenArray(
  "UNKNOWN_ACTOR_ROLE_TOKENS");
const hyphenGuardHeads = parseTokenArray(
  "HYPHEN_ROLE_GUARD_HEAD_TOKENS");
const hyphenModifierExclude = parseTokenArray(
  "HYPHEN_ROLE_MODIFIER_EXCLUDE_TOKENS");
const hyphenLabelHeads = parseTokenArray(
  "HYPHEN_LABEL_HEAD_TOKENS");
const hyphenBoundary = parseTokenArray(
  "HYPHEN_GLUED_BOUNDARY_TOKENS");
const unlistedSignals = parseTokenArray(
  "UNLISTED_HYPHEN_ACTOR_SIGNAL_TOKENS");
const unlistedPreps = parseTokenArray(
  "UNLISTED_HYPHEN_ACTOR_PREP_TOKENS");
const unlistedExplicit = parseTokenArray(
  "UNLISTED_HYPHEN_ACTOR_EXPLICIT_TOKENS");
const hyphenHeads = [...new Set([
  ...unknownActorRoles, ...hyphenGuardHeads])];
const hyphenHeadsSorted = [...hyphenHeads]
  .sort((a, b) => b.length - a.length);
const hyphenBoundarySorted = [...hyphenBoundary]
  .sort((a, b) => b.length - a.length);
const guardSegmentWords = descriptiveGuard.filter(
  (t) => !descriptive.includes(t));
const unknownActorExplicit = [...new Set([
  ...replaceOwnerActors, ...replaceBrandActors,
  ...replaceAiActors, ...uploadOwner,
  "phone", "camera", "device", "mobile",
  "desktop", "computer", "account", "end",
  "first", "generated", "generate", "generative",
  "synthetic", "diffusion"])];
const unknownActorKnown = [...new Set([
  ...descriptive, ...uploadMedia, ...uploadContext,
  ...brandContext, ...descriptiveGeneric,
  ...uploadOwner, ...uploadBrand, ...uploadSignal,
  ...replaceSignals, ...creationVerbs,
  "source", "provider", "providers", "origin",
  "provenance", "credit", "attribution", "type",
  "kind", "value", "name", "media", "stock",
  "licensed", "sample", "template", "placeholder",
  "logo", "by", "with", "from", "via", "through",
  "using", "for", "to", "of", "the", "a", "an",
  "account", "end", "first", "party"])];
const unknownActorSignals = [...new Set([
  ...replaceSignals, ...uploadSignal,
  ...creationVerbs])];
const unknownActorKnownRegex = vocabRegex(
  unknownActorKnown.filter((t) => t.length >= 2));
const unknownActorDescriptiveRegex =
  vocabRegex(descriptive);
const unknownActorSceneRegex = vocabRegex(
  [...descriptive, "media", "content"]);
const descriptiveAiHardRejectAlt =
  "usergenerated|handgenerated|homegenerated|customgenerated|selfgenerated";
/* Loop42 B unlisted compound scene vocabulary:
   known + guard + role/guard heads, exactly
   UNLISTED_ACTOR_SCENE_KNOWN in domain. */
const unlistedSceneKnown = [...new Set([
  ...unknownActorKnown, ...descriptiveGuard,
  ...hyphenHeads])];
const unlistedSceneRegex = vocabRegex(
  unlistedSceneKnown.filter((t) => t.length >= 2));
const unlistedGenerate = [...new Set([
  "generated", "generate", ...creationVerbs])]
  .sort((a, b) => b.length - a.length);
const unlistedHardSignals = [...new Set([
  ...uploadSignal, ...replaceSignals,
  "provided", "supplied"])];

const sql = `-- Media provenance unlisted hyphen actor successor
-- (loop42 Slice B; loop41 hyphen role actor,
-- loop39 unknown-actor/replace,
-- loop38 third-party/replace,
-- loop37 unknown-scene compounds,
-- loop36 descriptive compounds,
-- loop35 upload/brand media-tail
-- compounds, loop34 source/provider symmetry,
-- loop29 structured rule and loop31 exact stock
-- attribution kept).
-- GENERATED by
-- scripts/genai-media-source-sql.mjs from the single
-- source in packages/domain/src/media-source.ts
-- (explicit-AI token lists + STRUCTURED_AI_* shapes
-- + EXPLICIT_UPLOAD_* compound grammar
-- + DESCRIPTIVE_* descriptive compound grammar
-- + UNKNOWN_SCENE_* unknown-scene grammar
-- + THIRD_PARTY_* third-party actor grammar
-- + REPLACE_* replace actor grammar
-- + UNKNOWN_ACTOR_ROLE_TOKENS unknown-actor grammar
-- + HYPHEN_ROLE_* / HYPHEN_LABEL_HEAD_TOKENS /
-- HYPHEN_GLUED_BOUNDARY_TOKENS hyphen role grammar
-- + UNLISTED_HYPHEN_ACTOR_* unlisted compound
-- actor grammar) -- do not hand-edit.
--
-- Caption provenance classification is REMOVED:
-- caption text and attribution phrases ("Made with
-- Midjourney", "Photo by Jane Doe") never decide
-- media source. Structured refs decide only, and
-- symmetrically: an explicit generate/provider AI
-- claim in source OR provider (or JSON ref keys
-- mediaSource/sourceType/providerName/generatedBy/
-- origin, string or {name,type,...} object, or the
-- claimed media_source) is ai -- named provider with
-- version/tier/media tail ("Midjourney v6", "Flux
-- 1.1 Pro", "Google Imagen 4") and generate
-- compounds ("ai-generation", "generated-image")
-- included; an explicit upload claim in either
-- field is owner, media tail included
-- ("photo_uploaded", "uploaded-image",
-- "owner-upload-photo", "upload_by_owner",
-- "uploaded-by-the-owner"), and a brand upload/
-- asset compound is brand ("brand-uploaded-photo",
-- "brand-asset-photo"), exactly as a generate
-- compound is ai; a descriptive scene/sector
-- phrase around the signal is the same claim
-- symmetrically ("clinic-uploaded-photo",
-- "uploaded-treatment-room", "owner-uploaded-
-- interior", "uploaded-by-owner-interior" owner;
-- "ai-generated-interior", "generated-treatment-
-- image", "ai-created-photo", "generated-by-ai-
-- interior" ai, provider-<descriptive> ai,
-- brand-asset-<descriptive> brand); a single
-- UNKNOWN scene word is the same claim wherever
-- position disambiguates it as object
-- ("uploaded-observatory-photo", "owner-uploaded-
-- observatory", "uploaded-by-owner-observatory"
-- owner; "generated-observatory-image", "ai-
-- generated-observatory", "generated-by-ai-
-- observatory", "midjourney-observatory" ai,
-- glued/camel/spaced); an unknown-actor upload
-- ("uploaded-by-visitor/guest/customer/client/
-- staff/photographer/influencer/partner",
-- "visitor-uploaded-photo") is not an owner claim
-- and stays stock, an explicit ai/provider
-- generate with a guard-actor tail stays ai
-- ("midjourney-generated-by-visitor") while bare
-- "generated-by-visitor" stays stock, and stock +
-- bare-generated is ambiguous-safe stock; a
-- third-party/other actor upload/replace/
-- provided/supplied/photo compound ("third-party-
-- replaced-photo", "partner-uploaded-by-owner",
-- "contributor-brand-asset", "platform-generated-
-- photo", glued/camel/spaced/label) is stock,
-- never owner/brand and never bare-generated ai,
-- even beside upload/replace/owner words, while
-- an explicit ai/provider generate keeps ai; an
-- explicit owner replace compound ("owner-
-- replaced-photo", "replaced-by-owner", "owner
-- replacement image", "replace-with-owner-
-- photo") is owner, a structured brand replace
-- ("business-replaced-photo") is brand, an ai/
-- provider replace ("provider-replacement-image",
-- "replaced-by-provider") and provider creation
-- ("provider-created-photo") is ai, and an
-- unknown replace ("replaced-photo", "replaced-
-- by-velmora") is stock; an unknown named/role
-- actor in actor position ("replaced/uploaded-
-- by-<unknown>", "<unknown>-replaced/uploaded/
-- replacement", "swap by/with <unknown>",
-- "owner/brand/ai-replaced-by-<unknown>",
-- "<unknown>-brand-asset", role actors
-- concierge/stylist/editor/family/master/... in
-- actor position, glued/camel/spaced/label) is
-- stock, never owner/brand/ai, even beside an
-- explicit owner/brand/ai word, while a pure
-- explicit owner/brand/ai replace/upload, a
-- descriptive scene prefix/tail ("clinic-
-- uploaded-photo", "uploaded-by-clinic",
-- "uploaded-<scene>-photo", "family-room-
-- uploaded-photo") and an explicit ai/provider
-- generate guard tail keep their class; a
-- hyphenated multi-word role phrase (front-
-- desk-manager, duty-manager, head-chef,
-- guest-relations-manager, sales-manager,
-- front-desk-team, house-keeping-supervisor,
-- social-media-manager, property/clinic/salon/
-- restaurant/hotel-manager, glued/camel/
-- spaced/label) collapses to its person-role
-- head before the position grammar runs, so
-- actor position ("front-desk-manager-
-- uploaded-photo", "uploaded-by-front-desk-
-- manager", "house-keeping-supervisor-
-- uploaded-by-owner", "owner-replaced-by-
-- house-keeping-supervisor", "<role>-brand-
-- asset", "<role>-generated-by-ai") is stock,
-- never owner/brand/ai, even beside an explicit
-- owner/brand/ai word, while scene/guard
-- position keeps the head class ("owner-
-- uploaded-house-keeping-supervisor" owner,
-- "brand-asset-head-chef" brand, "ai-
-- generated-by-front-desk-manager" and
-- "generated-by-ai-front-desk-manager" ai,
-- "owner-uploaded-front-desk-manager" stock
-- exactly as "owner-uploaded-manager",
-- "customer-service-ai-generated-photo" ai);
-- a scene phrase with no person head (family-
-- room, master-suite, concierge-desk, front-
-- desk, house-keeping) is never collapsed; an
-- UNLISTED hyphenated compound carrying a token
-- outside scene/guard/known vocabulary
-- (wellness-barber, property-negotiator,
-- department-head, senior-optometrist,
-- zorvane-velmora) in actor position (subject
-- before upload/replace/swap/creation/generate,
-- a brand head or an explicit owner/brand/ai/
-- provider + signal; by/with/from/via/through/
-- using tail of one; brand-<compound>-asset;
-- glued/camel/spaced/label) is stock, never
-- owner/brand/ai, even beside an explicit
-- word, while an all-known descriptive scene
-- compound (family-room, treatment-room,
-- front-desk, sea-view-room, food-beverage,
-- house-keeping, customer-service/social-
-- media-ai-generated) and scene/guard position
-- ("owner-uploaded-<compound>" owner,
-- "uploaded-<compound>-photo" owner,
-- "brand-asset-<compound>" brand, "ai/provider-
-- generated-by-<compound>" and "generated-by-
-- ai-<compound>" ai) keep their class;
-- everything else with media is labelled stock (Sample
-- imagery, attribution exactly Licensed stock,
-- publish prompt Add your photo / Generate AI /
-- Publish stock); zero refs is none. Unknown
-- provider name alone, negation, human/user-made
-- and person/legit shapes are stock, never owner
-- and never inferred AI. pg_temp.kairo_explicit_ai
-- mirrors isExplicitAiValue and pg_temp.kairo_
-- explicit_upload mirrors explicitUploadClass in
-- domain token-for-token; both are dropped at the
-- end of this file. Attribution text alone never
-- yields owner/brand (claimed media_source upload
-- compound normalises owner/brand in domain; a
-- stock ref still wins over a claimed owner, and
-- zero refs is none, exactly as domain).
-- Idempotent: a rerun recomputes the same verdict
-- from the same refs (ai claim kept).
--
-- 0066-0101 are left byte-identical (applied-anywhere
-- status cannot be confirmed from the repo).
--
-- DEPLOY ORDER / GUARD: apply 0066 + 0067 + 0068 + 0069 +
-- 0070 + 0071 + 0072 + 0073 + 0074 + 0075 + 0076 +
-- 0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084 + 0085 + 0086 + 0087 + 0088 + 0089 + 0090 + 0091 + 0092 + 0093 + 0094 + 0095 + 0096 + 0097 + 0098 + 0099 + 0100 + 0101 + 0102
-- TOGETHER (range approved in scripts/start-api.mjs),
-- after a snapshot. Hybrid flag OFF is a separate
-- gate; this migration does not enable it.

alter table content_versions
  add column if not exists media_source text,
  add column if not exists media_attribution text;
alter table content_versions
  drop constraint if exists content_versions_media_source_check;
-- The wide check is (re)added AFTER the update below:
-- a claimed media_source token ("midjourney",
-- "generated") is evidence this migration reads, so
-- constraining before recomputing would fail on the
-- very rows it exists to normalise. The runner wraps
-- the file in one transaction, so a failed update
-- rolls the drop back too.

create or replace function pg_temp.kairo_provider_tail(canon text)
returns boolean language plpgsql immutable as $fn$
declare
  union_tokens text[] := ${arr(union)};
  tok text;
  model text;
  rest text;
begin
  foreach tok in array union_tokens loop
    if length(canon) > length(tok)
       and canon like tok || '%' then
      rest := substr(canon, length(tok) + 1);
      if rest ~ '${tailRegex}' then return true; end if;
      foreach model in array union_tokens loop
        if rest = model then return true; end if;
        if length(rest) > length(model)
           and rest like model || '%'
           and substr(rest, length(model) + 1)
             ~ '${tailRegex}' then
          return true;
        end if;
      end loop;
    end if;
  end loop;
  return false;
end
$fn$;

create or replace function pg_temp.kairo_token_slice(
  tokens text[], lo int, hi int)
returns text[] language plpgsql immutable as $fn$
declare
  out_tokens text[] := array[]::text[];
  i int;
begin
  if tokens is null or lo > hi then
    return out_tokens;
  end if;
  for i in lo .. hi loop
    if i >= 1
       and i <= coalesce(array_length(tokens, 1), 0) then
      out_tokens := out_tokens || tokens[i];
    end if;
  end loop;
  return out_tokens;
end
$fn$;

create or replace function
  pg_temp.kairo_strip_hyphen_label(tokens_in text[])
returns text[] language plpgsql immutable as $fn$
declare
  tokens text[] := tokens_in;
  label_heads text[] := ${arrCompact(hyphenLabelHeads)};
  exclude_tokens text[] :=
    ${arrCompact(hyphenModifierExclude)};
  media_tokens text[] := ${arrCompact(uploadMedia)};
  n int;
begin
  loop
    n := coalesce(array_length(tokens, 1), 0);
    if n >= 2
       and ((tokens[1] = 'media'
             and tokens[2] = 'source')
         or (tokens[1] = 'provider'
             and tokens[2] = 'name')
         or (tokens[1] = 'source'
             and tokens[2] = 'type')) then
      tokens := pg_temp.kairo_token_slice(tokens, 3, n);
      continue;
    end if;
    if n >= 2 and tokens[1] = any (label_heads) then
      tokens := pg_temp.kairo_token_slice(tokens, 2, n);
      continue;
    end if;
    if n >= 2 and tokens[1] = 'provider'
       and not (tokens[2] = any (exclude_tokens))
       and not (tokens[2] = any (media_tokens)) then
      tokens := pg_temp.kairo_token_slice(tokens, 2, n);
      continue;
    end if;
    return tokens;
  end loop;
end
$fn$;

create or replace function
  pg_temp.kairo_collapse_hyphen_role(tokens_in text[])
returns text[] language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_strip_hyphen_label(tokens_in);
  head_tokens text[] := ${arrCompact(hyphenHeads)};
  exclude_tokens text[] :=
    ${arrCompact(hyphenModifierExclude)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  out_tokens text[] := array[]::text[];
  n int;
  i int := 1;
  mods int;
  j int;
  head text;
  modifiers_ok boolean;
  collapsed boolean;
begin
  n := coalesce(array_length(tokens, 1), 0);
  while i <= n loop
    collapsed := false;
    for mods in reverse 3 .. 1 loop
      if i > 1 and tokens[i - 1] = 'brand'
         and tokens[i] in ('asset', 'assets',
           'library', 'gallery') then
        continue;
      end if;
      if i + mods > n then continue; end if;
      head := tokens[i + mods];
      if not (head = any (head_tokens)) then
        continue;
      end if;
      modifiers_ok := true;
      for j in i .. i + mods - 1 loop
        if not ((length(tokens[j]) >= 2
                 or tokens[j] = 'a')
            and not (tokens[j] = any (exclude_tokens))
            and not (tokens[j]
              = any (provider_tokens))) then
          modifiers_ok := false;
        end if;
      end loop;
      if not modifiers_ok then continue; end if;
      out_tokens := out_tokens || head;
      i := i + mods + 1;
      collapsed := true;
      exit;
    end loop;
    if not collapsed then
      out_tokens := out_tokens || tokens[i];
      i := i + 1;
    end if;
  end loop;
  return out_tokens;
end
$fn$;

create or replace function pg_temp.kairo_descriptive_tokens(
  value text)
returns text[] language plpgsql immutable as $fn$
declare
  camel text;
begin
  camel := regexp_replace(value,
    '([a-z0-9])([A-Z])', '\\1-\\2', 'g');
  camel := regexp_replace(camel,
    '([A-Z]+)([A-Z][a-z])', '\\1-\\2', 'g');
  return pg_temp.kairo_collapse_hyphen_role(
    coalesce(array(select t from
      regexp_split_to_table(lower(camel), '[^a-z0-9]+') t
      where t <> ''), array[]::text[]));
end
$fn$;

create or replace function
  pg_temp.kairo_strip_glued_label(canon_in text)
returns text language plpgsql immutable as $fn$
declare
  out_text text := canon_in;
  label text;
  stripped boolean;
begin
  loop
    stripped := false;
    foreach label in array array['mediasource',
        'providername', 'sourcetype', 'provenance',
        'attribution', 'source', 'origin',
        'credit'] loop
      if length(out_text) > length(label)
         and out_text like label || '%' then
        out_text := substr(out_text,
          length(label) + 1);
        stripped := true;
        exit;
      end if;
    end loop;
    if stripped then continue; end if;
    if out_text like 'provider%'
       and length(out_text) > length('provider')
       and substr(out_text, length('provider') + 1)
         !~ '^(replaced|replacement|created|generated|generate|uploaded|upload|photo|image|picture|media|asset|visual|artwork|video|file)' then
      out_text := substr(out_text,
        length('provider') + 1);
      continue;
    end if;
    return out_text;
  end loop;
end
$fn$;

create or replace function
  pg_temp.kairo_collapse_glued_role(canon_in text)
returns text language plpgsql immutable as $fn$
declare
  canon text :=
    pg_temp.kairo_strip_glued_label(canon_in);
  head_tokens text[] :=
    ${arrCompact(hyphenHeadsSorted)};
  boundary_tokens text[] :=
    ${arrCompact(hyphenBoundarySorted)};
  exclude_tokens text[] :=
    ${arrCompact(hyphenModifierExclude)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  round_no int;
  boundary_starts int[];
  i int;
  tok text;
  head text;
  head_at int;
  start_at int;
  modifier text;
  best_start int;
  best_head_at int;
  best_head text;
begin
  for round_no in 1 .. 4 loop
    boundary_starts := array[1];
    i := 1;
    while i <= length(canon) loop
      tok := null;
      foreach head in array boundary_tokens loop
        if substr(canon, i, length(head)) = head then
          tok := head;
          exit;
        end if;
      end loop;
      if tok is not null then
        boundary_starts := boundary_starts
          || (i + length(tok));
        i := i + length(tok);
      else
        i := i + 1;
      end if;
    end loop;
    best_start := null;
    best_head_at := null;
    best_head := null;
    i := 1;
    while i <= length(canon)
        and best_head is null loop
      head := null;
      foreach tok in array head_tokens loop
        if substr(canon, i, length(tok)) = tok then
          head := tok;
          exit;
        end if;
      end loop;
      if head is null then
        i := i + 1;
        continue;
      end if;
      head_at := i;
      if head_at > 1 then
        foreach start_at in array boundary_starts loop
          exit when start_at >= head_at;
          modifier := substr(canon, start_at,
            head_at - start_at);
          if start_at > 1
             and substr(canon, 1, start_at - 1)
               like '%brand'
             and modifier in ('asset', 'assets',
               'library', 'gallery') then
            continue;
          end if;
          if length(modifier) >= 3
             and not (modifier
               = any (exclude_tokens))
             and not (modifier
               = any (provider_tokens))
             and modifier !~ '^(owner|brand|ai|genai|provider|source|origin|stock|logo|template|placeholder)'
             and modifier !~ '(uploaded|upload|replaced|replacement|generated|created|rendered|provided|supplied|brandasset|mediasource|providername|source|origin|provider|owner|brand|genai|through|using|with|from|via|by)'
             and modifier !~ '^(assets|asset|library|gallery).+' then
            best_start := start_at;
            best_head_at := head_at;
            best_head := head;
            exit;
          end if;
        end loop;
      end if;
      i := i + length(head);
    end loop;
    if best_head is null then return canon; end if;
    canon := substr(canon, 1, best_start - 1)
      || best_head
      || substr(canon,
           best_head_at + length(best_head));
  end loop;
  return canon;
end
$fn$;

create or replace function
  pg_temp.kairo_collapsed_canonical(value text)
returns text language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
begin
  if coalesce(array_length(tokens, 1), 0) <> 1 then
    return coalesce(array_to_string(tokens, ''), '');
  end if;
  return pg_temp.kairo_collapse_glued_role(tokens[1]);
end
$fn$;

create or replace function pg_temp.kairo_descriptive_phrase(
  tokens text[], guard_tokens text[],
  allow_single_unknown boolean)
returns boolean language plpgsql immutable as $fn$
declare
  descriptive_tokens text[] := ${arrCompact(descriptive)};
  known_tokens text[] := ${arrCompact(descriptiveKnown)};
  person_tokens text[] := ${arrCompact(person)};
  tok text;
  n int;
  all_known boolean := true;
begin
  n := coalesce(array_length(tokens, 1), 0);
  if n = 0 or n > 6 then return false; end if;
  foreach tok in array tokens loop
    if tok = any (guard_tokens) then return false; end if;
    if tok = any (person_tokens)
       and not (tok = any (descriptive_tokens)) then
      return false;
    end if;
    if not (tok = any (known_tokens)
            or tok ~ '${versionRegex}') then
      all_known := false;
    end if;
  end loop;
  if all_known then return true; end if;
  if allow_single_unknown and n = 1 then
    return length(tokens[1]) >= 3;
  end if;
  if n < 2 then return false; end if;
  foreach tok in array tokens loop
    if not (tok = any (known_tokens)
            or tok ~ '${versionRegex}'
            or length(tok) >= 3) then
      return false;
    end if;
  end loop;
  return true;
end
$fn$;

create or replace function pg_temp.kairo_descriptive_prefix(
  tokens text[], allowed_tokens text[])
returns boolean language plpgsql immutable as $fn$
declare
  tok text;
begin
  if coalesce(array_length(tokens, 1), 0) = 0 then
    return true;
  end if;
  foreach tok in array tokens loop
    if not (tok = any (allowed_tokens)
            or tok ~ '${versionRegex}') then
      return false;
    end if;
  end loop;
  return true;
end
$fn$;

create or replace function pg_temp.kairo_descriptive_tail(
  tokens text[], kind text,
  allow_single_unknown boolean,
  allow_guard_actor boolean)
returns boolean language plpgsql immutable as $fn$
declare
  guard_tokens text[] := case when kind = 'ai'
    then ${arrCompact(descriptiveAiGuard)}
    else ${arrCompact(descriptiveGuard)} end;
  descriptive_tokens text[] := ${arrCompact(descriptive)};
  known_tokens text[] := ${arrCompact(descriptiveKnown)};
  person_tokens text[] := ${arrCompact(person)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  union_tokens text[] := ${arrCompact(union)};
  upload_actor_tokens text[] :=
    ${arrCompact(unknownUploadActors)};
  ai_actor_tokens text[] :=
    ${arrCompact(unknownAiActors)};
  guard_actor_tokens text[] :=
    ${arrCompact(unknownGuardActors)};
  prep_tokens text[] := array['by', 'from', 'via',
    'through', 'with', 'using'];
  n int;
  prep int := 0;
  i int;
  before_tokens text[];
  after_tokens text[];
  after_start int;
  tok text;
  place_ok boolean;
  actor_length int := 0;
  first_tok text;
  second_tok text;
  rest_tokens text[];
begin
  n := coalesce(array_length(tokens, 1), 0);
  if n = 0 then return true; end if;
  for i in 1 .. n loop
    if tokens[i] = any (prep_tokens) then
      prep := i;
      exit;
    end if;
  end loop;
  if prep = 0 then
    return pg_temp.kairo_descriptive_phrase(
      tokens, guard_tokens, allow_single_unknown);
  end if;
  before_tokens := pg_temp.kairo_token_slice(
    tokens, 1, prep - 1);
  after_start := prep + 1;
  while after_start <= n
    and tokens[after_start] in ('the', 'a', 'an') loop
    after_start := after_start + 1;
  end loop;
  after_tokens := pg_temp.kairo_token_slice(
    tokens, after_start, n);
  if coalesce(array_length(after_tokens, 1), 0) = 0 then
    return false;
  end if;
  if tokens[prep] in ('from', 'via') then
    place_ok := true;
    foreach tok in array after_tokens loop
      if not (tok = any (descriptive_tokens)
              or tok = any (known_tokens)
              or tok ~ '${versionRegex}')
         or tok = any (guard_tokens)
         or (tok = any (person_tokens)
             and not (tok = any (descriptive_tokens))) then
        place_ok := false;
      end if;
    end loop;
    if place_ok then
      return coalesce(
          array_length(before_tokens, 1), 0) = 0
        or pg_temp.kairo_descriptive_phrase(
          before_tokens, guard_tokens,
          allow_single_unknown);
    end if;
    if coalesce(array_length(after_tokens, 1), 0) >= 2
       and pg_temp.kairo_descriptive_phrase(
         after_tokens, guard_tokens, false) then
      return coalesce(
          array_length(before_tokens, 1), 0) = 0
        or pg_temp.kairo_descriptive_phrase(
          before_tokens, guard_tokens,
          allow_single_unknown);
    end if;
  end if;
  first_tok := after_tokens[1];
  second_tok := coalesce(after_tokens[2], '');
  if kind = 'upload' then
    if first_tok = any (upload_actor_tokens) then
      actor_length := 1;
    elsif (first_tok = 'account' and second_tok = 'owner')
       or (first_tok = 'end' and second_tok = 'user') then
      actor_length := 2;
    end if;
  else
    if first_tok = any (ai_actor_tokens)
       or first_tok = any (provider_tokens) then
      actor_length := 1;
    elsif (first_tok || second_tok) = any (union_tokens) then
      actor_length := 2;
    elsif allow_guard_actor
       and (first_tok = any (guard_actor_tokens)
            or (length(first_tok) >= 3
                and not (first_tok = any (guard_tokens))
                and not (first_tok
                  = any (person_tokens)))) then
      actor_length := 1;
    end if;
  end if;
  if actor_length = 0 then return false; end if;
  if coalesce(array_length(before_tokens, 1), 0) > 0
     and not pg_temp.kairo_descriptive_phrase(
       before_tokens, guard_tokens, true) then
    return false;
  end if;
  rest_tokens := pg_temp.kairo_token_slice(
    after_tokens, actor_length + 1,
    coalesce(array_length(after_tokens, 1), 0));
  if coalesce(array_length(rest_tokens, 1), 0) = 0 then
    return true;
  end if;
  if kind = 'ai'
     and (allow_guard_actor
          or first_tok in ('ai', 'genai')
          or first_tok = any (provider_tokens))
     and not exists (select 1 from unnest(rest_tokens) t
       where not (t = any (guard_actor_tokens))) then
    return true;
  end if;
  return pg_temp.kairo_descriptive_phrase(
    rest_tokens, guard_tokens, true);
end
$fn$;

create or replace function
  pg_temp.kairo_stock_ambiguous_generated(value text)
returns boolean language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  canon text := pg_temp.kairo_collapsed_canonical(value);
  provider_tokens text[] := ${arrCompact(providerTokens)};
  generate_tokens text[] := ${arrCompact(["generated", "generate", "generation", "generator", ...creationVerbs])};
  tok text;
  has_ai_claim boolean := false;
begin
  foreach tok in array tokens loop
    if tok in ('ai', 'genai')
       or tok = any (provider_tokens) then
      has_ai_claim := true;
    end if;
  end loop;
  if canon ~ '^(ai(generated|created|made|rendered|designed|crafted|produced|illustrated|drawn|painted)|genai)'
     or canon ~ '(generated|created|made|rendered)by(ai|genai)'
     or position('genai' in canon) > 0 then
    has_ai_claim := true;
  end if;
  foreach tok in array provider_tokens loop
    if length(tok) >= 5
       and position(tok in canon) > 0 then
      has_ai_claim := true;
    end if;
  end loop;
  if has_ai_claim then return false; end if;
  if 'stock' = any (tokens)
     and tokens && generate_tokens then
    return true;
  end if;
  return canon ~ '(stockgenerated|generatedstock|stockcreated|createdstock)';
end
$fn$;


create or replace function
  pg_temp.kairo_third_party_glued_word(word text)
returns boolean language plpgsql immutable as $fn$
declare
  actor_tokens text[] := ${arrCompact(thirdPartyActors)};
  glued_actor_tokens text[] :=
    ${arrCompact(thirdPartyGluedActors)};
  actor text;
  rest text;
begin
  if word = any (actor_tokens) then return true; end if;
  if word ~ '${thirdPartyGluedRegex}' then
    return true;
  end if;
  foreach actor in array actor_tokens loop
    if word like actor || '%'
       and length(word) > length(actor) then
      if actor = any (glued_actor_tokens) then
        return true;
      end if;
      rest := substr(word, length(actor) + 1);
      if length(rest) >= 3
         and rest !~ '${sceneCompoundVocabRegex}' then
        return true;
      end if;
    end if;
    if word like '%' || actor
       and length(word) - length(actor) >= 3 then
      return true;
    end if;
  end loop;
  return false;
end
$fn$;

create or replace function
  pg_temp.kairo_third_party_actor(value text)
returns boolean language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  actor_tokens text[] := ${arrCompact(thirdPartyActors)};
  canon text := pg_temp.kairo_collapsed_canonical(value);
  i int;
  n int;
begin
  n := coalesce(array_length(tokens, 1), 0);
  for i in 1 .. n loop
    if (tokens[i] = any (actor_tokens)
        and tokens[i] not in ('third', 'party'))
       or (tokens[i] = 'party' and i > 1
           and tokens[i - 1] in
             ('third', 'external', 'other',
              'outside')) then
      return true;
    end if;
  end loop;
  return canon ~ '${thirdPartyGluedRegex}';
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_scene_word(
  word text, kind text)
returns boolean language plpgsql immutable as $fn$
declare
  guard_tokens text[] := case when kind = 'ai'
    then ${arrCompact(descriptiveAiGuard)}
    else ${arrCompact(descriptiveGuard)} end;
  person_tokens text[] := ${arrCompact(person)};
  reachable boolean[];
  i int;
  tok text;
begin
  if word !~ '^[a-z]{3,}$'
     or word = any (guard_tokens)
     or word = any (person_tokens)
     or pg_temp.kairo_third_party_glued_word(word)
     or word ~ '(stock|logo|unknown|template|placeholder|unsplash|pexels|pixabay|shutterstock|getty|instagram|facebook|tiktok|youtube|canva|photoshop|upload|generated|created|replaced|replacement)'
     or word ~ '^(by|from|via|through|with|using)' then
    return false;
  end if;
  reachable := array_fill(false,
    array[length(word) + 1]);
  reachable[1] := true;
  for i in 0 .. length(word) - 1 loop
    if reachable[i + 1] then
      foreach tok in array person_tokens loop
        if substr(word, i + 1, length(tok)) = tok then
          reachable[i + length(tok) + 1] := true;
        end if;
      end loop;
    end if;
  end loop;
  return not reachable[length(word) + 1];
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_scene_glued_upload(
  canon text)
returns text language plpgsql immutable as $fn$
declare
  m text[];
  signal text;
  rest text;
begin
  m := regexp_match(canon,
    '^([a-z]*?)(?:reuploaded|uploaded|upload)by(${uploadActorAlt})([a-z]{3,})$');
  if m is not null
     and (m[1] = ''
          or m[1] ~ '${vocabRegex(uploadPrefixTokens)}')
     and pg_temp.kairo_unknown_scene_word(
       m[3], 'upload') then
    return case when m[2]
        ~ '(brand|business|company|merchant)$'
      then 'brand' else 'owner' end;
  end if;
  m := regexp_match(canon,
    '^brand(?:asset|assets|library|gallery)([a-z]{3,})$');
  if m is not null
     and pg_temp.kairo_unknown_scene_word(
       m[1], 'upload') then
    return 'brand';
  end if;
  signal := case
    when canon like 'reuploaded%' then 'reuploaded'
    when canon like 'uploaded%' then 'uploaded'
    when canon like 'uploading%' then 'uploading'
    when canon like 'reupload%' then 'reupload'
    when canon like 'upload%' then 'upload' end;
  if signal is not null then
    rest := substr(canon, length(signal) + 1);
    m := regexp_match(rest,
      '^(?:from|via)([a-z]{3,})$');
    if m is not null then rest := m[1]; end if;
    m := regexp_match(rest,
      '^([a-z]{3,})(?:${sceneSuffixAlt})$');
    if m is not null
       and pg_temp.kairo_unknown_scene_word(
         m[1], 'upload') then
      return 'owner';
    end if;
    m := regexp_match(rest,
      '^([a-z]{3,})(?:photo|image|picture|media)?by(${uploadActorAlt})$');
    if m is not null
       and pg_temp.kairo_unknown_scene_word(
         m[1], 'upload') then
      return case when m[2]
          ~ '(brand|business|company|merchant)$'
        then 'brand' else 'owner' end;
    end if;
  end if;
  m := regexp_match(canon,
    '^(${uploadPrefixAlt})(?:${uploadSignalAlt})([a-z]{3,})$');
  if m is not null
     and pg_temp.kairo_unknown_scene_word(
       m[2], 'upload') then
    return case when m[1]
        ~ '(brand|business|company|merchant)'
      then 'brand' else 'owner' end;
  end if;
  return null;
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_scene_glued_ai(
  canon text)
returns boolean language plpgsql immutable as $fn$
declare
  provider_tokens text[] := ${arrCompact(providerTokens)};
  guard_actor_tokens text[] :=
    ${arrCompact(unknownGuardActors)};
  human_prefix_tokens text[] :=
    ${arrCompact(unknownHumanPrefix)};
  non_scene_tokens text[] :=
    ${arrCompact(unknownNonScene)};
  provider text;
  rest text;
  m text[];
  signal text;
begin
  foreach provider in array provider_tokens loop
    if length(provider) >= 3
       and length(canon) > length(provider)
       and canon like provider || '%' then
      rest := substr(canon, length(provider) + 1);
      if pg_temp.kairo_unknown_scene_word(
          rest, 'ai')
         and not (rest = any (non_scene_tokens)) then
        return true;
      end if;
      m := regexp_match(rest,
        '^(?:generated|created|made|rendered|produced|crafted|designed)([a-z]{3,})$');
      if m is not null
         and pg_temp.kairo_unknown_scene_word(
           m[1], 'ai')
         and not (m[1] = any (non_scene_tokens)) then
        return true;
      end if;
      if rest ~ '^(?:generated|created|made|rendered)by(${guardActorAlt})$' then
        return true;
      end if;
      m := regexp_match(rest,
        '^(?:generated|created|made|rendered)by([a-z]{3,})$');
      if m is not null
         and pg_temp.kairo_unknown_scene_word(
           m[1], 'ai') then
        return true;
      end if;
      if rest ~ '^by(${guardActorAlt})$' then
        return true;
      end if;
    end if;
  end loop;
  m := regexp_match(canon,
    '^(?:generated|created|made|rendered|produced|crafted|designed)by(?:${aiActorAlt})([a-z]{3,})$');
  if m is not null
     and (pg_temp.kairo_unknown_scene_word(m[1], 'ai')
          or m[1] = any (guard_actor_tokens)) then
    return true;
  end if;
  foreach provider in array provider_tokens loop
    if length(provider) >= 3 then
      foreach rest in array array['generatedby',
          'createdby', 'madeby', 'renderedby',
          'producedby', 'craftedby', 'designedby'] loop
        if canon like rest || provider || '%'
           and length(canon)
             > length(rest) + length(provider) then
          signal := substr(canon,
            length(rest) + length(provider) + 1);
          if pg_temp.kairo_unknown_scene_word(
               signal, 'ai')
             or signal = any (guard_actor_tokens) then
            return true;
          end if;
        end if;
      end loop;
    end if;
  end loop;
  m := regexp_match(canon,
    '^(?:synthetic|diffusion|generative)([a-z]{3,})$');
  if m is not null
     and pg_temp.kairo_unknown_scene_word(
       m[1], 'ai')
     and not (m[1] = any (non_scene_tokens)) then
    return true;
  end if;
  signal := case
    when canon like 'generated%' then 'generated'
    when canon like 'generate%' then 'generate' end;
  if signal is not null then
    rest := substr(canon, length(signal) + 1);
    m := regexp_match(rest,
      '^(?:from|via)([a-z]{3,})$');
    if m is not null then rest := m[1]; end if;
    m := regexp_match(rest,
      '^([a-z]{3,})(?:${sceneSuffixAlt})$');
    if m is not null
       and pg_temp.kairo_unknown_scene_word(
         m[1], 'ai') then
      return true;
    end if;
    m := regexp_match(rest,
      '^([a-z]{3,})(?:photo|image|picture|media)?by(?:${aiActorAlt})$');
    if m is not null
       and pg_temp.kairo_unknown_scene_word(
         m[1], 'ai') then
      return true;
    end if;
    foreach provider in array provider_tokens loop
      if length(provider) >= 3
         and rest like '%by' || provider then
        signal := substr(rest, 1,
          length(rest) - length(provider) - 2);
        signal := regexp_replace(signal,
          '(photo|image|picture|media)$', '');
        if pg_temp.kairo_unknown_scene_word(
            signal, 'ai') then
          return true;
        end if;
      end if;
    end loop;
  end if;
  m := regexp_match(canon,
    '^(${aiPrefixAlt})generated([a-z]{3,})$');
  if m is not null
     and not (m[1] = any (human_prefix_tokens))
     and pg_temp.kairo_unknown_scene_word(
       m[2], 'ai') then
    return true;
  end if;
  return false;
end
$fn$;

create or replace function pg_temp.kairo_descriptive_upload(
  value text)
returns text language plpgsql immutable as $fn$
declare
  canon text := pg_temp.kairo_collapsed_canonical(value);
  has_signal boolean :=
    position('upload' in canon) > 0;
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  n int;
  guard_tokens text[] := ${arrCompact(descriptiveGuard)};
  union_tokens text[] := ${arrCompact(union)};
  creation_tokens text[] := ${arrCompact(creationVerbs)};
  signal_tokens text[] := ${arrCompact(uploadSignal)};
  prefix_tokens text[] := ${arrCompact(uploadPrefixTokens)};
  brand_context_tokens text[] := ${arrCompact(brandContext)};
  tok text;
  i int;
  signal int := 0;
  rest_tokens text[];
  tail_tokens text[];
  prep int := 0;
  actor_tokens text[];
  upload_actor_tokens text[] :=
    ${arrCompact(unknownUploadActors)};
  prefix_tokens_slice text[];
  tail_actor text;
  tail_prep int := 0;
begin
  if canon ~ '${brandDescriptiveVocabRegex}' then
    if position('brand' in canon) > 0
       and (has_signal
            or position('asset' in canon) > 0
            or canon ~ '${brandContextRegex}'
            or canon ~ '${mediaRegex}'
            or canon ~ '${descriptiveRegex}') then
      return 'brand';
    end if;
    if has_signal and canon ~ '${brandActorRegex}' then
      return 'brand';
    end if;
  end if;
  if has_signal
     and canon ~ '${ownerDescriptiveVocabRegex}' then
    return 'owner';
  end if;
  n := coalesce(array_length(tokens, 1), 0);
  if n = 1 then
    return pg_temp.kairo_unknown_scene_glued_upload(
      canon);
  end if;
  if n < 2 or n > 8 then return null; end if;
  foreach tok in array tokens loop
    if tok = any (guard_tokens)
       or tok = any (union_tokens)
       or tok = any (creation_tokens) then
      return null;
    end if;
  end loop;
  for i in 1 .. n loop
    if tokens[i] = any (signal_tokens) then
      signal := i;
      exit;
    end if;
  end loop;
  if 'brand' = any (tokens) then
    if signal > 0 then
      if pg_temp.kairo_descriptive_prefix(
           pg_temp.kairo_token_slice(
             tokens, 1, signal - 1), prefix_tokens)
         and pg_temp.kairo_descriptive_tail(
           pg_temp.kairo_token_slice(
             tokens, signal + 1, n), 'upload',
           signal > 1, false) then
        return 'brand';
      end if;
      return null;
    end if;
    rest_tokens := array[]::text[];
    foreach tok in array tokens loop
      if tok <> 'brand' then
        rest_tokens := rest_tokens || tok;
      end if;
    end loop;
    if coalesce(array_length(rest_tokens, 1), 0) > 0
       and (rest_tokens && array['asset', 'assets']
            or rest_tokens && brand_context_tokens
            or pg_temp.kairo_descriptive_phrase(
              rest_tokens, guard_tokens, false)) then
      return 'brand';
    end if;
    return null;
  end if;
  if signal = 0 then return null; end if;
  prefix_tokens_slice := pg_temp.kairo_token_slice(
    tokens, 1, signal - 1);
  tail_tokens := pg_temp.kairo_token_slice(
    tokens, signal + 1, n);
  for i in 1 .. coalesce(
      array_length(tail_tokens, 1), 0) loop
    if tail_tokens[i] in ('by', 'from', 'via',
        'through', 'with', 'using') then
      tail_prep := i;
      exit;
    end if;
  end loop;
  if tail_prep > 0 then
    for i in tail_prep + 1 .. coalesce(
        array_length(tail_tokens, 1), 0) loop
      if tail_tokens[i] not in ('the', 'a', 'an') then
        tail_actor := tail_tokens[i];
        exit;
      end if;
    end loop;
  end if;
  if not pg_temp.kairo_descriptive_prefix(
       prefix_tokens_slice, prefix_tokens)
     and not (tail_actor is not null
       and tail_actor = any (upload_actor_tokens)
       and pg_temp.kairo_descriptive_phrase(
         prefix_tokens_slice, guard_tokens, true)) then
    return null;
  end if;
  if not pg_temp.kairo_descriptive_tail(
       tail_tokens, 'upload', signal > 1, false) then
    return null;
  end if;
  for i in 1 .. coalesce(
      array_length(tail_tokens, 1), 0) loop
    if tail_tokens[i] in ('by', 'from', 'via',
        'through', 'with', 'using') then
      prep := i;
      exit;
    end if;
  end loop;
  actor_tokens := case when prep > 0
    then pg_temp.kairo_token_slice(
      tail_tokens, prep + 1, prep + 2)
    else array[]::text[] end;
  if pg_temp.kairo_token_slice(
       tokens, 1, signal - 1)
       && array['business', 'company', 'merchant']
     or actor_tokens
       && array['business', 'company', 'merchant'] then
    return 'brand';
  end if;
  return 'owner';
end
$fn$;

create or replace function pg_temp.kairo_descriptive_ai(
  value text)
returns boolean language plpgsql immutable as $fn$
declare
  canon text := pg_temp.kairo_collapsed_canonical(value);
  provider_tokens text[] := ${arrCompact(providerTokens)};
  glued_vocab text[] := ${arrCompact(gluedAiVocab)};
  signal_words text[] := array['ai', 'genai',
    'generative', 'generated', 'generate',
    'generation', 'generator', 'synthetic',
    'diffusion'];
  tok text;
  rest text;
  guard_segment_tokens text[] :=
    ${arrCompact(guardSegmentWords)};
  explicit_ai_segment boolean :=
    canon ~ '(ai|genai)(generated|created|made|rendered|designed|crafted|produced)'
    or canon ~ '(generated|created|made|rendered)by(ai|genai)';
  rest0 boolean[];
  rest1 boolean[];
  reachable00 boolean[];
  reachable01 boolean[];
  reachable10 boolean[];
  reachable11 boolean[];
  i int;
  has int;
  guard_state int;
  word text;
  digits text;
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  n int;
  guard_tokens text[] := ${arrCompact(descriptiveAiGuard)};
  prefix_tokens text[] := ${arrCompact(aiPrefixTokens)};
  creation_tokens text[] := ${arrCompact(creationVerbs)};
  signal_tokens text[] := ${arrCompact(aiFamily)};
  provider_index int := 0;
  has_ai_word boolean;
  signal int := 0;
  ai_index int := 0;
  before_tokens text[];
  after_tokens text[];
  before_ok boolean;
  tail_tokens text[];
  guard_actor_tokens text[] :=
    ${arrCompact(unknownGuardActors)};
  human_prefix_tokens text[] :=
    ${arrCompact(unknownHumanPrefix)};
  non_scene_tokens text[] :=
    ${arrCompact(unknownNonScene)};
  explicit_signal boolean := false;
  allow_guard_actor boolean := false;
begin
  foreach tok in array provider_tokens loop
    if length(tok) >= 3
       and length(canon) > length(tok)
       and canon like tok || '%' then
      rest := substr(canon, length(tok) + 1);
      rest0 := array_fill(false,
        array[length(rest) + 1]);
      rest1 := array_fill(false,
        array[length(rest) + 1]);
      rest0[1] := true;
      for i in 0 .. length(rest) - 1 loop
        for guard_state in 0 .. 1 loop
          if (guard_state = 0 and rest0[i + 1])
             or (guard_state = 1 and rest1[i + 1]) then
            foreach word in array glued_vocab loop
              if substr(rest, i + 1, length(word))
                  = word then
                if guard_state = 1
                   or word
                     = any (guard_segment_tokens) then
                  rest1[i + length(word) + 1] := true;
                else
                  rest0[i + length(word) + 1] := true;
                end if;
              end if;
            end loop;
            digits := (regexp_match(
              substr(rest, i + 1), '^[0-9]+'))[1];
            if digits is not null then
              if guard_state = 1 then
                rest1[i + length(digits) + 1] := true;
              else
                rest0[i + length(digits) + 1] := true;
              end if;
            end if;
          end if;
        end loop;
      end loop;
      if (rest0[length(rest) + 1]
          or (rest1[length(rest) + 1]
              and explicit_ai_segment))
         and rest !~ '(${descriptiveAiHardRejectAlt})' then
        return true;
      end if;
    end if;
  end loop;
  reachable00 := array_fill(false,
    array[length(canon) + 1]);
  reachable01 := array_fill(false,
    array[length(canon) + 1]);
  reachable10 := array_fill(false,
    array[length(canon) + 1]);
  reachable11 := array_fill(false,
    array[length(canon) + 1]);
  reachable00[1] := true;
  for i in 0 .. length(canon) - 1 loop
    for has in 0 .. 1 loop
      for guard_state in 0 .. 1 loop
        if (has = 0 and guard_state = 0
              and reachable00[i + 1])
           or (has = 0 and guard_state = 1
              and reachable01[i + 1])
           or (has = 1 and guard_state = 0
              and reachable10[i + 1])
           or (has = 1 and guard_state = 1
              and reachable11[i + 1]) then
          foreach word in array glued_vocab loop
            if substr(canon, i + 1, length(word))
                = word then
              if (has = 1
                    or word = any (signal_words))
                 and (guard_state = 1
                    or word
                      = any (guard_segment_tokens)) then
                reachable11[i + length(word) + 1]
                  := true;
              elsif has = 1
                 or word = any (signal_words) then
                reachable10[i + length(word) + 1]
                  := true;
              elsif guard_state = 1
                 or word
                   = any (guard_segment_tokens) then
                reachable01[i + length(word) + 1]
                  := true;
              else
                reachable00[i + length(word) + 1]
                  := true;
              end if;
            end if;
          end loop;
          digits := (regexp_match(
            substr(canon, i + 1), '^[0-9]+'))[1];
          if digits is not null then
            if has = 1 and guard_state = 1 then
              reachable11[i + length(digits) + 1]
                := true;
            elsif has = 1 then
              reachable10[i + length(digits) + 1]
                := true;
            elsif guard_state = 1 then
              reachable01[i + length(digits) + 1]
                := true;
            else
              reachable00[i + length(digits) + 1]
                := true;
            end if;
          end if;
        end if;
      end loop;
    end loop;
  end loop;
  if (reachable10[length(canon) + 1]
      or (reachable11[length(canon) + 1]
          and explicit_ai_segment))
     and canon !~ '^(our|your|we|you|my)(ai|genai|generated|created|made|rendered)'
     and canon !~ '(${descriptiveAiHardRejectAlt})' then
    return true;
  end if;
  n := coalesce(array_length(tokens, 1), 0);
  if n = 1
     and pg_temp.kairo_unknown_scene_glued_ai(canon) then
    return true;
  end if;
  if n < 2 or n > 8 then return false; end if;
  for i in 1 .. n loop
    if tokens[i] = any (provider_tokens)
       and tokens[i] not in ('synthetic',
         'machinegenerated', 'digitallygenerated',
         'computergenerated') then
      provider_index := i;
      exit;
    end if;
  end loop;
  has_ai_word := tokens && array['ai', 'genai'];
  foreach tok in array tokens loop
    if tok = any (guard_tokens)
       and not ((has_ai_word or provider_index > 0)
         and tok = any (guard_actor_tokens)) then
      return false;
    end if;
  end loop;
  if not has_ai_word and provider_index = 0
     and tokens && human_prefix_tokens
     and not (tokens[1] = 'generated'
       and tokens[2] in ('by', 'from', 'via',
         'through', 'with', 'using')) then
    return false;
  end if;
  for i in 1 .. n loop
    if tokens[i] = any (signal_tokens) then
      signal := i;
      exit;
    end if;
  end loop;
  if signal > 0 then
    explicit_signal := tokens[signal] in
      ('ai', 'genai', 'generative', 'synthetic',
       'diffusion');
    allow_guard_actor := explicit_signal
      or pg_temp.kairo_token_slice(
           tokens, 1, signal - 1)
         && array['ai', 'genai']
      or pg_temp.kairo_token_slice(
           tokens, 1, signal - 1)
         && provider_tokens;
    if pg_temp.kairo_descriptive_prefix(
         pg_temp.kairo_token_slice(
           tokens, 1, signal - 1), prefix_tokens)
       and not (n = signal + 1
         and tokens[signal + 1]
           = any (non_scene_tokens))
       and pg_temp.kairo_descriptive_tail(
         pg_temp.kairo_token_slice(
           tokens, signal + 1, n), 'ai',
         signal > 1 or explicit_signal,
         allow_guard_actor) then
      return true;
    end if;
    if not has_ai_word and provider_index = 0 then
      return false;
    end if;
  end if;
  if has_ai_word then
    for i in 1 .. n loop
      if tokens[i] in ('ai', 'genai') then
        ai_index := i;
        exit;
      end if;
    end loop;
    before_tokens := pg_temp.kairo_token_slice(
      tokens, 1, ai_index - 1);
    after_tokens := pg_temp.kairo_token_slice(
      tokens, ai_index + 1, n);
    before_ok := coalesce(
        array_length(before_tokens, 1), 0) = 0
      or pg_temp.kairo_descriptive_prefix(
        before_tokens, prefix_tokens)
      or pg_temp.kairo_descriptive_phrase(
        before_tokens, guard_tokens, true)
      or (coalesce(array_length(before_tokens, 1), 0) >= 2
        and before_tokens[1] = any (creation_tokens)
        and before_tokens[2] in ('by', 'from', 'via',
          'through', 'with', 'using')
        and not exists (select 1 from unnest(
          pg_temp.kairo_token_slice(before_tokens, 3,
            coalesce(array_length(before_tokens, 1), 0))) t
          where t not in ('the', 'a', 'an')));
    if not before_ok then return false; end if;
    if coalesce(array_length(after_tokens, 1), 0) = 0 then
      return not (coalesce(
          array_length(before_tokens, 1), 0) >= 2
        and before_tokens[1] = any (creation_tokens));
    end if;
    tail_tokens := case when after_tokens[1]
        = any (creation_tokens)
        or after_tokens[1] = any (signal_tokens)
      then pg_temp.kairo_token_slice(
        after_tokens, 2,
        coalesce(array_length(after_tokens, 1), 0))
      else after_tokens end;
    return coalesce(array_length(tail_tokens, 1), 0) = 0
      or pg_temp.kairo_descriptive_tail(
        tail_tokens, 'ai', true, true);
  end if;
  if provider_index > 0 then
    before_tokens := pg_temp.kairo_token_slice(
      tokens, 1, provider_index - 1);
    after_tokens := pg_temp.kairo_token_slice(
      tokens, provider_index + 1, n);
    before_ok := coalesce(
        array_length(before_tokens, 1), 0) = 0
      or pg_temp.kairo_descriptive_prefix(
        before_tokens, prefix_tokens)
      or pg_temp.kairo_descriptive_phrase(
        before_tokens, guard_tokens, true)
      or (coalesce(array_length(before_tokens, 1), 0) >= 2
        and before_tokens[1] = any (creation_tokens)
        and before_tokens[2] in ('by', 'from', 'via',
          'through', 'with', 'using')
        and not exists (select 1 from unnest(
          pg_temp.kairo_token_slice(before_tokens, 3,
            coalesce(array_length(before_tokens, 1), 0))) t
          where t not in ('the', 'a', 'an')));
    if not before_ok then return false; end if;
    if coalesce(array_length(after_tokens, 1), 0) = 0 then
      return not (coalesce(
          array_length(before_tokens, 1), 0) >= 2
        and before_tokens[1] = any (creation_tokens));
    end if;
    tail_tokens := case when after_tokens[1]
        = any (creation_tokens)
        or after_tokens[1] = any (signal_tokens)
      then pg_temp.kairo_token_slice(
        after_tokens, 2,
        coalesce(array_length(after_tokens, 1), 0))
      else after_tokens end;
    if coalesce(array_length(tail_tokens, 1), 0) = 1
       and tail_tokens[1] = any (non_scene_tokens) then
      return false;
    end if;
    return coalesce(array_length(tail_tokens, 1), 0) = 0
      or pg_temp.kairo_descriptive_tail(
        tail_tokens, 'ai', true, true);
  end if;
  return false;
end
$fn$;


create or replace function
  pg_temp.kairo_replace_tail(tail text)
returns boolean language plpgsql immutable as $fn$
begin
  if tail = '' then return true; end if;
  if pg_temp.kairo_third_party_glued_word(tail) then
    return false;
  end if;
  if tail ~ '${replaceVocabRegex}' then
    return true;
  end if;
  return pg_temp.kairo_unknown_scene_word(
    tail, 'upload');
end
$fn$;

create or replace function
  pg_temp.kairo_replace_prefix(prefix text)
returns boolean language plpgsql immutable as $fn$
begin
  if prefix = '' then return true; end if;
  if pg_temp.kairo_third_party_glued_word(prefix) then
    return false;
  end if;
  if prefix ~ '${replacePrefixVocabRegex}' then
    return true;
  end if;
  return pg_temp.kairo_unknown_scene_word(
    prefix, 'upload');
end
$fn$;

create or replace function
  pg_temp.kairo_replace_token_class(tokens text[])
returns text language plpgsql immutable as $fn$
declare
  signal_tokens text[] := ${arrCompact(replaceSignals)};
  actor_tokens text[] := ${arrCompact(thirdPartyActors)};
  guard_tokens text[] := ${arrCompact(descriptiveGuard)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  creation_tokens text[] := ${arrCompact(creationVerbs)};
  media_tokens text[] := ${arrCompact(uploadMedia)};
  descriptive_tokens text[] := ${arrCompact(descriptive)};
  person_tokens text[] := ${arrCompact(person)};
  known_tokens text[] := ${arrCompact(replaceKnownTokens)};
  owner_actor_tokens text[] :=
    ${arrCompact(replaceOwnerActors)};
  brand_actor_tokens text[] :=
    ${arrCompact(replaceBrandActors)};
  n int;
  i int;
  has_ai boolean := false;
  has_brand boolean;
  has_owner boolean := false;
  unknown_count int := 0;
  tok text;
begin
  n := coalesce(array_length(tokens, 1), 0);
  if n < 2 or n > 8 then return null; end if;
  if not (tokens && signal_tokens) then
    return null;
  end if;
  for i in 1 .. n loop
    if (tokens[i] = any (actor_tokens)
        and tokens[i] not in ('third', 'party'))
       or (tokens[i] = any (guard_tokens)
           and not (tokens[i] = 'party' and i > 1
                    and tokens[i - 1] = 'first')) then
      return null;
    end if;
  end loop;
  if tokens && array['ai', 'genai', 'generated',
       'generate']
     or tokens && provider_tokens then
    has_ai := true;
  end if;
  for i in 1 .. n loop
    if tokens[i] in ('provider', 'providers')
       and ((i < n and tokens[i + 1]
              = any (signal_tokens))
            or (i > 1 and tokens[i - 1]
              = any (signal_tokens))
            or (i > 1 and tokens[i - 1] in
              ('by', 'with', 'from'))
            or (i < n and tokens[i + 1]
              = any (media_tokens))) then
      has_ai := true;
    end if;
    if (tokens[i] = 'account' and i < n
        and tokens[i + 1] = 'owner')
       or (tokens[i] = 'end' and i < n
        and tokens[i + 1] = 'user')
       or (tokens[i] = 'first' and i < n
        and tokens[i + 1] = 'party') then
      has_owner := true;
    end if;
  end loop;
  has_brand := tokens && brand_actor_tokens;
  if tokens && owner_actor_tokens then
    has_owner := true;
  end if;
  if not has_ai and not has_brand and not has_owner then
    return null;
  end if;
  if not has_ai and tokens && creation_tokens then
    return null;
  end if;
  foreach tok in array tokens loop
    if not (tok = any (known_tokens)
            or tok ~ '${versionRegex}') then
      unknown_count := unknown_count + 1;
      if length(tok) < 3
         or (tok = any (person_tokens)
             and not (tok
               = any (descriptive_tokens))) then
        return null;
      end if;
    end if;
  end loop;
  if unknown_count > 2 then return null; end if;
  return case when has_ai then 'ai'
    when has_brand then 'brand' else 'owner' end;
end
$fn$;

create or replace function
  pg_temp.kairo_glued_replace_class(canon_in text)
returns text language plpgsql immutable as $fn$
declare
  canon text := canon_in;
  label text;
  rest text;
  signal text;
  has_signal boolean;
  actor text;
  m text[];
  found_ai boolean := false;
  found_brand boolean := false;
  found_owner boolean := false;
  ai_actor_tokens text[] := ${arrCompact([...replaceAiActors, ...providerTokens.filter((t) => t.length >= 3)])};
  brand_actor_tokens text[] :=
    ${arrCompact(replaceBrandActors)};
  owner_actor_tokens text[] :=
    ${arrCompact(replaceOwnerActors)};
  signal_tokens text[] := ${arrCompact(replaceSignals)};
begin
  if pg_temp.kairo_third_party_actor(canon_in) then
    return null;
  end if;
  if canon !~ '(${replaceSignalAlt})' then
    return null;
  end if;
  foreach label in array array['mediasource',
      'providername', 'source', 'provider',
      'origin'] loop
    if canon like label || '%' then
      rest := substr(canon, length(label) + 1);
      has_signal := false;
      foreach signal in array signal_tokens loop
        if position(signal in rest) > 0 then
          has_signal := true;
        end if;
      end loop;
      if has_signal
         and not (label = 'provider'
           and rest !~ '^(owners|owner|users|user|admin|brand|business|company|merchant)'
           and rest !~ '^(${replaceSignalAlt})(by|with|from)(owners|owner|users|user|admin|brand|business|company|merchant)') then
        canon := rest;
      end if;
    end if;
  end loop;
  foreach actor in array ai_actor_tokens loop
    m := regexp_match(canon,
      '^([a-z]*?)(' || actor
      || ')(?:${replaceMediaAlt})?'
      || '(${replaceSignalAlt})([a-z0-9]*)$');
    if m is not null
       and pg_temp.kairo_replace_prefix(m[1])
       and pg_temp.kairo_replace_tail(m[4]) then
      found_ai := true;
    end if;
    m := regexp_match(canon,
      '^([a-z]*?)(${replaceSignalAlt})'
      || '(?:by|with|from)?(' || actor
      || ')([a-z0-9]*)$');
    if m is not null
       and pg_temp.kairo_replace_prefix(m[1])
       and pg_temp.kairo_replace_tail(m[4]) then
      found_ai := true;
    end if;
  end loop;
  foreach actor in array brand_actor_tokens loop
    m := regexp_match(canon,
      '^([a-z]*?)(' || actor
      || ')(?:${replaceMediaAlt})?'
      || '(${replaceSignalAlt})([a-z0-9]*)$');
    if m is not null
       and pg_temp.kairo_replace_prefix(m[1])
       and pg_temp.kairo_replace_tail(m[4]) then
      found_brand := true;
    end if;
    m := regexp_match(canon,
      '^([a-z]*?)(${replaceSignalAlt})'
      || '(?:by|with|from)?(' || actor
      || ')([a-z0-9]*)$');
    if m is not null
       and pg_temp.kairo_replace_prefix(m[1])
       and pg_temp.kairo_replace_tail(m[4]) then
      found_brand := true;
    end if;
  end loop;
  foreach actor in array owner_actor_tokens loop
    m := regexp_match(canon,
      '^([a-z]*?)(' || actor
      || ')(?:${replaceMediaAlt})?'
      || '(${replaceSignalAlt})([a-z0-9]*)$');
    if m is not null
       and pg_temp.kairo_replace_prefix(m[1])
       and pg_temp.kairo_replace_tail(m[4]) then
      found_owner := true;
    end if;
    m := regexp_match(canon,
      '^([a-z]*?)(${replaceSignalAlt})'
      || '(?:by|with|from)?(' || actor
      || ')([a-z0-9]*)$');
    if m is not null
       and pg_temp.kairo_replace_prefix(m[1])
       and pg_temp.kairo_replace_tail(m[4]) then
      found_owner := true;
    end if;
  end loop;
  return case when found_ai then 'ai'
    when found_brand then 'brand'
    when found_owner then 'owner' end;
end
$fn$;

create or replace function
  pg_temp.kairo_replace_class(value text)
returns text language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  n int;
  token_class text;
  mapped text[];
  creation_tokens text[] := ${arrCompact(creationVerbs)};
  canon text;
  glued text;
  verb text;
begin
  if pg_temp.kairo_third_party_actor(value) then
    return null;
  end if;
  n := coalesce(array_length(tokens, 1), 0);
  token_class :=
    pg_temp.kairo_replace_token_class(tokens);
  if token_class is not null then
    return token_class;
  end if;
  if tokens && array['provider', 'providers']
     and tokens && creation_tokens then
    mapped := array(select case
      when t = any (creation_tokens) then 'replaced'
      else t end from unnest(tokens) t);
    if pg_temp.kairo_replace_token_class(mapped)
        = 'ai' then
      return 'ai';
    end if;
  end if;
  if n = 1 then
    canon := pg_temp.kairo_collapsed_canonical(value);
    glued := pg_temp.kairo_glued_replace_class(canon);
    if glued is not null then return glued; end if;
    if position('provider' in canon) > 0 then
      foreach verb in array creation_tokens loop
        if position(verb in canon) > 0
           and pg_temp.kairo_glued_replace_class(
             replace(canon, verb, 'replaced'))
             = 'ai' then
          return 'ai';
        end if;
      end loop;
    end if;
  end if;
  return null;
end
$fn$;

create or replace function
  pg_temp.kairo_third_party_stock_ai(value text)
returns boolean language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  canon text := pg_temp.kairo_collapsed_canonical(value);
  signal_tokens text[] := ${arrCompact(replaceSignals)};
  generate_tokens text[] := ${arrCompact(["generated", "generate", "generation", "generator", ...creationVerbs])};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  has_replace boolean;
  has_generate boolean;
  explicit_generate boolean := false;
  explicit_ai boolean;
  provider text;
begin
  if not pg_temp.kairo_third_party_actor(value) then
    return false;
  end if;
  has_replace := tokens && signal_tokens
    or canon ~ '(?:${thirdPartyActorAlt})(?:${replaceSignalAlt})|(?:${replaceSignalAlt})(?:by|with|from)(?:${thirdPartyActorAlt})';
  has_generate := tokens && generate_tokens
    or canon ~ '(?:${thirdPartyActorAlt})(?:generated|created|made|rendered)|(?:generated|created|made|rendered)by(?:${thirdPartyActorAlt})';
  if not has_replace and not has_generate then
    return false;
  end if;
  if (tokens && array['ai', 'genai', 'generative',
        'synthetic', 'diffusion']
      or tokens && provider_tokens)
     and tokens && generate_tokens then
    explicit_generate := true;
  end if;
  if canon ~ '(ai|genai)(generated|created|made|rendered)'
     or canon ~ '(generated|created|made|rendered)by(ai|genai)' then
    explicit_generate := true;
  end if;
  foreach provider in array provider_tokens loop
    if length(provider) >= 3
       and (position(provider || 'generated'
              in canon) > 0
            or position(provider || 'created'
              in canon) > 0
            or position('generatedby' || provider
              in canon) > 0
            or position('createdby' || provider
              in canon) > 0) then
      explicit_generate := true;
    end if;
  end loop;
  if has_replace then
    return not explicit_generate;
  end if;
  explicit_ai := tokens && array['ai', 'genai',
      'generative', 'synthetic', 'diffusion']
    or tokens && provider_tokens
    or explicit_generate;
  return not explicit_ai;
end
$fn$;


create or replace function
  pg_temp.kairo_unknown_actor_segments_known(word text)
returns boolean language plpgsql immutable as $fn$
begin
  return word ~ '${unknownActorKnownRegex}';
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_actor_provider(word text,
    exact boolean)
returns boolean language plpgsql immutable as $fn$
declare
  provider_tokens text[] := ${arrCompact(providerTokens)};
  provider text;
begin
  foreach provider in array provider_tokens loop
    if length(provider) >= 3
       and word like provider || '%'
       and (not exact or word = provider) then
      return true;
    end if;
  end loop;
  return false;
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_actor_glued_explicit(word text)
returns boolean language plpgsql immutable as $fn$
declare
  person_tokens text[] := ${arrCompact(person)};
  actor_tokens text[] := ${arrCompact([...unknownActorExplicit, "accountowner", "enduser", "firstparty"].sort((a, b) => b.length - a.length))};
  strong_tokens text[] := array['owner', 'owners',
    'user', 'users', 'admin', 'operator',
    'proprietor', 'accountholder', 'enduser',
    'firstparty', 'accountowner', 'our', 'your',
    'my', 'self', 'manually', 'brand', 'business',
    'company', 'merchant', 'ai', 'genai',
    'provider', 'providers', 'phone', 'camera',
    'device', 'mobile', 'desktop', 'computer',
    'generated', 'generate', 'generative',
    'synthetic', 'diffusion'];
  actor text;
  bare text;
  rest text;
begin
  if word = any (person_tokens) then
    return false;
  end if;
  foreach actor in array actor_tokens loop
    bare := case when word like 'the%'
        and length(word) > length(actor) + 3
      then substr(word, 4) else word end;
    if bare like actor || '%' then
      rest := substr(bare, length(actor) + 1);
      if rest = '' then return true; end if;
      if rest = any (person_tokens) then
        return false;
      end if;
      if actor = any (strong_tokens) then
        return length(rest) >= 3
          or pg_temp.kairo_unknown_actor_segments_known(rest);
      end if;
      return pg_temp.kairo_unknown_actor_segments_known(rest);
    end if;
  end loop;
  return false;
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_actor_glued_tail(tail text,
    allow_model boolean)
returns boolean language plpgsql immutable as $fn$
declare
  role_tokens text[] := ${arrCompact([...unknownActorRoles].sort((a, b) => b.length - a.length))};
  media_tokens text[] := ${arrCompact(uploadMedia)};
  role text;
  rest text;
begin
  if tail = '' then return true; end if;
  if allow_model
     and (tail in ('model', 'models')
          or tail like 'modelphoto%'
          or tail like 'modelimage%') then
    return true;
  end if;
  foreach role in array role_tokens loop
    if tail like role || '%' then
      rest := substr(tail, length(role) + 1);
      return length(rest) >= 3
        and rest ~ '${unknownActorDescriptiveRegex}'
        and not (rest = any (media_tokens));
    end if;
  end loop;
  if pg_temp.kairo_unknown_actor_glued_explicit(tail) then
    return true;
  end if;
  if pg_temp.kairo_unknown_actor_provider(tail, false) then
    return true;
  end if;
  return pg_temp.kairo_unknown_actor_segments_known(tail);
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_actor_glued(canon text)
returns boolean language plpgsql immutable as $fn$
declare
  signal_tokens text[] := ${arrCompact([...unknownActorSignals, "generated", "generate"].sort((a, b) => b.length - a.length))};
  replace_tokens text[] := ${arrCompact(replaceSignals)};
  role_tokens text[] := ${arrCompact(hyphenHeadsSorted)};
  media_tokens text[] := ${arrCompact(uploadMedia)};
  person_tokens text[] := ${arrCompact(person)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  strong_tokens text[] := array['accountholder',
    'accountowner', 'proprietor', 'firstparty',
    'generated', 'generative', 'diffusion',
    'providers', 'provider', 'computer', 'manually',
    'business', 'merchant', 'synthetic', 'generate',
    'desktop', 'company', 'enduser', 'operator',
    'camera', 'device', 'mobile', 'owners', 'brand',
    'phone', 'users', 'admin', 'genai', 'owner',
    'self', 'user', 'your', 'our', 'my', 'ai'];
  signal text;
  role text;
  media text;
  provider text;
  actor text;
  start_at int;
  pos int;
  at int;
  rest text;
  prep text;
  p text;
  tail text;
  before text;
  generate_only boolean;
  explicit_generate boolean;
  place boolean;
  m text[];
  cut int := 0;
  cut_signal text := '';
  prefix text;
  after text;
  candidate text;
  chosen_role text;
  scene_rest text;
begin
  foreach signal in array signal_tokens loop
    start_at := 1;
    loop
      pos := position(signal in substr(canon, start_at));
      exit when pos = 0;
      at := start_at + pos - 1;
      rest := substr(canon, at + length(signal));
      prep := null;
      foreach p in array array['through', 'from',
          'with', 'via', 'by'] loop
        if rest like p || '%' then
          prep := p;
          exit;
        end if;
      end loop;
      if prep is not null then
        tail := substr(rest, length(prep) + 1);
        generate_only := signal in ('generated', 'generate');
        before := substr(canon, 1, at - 1);
        explicit_generate := false;
        if generate_only
           and (before ~ '^(ai|genai|provider|providers)'
                or before ~ '(ai|genai)$') then
          explicit_generate := true;
        end if;
        if generate_only and not explicit_generate then
          foreach provider in array provider_tokens loop
            if length(provider) >= 3
               and before like '%' || provider then
              explicit_generate := true;
            end if;
          end loop;
        end if;
        if not explicit_generate
           and not pg_temp.kairo_unknown_actor_glued_tail(
             tail, generate_only) then
          place := false;
          if prep in ('from', 'via') then
            foreach media in array media_tokens loop
              if length(tail) > length(media) + 2
                 and tail like '%' || media then
                place := true;
              end if;
            end loop;
          end if;
          if not place then return true; end if;
        end if;
      end if;
      start_at := at + 1;
    end loop;
  end loop;
  m := regexp_match(canon,
    '^brand(?:asset|assets|library|gallery|photo|image|media)?by([a-z0-9]+)$');
  if m is not null
     and not pg_temp.kairo_unknown_actor_glued_tail(
       m[1], false) then
    return true;
  end if;
  foreach signal in array signal_tokens || array['brand'] loop
    at := position(signal in canon);
    if at > 1
       and (cut = 0 or at < cut
            or (at = cut
                and length(signal) > length(cut_signal))) then
      cut := at;
      cut_signal := signal;
    end if;
  end loop;
  if cut <= 1 then return false; end if;
  prefix := substr(canon, 1, cut - 1);
  generate_only := cut_signal in ('generated', 'generate');
  chosen_role := null;
  foreach candidate in array role_tokens loop
    if prefix like candidate || '%' then
      if chosen_role is null then
        chosen_role := candidate;
      end if;
      rest := substr(prefix, length(candidate) + 1);
      scene_rest := case
        when rest like '%genai'
          then substr(rest, 1, length(rest) - 5)
        when rest like '%ai'
          then substr(rest, 1, length(rest) - 2)
        else rest end;
      if rest = ''
         or rest = any (media_tokens)
         or (length(scene_rest) >= 3
             and scene_rest
               ~ '${unknownActorSceneRegex}') then
        chosen_role := candidate;
        exit;
      end if;
    end if;
  end loop;
  if chosen_role is not null then
    role := chosen_role;
    if generate_only and role in ('model', 'models') then
      return false;
    end if;
    rest := substr(prefix, length(role) + 1);
    if rest = '' then return true; end if;
    if rest = any (media_tokens) then
      return true;
    end if;
    scene_rest := case
      when rest like '%genai'
        then substr(rest, 1, length(rest) - 5)
      when rest like '%ai'
        then substr(rest, 1, length(rest) - 2)
      else rest end;
    if scene_rest <> rest
       and scene_rest in ('photo', 'photos',
         'image', 'images', 'picture', 'pictures',
         'asset', 'assets', 'visual', 'visuals',
         'artwork', 'video', 'videos', 'file',
         'files') then
      return true;
    end if;
    return not (length(scene_rest) >= 3
      and scene_rest ~ '${unknownActorSceneRegex}');
  end if;
  if generate_only then return false; end if;
  if prefix = any (person_tokens) then
    return true;
  end if;
  if pg_temp.kairo_unknown_actor_segments_known(prefix) then
    if cut_signal = any (replace_tokens) then
      after := substr(canon, cut + length(cut_signal));
      m := regexp_match(after, '^(?:by|with)([a-z0-9]+)$');
      if m is not null
         and pg_temp.kairo_unknown_actor_glued_tail(
           m[1], false) then
        return false;
      end if;
      if prefix = any (media_tokens) then
        return false;
      end if;
      if prefix in ('source', 'provider', 'origin',
          'mediasource', 'providername') then
        return false;
      end if;
      foreach actor in array strong_tokens loop
        if length(prefix) > length(actor)
           and prefix like '%' || actor
           and substr(prefix, 1,
                 length(prefix) - length(actor))
               ~ '${vocabRegex([...descriptive, ...uploadMedia, "source", "provider", "origin", "mediasource", "providername"])}' then
          return false;
        end if;
      end loop;
      if pg_temp.kairo_unknown_actor_glued_explicit(prefix) then
        return false;
      end if;
      return true;
    end if;
    return false;
  end if;
  if pg_temp.kairo_unknown_actor_glued_explicit(prefix)
     and not (prefix = any (role_tokens)) then
    return false;
  end if;
  if pg_temp.kairo_unknown_actor_provider(prefix, false) then
    return false;
  end if;
  foreach media in array media_tokens loop
    if length(prefix) > length(media) + 2
       and prefix like '%' || media then
      return false;
    end if;
  end loop;
  return true;
end
$fn$;


create or replace function
  pg_temp.kairo_unlisted_actor_compound(span_in text[])
returns boolean language plpgsql immutable as $fn$
declare
  span text[] := span_in;
  explicit_tokens text[] := ${arrCompact(unlistedExplicit)};
  signal_tokens text[] := ${arrCompact(unlistedSignals)};
  prep_tokens text[] := ${arrCompact(unlistedPreps)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  exclude_tokens text[] :=
    ${arrCompact(hyphenModifierExclude)};
  media_tokens text[] := ${arrCompact(uploadMedia)};
  scene_tokens text[] := ${arrCompact(unlistedSceneKnown)};
  n int;
  tok text;
begin
  loop
    n := coalesce(array_length(span, 1), 0);
    exit when n = 0
      or not (span[1] in ('the', 'a', 'an'));
    span := pg_temp.kairo_token_slice(span, 2, n);
  end loop;
  loop
    n := coalesce(array_length(span, 1), 0);
    exit when n <= 1
      or not (span[n] = any (media_tokens));
    span := pg_temp.kairo_token_slice(span, 1, n - 1);
  end loop;
  n := coalesce(array_length(span, 1), 0);
  if n < 2 or n > 6 then return false; end if;
  foreach tok in array span loop
    if tok = any (explicit_tokens)
       or tok = any (signal_tokens)
       or tok = any (prep_tokens)
       or tok = any (provider_tokens)
       or tok = any (exclude_tokens)
       or tok ~ '${versionRegex}' then
      return false;
    end if;
  end loop;
  foreach tok in array span loop
    if length(tok) >= 3
       and not (tok = any (scene_tokens)) then
      return true;
    end if;
  end loop;
  return false;
end
$fn$;

create or replace function
  pg_temp.kairo_unlisted_hyphen_actor_stock(value text)
returns boolean language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  n int;
  canon text;
  generate_tokens text[] := ${arrCompact(unlistedGenerate)};
  explicit_tokens text[] := ${arrCompact(unlistedExplicit)};
  signal_tokens text[] := ${arrCompact(unlistedSignals)};
  prep_tokens text[] := ${arrCompact(unlistedPreps)};
  hard_tokens text[] := ${arrCompact(unlistedHardSignals)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  media_tokens text[] := ${arrCompact(uploadMedia)};
  scene_tokens text[] := ${arrCompact(unlistedSceneKnown)};
  person_tokens text[] := ${arrCompact(person)};
  signal text;
  tok text;
  at int;
  tail text;
  prefix text;
  known_segment boolean;
  i int;
  j int;
  k int;
  end_at int;
  before text[];
  boundary boolean;
begin
  n := coalesce(array_length(tokens, 1), 0);
  if n = 1 then
    canon := pg_temp.kairo_collapsed_canonical(value);
    foreach signal in array generate_tokens loop
      at := position(signal in canon);
      if at <= 1 then continue; end if;
      tail := substr(canon, at + length(signal));
      if not (tail ~ '^(by(ai|genai|provider|providers)|photo|image|picture|media|asset|visual|artwork|video|file)?$'
              or tail ~ '^by(ai|genai)') then
        continue;
      end if;
      prefix := substr(canon, 1, at - 1);
      if prefix ~ '${unlistedSceneRegex}' then
        continue;
      end if;
      if prefix = any (explicit_tokens)
         or prefix = any (provider_tokens)
         or prefix = any (person_tokens) then
        continue;
      end if;
      known_segment := false;
      foreach tok in array scene_tokens loop
        if length(tok) >= 3
           and ((prefix like tok || '%'
                 and length(prefix) - length(tok) >= 3)
             or (prefix like '%' || tok
                 and length(prefix) - length(tok) >= 3)) then
          known_segment := true;
          exit;
        end if;
      end loop;
      if known_segment or length(prefix) >= 13 then
        return true;
      end if;
    end loop;
    return false;
  end if;
  for i in 1 .. n loop
    if tokens[i] = any (prep_tokens) then
      before := pg_temp.kairo_token_slice(tokens, 1, i - 1);
      if not (before && signal_tokens
              or 'brand' = any (before)
              or before && media_tokens) then
        continue;
      end if;
      if not (before && hard_tokens)
         and (before && array['ai', 'genai',
                'provider', 'providers']
              or before && provider_tokens)
         and (before && array['generated', 'generate']
              or before && media_tokens) then
        continue;
      end if;
      end_at := i + 1;
      while end_at <= n
          and not (tokens[end_at]
            = any (explicit_tokens))
          and not (tokens[end_at]
            = any (signal_tokens))
          and not (tokens[end_at] = any (prep_tokens))
          and not (tokens[end_at]
            = any (provider_tokens)) loop
        end_at := end_at + 1;
      end loop;
      if pg_temp.kairo_unlisted_actor_compound(
          pg_temp.kairo_token_slice(
            tokens, i + 1, end_at - 1)) then
        return true;
      end if;
    end if;
  end loop;
  for j in 2 .. n loop
    boundary := tokens[j] = any (signal_tokens)
      or tokens[j] = 'brand'
      or (tokens[j] = any (explicit_tokens)
          and j < n
          and (tokens[j + 1] = any (signal_tokens)
               or tokens[j + 1]
                 = any (provider_tokens)
               or tokens[j + 1] = 'brand'))
      or (tokens[j] = any (provider_tokens)
          and j < n
          and tokens[j + 1] = any (signal_tokens))
      or (tokens[j] = any (media_tokens)
          and j < n
          and tokens[j + 1] = any (prep_tokens));
    if boundary then
      if pg_temp.kairo_unlisted_actor_compound(
          pg_temp.kairo_token_slice(tokens, 1, j - 1)) then
        return true;
      end if;
      exit;
    end if;
  end loop;
  if tokens[1] in ('brand', 'business',
      'company', 'merchant') then
    for k in 3 .. n loop
      if tokens[k] in ('asset', 'assets',
          'library', 'gallery')
         and pg_temp.kairo_unlisted_actor_compound(
           pg_temp.kairo_token_slice(tokens, 2, k - 1)) then
        return true;
      end if;
    end loop;
  end if;
  return false;
end
$fn$;

create or replace function
  pg_temp.kairo_unknown_actor_stock(value text)
returns boolean language plpgsql immutable as $fn$
declare
  tokens text[] :=
    pg_temp.kairo_descriptive_tokens(value);
  n int;
  role_tokens text[] := ${arrCompact(unknownActorRoles)};
  explicit_tokens text[] := ${arrCompact(unknownActorExplicit)};
  known_tokens text[] := ${arrCompact(unknownActorKnown)};
  signal_tokens text[] := ${arrCompact(unknownActorSignals)};
  descriptive_tokens text[] := ${arrCompact(descriptive)};
  media_tokens text[] := ${arrCompact(uploadMedia)};
  guard_head_tokens text[] :=
    ${arrCompact(hyphenGuardHeads)};
  provider_tokens text[] := ${arrCompact(providerTokens)};
  i int;
  j int;
  before text[];
  has_signal boolean;
  has_generate boolean;
  actor_at int;
  actor text;
  generate_at int;
  explicit_generate boolean;
  first text;
begin
  n := coalesce(array_length(tokens, 1), 0);
  if n = 0 then return false; end if;
  if pg_temp.kairo_unlisted_hyphen_actor_stock(value) then
    return true;
  end if;
  if n = 1 then
    return pg_temp.kairo_unknown_actor_glued(
      pg_temp.kairo_collapsed_canonical(value));
  end if;
  for i in 1 .. n loop
    if tokens[i] in ('by', 'with', 'from', 'via',
        'through') then
      before := pg_temp.kairo_token_slice(tokens, 1, i - 1);
      has_signal := before && signal_tokens;
      has_generate := before
        && array['generated', 'generate'];
      if has_signal or has_generate
         or 'brand' = any (before) then
        actor_at := i + 1;
        while actor_at <= n
            and tokens[actor_at] in ('the', 'a', 'an') loop
          actor_at := actor_at + 1;
        end loop;
        if actor_at <= n then
          actor := tokens[actor_at];
          if actor = any (explicit_tokens)
             or pg_temp.kairo_unknown_actor_provider(
               actor, true) then
            continue;
          end if;
          if actor in ('model', 'models')
             and has_generate and not has_signal
             and not ('brand' = any (before)) then
            continue;
          end if;
          if actor = any (role_tokens)
             and actor_at < n
             and tokens[actor_at + 1]
               = any (descriptive_tokens)
             and not (tokens[actor_at + 1]
               = any (media_tokens)) then
            continue;
          end if;
          if not (actor = any (role_tokens))
             and actor = any (known_tokens) then
            continue;
          end if;
          if tokens[i] in ('from', 'via')
             and not (actor = any (role_tokens))
             and n >= actor_at + 1
             and pg_temp.kairo_token_slice(
                   tokens, actor_at + 1, n)
                 && (media_tokens
                     || descriptive_tokens) then
            continue;
          end if;
          if has_generate and not has_signal
             and not ('brand' = any (before)) then
            generate_at := 0;
            for j in 1 .. i - 1 loop
              if tokens[j] in ('generated', 'generate') then
                generate_at := j;
                exit;
              end if;
            end loop;
            explicit_generate := false;
            if generate_at > 1 then
              if pg_temp.kairo_token_slice(
                    tokens, 1, generate_at - 1)
                  && array['ai', 'genai', 'provider',
                       'providers'] then
                explicit_generate := true;
              end if;
              for j in 1 .. generate_at - 1 loop
                if pg_temp.kairo_unknown_actor_provider(
                    tokens[j], true) then
                  explicit_generate := true;
                end if;
              end loop;
            end if;
            if explicit_generate then continue; end if;
          end if;
          return true;
        end if;
      end if;
    end if;
  end loop;
  first := tokens[1];
  has_signal := tokens && signal_tokens;
  has_generate := tokens
    && array['generated', 'generate'];
  if first = any (role_tokens) then
    if first in ('model', 'models')
       and not has_signal
       and not ('brand' = any (tokens)) then
      return false;
    end if;
    if (has_signal or has_generate
        or 'brand' = any (tokens))
       and not (n >= 2
         and tokens[2] = any (descriptive_tokens)
         and not (tokens[2] = any (media_tokens))) then
      return true;
    end if;
    return false;
  end if;
  if first = any (guard_head_tokens) then
    if n >= 2
       and (tokens[2] = any (descriptive_tokens)
            or tokens[2] in ('media', 'content'))
       and has_generate
       and (tokens && array['ai', 'genai']
            or tokens && provider_tokens) then
      return false;
    end if;
    if has_signal or has_generate
       or 'brand' = any (tokens) then
      return true;
    end if;
    return false;
  end if;
  if not has_signal
     and not ('brand' = any (tokens)) then
    return false;
  end if;
  if first = any (explicit_tokens)
     or pg_temp.kairo_unknown_actor_provider(first, true)
     or first = any (known_tokens)
     or first ~ '${versionRegex}' then
    return false;
  end if;
  if n >= 2 and tokens[2] = any (media_tokens) then
    return false;
  end if;
  return true;
end
$fn$;

create or replace function pg_temp.kairo_explicit_ai(value text)
returns boolean language plpgsql immutable as $fn$
declare
  union_tokens text[] := ${arr(union)};
  generic_tokens text[] := ${arr(generic)};
  prefix_tokens text[] := ${arr(prefix)};
  strong_tokens text[] := ${arr(strong)};
  weak_tokens text[] := ${arr(weak)};
  ai_family text[] := ${arr(aiFamily)};
  negation_tokens text[] := ${arr(negation)};
  human_tokens text[] := ${arr(human)};
  human_verb_tokens text[] := ${arr(humanVerb)};
  sentence_tokens text[] := ${arr(sentence)};
  name_guard_tokens text[] := ${arr(nameGuard)};
  non_ai_tokens text[] := ${arr(nonAi)};
  person_tokens text[] := ${arr(person)};
  canon text;
  tokens text[];
  tok text;
  signal text;
  i int;
  n int;
  has_union boolean;
  has_ai_word boolean;
  others text[];
  other text;
  all_context boolean;
  non_context int;
  person_tail boolean;
  rest text;
begin
  if value is null or trim(value) = '' then
    return false;
  end if;
  canon := pg_temp.kairo_collapsed_canonical(value);
  if canon = '' or canon = any (non_ai_tokens)
     or canon = any (name_guard_tokens) then
    return false;
  end if;
  if canon = any (union_tokens) then return true; end if;
  if pg_temp.kairo_stock_ambiguous_generated(value) then
    return false;
  end if;
  if pg_temp.kairo_third_party_stock_ai(value) then
    return false;
  end if;
  if pg_temp.kairo_unknown_actor_stock(value) then
    return false;
  end if;
  if pg_temp.kairo_replace_class(value) = 'ai' then
    return true;
  end if;
  tokens := pg_temp.kairo_descriptive_tokens(value);
  n := coalesce(array_length(tokens, 1), 0);
  for i in 1 .. n loop
    if tokens[i] = any (negation_tokens) and i < n
       and tokens[i + 1] = any (ai_family) then
      return false;
    end if;
    if tokens[i] = any (ai_family) and i < n
       and tokens[i + 1] = 'free' then
      return false;
    end if;
  end loop;
  if canon ~ '^(not|no|non|never|without)(ai|genai|generative|generated|synthetic|diffusion|generation|generator)'
     or canon ~ '(ai|genai)free$' then
    return false;
  end if;
  has_union := exists (select 1 from unnest(tokens) t
    where t = any (union_tokens));
  has_ai_word := tokens && array['ai', 'genai', 'generative'];
  if not has_ai_word and not has_union then
    if tokens[1] = any (human_tokens)
       and tokens && human_verb_tokens then
      return false;
    end if;
    foreach tok in array human_tokens loop
      foreach signal in array human_verb_tokens loop
        if canon like tok || signal || '%' then
          rest := substr(canon,
            length(tok) + length(signal) + 1);
          if rest = '' or rest ~ '${tailRegex}' then
            return false;
          end if;
        end if;
      end loop;
    end loop;
  end if;
  if tokens[1] = 'ai' and n > 1
     and not exists (select 1 from unnest(tokens[2:n]) t
       where not (t = any (person_tokens))) then
    return false;
  end if;
  foreach signal in array strong_tokens loop
    if signal = any (tokens) then
      others := array(select t from unnest(tokens) t
        where t <> signal);
      all_context := true;
      non_context := 0;
      person_tail := false;
      foreach other in array others loop
        if not (other = any (generic_tokens)
                or other = any (union_tokens)
                or other ~ '${versionRegex}') then
          all_context := false;
          non_context := non_context + 1;
          if other = any (person_tokens) then
            person_tail := true;
          end if;
        end if;
      end loop;
      if all_context then return true; end if;
      if signal <> 'generated'
         and not (tokens && sentence_tokens)
         and n <= 5 and non_context <= 2
         and not person_tail then
        return true;
      end if;
    end if;
  end loop;
  foreach signal in array weak_tokens loop
    if signal = any (tokens) then
      others := array(select t from unnest(tokens) t
        where t <> signal);
      if coalesce(array_length(others, 1), 0) > 0
         and not exists (select 1 from unnest(others) t
           where not (t = any (generic_tokens)
                      or t = any (union_tokens)
                      or t ~ '${versionRegex}')) then
        return true;
      end if;
    end if;
  end loop;
  if has_union
     and not exists (select 1 from unnest(tokens) t
       where not (t = any (generic_tokens)
                  or t = any (union_tokens)
                  or t ~ '${versionRegex}')) then
    return true;
  end if;
  if pg_temp.kairo_provider_tail(canon) then
    return true;
  end if;
  foreach tok in array prefix_tokens loop
    if length(canon) > length(tok)
       and canon like tok || '%' then
      rest := substr(canon, length(tok) + 1);
      if rest = any (union_tokens)
         or pg_temp.kairo_provider_tail(rest) then
        return true;
      end if;
    end if;
  end loop;
  if n = 1 and canon like 'genai%'
     and length(canon) >= 8
     and not (substr(canon, 6) = any (person_tokens))
     and not (substr(canon, 6) = any (non_ai_tokens)) then
    return true;
  end if;
  if n = 1 and canon like 'ai%'
     and length(canon) >= 7
     and not (substr(canon, 3) = any (person_tokens))
     and not (substr(canon, 3) = any (non_ai_tokens)) then
    return true;
  end if;
  foreach tok in array array['genai', 'ai'] loop
    if n = 1 and length(canon) >= length(tok) + 3
       and canon like '%' || tok then
      rest := substr(canon, 1, length(canon) - length(tok));
      if not (rest = any (person_tokens))
         and not (rest = any (non_ai_tokens)) then
        return true;
      end if;
    end if;
  end loop;
  return pg_temp.kairo_descriptive_ai(value);
end
$fn$;

create or replace function pg_temp.kairo_explicit_upload(value text)
returns text language plpgsql immutable as $fn$
declare
  canon text;
  has_signal boolean;
  replace_class text;
begin
  if value is null or trim(value) = '' then
    return null;
  end if;
  canon := pg_temp.kairo_collapsed_canonical(value);
  if canon = '' then return null; end if;
  if pg_temp.kairo_third_party_actor(value) then
    return null;
  end if;
  if pg_temp.kairo_unknown_actor_stock(value) then
    return null;
  end if;
  replace_class := pg_temp.kairo_replace_class(value);
  if replace_class = 'ai' then return null; end if;
  if replace_class is not null then
    return replace_class;
  end if;
  if canon in (${inList(brand)}) then return 'brand'; end if;
  if canon in (${inList(owner)}) then return 'owner'; end if;
  has_signal := canon like '%upload%';
  if canon ~ '${brandVocabRegex}' then
    if canon like '%brand%'
       and (has_signal
            or canon ~ '${brandContextRegex}'
            or canon ~ '${mediaRegex}') then
      return 'brand';
    end if;
    if has_signal and canon ~ '${brandActorRegex}' then
      return 'brand';
    end if;
  end if;
  if has_signal and canon ~ '${ownerVocabRegex}' then
    return 'owner';
  end if;
  return pg_temp.kairo_descriptive_upload(value);
end
$fn$;

with ref_classes as (
  select v.id,
    case
      when (case when jsonb_typeof(r.ref->'kind') = 'string'
              then lower(trim(r.ref->>'kind'))
              else 'image' end)
        in ('document', 'other') then 'none'
      when lower(case
             when jsonb_typeof(r.ref->'id') = 'string'
               then r.ref->>'id'
             when jsonb_typeof(r.ref->'libraryAssetId') = 'string'
               then r.ref->>'libraryAssetId'
             else '' end) like 'template-%'
        or exists (select 1 from unnest(rv.vals) x
             where ${canonExpr("x")}
               in ('template', 'composite')) then 'stock'
      when exists (select 1 from unnest(rv.vals) x
             where pg_temp.kairo_explicit_ai(x)) then 'ai'
      when exists (select 1 from unnest(rv.vals) x
             where pg_temp.kairo_explicit_upload(x)
               = 'owner') then 'owner'
      when exists (select 1 from unnest(rv.vals) x
             where pg_temp.kairo_explicit_upload(x)
               = 'brand') then 'brand'
      when exists (select 1 from unnest(rv.vals) x
             where ${canonExpr("x")} = 'placeholder')
        then 'none'
      else 'stock'
    end as class
  from content_versions v
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(v.library_asset_refs) = 'array'
      then v.library_asset_refs else '[]'::jsonb end) as r(ref)
  cross join lateral (
    select coalesce(array_agg(x), array[]::text[]) as vals
    from (
      select case when jsonb_typeof(r.ref->k) = 'string'
               then r.ref->>k end as x
      from unnest(array['source', 'provider', 'mediaSource',
        'sourceType', 'providerName', 'generatedBy',
        'origin']) k
      union all
      select r.ref->k->>sub
      from unnest(array['source', 'provider', 'mediaSource',
             'sourceType', 'providerName', 'generatedBy',
             'origin']) k
      cross join unnest(array['name', 'type', 'provider',
        'source', 'mediaSource']) sub
      where jsonb_typeof(r.ref->k) = 'object'
        and jsonb_typeof(r.ref->k->sub) = 'string'
    ) s
    where x is not null and trim(x) <> ''
  ) rv
),
agg as (
  select v.id,
    count(c.class) as ref_count,
    coalesce(bool_or(c.class = 'ai'), false) as has_ai,
    coalesce(bool_or(c.class = 'stock'), false) as has_stock,
    coalesce(bool_or(c.class = 'brand'), false) as has_brand,
    coalesce(bool_or(c.class = 'owner'), false) as has_owner,
    pg_temp.kairo_explicit_ai(v.media_source) as claimed_ai
  from content_versions v
  left join ref_classes c on c.id = v.id
  group by v.id, v.media_source
)
update content_versions v
set media_source = case
      when a.ref_count = 0 then 'none'
      when a.has_ai or a.claimed_ai then 'ai'
      when a.has_stock then 'stock'
      when a.has_brand then 'brand'
      when a.has_owner then 'owner'
      else 'none'
    end,
    media_attribution = case
      when a.ref_count > 0 and not a.has_ai
        and not a.claimed_ai and a.has_stock
      then 'Licensed stock'
      else null
    end
from agg a
where a.id = v.id;

drop function pg_temp.kairo_explicit_ai(text);
drop function pg_temp.kairo_explicit_upload(text);
drop function pg_temp.kairo_descriptive_ai(text);
drop function pg_temp.kairo_descriptive_upload(text);
drop function pg_temp.kairo_unknown_scene_glued_ai(text);
drop function pg_temp.kairo_unknown_scene_glued_upload(text);
drop function pg_temp.kairo_unknown_scene_word(text, text);
drop function pg_temp.kairo_stock_ambiguous_generated(text);
drop function pg_temp.kairo_third_party_stock_ai(text);
drop function pg_temp.kairo_unknown_actor_stock(text);
drop function pg_temp.kairo_unlisted_hyphen_actor_stock(text);
drop function pg_temp.kairo_unlisted_actor_compound(text[]);
drop function pg_temp.kairo_unknown_actor_glued(text);
drop function pg_temp.kairo_unknown_actor_glued_tail(text, boolean);
drop function pg_temp.kairo_unknown_actor_glued_explicit(text);
drop function pg_temp.kairo_unknown_actor_provider(text, boolean);
drop function pg_temp.kairo_unknown_actor_segments_known(text);
drop function pg_temp.kairo_replace_class(text);
drop function pg_temp.kairo_glued_replace_class(text);
drop function pg_temp.kairo_replace_token_class(text[]);
drop function pg_temp.kairo_replace_tail(text);
drop function pg_temp.kairo_replace_prefix(text);
drop function pg_temp.kairo_third_party_actor(text);
drop function pg_temp.kairo_third_party_glued_word(text);
drop function pg_temp.kairo_descriptive_tail(text[], text, boolean, boolean);
drop function pg_temp.kairo_descriptive_prefix(text[], text[]);
drop function pg_temp.kairo_descriptive_phrase(text[], text[], boolean);
drop function pg_temp.kairo_collapsed_canonical(text);
drop function pg_temp.kairo_collapse_glued_role(text);
drop function pg_temp.kairo_strip_glued_label(text);
drop function pg_temp.kairo_descriptive_tokens(text);
drop function pg_temp.kairo_collapse_hyphen_role(text[]);
drop function pg_temp.kairo_strip_hyphen_label(text[]);
drop function pg_temp.kairo_token_slice(text[], int, int);
drop function pg_temp.kairo_provider_tail(text);

alter table content_versions
  add constraint content_versions_media_source_check
  check (media_source is null
    or media_source in ('owner', 'brand', 'stock', 'ai', 'none'));
`;

if (process.argv.includes("--check")) {
  let current = "";
  try { current = read(OUT); } catch { /* missing */ }
  if (current !== sql) {
    console.error(`genai-media-source-sql: ${OUT} is stale; regenerate`);
    process.exit(1);
  }
  console.log(`genai-media-source-sql: ${OUT} up to date `
    + `(${union.length} explicit-AI tokens)`);
} else {
  writeFileSync(new URL(OUT, root), sql);
  console.log(`genai-media-source-sql: wrote ${OUT} `
    + `(${union.length} explicit-AI tokens)`);
}
