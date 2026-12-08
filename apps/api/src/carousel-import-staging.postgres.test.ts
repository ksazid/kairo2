import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it } from "vitest";
import { stageExactCarouselImport, type CarouselImportStagingPorts } from "./carousel-import-staging";

const connectionString = process.env.KAIRO_DISPOSABLE_CAROUSEL_TEST_DB;
const isLocal = connectionString && ["127.0.0.1", "localhost"].includes(new URL(connectionString).hostname);
const pgTest = isLocal ? it : it.skip;
const schema = `exact_carousel_fixture_${randomBytes(8).toString("hex")}`;
const tables = {draft: `${schema}.draft`, staged: `${schema}.staged`, slides: `${schema}.slides`, publish: `${schema}.publish_commands`};
const scope = { accountId:"owner", workspaceId:"workspace", brandId:"brand", projectId:"project" };
const approved = { workspaceId:scope.workspaceId,brandId:scope.brandId,projectId:scope.projectId,projectRevision:1,contentVersionId:"v1",channelAccountId:"ig1" };
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
let pool: Pool;
let slides: Array<{slideId:string;bytes:Buffer}>;
beforeAll(async () => {
  if (!isLocal) return;
  pool = new Pool({ connectionString });
  await pool.query(`create schema ${schema};
    create table ${tables.draft} (project text primary key, binding jsonb not null);
    create table ${tables.staged} (key text primary key, project text not null, state text not null);
    create table ${tables.slides} (key text references ${tables.staged}(key), position integer, bytes bytea, primary key(key,position));
    create table ${tables.publish} (id text primary key);`);
  await pool.query(`insert into ${tables.draft} values ($1,$2)`,[scope.projectId,approved]);
  slides = await Promise.all(["#123456","#654321"].map(async(background,i)=>({slideId:`slide-${i}`,
    bytes:await sharp({create:{width:1080,height:1350,channels:3,background}}).jpeg().toBuffer()})));
});
afterAll(async () => {
  if (!pool) return;
  await pool.query(`drop schema ${schema} cascade`).finally(()=>pool.end());
});

// Disposable contract adapter. It intentionally does not write to production Kairo tables.
function makePorts(beforeSave?: () => Promise<void>): CarouselImportStagingPorts {
  return {
    resolve:async requested=>{
      if (requested.accountId !== scope.accountId || requested.workspaceId !== scope.workspaceId ||
          requested.brandId !== scope.brandId || requested.projectId !== scope.projectId) return null;
      const result = await pool.query(`select binding from ${tables.draft} where project=$1`,[requested.projectId]);
      if (!result.rows[0]) return null;
      return {current:result.rows[0].binding, trusted:{draft:approved,slides:slides.map(s=>({slideId:s.slideId,sha256:hash(s.bytes)}))}};
    },
    savePrivateOnce:async (requested,bundle)=>{
      await beforeSave?.();
      const client = await pool.connect();
      try {
        await client.query("begin");
        const match = await client.query(`select project from ${tables.draft} where project=$1 and binding=$2::jsonb for update`,[requested.projectId,bundle.draft]);
        if (match.rowCount !== 1) throw new Error("Draft changed before save");
        const inserted = await client.query(`insert into ${tables.staged} values ($1,$2,$3) on conflict(key) do nothing returning key`,
          [bundle.idempotencyKey,requested.projectId,bundle.status]);
        if (inserted.rowCount) for (const s of bundle.slides)
          await client.query(`insert into ${tables.slides} values ($1,$2,$3)`,[bundle.idempotencyKey,s.position,s.bytes]);
        await client.query("commit");
        return {id:bundle.idempotencyKey};
      } catch(error) {
        await client.query("rollback");
        throw error;
      } finally { client.release(); }
    },
  };
}

pgTest("concurrent saves and reconnect preserve only one private version with exact slide bytes", async () => {
  const [a,b] = await Promise.all([stageExactCarouselImport(makePorts(),scope,slides),stageExactCarouselImport(makePorts(),scope,slides)]);
  expect(a).toEqual(b);
  expect(await stageExactCarouselImport(makePorts(),scope,slides)).toEqual(a);
  expect((await pool.query(`select state from ${tables.staged}`)).rows).toEqual([{state:"private-staged"}]);
  const {rows} = await pool.query(`select bytes from ${tables.slides} where key=$1 order by position`,[a.id]);
  expect(rows.map(r=>hash(r.bytes))).toEqual(slides.map(s=>hash(s.bytes)));
  expect((await pool.query(`select id from ${tables.publish}`)).rows).toEqual([]);
});

pgTest("editing after preflight is rejected during the same locked save, with no second version or command",async()=>{
  const edited = {...approved,projectRevision:2,contentVersionId:"v2"};
  const count = async () => (await pool.query(`select count(*)::int as n from ${tables.staged}`)).rows[0].n;
  const before = await count();
  try {
    await expect(stageExactCarouselImport(makePorts(async()=>{
    await pool.query(`update ${tables.draft} set binding=$1 where project=$2`,[edited,scope.projectId]);
    }),scope,slides)).rejects.toThrow("Draft changed before save");
  } finally {
    await pool.query(`update ${tables.draft} set binding=$1 where project=$2`,[approved,scope.projectId]);
  }
  expect(await count()).toBe(before);
  expect((await pool.query(`select id from ${tables.publish}`)).rows).toEqual([]);
});
