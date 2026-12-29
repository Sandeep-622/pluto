import { describe, expect, it } from "vitest";
import {
  parseProfileDraft,
  profileStateSchema,
  savedProfileSchema
} from "../src/profile/profile-model";

describe("profileStateSchema", () => {
  it("reads a completed profile with its role and age band", () => {
    expect(profileStateSchema.parse({ completed: true, role: "doctor", ageBand: "25_34" })).toEqual({
      completed: true,
      role: "doctor",
      ageBand: "25_34"
    });
  });

  it("treats a completed flag without both fields as incomplete, as the web app does", () => {
    expect(profileStateSchema.parse({ completed: true, role: "doctor" }).completed).toBe(false);
    expect(profileStateSchema.parse({ completed: true, ageBand: "18_24" }).completed).toBe(false);
    expect(profileStateSchema.parse({ completed: true }).completed).toBe(false);
  });

  it("reads an incomplete profile", () => {
    expect(profileStateSchema.parse({ completed: false }).completed).toBe(false);
  });

  it("rejects unknown roles and age bands", () => {
    expect(() => profileStateSchema.parse({ completed: true, role: "surgeon", ageBand: "25_34" })).toThrow();
    expect(() => profileStateSchema.parse({ completed: true, role: "doctor", ageBand: "30_40" })).toThrow();
  });

  it("rejects a non-boolean completed flag", () => {
    expect(() => profileStateSchema.parse({ completed: "yes" })).toThrow();
  });
});

describe("savedProfileSchema", () => {
  it("accepts the saved profile returned by the API", () => {
    expect(savedProfileSchema.parse({ completed: true, role: "pharmacy", ageBand: "prefer_not_to_say" })).toEqual({
      completed: true,
      role: "pharmacy",
      ageBand: "prefer_not_to_say"
    });
  });

  it("rejects a response that does not confirm completion", () => {
    expect(() => savedProfileSchema.parse({ completed: false, role: "pharmacy", ageBand: "55_plus" })).toThrow();
    expect(() => savedProfileSchema.parse({ completed: true, role: "pharmacy" })).toThrow();
  });
});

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
