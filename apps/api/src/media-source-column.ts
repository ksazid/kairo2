/** Deploy-order resilience for migrations 0066/0067/0068: the
 *  API must not break campaign read/write if it deploys before
 *  the media_source/media_attribution columns exist, with only
 *  one of them (partial column), or with the narrow 0066 check
 *  constraint that rejects 'ai'/'none' inserts (QA e78a852
 *  B.5: probing columns alone let ai/none writes fail until
 *  0067 landed). Presence of BOTH columns AND a constraint
 *  width admitting 'ai' + 'none' (or no check constraint) is
 *  probed per client/pool — never a single global cache, so
 *  one database's answer cannot poison another — and BOTH
 *  answers expire quickly so a migration landing (or a
 *  constraint widening) without restart is picked up, and a
 *  stale positive cannot outlive a rollback. Absent/narrow =>
 *  selects return NULL provenance and inserts omit the columns.
 *  Safest deploy order: apply 0066+0067+0068 together before
 *  or with the API deploy; this probe is the safety net, not
 *  the plan. OLD PATHS DISABLED: one global cached boolean
 *  keyed on media_source only; columns-only probe; positive
 *  answer cached forever. */
interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}
const PROBE_TTL_MS = 30_000;
let generation = 0;
const cache = new WeakMap<object, { generation: number; value: boolean; expiresAt: number }>();
export async function hasMediaSourceColumn(client: Queryable): Promise<boolean> {
  // Pool clients are per-checkout objects; key on their pool so
  // the probe is once per database, not once per query.
  const key = ((client as { _pool?: object })._pool ?? client) as object;
  const hit = cache.get(key);
  if (hit && hit.generation === generation && hit.expiresAt > Date.now()) {
    return hit.value;
  }
  let value = false;
  try {
    // QA f9db1f9 B.1 BLOCKING: without ::text casts the UNION
    // coerces both branches to varchar(64) (information_schema
    // column_name type), truncating the constraint definition
    // at 63 chars so 'ai'/'none' are never seen on real
    // Postgres and the probe is permanently false after
    // 0066+0067+0068. Cast BOTH branches to text.
    // OLD PATH DISABLED: uncast union, fake-row unit tests with
    // untruncated constraint strings passed while live failed.
    const result = await client.query(
      `select column_name::text from information_schema.columns
        where table_name = 'content_versions'
          and column_name in ('media_source', 'media_attribution')
       union all
       select ('constraint:' || pg_get_constraintdef(oid))::text
         from pg_constraint
        where conname = 'content_versions_media_source_check'
          and conrelid = 'content_versions'::regclass`);
    const names = new Set(result.rows.map((row) => String(row.column_name)));
    const constraint = [...names].find((name) => name.startsWith("constraint:"));
    value = names.has("media_source") && names.has("media_attribution")
      // No check constraint = no width restriction; a present
      // constraint must admit both 'ai' and 'none' (0067/0068).
      && (constraint === undefined
        || (constraint.includes("'ai'") && constraint.includes("'none'")));
  } catch {
    value = false;
  }
  cache.set(key, { generation, value, expiresAt: Date.now() + PROBE_TTL_MS });
  return value;
}
/** Test hook: forget cached probe results. */
export function resetMediaSourceColumnCache(): void { generation += 1; }
