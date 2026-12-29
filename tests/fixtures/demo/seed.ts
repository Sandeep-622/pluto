import { TableClient, TableServiceClient } from "@azure/data-tables";
import { createHash } from "node:crypto";
import { saveProfile, userIdFor } from "../../../apps/api/src/server/analytics";
import { defaultChatStore, type AppendMessageInput } from "../../../apps/api/src/server/chat-store";
import { findTool } from "../../../packages/shared/src/calculators/registry";
import { makeValues, resultText, type ToolState } from "../../../packages/shared/src/calculators/values";
import type { RoomCalc } from "../../../packages/shared/src/contract";
import { answerSection, chatId, demoInviteCode, demoUser, groupId, members, topics, type DemoPerson, type Topic } from "./content";

const connection = process.env.AzureWebJobsStorage;
if (!connection || !/127\.0\.0\.1/.test(connection)) throw new Error("Demo data can only be written to the local storage emulator.");

const minute = 60_000;
const hour = 60 * minute;
const now = Date.now();
const [anaemia, heart, pneumonia, gas, thyroid, stroke] = topics;
const storeUser = (person: DemoPerson) => ({ userId: userIdFor(person.sub), name: person.name });

type Turn = { question: string; topic: Topic; short?: boolean; includeWeb?: boolean; status?: "stopped" | "error"; feedback?: "helpful" | "not_helpful" };
type Chat = { number: number; title: string; hoursAgo: number; turns: Turn[] };

const answered = (question: string, topic: Topic, options: Omit<Turn, "question" | "topic"> = {}): Turn => ({ question, topic, ...options });
const followUps: [string, Topic][] = [
  ["Which blood test should I ask for first?", anaemia], ["Why can ferritin look normal in iron deficiency?", anaemia], ["What would the blood film show?", anaemia],
  ["How does chronic inflammation change these results?", anaemia], ["Which history questions matter most?", anaemia], ["Now compare the types of heart failure.", heart],
  ["What does BNP add to the assessment?", heart], ["Is ejection fraction enough to choose a plan?", heart], ["What makes oedema less specific?", heart],
  ["Summarise CURB-65 for a ward round.", pneumonia], ["What does CURB-65 leave out?", pneumonia], ["How does kidney disease affect the urea item?", pneumonia],
  ["Give me a quick method for blood gases.", gas], ["When should I calculate the anion gap?", gas], ["How do I spot a mixed disorder?", gas],
  ["What does compensation look like in metabolic acidosis?", gas], ["How do I read a low TSH?", thyroid], ["Can supplements affect thyroid tests?", thyroid],
  ["When is antibody testing useful?", thyroid], ["What are common stroke mimics?", stroke], ["Why is last known well so important?", stroke],
  ["Which tasks can run in parallel?", stroke], ["Go back to anaemia: what is the next step?", anaemia], ["Make that into a short checklist.", anaemia]
];

// Long enough to test opening at the newest answer, so both people have it.
const longChat = {
  title: "Exam revision: mixed topics",
  turns: [answered(anaemia.question, anaemia), ...followUps.map(([question, topic], index) => answered(question, topic, { short: index % 4 !== 0 }))]
};

const userChats: Omit<Chat, "number">[] = [
  { title: "Iron deficiency anaemia approach", hoursAgo: 0.2, turns: [answered(anaemia.question, anaemia, { feedback: "helpful" }), answered("Which blood test should I ask for first?", anaemia, { short: true })] },
  { title: "Stroke: first hour flowchart", hoursAgo: 2, turns: [answered(stroke.question, stroke)] },
  { ...longChat, hoursAgo: 5 },
  { title: "Heart failure types compared", hoursAgo: 26, turns: [answered(heart.question, heart)] },
  { title: "CURB-65 limits", hoursAgo: 50, turns: [answered(pneumonia.question, pneumonia, { includeWeb: false }), answered("What does CURB-65 leave out?", pneumonia, { includeWeb: false, short: true })] },
  { title: "Blood gas method", hoursAgo: 75, turns: [answered(gas.question, gas)] },
  { title: "Interpreting a low TSH", hoursAgo: 100, turns: [answered(thyroid.question, thyroid, { feedback: "not_helpful" })] },
  { title: "Mixed acid-base disorders", hoursAgo: 150, turns: [answered("How do I spot a mixed acid-base disorder?", gas, { status: "stopped" })] },
  { title: "Ferritin and inflammation", hoursAgo: 200, turns: [answered("Why can ferritin look normal in iron deficiency?", anaemia, { short: true, includeWeb: false })] },
  { title: "Stroke mimics", hoursAgo: 250, turns: [answered("What are common stroke mimics?", stroke, { status: "error" })] },
  { title: "A long case name that shows how the sidebar shortens titles which do not fit on one line", hoursAgo: 290, turns: [answered("What makes oedema less specific in heart failure?", heart, { short: true })] },
  { title: "Thyroid tests during illness", hoursAgo: 325, turns: [answered("Can illness affect thyroid tests?", thyroid, { short: true })] }
];

