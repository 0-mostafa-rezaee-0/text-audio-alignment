// Drive mode: the full flow for one user, and that users stay apart.
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const Drive = require("../../app/static/drive-core.js");
const { fakeDrive } = require("./fake_drive.js");

const ALIGNMENT = {
  duration: 1, unit: "sentence", notes: [], exports: { srt: "1" },
  words: [{ text: "Hello.", start: 0, end: 1 }],
  sentences: [{ text: "Hello.", start: 0, end: 1, first_word: 0, last_word: 0 }],
};
const alignFn = async () => ALIGNMENT;

async function signIn(drive, token) {
  return Drive.createSession(token, drive.fetch);
}

// A user with a connected folder holding one text and one audio file.
async function setUp(drive, token, owner) {
  const session = await signIn(drive, token);
  const folder = await Drive.createFolder(session, "Practice");
  const textId = drive.add(owner, { name: "t.txt", mimeType: "text/plain", parents: [folder.id], content: `${owner} says hello.` });
  const audioId = drive.add(owner, { name: "a.wav", mimeType: "audio/wav", parents: [folder.id], content: `${owner}-audio` });
  return { session, folderId: folder.id, textId, audioId };
}

const results = (drive) => [...drive.files.values()].filter((f) => f.appProperties.textalign === "result");

test("align, save to the user's own folder, list and reopen", async () => {
  const drive = fakeDrive();
  const a = await setUp(drive, "token-a", "alice");
  let seenText;
  const out = await Drive.alignAndSave(a.session, {
    ...a, now: new Date("2026-01-02T03:04:00Z"),
    alignFn: async (blob, name, text) => { seenText = text; return ALIGNMENT; },
  });
  assert.strictEqual(out.saveError, null);
  assert.strictEqual(seenText, "alice says hello.");
  const list = await Drive.listResults(a.session, a.folderId);
  assert.deepStrictEqual(list.map((f) => f.name), ["a (2026-01-02 03.04).align.json"]);
  assert.strictEqual(results(drive)[0].owner, "alice");
  const opened = await Drive.openResult(a.session, list[0].id);
  assert.deepStrictEqual(opened.alignment, ALIGNMENT);
  assert.strictEqual(await opened.audioBlob.text(), "alice-audio");
  assert.strictEqual((await Drive.findFolder(a.session)).id, a.folderId);
});

test("cross-user: one user cannot see or use another user's data", async () => {
  const drive = fakeDrive();
  const a = await setUp(drive, "token-a", "alice");
  await Drive.alignAndSave(a.session, { ...a, alignFn });
  const [saved] = await Drive.listResults(a.session, a.folderId);

  const b = await signIn(drive, "token-b");
  assert.strictEqual(await Drive.findFolder(b), null);
  assert.deepStrictEqual(await Drive.listResults(b, a.folderId), []);
  await assert.rejects(Drive.openResult(b, saved.id), { status: 404 });
  await assert.rejects(Drive.alignAndSave(b, { ...a, alignFn }), { status: 404 });
  await assert.rejects(Drive.connectFolder(b, a.folderId), { status: 404 });
  assert.strictEqual(results(drive).length, 1);
});

test("cross-user: a job still running at sign-out is dropped, not saved for the next user", async () => {
  const drive = fakeDrive();
  const a = await setUp(drive, "token-a", "alice");
  let release, started;
  const running = new Promise((resolve) => { started = resolve; });
  const job = Drive.alignAndSave(a.session, {
    ...a, alignFn: () => new Promise((resolve) => { release = resolve; started(); }),
  });
  await running;

  a.session.end(); // Alice signs out
  const b = await signIn(drive, "token-b"); // Bob signs in on the same page
  await Drive.createFolder(b, "Practice");
  const before = drive.log.length;
  release(ALIGNMENT);

  await assert.rejects(job, Drive.SessionEnded);
  assert.strictEqual(drive.log.length, before, "the old job made another request");
  assert.strictEqual(results(drive).length, 0);
});

test("cross-user: an ended session makes no request and returns no late answer", async () => {
  const drive = fakeDrive();
  const a = await setUp(drive, "token-a", "alice");
  let answer;
  const slow = Drive.createSession("token-a", () => new Promise((resolve) => { answer = resolve; }));
  const late = Drive.getUser(slow);
  slow.end();
  answer(new Response(JSON.stringify({ user: { emailAddress: "alice@example.com" } })));
  await assert.rejects(late, Drive.SessionEnded);

  a.session.end();
  const before = drive.log.length;
  await assert.rejects(Drive.listResults(a.session, a.folderId), Drive.SessionEnded);
  assert.strictEqual(drive.log.length, before);
});

test("a saved file that is not an alignment is refused", async () => {
  const drive = fakeDrive();
  const a = await setUp(drive, "token-a", "alice");
  const id = drive.add("alice", { name: "x.align.json", content: JSON.stringify({ format: "something else" }) });
  await assert.rejects(Drive.openResult(a.session, id), /not a saved alignment/);
  const record = { format: "textalign-result", version: 1, audio: { id: "x" }, alignment: ALIGNMENT };
  assert.strictEqual(Drive.checkResult(record), record);
  const broken = { ...record, alignment: { ...ALIGNMENT, sentences: [{ text: "x", start: 0, end: 1, first_word: 0, last_word: 9 }] } };
  assert.throws(() => Drive.checkResult(broken));
});

test("an expired token is reported as 401", async () => {
  const drive = fakeDrive();
  const session = await signIn(drive, "expired");
  await assert.rejects(Drive.getUser(session), { status: 401 });
});
