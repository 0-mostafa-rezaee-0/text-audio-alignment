// A lesson: some sentences, when each one is spoken, and the user's progress.
// The same record is kept in the browser (try without sign-in) and in the
// user's Google Drive (signed in). The audio is kept beside it.

export const FORMAT = "speaking-lesson";

const now = () => new Date().toISOString();

// voice: {engine: "kokoro", name}, {engine: "device"} or null for a recording.
export function createLesson({ title, sentences, language = "en", voice = null, times = null }) {
  return {
    format: FORMAT,
    version: 1,
    id: "",
    title,
    created: now(),
    language,
    voice,
    sentences: sentences.map((text, i) => ({
      text, start: times ? times[i].start : null, end: times ? times[i].end : null,
    })),
    progress: { position: 0, plays: sentences.map(() => 0), updated: null },
  };
}

export const hasTimes = (lesson) => lesson.sentences.every((s) => s.start !== null);

export function setTimes(lesson, times) {
  lesson.sentences.forEach((s, i) => { s.start = times[i].start; s.end = times[i].end; });
}

// Count one full listen of sentence i.
export function markPlayed(lesson, i) {
  lesson.progress.plays[i] += 1;
  lesson.progress.updated = now();
}

export function setPosition(lesson, i) {
  lesson.progress.position = i;
  lesson.progress.updated = now();
}

export function restart(lesson) {
  lesson.progress = { position: 0, plays: lesson.sentences.map(() => 0), updated: now() };
}

// What the library list shows.
export function summary(lesson) {
  const { plays, position, updated } = lesson.progress;
  return {
    id: lesson.id, title: lesson.title, total: plays.length, position, updated,
    done: plays.filter((n) => n > 0).length,
  };
}

// Records in Drive can be edited by hand, so check one before using it.
export function checkLesson(record) {
  const bad = () => new Error("this file is not a saved lesson");
  const str = (v) => typeof v === "string";
  const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
  if (!record || record.format !== FORMAT || record.version !== 1) throw bad();
  if (!str(record.title) || !str(record.language) || !Array.isArray(record.sentences) || !record.sentences.length) throw bad();
  const timed = record.sentences[0] && record.sentences[0].start !== null;
  for (const s of record.sentences) {
    if (!s || !str(s.text)) throw bad();
    if (timed ? !(num(s.start) && num(s.end) && s.end >= s.start) : s.start !== null || s.end !== null) throw bad();
  }
  const v = record.voice;
  if (v !== null && !(v && (v.engine === "device" || (v.engine === "kokoro" && str(v.name))))) throw bad();
  const p = record.progress;
  const n = record.sentences.length;
  if (!p || !Array.isArray(p.plays) || p.plays.length !== n || !p.plays.every(num)) throw bad();
  if (!Number.isInteger(p.position) || p.position < 0 || p.position >= n) throw bad();
  return record;
}