const rohanChats: Omit<Chat, "number">[] = [
  { title: "Ejection fraction groups", hoursAgo: 0.5, turns: [answered("What is the difference between HFrEF and HFpEF?", heart, { feedback: "helpful" }), answered("What does BNP add to the assessment?", heart, { short: true })] },
  { title: "Viva practice: CURB-65", hoursAgo: 3, turns: [answered(pneumonia.question, pneumonia), answered("What does CURB-65 leave out?", pneumonia, { short: true }), answered("Summarise CURB-65 for a viva.", pneumonia, { short: true })] },
  { title: "Stroke pathway for finals", hoursAgo: 8, turns: [answered(stroke.question, stroke)] },
  { title: "When to calculate the anion gap", hoursAgo: 28, turns: [answered("When should I calculate the anion gap?", gas, { includeWeb: false })] },
  { title: "Low ferritin, normal haemoglobin", hoursAgo: 52, turns: [answered("What does a low ferritin with a normal haemoglobin mean?", anaemia, { short: true })] },
  { title: "Thyroid tests in one page", hoursAgo: 120, turns: [answered(thyroid.question, thyroid)] },
  { ...longChat, hoursAgo: 170 }
];

// The number fixes the chat's ID, so each person has a range of their own.
const numbered = (list: Omit<Chat, "number">[], first: number): Chat[] => list.map((chat, index) => ({ ...chat, number: first + index }));

async function seedChat(person: DemoPerson, chat: Chat) {
  const id = chatId(chat.number);
  const user = storeUser(person);
  const end = now - chat.hoursAgo * hour;
  const start = end - (chat.turns.length * 2 - 1) * minute;
  await defaultChatStore.ensureDirectConversation(user, id, chat.title, start);
  for (const [position, turn] of chat.turns.entries()) {
    const includeWeb = turn.includeWeb ?? true;
    const section = answerSection(turn.topic, { includeWeb, short: turn.short });
    if (turn.status) {
      section.text = section.text.slice(0, 420);
      section.status = turn.status;
      section.sources = [];
      delete section.images;
      delete section.bookVisuals;
      if (turn.status === "error") section.notice = "The connection ended before the answer finished. Please retry.";
    }
    await defaultChatStore.appendMessage(user, id, {
      id: `demo-chat-${chat.number}-q${position + 1}`, role: "user", senderType: "user", senderId: user.userId, senderName: user.name,
      text: turn.question, includeWeb, sections: [], status: "complete", createdAt: start + position * 2 * minute
    });
    await defaultChatStore.appendMessage(user, id, {
      id: `demo-chat-${chat.number}-a${position + 1}`, role: "assistant", senderType: "assistant", senderId: "medeula", senderName: "Medeula",
      text: "", includeWeb, sections: [section], status: turn.status ?? "complete", feedback: turn.feedback, createdAt: start + (position * 2 + 1) * minute
    });
  }
}

async function table(name: string): Promise<TableClient> {
  await TableServiceClient.fromConnectionString(connection!, { allowInsecureConnection: true }).createTable(name);
  return TableClient.fromConnectionString(connection!, name, { allowInsecureConnection: true });
}

type Post = { from: DemoPerson; text: string; mentions?: DemoPerson[]; calc?: { toolId: string; state: ToolState } } | { answer: Topic };
type Group = { title: string; people: DemoPerson[]; removed?: DemoPerson; inviteCode?: string; endMinutesAgo: number; posts: Post[] };

const groups: Group[] = [
  {
    title: "Cardiology study circle", people: [demoUser, members.asha, members.rohan, members.meera, members.vikram], removed: members.kabir, endMinutesAgo: 35,
    posts: [
      { from: demoUser, text: "Welcome everyone. Let's use this group for our cardiology revision this week." },
      { from: members.asha, text: "Great idea. Can we start with heart failure?" },
      { from: members.rohan, text: "Yes please. I always mix up the two ejection fraction groups." },
      { from: members.meera, text: "@Rohan Iyer I have a one-page summary, I will share it tonight.", mentions: [members.rohan] },
      { from: demoUser, text: `@medeula ${heart.question}` },
      { answer: heart },
      { from: members.vikram, text: "That table is really clear." },
      { from: members.asha, text: "@Demo Doctor could you open the stroke risk score so we can practise?", mentions: [demoUser] },
      { from: demoUser, text: "CHA₂DS₂-VASc Score for Atrial Fibrillation Stroke Risk", calc: { toolId: "cha2ds2-vasc", state: { age: "1", sex: "1", htn: "1" } } },
      { from: members.rohan, text: "I filled in the practice case: age 68, female, with hypertension." },
      { from: members.meera, text: "@Demo Doctor @Asha Menon shall we meet at 6 pm tomorrow?", mentions: [demoUser, members.asha] }
    ]
  },
  {
    title: "Ward round revision", people: [members.asha, demoUser, members.nadia, members.kabir, members.vikram, members.meera, members.rohan], endMinutesAgo: 22 * 60,
    posts: [
      { from: members.asha, text: "Today's topic is pneumonia severity." },
      { from: members.nadia, text: "I will present the first practice case." },
      { from: members.nadia, text: "CURB-65 Score for Pneumonia Severity", calc: { toolId: "curb-65", state: { rr: "1", age: "1" } } },
      { from: members.kabir, text: "@Nadia Rahman does the score include oxygen level?", mentions: [members.nadia] },
      { from: members.nadia, text: `@medeula ${pneumonia.question}` },
      { answer: pneumonia },
      { from: demoUser, text: "So we should always look at oxygen level separately." },
      { from: members.asha, text: "Exactly. Good summary, @Demo Doctor.", mentions: [demoUser] }
    ]
  },
  {
    title: "Journal club (join by invite)", people: [members.nadia, members.vikram], inviteCode: demoInviteCode, endMinutesAgo: 3 * 60,
    posts: [{ from: members.nadia, text: "Welcome to the journal club. New members can join with the invite link." }, { from: members.vikram, text: "Looking forward to it." }]
  }
];

