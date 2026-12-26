import type { PoolClient } from "pg";
/** Shared by every Brand Brain writer and the final first-week save txn.
 * Namespace keeps these keys distinct from external identity/request locks. */
export async function lockFirstWeekFacts(client:PoolClient,brandId:string){
  await client.query("select pg_advisory_xact_lock(hashtextextended($1,0))",[`kairo:first-week:facts:${brandId}`]);
}
