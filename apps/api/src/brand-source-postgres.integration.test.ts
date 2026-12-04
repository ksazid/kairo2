import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { KairoService } from "@kairo/domain";
import { PgKairoRepository } from "./postgres-store";

const url = process.env.TEST_DATABASE_URL;
const pg = url ? describe : describe.skip;
pg("PostgreSQL Brand source intake", () => {
  it("serializes concurrent equivalent URLs per Brand without re-enabling a paused source", async () => {
    const schema = "source_intake_" + randomUUID().replaceAll("-", "");
    const admin = new Pool({ connectionString: url });
    const pool = new Pool({ connectionString: url, max: 2, options: `-c search_path=${schema}` });
    try {
      await admin.query(`create schema ${schema}`);
      await pool.query(`
        create table brands(id text primary key,workspace_id text not null,name text,public_source_url text,public_profile_url text);
        create table workspace_memberships(workspace_id text,account_id text,active boolean);
        create table knowledge_sources(id text primary key,workspace_id text,brand_id text,source_type text,status text,title text,source_url text,raw_content text,content_type text,size_bytes int,content_hash text,created_by_account_id text,object_key text, created_at timestamptz not null default now(),updated_at timestamptz not null default now(),removed_at timestamptz);
        create table audit_events(id text primary key,workspace_id text,account_id text,event_type text,subject_id text);
        insert into brands (id,workspace_id) values ('a','w'),('b','w'),('other','other-w');
        insert into workspace_memberships values ('w','member',true);
      `);
      const service = new KairoService(new PgKairoRepository(pool));
      const add = (brand: string, url: string) => service.createKnowledgeSource("member", brand, { type: "website", url });
      const outcomes = await Promise.allSettled([
        add("a", "https://EXAMPLE.com:443/about#heading"),
        add("a", "https://example.com/about"),
      ]);
      const wins = outcomes.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
      expect(wins, outcomes.flatMap(result => result.status === "rejected" ? [String(result.reason)] : []).join("; ")).toHaveLength(1);
      expect(outcomes.find(result => result.status === "rejected")).toMatchObject({ reason: { message: expect.stringContaining("already saved") } });
      await service.setKnowledgeSourceStatus("member", "a", wins[0]!.id, "disabled");
      await expect(add("a", "https://example.com/about#other")).rejects.toThrow("already saved");
      await expect(add("b", "https://example.com/about")).resolves.toMatchObject({ brandId: "b" });
      await expect(add("other", "https://example.com/about")).rejects.toThrow("Brand not found");
      const persisted = await pool.query("select source_url,status from knowledge_sources where brand_id='a'");
      expect(persisted.rows).toEqual([{ source_url: "https://example.com/about", status: "disabled" }]);
    } finally {
      await pool.end();
      await admin.query(`drop schema if exists ${schema} cascade`);
      await admin.end();
    }
  });
});