function filledCalc(toolId: string, state: ToolState, updatedBy: string, updatedAt: number): RoomCalc {
  const tool = findTool(toolId);
  const result = tool?.compute?.(makeValues(tool.fields ?? [], state));
  if (!tool || !result) throw new Error(`The demo calculator ${toolId} has no result.`);
  return { toolId, state, result: resultText(tool, result), updatedBy, updatedAt };
}

async function seedGroups() {
  const [conversations, userConversations, roomMembers, roomBlocks, invites] = await Promise.all(
    ["plutoconversations", "plutouserconversations", "plutoroommembers", "plutoroomblocks", "plutoinvites"].map(table)
  );
  for (const [index, group] of groups.entries()) {
    const id = groupId(index + 1);
    const end = now - group.endMinutesAgo * minute;
    const start = end - (group.posts.length - 1) * 4 * minute;
    const createdAt = start - 24 * hour;
    const memberCount = group.people.length;
    const owner = userIdFor(group.people[0].sub);
    // The store gives new groups random IDs. Writing these rows directly keeps the demo IDs the same on every start.
    await conversations.upsertEntity({ partitionKey: id, rowKey: "meta", type: "group", title: group.title, createdBy: owner, createdAt, updatedAt: start, memberCount });
    for (const [position, member] of group.people.entries()) {
      const userId = userIdFor(member.sub);
      const role = position === 0 ? "owner" : "member";
      await roomMembers.upsertEntity({ partitionKey: id, rowKey: userId, userId, displayName: member.name, role, joinedAt: createdAt + position * minute });
      await userConversations.upsertEntity({ partitionKey: userId, rowKey: id, conversationId: id, type: "group", title: group.title, role, createdAt, updatedAt: start, memberCount });
    }
    if (group.removed) {
      const userId = userIdFor(group.removed.sub);
      await roomBlocks.upsertEntity({ partitionKey: id, rowKey: userId, userId, displayName: group.removed.name, blockedBy: owner, blockedAt: start });
    }
    if (group.inviteCode) {
      await invites.upsertEntity({ partitionKey: createHash("sha256").update(group.inviteCode).digest("hex"), rowKey: "invite", conversationId: id, createdBy: owner, createdAt, expiresAt: now + 7 * 24 * hour });
    }
    for (const [position, post] of group.posts.entries()) {
      const createdAt = start + position * 4 * minute;
      const base = { id: `demo-group-${index + 1}-m${position + 1}`, includeWeb: true, status: "complete" as const, createdAt };
      let message: AppendMessageInput;
      if ("answer" in post) {
        message = { ...base, role: "assistant", senderType: "assistant", senderId: "medeula", senderName: "Medeula", text: "", sections: [answerSection(post.answer)] };
      } else {
        const senderId = userIdFor(post.from.sub);
        message = {
          ...base, role: "user", senderType: "user", senderId, senderName: post.from.name, text: post.text, sections: [],
          mentions: post.mentions?.map((member) => userIdFor(member.sub)),
          calc: post.calc && filledCalc(post.calc.toolId, post.calc.state, senderId, createdAt)
        };
      }
      await defaultChatStore.appendMessage(storeUser(group.people[0]), id, message);
    }
  }
}

const profilesSaved = await Promise.all([
  saveProfile(demoUser, { role: "doctor", ageBand: "25_34" }),
  saveProfile(members.rohan, { role: "mbbs_student", ageBand: "18_24" })
]);
if (!profilesSaved.every(Boolean)) throw new Error("The demo profiles could not be saved.");
// Groups first: they create the shared tables, which must not exist yet.
await seedGroups();
for (const chat of numbered(userChats, 1)) await seedChat(demoUser, chat);
for (const chat of numbered(rohanChats, 101)) await seedChat(members.rohan, chat);
console.log(`Demo data ready: ${userChats.length} chats for ${demoUser.name}, ${rohanChats.length} for ${members.rohan.name}, and ${groups.length} study groups.`);
