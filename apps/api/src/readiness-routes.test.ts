import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerReadinessRoutes } from "./readiness-routes";

const sha="0123456789abcdef0123456789abcdef01234567";

describe("readiness routes",()=>{
  it("serves healthy state",async()=>{const app=Fastify();registerReadinessRoutes(app,{releaseSha:sha,check:async()=>{}});expect((await app.inject({method:"GET",url:"/health/ready"})).statusCode).toBe(200);expect((await app.inject({method:"GET",url:"/version"})).json()).toEqual({releaseSha:sha});await app.close()});
  it("serves unavailable state",async()=>{const app=Fastify();registerReadinessRoutes(app,{releaseSha:sha,check:async()=>{throw new Error("x")}});const response=await app.inject({method:"GET",url:"/health/ready"});expect(response.statusCode).toBe(503);expect(response.json()).toEqual({status:"not-ready"});await app.close()});
  it("reports the exact current Render commit instead of a stale configured value", async () => {
    const app = Fastify();
    const actual = "a".repeat(40);
    try {
      registerReadinessRoutes(app, { releaseSha: sha, runtime: { render: "true", gitCommit: actual }, check: async () => {} });
      const response = await app.inject({ method: "GET", url: "/version" });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ releaseSha: actual });
    } finally { await app.close(); }
  });

  it.each([undefined, "abc123", "not-a-commit"])("leaves health unaffected when Render commit is unavailable (%s)", async gitCommit => {
    const app = Fastify();
    try {
      registerReadinessRoutes(app, { releaseSha: sha, runtime: { render: "true", gitCommit }, check: async () => {} });
      const response = await app.inject({ method: "GET", url: "/version" });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ status: "version-unavailable" });
      for (const url of ["/health/live", "/health/ready"])
        expect((await app.inject({ method: "GET", url })).statusCode).toBe(200);
    } finally { await app.close(); }
  });

  it("retains the configured release off Render", async () => {
    const app = Fastify();
    try {
      registerReadinessRoutes(app, { releaseSha: sha, runtime: { render: "false", gitCommit: "a".repeat(40) }, check: async () => {} });
      expect((await app.inject({ method: "GET", url: "/version" })).json()).toEqual({ releaseSha: sha });
    } finally { await app.close(); }
  });
});
