import { describe, expect, it } from "vitest";
import { judgeFindings } from "../scripts/accessibility-findings.mjs";
import { findProblem } from "../scripts/android-device.mjs";

const finding = (check: string, more = {}) => ({ screen: "chat", theme: "light", check, id: "open-navigation", label: "", type: "Button", frame: "", message: "", ...more });

describe("accessibility findings", () => {
  it("fail for a missing label or low contrast and are only reported for the rest", () => {
    const { failed, reported } = judgeFindings("android", [finding("SpeakableTextPresentCheck"), finding("TextContrastCheck"), finding("TouchTargetSizeCheck")], []);
    expect(failed.map(({ problem }) => problem)).toEqual(["missing label", "low contrast"]);
    expect(reported.map(({ check }) => check)).toEqual(["TouchTargetSizeCheck"]);
    expect(judgeFindings("ios", [finding("sufficientElementDescription"), finding("contrast"), finding("hitRegion")], []).failed).toHaveLength(2);
  });

  it("do not fail for text that the edge of a list cuts off", () => {
    expect(judgeFindings("android", [finding("TextContrastCheck", { message: "This item may be only partially visible within a scrollable container." })], []).failed).toEqual([]);
  });

  it("pass with an exception for exactly this element, which is reported once it is not needed", () => {
    const exception = { platform: "android", screen: "chat", check: "TextContrastCheck", id: "", label: "Owner", reason: "Brand colour" };
    const owner = finding("TextContrastCheck", { id: "", label: "Owner" });
    expect(judgeFindings("android", [owner], [exception])).toMatchObject({ failed: [], excepted: [owner], unused: [] });
    expect(judgeFindings("android", [{ ...owner, label: "Other" }, { ...owner, screen: "drawer" }], [exception])).toMatchObject({ failed: [{}, {}], unused: [exception] });
  });
});

describe("crashes and freezes in Android's event log", () => {
  const app = "com.medeula.app";

  it("are found for this app", () => {
    expect(findProblem("01-02 18:07:47.003  1000  1000 I am_crash: [27205,0,com.medeula.app,952680005,java.lang.Error,boom,A.java,1]", app)).toBe("crash");
    expect(findProblem("01-02 18:07:47.003  1000  1000 I am_anr  : [0,27205,com.medeula.app,952680005,Input dispatching timed out]", app)).toBe("freeze");
  });

  it("do not count for other apps, such as a slow launcher or the demo app", () => {
    const log = ["I am_anr  : [0,1,com.google.android.apps.nexuslauncher,0,slow]", "I am_crash: [1,0,com.medeula.app.demo,0,java.lang.Error,boom,A.java,1]", "--------- beginning of events"].join("\n");
    expect(findProblem(log, app)).toBeNull();
  });
});
