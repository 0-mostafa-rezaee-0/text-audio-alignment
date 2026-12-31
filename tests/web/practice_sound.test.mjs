// WAV files, silence and exact sentence times; and matching heard words to
// the user's text. Made-up sound here: real speech is in tests/browser/.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { alignSentences, chunkPoints, matchWords, normalizeWord } from "../../app/static/practice/match.mjs";
import { concat, cut, decodeWav, encodeWav, joinClips, trimSilence } from "../../app/static/practice/sound.mjs";

const RATE = 16000;
const quiet = (seconds) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => 0.0005 * Math.sin(i));
const voice = (seconds) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => 0.4 * Math.sin(i * 0.09) * (0.7 + 0.3 * Math.sin(i / 900)));
const join = concat;

test("a WAV can be written and read back", () => {
  const samples = Float32Array.from([0, 0.5, -0.5, 1, -1, 2]);
  const back = decodeWav(encodeWav(samples, 24000));
  assert.strictEqual(back.rate, 24000);
  back.samples.forEach((s, i) => assert.ok(Math.abs(s - Math.max(-1, Math.min(1, samples[i]))) < 1e-4));
  const real = readFileSync(new URL("../../data/sample.wav", import.meta.url));
  const clip = decodeWav(real.buffer.slice(real.byteOffset, real.byteOffset + real.byteLength));
  assert.strictEqual(clip.rate, 16000);
  assert.ok(Math.abs(clip.samples.length / 16000 - 12.485) < 0.001);
  assert.strictEqual(decodeWav(new TextEncoder().encode("not a wav file, but long enough to hold a header").buffer), null);
});

test("joined clips keep the exact time of every sentence", () => {
  const clips = [voice(1.5), voice(0.8), voice(2.1)];
  const { samples, times } = joinClips(clips, RATE, 0.35);
  times.forEach((t, i) => assert.deepStrictEqual([...cut(samples, RATE, t.start, t.end)], [...clips[i]]));
});

test("silence around a clip is cut, speech is not", () => {
  const trimmed = trimSilence(join([quiet(0.5), voice(1), quiet(0.7)]), RATE);
  assert.ok(Math.abs(trimmed.length / RATE - 1.18) < 0.03, String(trimmed.length / RATE));
  assert.strictEqual(trimSilence(new Float32Array(100), RATE).length, 100);
});

test("long recordings are cut in pauses, in pieces Whisper can take", () => {
  const samples = join([voice(20), quiet(0.6), voice(20), quiet(0.6), voice(9)]);
  const chunks = chunkPoints(samples, RATE);
  assert.ok(chunks.every((c) => c.end - c.start <= 28.01));
  assert.ok(chunks[0].end > 20 && chunks[0].end < 20.6);
  assert.strictEqual(chunks[0].start, 0);
  assert.ok(Math.abs(chunks.at(-1).end - samples.length / RATE) < 1e-9);
  chunks.slice(1).forEach((c, i) => assert.strictEqual(c.start, chunks[i].end));
});

test("words match across mistakes, missing and extra words", () => {
  const text = "we built three small reports".split(" ");
  assert.deepStrictEqual(matchWords(text, ["um", "we", "build", "three", "reports"]), [1, 2, 3, -1, 4]);
  assert.strictEqual(normalizeWord("“Don’t!”"), "dont");
});

// Three sentences of 1.5, 1 and 2 seconds, with pauses between them.
const RECORDING = join([quiet(0.4), voice(1.5), quiet(0.5), voice(1), quiet(0.6), voice(2), quiet(0.4)]);
const TRUTH = [[0.4, 1.9], [2.4, 3.4], [4.0, 6.0]];
const SENTENCES = ["We met on Monday.", "It rained.", "Then the whole team went home."];
const spread = (words, [start, end]) => words.map((text, i) => ({
  text: ` ${text}`, start: start + ((end - start) * i) / words.length, end: start + ((end - start) * (i + 1)) / words.length,
}));
const near = (times, truth, within = 0.12) => times.forEach((t, i) => {
  assert.ok(Math.abs(t.start - truth[i][0]) < within && Math.abs(t.end - truth[i][1]) < within, `${i}: ${t.start} ${t.end}`);
});

test("sentence boundaries land in the pauses", () => {
  // Whisper's word times are off by up to 0.2 s here, as they often are.
  const heard = [...spread(["We", "met", "on", "Monday."], [0.3, 2.1]), ...spread(["It", "rained."], [2.2, 3.5]),
    ...spread(["Then", "the", "whole", "team", "went", "home."], [3.8, 6.1])];
  const { times, matched } = alignSentences(SENTENCES, heard, RECORDING, RATE);
  assert.strictEqual(matched, 1);
  near(times, TRUTH);
});

test("a sentence with misheard words still gets its place", () => {
  const heard = [...spread(["We", "met", "on", "Monday."], TRUTH[0]), ...spread(["Eat", "trains."], TRUTH[1]),
    ...spread(["Then", "the", "whole", "team", "went", "home."], TRUTH[2])];
  const { times, matched } = alignSentences(SENTENCES, heard, RECORDING, RATE);
  assert.ok(matched > 0.8 && matched < 1);
  near(times, TRUTH);
});

test("speech that is not in the text is left out", () => {
  const heard = [...spread(["We", "met", "on", "Monday."], TRUTH[0]), ...spread(["Hello", "everyone."], TRUTH[1]),
    ...spread(["Then", "the", "whole", "team", "went", "home."], TRUTH[2])];
  const { times } = alignSentences([SENTENCES[0], SENTENCES[2]], heard, RECORDING, RATE);
  near(times, [TRUTH[0], TRUTH[2]]);
});

test("another text is recognised as not matching", () => {
  const heard = spread("completely different words were spoken here today".split(" "), [0.4, 6]);
  const { times, matched } = alignSentences(SENTENCES, heard, RECORDING, RATE);
  assert.ok(matched < 0.25, String(matched));
  assert.strictEqual(times.length, 3);
});

test("times never overlap or run backwards", () => {
  const heard = [{ text: "We", start: 5, end: 5.1 }, { text: "rained", start: 1, end: 1.2 }, { text: "home", start: 0.5, end: 0.4 }];
  const { times } = alignSentences(SENTENCES, heard, RECORDING, RATE);
  let last = 0;
  for (const t of times) { assert.ok(t.start >= last && t.end >= t.start); last = t.end; }
});
