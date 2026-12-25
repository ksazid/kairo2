/** Widen-first guard for migration 0066 (QA ee2c703 Slice B).
 * 0066 adds a NARROW media_source check (owner/brand/stock)
 * only when no constraint exists. If ai/none rows pre-exist
 * (written by newer code before 0066 ran, or a partial
 * earlier widen), adding that narrow check fails validation
 * and the whole 0066 transaction rolls back -- deploy order
 * deadlock. 0066 itself is byte-identical (checksum ledger),
 * so the runners widen FIRST, in the same transaction as
 * 0066: add either column if missing, drop any existing
 * media_source check, add the wide owner/brand/stock/ai/none
 * check. 0066 then sees the constraint and skips its narrow
 * add; its stock backfill (NULL rows only) still runs, and
 * pre-existing ai/none rows are preserved. Idempotent: safe
 * on a fresh database (columns/constraint created wide) and
 * on re-run after a partial apply. Successor migrations
 * 0067-0102 keep the same wide check (0067-0101
 * included, byte-identical).
 *
 * QA 5c718e5 Slice B: the guard also snapshots
 * attribution evidence into
 * media_source_ai_preservation before 0066, because
 * intermediate migrations (0068-0076, byte-identical)
 * clear a provider attribution over genuine refs and
 * resolve owner -- information 0079 cannot recover
 * after the fact. 0079 restores ai only where the
 * preserved attribution itself names a provider and
 * the refs+content hash still matches; changed rows
 * never restore. Direct SQL without the guard cannot
 * recover attribution the intermediates destroyed.
 *
 * QA 03b9af0 Slice B: intermediates also delete the
 * preservation row for a labelled-unknown attribution
 * (Source: Zynthora) they resolve owner, so the guard
 * additionally snapshots attribution into
 * media_source_attribution_snapshot, a table no
 * intermediate touches; 0081 reads it with the same
 * hash + indicates-ai + not-legit guards.
 *
 * QA bb66961 Slice B: bare pre-existing ai with no
 * attribution flipped owner (intermediates resolve
 * genuine refs owner and delete preservation, so
 * the successor cannot recover it). The guard
 * additionally snapshots ai rows into
 * media_source_bare_ai_snapshot, a table no
 * intermediate touches.
 *
 * QA 5a107cc Slice B: bare ai after a full rerun
 * still flipped owner where the row also carried a
 * legit ref/caption shape (0080 legit exclusion).
 * 0092 (loop29 MAKE EASY) recomputes structured-only:
 * explicit upload owner, explicit generate ai, else
 * labelled stock; caption text never decides.
 * 0093 (loop30 B) sanitised a stock attribution
 * Your/Brand/Owner/AI head to Licensed stock.
 * 0094 (loop31 B) simplifies: stock attribution is
 * ALWAYS exactly Licensed stock, no claim tail.
 * 0095 (loop34 B) source/provider symmetry: explicit
 * generate/provider AI claim in either structured
 * field is ai, explicit upload either field owner,
 * else stock Licensed stock; caption never decides.
 * 0096 (loop35 B) upload/brand media-tail compounds:
 * photo_uploaded / uploaded-image / owner-upload-
 * photo / upload_by_owner owner, brand-uploaded-
 * photo / brand-asset-photo brand, in either field;
 * customer/client/staff upload stays stock.
 * 0097 (loop36 B) descriptive upload/generate
 * compounds: clinic-uploaded-photo / uploaded-
 * treatment-room / owner-uploaded-interior /
 * uploaded-by-owner-<descriptive> owner, ai-
 * generated-interior / generated-treatment-
 * image / ai-created-photo / generated-by-ai-
 * <descriptive> ai, in either field; customer/
 * client/staff/third-party upload and stock +
 * bare-generated stay stock.
 * 0098 (loop37 B) descriptive UNKNOWN scene
 * compounds: uploaded-<unknown>-photo / owner-
 * uploaded-<unknown> / uploaded-by-owner-
 * <unknown> owner, generated-<unknown>-image /
 * ai-generated-<unknown> / generated-by-ai-
 * <unknown> / provider-<unknown> ai, glued/
 * camel/spaced, in either field; unknown-actor
 * upload (uploaded-by-visitor/guest/customer/
 * client/staff/photographer/influencer/partner,
 * visitor-uploaded-photo) stays stock, explicit
 * ai/provider generate with guard-actor tail
 * stays ai, bare generated-by-visitor stock.
 * 0099 (loop38 B) third-party actor + replace:
 * third-party/other actor upload/replace/
 * provided/supplied/photo compound stock, never
 * owner/brand/bare-generated ai, even beside
 * upload/replace/owner words; explicit owner
 * replace owner, structured brand replace brand,
 * ai/provider replace + provider creation ai,
 * unknown replace stock, glued/camel/spaced/
 * label, in either field.
 * 0100 (loop39 B) unknown-actor position:
 * unknown named/role actor replace/upload
 * (replaced/uploaded-by-<unknown>, <unknown>-
 * replaced/uploaded/replacement, swap by/with
 * <unknown>, owner/brand/ai-replaced-by-
 * <unknown>, <unknown>-brand-asset, role actor
 * in actor position, glued/camel/spaced/label)
 * stock, never owner/brand/ai, even beside an
 * explicit owner/brand/ai word; pure explicit
 * owner/brand/ai replace/upload, descriptive
 * scene prefix/tail and explicit ai/provider
 * generate guard tail keep their class.
 * 0101 (loop41 B) hyphenated multi-word role
 * actor: a role phrase (front-desk-manager,
 * duty-manager, head-chef, guest-relations-
 * manager, sales-manager, front-desk-team,
 * house-keeping-supervisor, social-media-
 * manager, property/clinic/salon/restaurant/
 * hotel-manager, glued/camel/spaced/label)
 * collapses to its person-role head before the
 * position grammar runs; actor position stock,
 * never owner/brand/ai, even beside an explicit
 * owner/brand/ai word, scene/guard position
 * keeps the head class (owner-uploaded-house-
 * keeping-supervisor owner, brand-asset-head-
 * chef brand, ai-generated-by-front-desk-
 * manager ai, owner-uploaded-front-desk-
 * manager stock), scene phrase with no person
 * head never collapsed.
 * 0102 (loop42 B) unlisted hyphenated compound
 * actor: structural position grammar for a
 * multi-token compound carrying a token
 * outside scene/guard/known vocabulary
 * (wellness-barber, property-negotiator,
 * department-head, senior-optometrist,
 * zorvane-velmora); actor position beside
 * upload/replace/swap/brand-asset/generated-
 * by stock, never owner/brand/ai, even beside
 * an explicit word, glued/camel/spaced/label,
 * while all-known descriptive scene compounds
 * and scene/guard position keep their class. */
