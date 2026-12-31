// Where lessons are kept. Both stores have the same methods:
//   list()                    [{id, title, total, done, position, updated}], in any order
//   open(id)                  {lesson, audio}   audio: Blob or null
//   create(lesson, audio)     the lesson, with its id
//   update(lesson)            save the text, times and progress
//   attachAudio(lesson, blob) the lesson, now with this audio
//   remove(id)

import { checkLesson, summary } from "./lesson.mjs";

// ---- Try without sign-in: this browser only --------------------------------

const DB = "speaking-practice";

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class DeviceStore {
  constructor(indexedDB = globalThis.indexedDB) {
    this.indexedDB = indexedDB;
    this.db = null;
  }

  async stores(mode) {
    if (!this.db) {
      if (!this.indexedDB) throw new Error("this browser cannot keep lessons");
      const opening = this.indexedDB.open(DB, 1);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore("lessons", { keyPath: "id" });
        opening.result.createObjectStore("audio");
      };
      this.db = await request(opening);
      this.db.onversionchange = () => { this.db.close(); this.db = null; };
    }
    const tx = this.db.transaction(["lessons", "audio"], mode);
    const finished = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error && tx.error.name === "QuotaExceededError"
        ? new Error("this browser has no space left for the audio")
        : new Error(`this browser could not save the lesson (${tx.error ? tx.error.name : "no reason given"})`));
    });
    return { lessons: tx.objectStore("lessons"), audio: tx.objectStore("audio"), finished };
  }

  async list() {
    const { lessons } = await this.stores("readonly");
    return (await request(lessons.getAll())).map(summary);
  }

  async open(id) {
    const { lessons, audio } = await this.stores("readonly");
    const [record, sound] = await Promise.all([request(lessons.get(id)), request(audio.get(id))]);
    if (!record) throw new Error("this lesson is no longer here");
    return { lesson: checkLesson(record), audio: sound ? new Blob([sound.bytes], { type: sound.type }) : null };
  }

  async create(lesson, blob = null) {
    const saved = { ...lesson, id: crypto.randomUUID(), progress: { ...lesson.progress, updated: lesson.progress.updated || lesson.created } };
    await this.put(saved, blob);
    return saved;
  }

  async put(lesson, blob = null) {
    // Kept as plain bytes: some versions of Safari cannot store a Blob.
    const sound = blob && { type: blob.type, bytes: await blob.arrayBuffer() };
    const { lessons, audio, finished } = await this.stores("readwrite");
    finished.catch(() => {}); // reported below
    lessons.put(structuredClone(lesson));
    if (sound) audio.put(sound, lesson.id);
    await finished;
  }

  update(lesson) { return this.put(lesson); }

  async attachAudio(lesson, blob) {
    await this.put(lesson, blob);
    return lesson;
  }

  async remove(id) {
    const { lessons, audio, finished } = await this.stores("readwrite");
    lessons.delete(id);
    audio.delete(id);
    await finished;
  }
}

// ---- Signed in: the user's own Google Drive folder --------------------------
// `drive` is window.DriveCore. The session belongs to one user and refuses all
// work once it has ended, so nothing of one user reaches the next one.

export class DriveStore {
  constructor(drive, session, folderId) {
    this.drive = drive;
    this.session = session; // replaced when the same user signs in again
    this.folderId = folderId;
  }

  list() { return this.drive.listLessons(this.session, this.folderId); }

  async open(id) {
    const { record, audio } = await this.drive.openLesson(this.session, id);
    return { lesson: checkLesson(record), audio };
  }

  create(lesson, blob = null) {
    return this.drive.createLesson(this.session, this.folderId, lesson, summary(lesson), blob);
  }

  update(lesson) { return this.drive.updateLesson(this.session, lesson, summary(lesson)); }

  async attachAudio(lesson, blob) {
    lesson.audio = await this.drive.uploadLessonAudio(this.session, this.folderId, lesson.title, blob);
    await this.update(lesson);
    return lesson;
  }

  remove(id) { return this.drive.trashLesson(this.session, id); }
}
