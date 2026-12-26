import { describe, expect, it } from "vitest";
import {
  activeMentionQuery,
  insertMention,
  mentionOptions,
  mentionedUserIds,
  splitMentions,
  type MentionMember,
  type MentionOption
} from "../apps/frontend/web/src/lib/mentions";

const members: MentionMember[] = [
  { userId: "user-ravi-0001", displayName: "Ravi Kumar" },
  { userId: "user-priya-0001", displayName: "Priya Shah", picture: "https://example.test/priya.png" },
  { userId: "user-priyanka-0001", displayName: "Priyanka" },
  { userId: "user-asha-0001", displayName: "Asha" },
  { userId: "user-blank-0001", displayName: "   " }
];

const labels = (options: MentionOption[]) => options.map((option) => option.label);

describe("activeMentionQuery", () => {
  it("opens on an @ that starts a word, with the text typed after it", () => {
    expect(activeMentionQuery("@pri", 4)).toEqual({ start: 0, query: "pri" });
    expect(activeMentionQuery("hi there @pri", 13)).toEqual({ start: 9, query: "pri" });
    expect(activeMentionQuery("hi\n@", 4)).toEqual({ start: 3, query: "" });
  });

  it("ignores an @ inside a word, such as an email address", () => {
    expect(activeMentionQuery("mail me at asha@clinic", 22)).toBeNull();
  });

  it("looks only at the text before the caret", () => {
    expect(activeMentionQuery("hi @pri", 2)).toBeNull();
    expect(activeMentionQuery("@pri again", 3)).toEqual({ start: 0, query: "pr" });
  });

  it("closes when the typed text is long or spans a line", () => {
    expect(activeMentionQuery(`@${"a".repeat(40)}`, 41)).toEqual({ start: 0, query: "a".repeat(40) });
    expect(activeMentionQuery(`@${"a".repeat(41)}`, 42)).toBeNull();
    expect(activeMentionQuery("@pri\nnext", 8)).toBeNull();
  });

  it("clamps a caret that is outside the text", () => {
    expect(activeMentionQuery("@as", 99)).toEqual({ start: 0, query: "as" });
  });
});

describe("mentionOptions", () => {
  it("lists names that start with the query before names that have a word that does", () => {
    expect(labels(mentionOptions(members, "pri"))).toEqual(["Priya Shah", "Priyanka"]);
    expect(labels(mentionOptions(members, "kum"))).toEqual(["Ravi Kumar"]);
  });

  it("ranks a prefix match above a word match even when the word match sorts first", () => {
    const pair: MentionMember[] = [
      { userId: "user-amy-0001", displayName: "Amy Zoe" },
      { userId: "user-zed-0001", displayName: "Zed" }
    ];
    expect(labels(mentionOptions(pair, "z"))).toEqual(["Zed", "Amy Zoe"]);
  });

  it("offers everyone in name order, with Medeula last, when the query is empty", () => {
    expect(labels(mentionOptions(members, ""))).toEqual(["Asha", "Priya Shah", "Priyanka", "Ravi Kumar", "medeula"]);
  });

  it("offers Medeula only while the query fits its name", () => {
    expect(labels(mentionOptions(members, "med"))).toEqual(["medeula"]);
    expect(mentionOptions(members, "medx")).toEqual([]);
    expect(mentionOptions(members, "medeula")).toEqual([{ kind: "medeula", label: "medeula" }]);
  });

  it("ignores case and extra spaces in the query", () => {
    expect(labels(mentionOptions(members, "  PRI  "))).toEqual(["Priya Shah", "Priyanka"]);
    expect(labels(mentionOptions(members, "priya   shah"))).toEqual(["Priya Shah"]);
  });

  it("skips a member with a blank name and keeps the picture for the avatar", () => {
    expect(mentionOptions(members, "priya")[0]).toEqual({
      kind: "member",
      userId: "user-priya-0001",
      label: "Priya Shah",
      picture: "https://example.test/priya.png"
    });
    expect(mentionOptions(members, "").some((option) => option.kind === "member" && option.userId === "user-blank-0001")).toBe(false);
  });
});

describe("insertMention", () => {
  it("replaces the @query with the name and a space, and puts the caret after the space", () => {
    expect(insertMention("hi @pr", { start: 3, query: "pr" }, 6, "Priya Shah")).toEqual({ text: "hi @Priya Shah ", caret: 15 });
  });

  it("does not add a second space when the text already has whitespace after the caret", () => {
    expect(insertMention("@pr there", { start: 0, query: "pr" }, 3, "Priya")).toEqual({ text: "@Priya there", caret: 7 });
  });
});

describe("mentionedUserIds", () => {
  const picked = [
    { userId: "user-priya-0001", label: "Priya Shah" },
    { userId: "user-ravi-0001", label: "Ravi Kumar" }
  ];

  it("keeps the picked members whose @name is still in the text", () => {
    expect(mentionedUserIds("ask @Priya Shah, cc me", picked)).toEqual(["user-priya-0001"]);
  });

  it("does not count a name that is only the start of a longer name", () => {
    expect(mentionedUserIds("@Priya Shahzad is here", picked)).toEqual([]);
  });

  it("matches regardless of case and lists each member once", () => {
    expect(mentionedUserIds("@priya shah and @PRIYA SHAH", [...picked, picked[0]])).toEqual(["user-priya-0001"]);
  });

  it("drops a pick whose name was deleted from the text", () => {
    expect(mentionedUserIds("ask the group", picked)).toEqual([]);
  });

  it("treats punctuation in a name as text, not as a pattern", () => {
    expect(mentionedUserIds("hi @Dr. A+B", [{ userId: "user-ab-0001", label: "Dr. A+B" }])).toEqual(["user-ab-0001"]);
    expect(mentionedUserIds("hi @Dr. AxB", [{ userId: "user-ab-0001", label: "Dr. A+B" }])).toEqual([]);
  });
});

describe("splitMentions", () => {
  it("returns the whole text as plain when no names are given", () => {
    expect(splitMentions("hello @Priya", [])).toEqual([{ text: "hello @Priya", mention: false }]);
  });

  it("marks each @name that matches a given member", () => {
    expect(splitMentions("Hi @Priya Shah, and @Ravi Kumar?", ["Priya Shah", "Ravi Kumar"])).toEqual([
      { text: "Hi ", mention: false },
      { text: "@Priya Shah", mention: true },
      { text: ", and ", mention: false },
      { text: "@Ravi Kumar", mention: true },
      { text: "?", mention: false }
    ]);
  });

  it("prefers the longer of two names that share a start", () => {
    expect(splitMentions("@Priya Shah", ["Priya", "Priya Shah"])).toEqual([{ text: "@Priya Shah", mention: true }]);
  });

  it("does not mark an @ that is only the start of a longer word", () => {
    expect(splitMentions("@Priyanka", ["Priya"])).toEqual([{ text: "@Priyanka", mention: false }]);
  });

  it("keeps plain text when nothing matches, including an empty message", () => {
    expect(splitMentions("", ["Priya"])).toEqual([{ text: "", mention: false }]);
    expect(splitMentions("no names here", ["Priya"])).toEqual([{ text: "no names here", mention: false }]);
  });
});