export const MEDIA_SOURCE_WIDEN_FIRST_MIGRATION =
  "0066_content_version_media_source.sql";

export const MEDIA_SOURCE_WIDEN_SQL = `
alter table content_versions
  add column if not exists media_source text,
  add column if not exists media_attribution text;
alter table content_versions
  drop constraint if exists content_versions_media_source_check;
alter table content_versions
  add constraint content_versions_media_source_check
  check (media_source is null
    or media_source in ('owner', 'brand', 'stock', 'ai', 'none'));
create table if not exists media_source_ai_preservation (
  content_version_id text primary key,
  media_attribution text,
  evidence_hash text not null,
  evidence_kind text not null default 'resolved-ai',
  preserved_at timestamptz not null default now()
);
create table if not exists media_source_attribution_snapshot (
  content_version_id text primary key,
  media_attribution text,
  evidence_hash text not null,
  preserved_at timestamptz not null default now()
);
create table if not exists media_source_bare_ai_snapshot (
  content_version_id text primary key,
  evidence_hash text not null,
  preserved_at timestamptz not null default now(),
  origin text not null default 'successor'
);
alter table media_source_bare_ai_snapshot
  add column if not exists origin text
  not null default 'successor';
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_name = 'content_versions'
      and column_name = 'library_asset_refs'
  ) and exists (
    select 1 from information_schema.columns
    where table_name = 'content_versions'
      and column_name = 'content'
  ) then
    execute $snap$
      insert into media_source_ai_preservation (
        content_version_id, media_attribution,
        evidence_hash, evidence_kind, preserved_at)
      select id, media_attribution,
        md5(coalesce(library_asset_refs::text, 'null')
          || chr(10) || content),
        'attribution', now()
      from content_versions
      where nullif(trim(media_attribution), '') is not null
      on conflict (content_version_id) do update set
        media_attribution = excluded.media_attribution,
        evidence_hash = excluded.evidence_hash,
        preserved_at = now()
      where media_source_ai_preservation.evidence_kind
        = 'attribution'
    $snap$;
    execute $snap2$
      insert into media_source_attribution_snapshot (
        content_version_id, media_attribution,
        evidence_hash, preserved_at)
      select id, media_attribution,
        md5(coalesce(library_asset_refs::text, 'null')
          || chr(10) || content),
        now()
      from content_versions
      where nullif(trim(media_attribution), '') is not null
      on conflict (content_version_id) do update set
        media_attribution = excluded.media_attribution,
        evidence_hash = excluded.evidence_hash,
        preserved_at = now()
    $snap2$;
    execute $snap3$
      insert into media_source_bare_ai_snapshot (
        content_version_id, evidence_hash, preserved_at,
        origin)
      select id,
        md5(coalesce(library_asset_refs::text, 'null')
          || chr(10) || content),
        now(), 'guard'
      from content_versions
      where media_source = 'ai'
      on conflict (content_version_id) do update set
        evidence_hash = excluded.evidence_hash,
        preserved_at = now(),
        origin = 'guard'
    $snap3$;
  end if;
end $$;
`;

/** Run the widen-first guard inside the caller's transaction
 *  when (and only when) 0066 is about to apply. Returns true
 *  when the guard ran. Any other migration is untouched. */
export async function widenMediaSourceBefore0066(client, filename) {
  if (filename !== MEDIA_SOURCE_WIDEN_FIRST_MIGRATION) return false;
  await client.query(MEDIA_SOURCE_WIDEN_SQL);
  console.log(JSON.stringify({
    event: "KAIRO_MIGRATION_WIDEN_FIRST",
    filename,
    reason: "pre-existing ai/none rows must not fail 0066 narrow check; attribution and bare-ai evidence snapshotted before intermediates clear it",
  }));
  return true;
}
