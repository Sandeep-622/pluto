import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { demoPorts } from "./demo-ports.mjs";
import { demoToken } from "./demo-users.mjs";

// Run against a freshly started `bun run demo:api`; it adds messages, so restart the demo afterwards.
const sharp = createRequire(new URL("../apps/api/package.json", import.meta.url))("sharp");
const base = `http://localhost:${demoPorts.api}/api`;
const chat = (index) => `d0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const group = (index) => `d1000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const token = demoToken("demo-user");
const rohan = demoToken("demo-rohan");

async function call(path, { method = "GET", body, as = token, status = 200, signal } = {}) {
  const response = await fetch(`${base}/${path}`, {
    method, signal, headers: { authorization: `Bearer ${as}`, ...(body && !Buffer.isBuffer(body) ? { "content-type": "application/json" } : {}) },
    body: Buffer.isBuffer(body) ? body : body && JSON.stringify(body)
  });
  assert.equal(response.status, status, `${method} ${path}: ${response.status}`);
  return response;
}
const json = async (...args) => (await call(...args)).json();
const passed = (name, detail = "") => console.log(`ok  ${name}${detail ? ` (${detail})` : ""}`);

async function ask(path, body) {
  const started = Date.now();
  const response = await call(path, { method: "POST", body });
  const events = [];
  let pending = "";
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines) events.push({ at: Date.now() - started, ...JSON.parse(line) });
  }
  return events;
}

assert.deepEqual(await json("profile"), { completed: true, role: "doctor", ageBand: "25_34" });
assert.deepEqual(await json("profile", { as: rohan }), { completed: true, role: "mbbs_student", ageBand: "18_24" });
assert.deepEqual(await json("profile", { as: demoToken("demo-new") }), { completed: false });
passed("profiles");

const list = await json("conversations");
assert.equal(list.conversations.filter((item) => item.type === "direct").length, 12);
assert.equal(list.conversations.filter((item) => item.type === "group").length, 2);
assert.equal((await json(`conversations/${chat(3)}/messages`)).messages.length, 50);
passed("seeded chats and groups", "12 chats, 2 groups, 50 messages in the long chat");

const rohanList = await json("conversations", { as: rohan });
const ids = (from, type) => from.conversations.filter((item) => item.type === type).map((item) => item.id).sort();
assert.equal(ids(rohanList, "direct").length, 7);
assert.deepEqual(ids(rohanList, "group"), ids(list, "group"));
assert.equal(ids(rohanList, "direct").some((id) => ids(list, "direct").includes(id)), false);
assert.equal((await json(`conversations/${chat(101)}/messages`, { as: rohan })).messages.length, 4);
await call(`conversations/${chat(101)}/messages`, { status: 404 });
passed("second person", "7 chats of his own, the same 2 groups");

const members = (await json(`rooms/${group(1)}/members`)).members;
assert.equal(members.length, 5);
assert.equal((await json(`rooms/${group(1)}/blocks`)).blocks.length, 1);
const room = (await json(`conversations/${group(1)}/messages`)).messages;
assert.ok(room.some((message) => message.mentions?.includes(list.viewerId)) && room.some((message) => message.calc?.result));
passed("group members, removed member, mentions and shared calculator");

const events = await ask("chat", { question: "Show me a flowchart for suspected stroke", includeWeb: true, answerFormat: "combined", conversationId: randomUUID() });
const deltas = events.filter((event) => event.type === "delta");
const seconds = (deltas.at(-1).at - deltas[0].at) / 1000;
const text = deltas.map((event) => event.text).join("");
const sources = events.find((event) => event.type === "sources");
assert.ok(deltas.length >= 300 && seconds > 7.5 && seconds < 11, `${deltas.length} deltas in ${seconds}s`);
assert.ok(["## ", "**", "- ", "| --- |", "[B1]", "[W1]"].every((part) => text.includes(part)));
assert.equal(events.at(-1).type, "done");
passed("streamed answer", `${deltas.length} deltas in ${seconds.toFixed(1)} s`);

const visual = sources.bookVisuals[0];
const figure = await call(`book-assets/${visual.releaseId}/${visual.assetId}/display`);
assert.equal((await sharp(Buffer.from(await figure.arrayBuffer())).metadata()).format, "jpeg");
const web = await call(`demo-images/${new URL(sources.images[0].url).pathname.slice(1)}`);
assert.equal((await sharp(Buffer.from(await web.arrayBuffer())).metadata()).format, "png");
passed("book figure and web image");

const failed = await ask("chat", { question: "fail", includeWeb: true, answerFormat: "combined" });
assert.equal(failed.at(-1).type, "error");
const stop = new AbortController();
const slow = await call("chat", { method: "POST", signal: stop.signal, body: { question: "slow", includeWeb: true, answerFormat: "combined" } });
const reader = slow.body.getReader();
await reader.read();
stop.abort();
await assert.rejects(async () => { while (!(await reader.read()).done); }, { name: "AbortError" });
passed("fail and slow questions");

