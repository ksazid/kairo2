import { describe, expect, it } from "vitest";
import { readIsolatedTestAdmin } from "./isolated-postgres";

describe("disposable PostgreSQL administrator guard", () => {
  const valid = "postgresql://kairo_test:disposable@127.0.0.1:56572/kairo_test_admin";
  it("accepts only the explicitly named local test target", () => {
    expect(readIsolatedTestAdmin(valid).pathname).toBe("/kairo_test_admin");
  });
  it.each([
    "not-a-url",
    valid.replace("127.0.0.1", "database.example.test"),
    valid.replace("127.0.0.1", "localhost"),
    valid.replace(":56572", ""),
    valid.replace("kairo_test_admin", "kairo_production"),
    valid.replace("kairo_test:", "postgres:"),
    valid.replace(":disposable", ""),
    valid.replace("postgresql:", "http:"),
    valid + "?host=database.example.test",
    valid + "?options=-csearch_path=custom",
    valid + "#other",
  ])("rejects a target outside the isolated contract", value => {
    expect(() => readIsolatedTestAdmin(value)).toThrow(/KAIRO_TEST_PG_ADMIN_URL/);
    try { readIsolatedTestAdmin(value); }
    catch (error) { expect(String(error)).not.toContain("disposable@"); }
  });
});
