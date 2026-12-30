import { describe, expect, it } from "vitest";
import { parseProfileDraft } from "../src/profile/profile-model";

describe("parseProfileDraft", () => {
  it("returns the request body when both choices are valid", () => {
    expect(parseProfileDraft({ role: "mbbs_student", ageBand: "under_18" })).toEqual({
      role: "mbbs_student",
      ageBand: "under_18"
    });
  });

  it("returns null until both choices are made", () => {
    expect(parseProfileDraft({ role: null, ageBand: null })).toBeNull();
    expect(parseProfileDraft({ role: "doctor", ageBand: null })).toBeNull();
    expect(parseProfileDraft({ role: null, ageBand: "35_44" })).toBeNull();
  });

  it("rejects values outside the shared options", () => {
    expect(parseProfileDraft({ role: "nurse", ageBand: "35_44" })).toBeNull();
    expect(parseProfileDraft({ role: "doctor", ageBand: "99" })).toBeNull();
  });
});
