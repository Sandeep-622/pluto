// The demo app signs in as a different person on each platform, with chats of their own (tests/fixtures/demo/seed.ts).
// Each uses another shared group, so two phones can run the same journey at the same time.
output.me = maestro.platform === "ios"
  ? {
      name: "Rohan Iyer", newest: "Ejection fraction groups", old: "Stroke pathway for finals",
      pin: "Low ferritin, normal haemoglobin", rename: "Viva practice: CURB-65",
      bulk: ["When to calculate the anion gap", "Thyroid tests in one page"],
      group: "Ward round revision", lastPost: "Exactly\\. Good summary.*"
    }
  : {
      name: "Demo Doctor", newest: "Iron deficiency anaemia approach", old: "Stroke: first hour flowchart",
      pin: "Heart failure types compared", rename: "CURB-65 limits",
      bulk: ["Blood gas method", "Interpreting a low TSH"],
      group: "Cardiology study circle", lastPost: ".*shall we meet at 6 pm tomorrow\\?"
    };
