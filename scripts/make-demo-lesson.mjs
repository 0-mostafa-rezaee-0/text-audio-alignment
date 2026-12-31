// Rebuild the demo lesson (app/static/demo/lesson.json and lesson.mp3) from
// data/demo_lesson.txt with the real Kokoro voice. Run from the repo root:
//
//   npm install --no-save kokoro-js@1.2.1
//   node scripts/make-demo-lesson.mjs        (needs ffmpeg)

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createLesson } from "../app/static/practice/lesson.mjs";
import { VOICE_MODEL, VOICE_RATE } from "../app/static/practice/models.mjs";
import { concat, encodeWav, joinClips, trimSilence } from "../app/static/practice/sound.mjs";
import { lessonSentences, speechParts } from "../app/static/practice/text.mjs";

const VOICE = "af_heart";
const out = "app/static/demo";

const require = createRequire(path.join(process.cwd(), "package.json"));
const { KokoroTTS } = await import(pathToFileURL(require.resolve("kokoro-js")));
const tts = await KokoroTTS.from_pretrained(VOICE_MODEL, { dtype: "q8", device: "cpu" });

const sentences = lessonSentences(readFileSync("data/demo_lesson.txt", "utf8"));
const clips = [];
for (const sentence of sentences) {
  const parts = [];
  for (const text of speechParts(sentence)) parts.push(trimSilence((await tts.generate(text, { voice: VOICE })).audio, VOICE_RATE));
  clips.push(concat(parts));
}
const { samples, times } = joinClips(clips, VOICE_RATE);
const lesson = createLesson({ title: "Demo: tell me about a project", sentences, times, voice: { engine: "kokoro", name: VOICE } });
lesson.created = "2026-12-31T00:00:00.000Z";
writeFileSync(`${out}/lesson.json`, `${JSON.stringify(lesson, null, 1)}\n`);

const wav = path.join(mkdtempSync(path.join(tmpdir(), "lesson-")), "lesson.wav");
writeFileSync(wav, Buffer.from(encodeWav(samples, VOICE_RATE)));
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-c:a", "libmp3lame", "-b:a", "48k", "-ac", "1", `${out}/lesson.mp3`]);
console.log(`${sentences.length} sentences, ${(samples.length / VOICE_RATE).toFixed(1)} s`);
