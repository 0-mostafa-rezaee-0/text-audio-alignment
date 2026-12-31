// Lessons and progress in the user's Drive, and that users stay apart.
import assert from "node:assert";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkLesson, createLesson, hasTimes, markPlayed, restart, setPosition, setTimes, summary } from "../../app/static/practice/lesson.mjs";
import { DriveStore } from "../../app/static/practice/stores.mjs";

const require = createRequire(import.meta.url);
const Drive = require("../../app/static/drive-core.js");
const { fakeDrive } = require("./fake_drive.js");

const TIMES = [{ start: 0, end: 1 }, { start: 1.35, end: 2 }];
const make = (extra) => createLesson({ title: "About me: part 1/2", sentences: ["Hello.", "I am new here."], voice: { engine: "kokoro", name: "af_heart" }, ...extra });
const wav = () => new Blob(["sound"], { type: "audio/wav" });

async function signIn(drive, token) {
  const session = Drive.createSession(token, drive.fetch);
  const folder = (await Drive.findFolder(session)) || (await Drive.createFolder(session, "Practice"));
  return new DriveStore(Drive, session, folder.id);
}

test("make a lesson, add its sound, practise, and open it on another device", async () => {
  const drive = fakeDrive();
  const store = await signIn(drive, "token-a");
  let lesson = await store.create(make());
  assert.ok(lesson.id);
  assert.ok(!hasTimes(lesson));
  setTimes(lesson, TIMES);
  lesson = await store.attachAudio(lesson, wav());
  markPlayed(lesson, 0);
  setPosition(lesson, 1);
  await store.update(lesson);

  const elsewhere = await signIn(drive, "token-a");
  const [item] = await elsewhere.list();
  assert.deepStrictEqual({ ...item, updated: null }, { id: lesson.id, title: "About me part 1 2", total: 2, done: 1, position: 1, updated: null });
  const opened = await elsewhere.open(item.id);
  assert.strictEqual(opened.lesson.title, "About me: part 1/2");
  assert.deepStrictEqual(opened.lesson.progress.plays, [1, 0]);
  assert.strictEqual(opened.lesson.progress.position, 1);
  assert.strictEqual(opened.lesson.sentences[1].start, 1.35);
  assert.strictEqual(await opened.audio.text(), "sound");
});

test("cross-user: another user sees, opens, changes and deletes nothing", async () => {
  const drive = fakeDrive();
  const a = await signIn(drive, "token-a");
  const lesson = await a.create(make({ times: TIMES }), wav());
  const b = await signIn(drive, "token-b");
  assert.deepStrictEqual(await b.list(), []);
  await assert.rejects(b.open(lesson.id), { status: 404 });
  await assert.rejects(b.update(lesson), { status: 404 });
  await assert.rejects(b.remove(lesson.id), { status: 404 });
  await assert.rejects(new DriveStore(Drive, b.session, a.folderId).create(make()), { status: 404 });
  assert.strictEqual((await a.list()).length, 1);
});

test("cross-user: a voice that is finished after sign-out is not saved", async () => {
  const drive = fakeDrive();
  const a = await signIn(drive, "token-a");
  const lesson = await a.create(make());
  setTimes(lesson, TIMES);
  a.session.end();
  await signIn(drive, "token-b");
  const before = drive.log.length;
  await assert.rejects(a.attachAudio(lesson, wav()), Drive.SessionEnded);
  assert.strictEqual(drive.log.length, before);
});

test("deleting moves the lesson and the app's own audio to the bin, not a picked recording", async () => {
  const drive = fakeDrive();
  const store = await signIn(drive, "token-a");
  const lesson = await store.create(make({ times: TIMES }), wav());
  await store.remove(lesson.id);
  assert.deepStrictEqual(await store.list(), []);
  const audio = drive.files.get(lesson.audio.id);
  assert.ok(audio.trashed && drive.files.get(lesson.id).trashed);

  const picked = drive.add("alice", { name: "mine.mp3", content: "x" });
  const other = await store.create(make());
  other.audio = { id: picked };
  await store.update(other);
  await store.remove(other.id);
  assert.ok(!drive.files.get(picked).trashed);
});

test("a damaged file is refused", async () => {
  const drive = fakeDrive();
  const store = await signIn(drive, "token-a");
  const good = make({ times: TIMES });
  assert.strictEqual(checkLesson(good), good);
  const broken = [
    null, { ...good, format: "x" }, { ...good, sentences: [] }, { ...good, sentences: [{ text: "a", start: 2, end: 1 }, good.sentences[1]] },
    { ...good, progress: { ...good.progress, plays: [0] } }, { ...good, progress: { ...good.progress, position: 9 } }, { ...good, voice: { engine: "other" } },
  ];
  for (const record of broken) assert.throws(() => checkLesson(record), /not a saved lesson/);
  const id = drive.add("alice", { name: "x.lesson.json", content: "{\"format\":\"?\"}" });
  await assert.rejects(store.open(id), /not a saved lesson/);
});

test("progress numbers", () => {
  const lesson = make();
  markPlayed(lesson, 1);
  markPlayed(lesson, 1);
  assert.deepStrictEqual([summary(lesson).done, summary(lesson).total], [1, 2]);
  restart(lesson);
  assert.strictEqual(summary(lesson).done, 0);
});

test("the bundled demo lesson is a valid lesson", () => {
  const demo = JSON.parse(readFileSync(new URL("../../app/static/demo/lesson.json", import.meta.url), "utf8"));
  checkLesson(demo);
  assert.ok(hasTimes(demo));
});
