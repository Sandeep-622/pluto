// Google's and Apple's checks that find a missing label or hard-to-read text. Everything else they find is only reported:
// touch areas, for example, are larger than these tools can see, because of hitSlop.
const failing = {
  android: { SpeakableTextPresentCheck: "missing label", TextContrastCheck: "low contrast" },
  ios: { sufficientElementDescription: "missing label", contrast: "low contrast" }
};

// Google measures colours from a screenshot, which says little about text that the edge of a list cuts off.
const cutOff = /only partially visible/;

const matches = (exception, platform, finding) =>
  exception.platform === platform && ["screen", "check", "id", "label"].every((key) => exception[key] === finding[key]);

/** Splits findings into the ones that fail the run, the ones with an agreed exception, and the rest. */
export function judgeFindings(platform, findings, exceptions) {
  const failed = [];
  const excepted = [];
  const reported = [];
  for (const finding of findings) {
    const problem = failing[platform][finding.check];
    if (!problem || (finding.check === "TextContrastCheck" && cutOff.test(finding.message))) reported.push(finding);
    else if (exceptions.some((exception) => matches(exception, platform, finding))) excepted.push(finding);
    else failed.push({ ...finding, problem });
  }
  const unused = exceptions.filter((exception) => exception.platform === platform && !excepted.some((finding) => matches(exception, platform, finding)));
  return { failed, excepted, reported, unused };
}

export function describeFinding({ screen, theme, problem, check, id, label, type, frame, message }) {
  return `${problem ?? check} on ${screen} (${theme}): ${[id && `id "${id}"`, `label "${label}"`, type, frame].filter(Boolean).join(", ")}. ${message}`;
}