async function connect(as) {
  const { url, group: channel, enabled } = await json("realtime/negotiate", { method: "POST", as, body: { conversationId: group(1) } });
  assert.equal(enabled, true);
  const socket = new WebSocket(url, "json.webpubsub.azure.v1");
  const frames = [];
  socket.addEventListener("message", (event) => frames.push(JSON.parse(event.data)));
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const until = async (find, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await delay(50)) { const found = frames.find(find); if (found) return found; }
    assert.fail(`No matching live message. Received: ${frames.map((frame) => frame.data?.type ?? frame.type).join(", ")}`);
  };
  const created = (text) => until((frame) => frame.data?.type === "message.created" && frame.data.message.text === text);
  socket.send(JSON.stringify({ type: "joinGroup", group: channel, ackId: 2 }));
  assert.equal((await until((frame) => frame.ackId === 2)).success, true);
  return { socket, frames, until, created };
}
const { socket, frames, until, created } = await connect(token);
socket.send(JSON.stringify({ type: "joinGroup", group: "room:someone-else", ackId: 1 }));
assert.equal((await until((frame) => frame.ackId === 1)).success, false);

const otherPhone = await connect(rohan);
const say = (as, text, to) => call(`rooms/${group(1)}/messages`, { method: "POST", as, body: { text, mentions: [to], clientMessageId: randomUUID() } });
const quietFrom = frames.length;
await say(rohan, "@Demo Doctor are you on the ward?", list.viewerId);
assert.equal((await created("@Demo Doctor are you on the ward?")).data.message.senderName, "Rohan Iyer");
await say(token, "@Rohan Iyer yes, see you at 6.", rohanList.viewerId);
assert.equal((await otherPhone.created("@Rohan Iyer yes, see you at 6.")).data.message.senderId, list.viewerId);
await delay(4000);
assert.equal(frames.slice(quietFrom).filter((frame) => frame.data?.type === "message.created").length, 2);
otherPhone.socket.close();
passed("two people in one group", "each saw the other's message live, and no sample member interrupted");

const asha = members.find((member) => member.displayName === "Asha Menon");
const sentAt = Date.now();
await call(`rooms/${group(1)}/messages`, { method: "POST", body: { text: "@Asha Menon are you free tomorrow?", mentions: [asha.userId], clientMessageId: randomUUID() } });
const reply = await until((frame) => frame.data?.type === "message.created" && frame.data.message.senderId === asha.userId);
passed("live group reply over WebSocket", `${reply.data.message.senderName}: "${reply.data.message.text}" after ${((Date.now() - sentAt) / 1000).toFixed(1)} s`);

const botId = randomUUID();
const bot = await ask(`rooms/${group(1)}/ask`, { question: "@medeula explain iron deficiency", includeWeb: true, answerFormat: "combined", messageId: botId });
assert.equal(bot.at(-1).type, "done");
await until((frame) => frame.data?.type === "bot.delta" && frame.data.messageId === botId);
await until((frame) => frame.data?.type === "bot.done" && frame.data.messageId === botId);
const calc = room.find((message) => message.calc);
await call(`rooms/${group(1)}/messages/${calc.id}`, { method: "PATCH", body: { seq: calc.seq, state: { age: "2", sex: "0" }, result: "Changed by the check" } });
await until((frame) => frame.data?.type === "message.updated" && frame.data.message.id === calc.id);
passed("group answer and shared calculator updates");

const joined = await json("rooms/join", { method: "POST", body: { code: "demo-invite-journal-club" } });
assert.equal(joined.conversation.id, group(3));
const vikram = members.find((member) => member.displayName === "Vikram Singh");
await call(`rooms/${group(1)}/members/${vikram.userId}`, { method: "DELETE" });
await until((frame) => frame.data?.type === "members.changed");
await call(`rooms/${group(1)}/blocks/${vikram.userId}`, { method: "DELETE" });
socket.close();
passed("join by invite, remove and unblock");

const image = await sharp({ create: { width: 600, height: 800, channels: 3, background: "white" } }).png().toBuffer();
async function startDocument() {
  const caseId = randomUUID();
  await call("cases/chat", { method: "POST", status: 201, body: { requestId: caseId, conversationId: randomUUID(), question: "What does this report show?", processingConsent: true, lawfulUpload: true, includeWeb: true } });
  const upload = await fetch(`${base}/cases/${caseId}/extract/${randomUUID()}`, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" }, body: image });
  assert.ok(upload.ok, `Document upload: ${upload.status}`);
  return caseId;
}
const view = async (id) => (await json(`cases/${id}`)).case;
const states = [];
const documentId = await startDocument();
for (let attempt = 0; attempt < 120; attempt++) {
  const { summary, reports } = await view(documentId);
  if (states.at(-1) !== summary.status) states.push(summary.status);
  assert.ok(!["failed", "incomplete"].includes(summary.status), summary.notice);
  if (summary.status === "complete") { assert.ok(reports[0].report.answer.some((claim) => claim.evidenceRefs.length)); break; }
  await delay(300);
}
assert.equal(states.at(-1), "complete");
const cancelledId = await startDocument();
await call(`cases/${cancelledId}/cancel`, { method: "POST", body: {} });
await delay(4000);
assert.equal((await view(cancelledId)).summary.status, "cancelled");
passed("document answer and cancel", states.join(" > "));
