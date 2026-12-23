import { describe, expect, it } from "vitest";
import { matchReview } from "./match-review";

describe("confirmation against server eligibility", () => {
  const row = {fieldKey:"identity.language", section:"identity", value:"English", state:"inferred", version:2};
  const action = {fieldKey:row.fieldKey, section:row.section, value:row.value, expectedVersion:2};
  it("uses server values and drops extra markers", () => {
    expect(matchReview([{...action, approved:true}], [row])).toEqual([action]);
  });
  it("rejects edits, stale actions and duplicate selection before writing", () => {
    for (const change of [{value:"Finnish"}, {expectedVersion:1}, {expectedVersion:undefined}, {section:"content"}, {fieldKey:"identity.offers"}])
      expect(matchReview([{...action,...change}], [row])).toBeNull();
    expect(matchReview([action,action], [row])).toBeNull();
    expect(matchReview([action,null], [row])).toBeNull();
  });
  it("fails closed on absent, blocked, ambiguous or unversioned rows", () => {
    for (const rows of [[],[row,row],[{...row,state:"blocked"}],[{...row,version:undefined}]])
      expect(matchReview([action],rows)).toBeNull();
  });
});
