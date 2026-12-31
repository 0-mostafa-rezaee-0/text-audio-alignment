// Sentence-level alignment in the browser. Whisper says which words it heard
// and roughly when; here those words are matched to the user's own text, and
// each sentence boundary is moved to the pause nearest to where it belongs.

import { loudness, pauseLevel } from "./sound.mjs";

export const CHUNK_SECONDS = 28; // Whisper looks at 30 s at a time

export const normalizeWord = (w) => w.toLowerCase().normalize("NFKC").replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}]/gu, "");

// Cut a long recording into pieces of at most 28 s, each ending in the
// quietest third of a second of its last ten seconds.
export function chunkPoints(samples, rate) {
  const { frames, frameSeconds } = loudness(samples, rate);
  const total = samples.length / rate;
  const window = Math.round(0.3 / frameSeconds);
  const chunks = [];
  let start = 0;
  while (total - start > CHUNK_SECONDS) {
    const from = Math.round((start + CHUNK_SECONDS - 10) / frameSeconds);
    const to = Math.round((start + CHUNK_SECONDS) / frameSeconds) - window;
    let best = from;
    let bestSum = Infinity;
    let sum = 0;
    for (let i = from; i < from + window; i++) sum += frames[i];
    for (let i = from; i <= to; i++) {
      if (sum < bestSum) { bestSum = sum; best = i; }
      sum += frames[i + window] - frames[i];
    }
    const at = (best + window / 2) * frameSeconds;
    chunks.push({ start, end: at });
    start = at;
  }
  chunks.push({ start, end: total });
  return chunks;
}

// How alike two words are: 1 the same, 0 nothing in common.
function alike(a, b) {
  if (a === b) return 1;
  const n = Math.max(a.length, b.length);
  if (n < 4 || Math.abs(a.length - b.length) > n / 2) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return 1 - prev[b.length] / n;
}

// Global alignment of two word lists. Returns, for each word of `text`, the
// index of the heard word that matches it, or -1.
export function matchWords(text, heard) {
  const n = text.length;
  const m = heard.length;
  const GAP = -0.6;
  const move = new Uint8Array((n + 1) * (m + 1)); // 1 diagonal, 2 skip text, 3 skip heard
  const cache = new Map();
  const score = (a, b) => {
    if (a === b) return 2;
    const key = `${a} ${b}`;
    let s = cache.get(key);
    if (s === undefined) { const k = alike(a, b); s = k >= 0.6 ? 2 * k - 0.4 : -1; cache.set(key, s); }
    return s;
  };
  let prev = new Float32Array(m + 1);
  for (let j = 1; j <= m; j++) { prev[j] = j * GAP; move[j] = 3; }
  for (let i = 1; i <= n; i++) {
    const row = new Float32Array(m + 1);
    row[0] = i * GAP;
    move[i * (m + 1)] = 2;
    for (let j = 1; j <= m; j++) {
      const d = prev[j - 1] + score(text[i - 1], heard[j - 1]);
      const up = prev[j] + GAP;
      const left = row[j - 1] + GAP;
      const best = Math.max(d, up, left);
      row[j] = best;
      move[i * (m + 1) + j] = best === d ? 1 : best === up ? 2 : 3;
    }
    prev = row;
  }
  const out = new Array(n).fill(-1);
  for (let i = n, j = m; i > 0 || j > 0;) {
    const k = move[i * (m + 1) + j];
    if (k === 1) {
      if (score(text[i - 1], heard[j - 1]) > 0) out[i - 1] = j - 1;
      i--; j--;
    } else if (k === 2) i--;
    else j--;
  }
  return out;
}

// Pauses (runs of quiet frames) of at least 60 ms.
function findPauses(samples, rate) {
  const { frames, frameSeconds } = loudness(samples, rate);
  const level = pauseLevel(frames);
  const pauses = [];
  let from = -1;
  for (let i = 0; i <= frames.length; i++) {
    const quiet = i < frames.length && frames[i] <= level;
    if (quiet && from < 0) from = i;
    if (!quiet && from >= 0) {
      if ((i - from) * frameSeconds >= 0.06) pauses.push({ start: from * frameSeconds, end: i * frameSeconds });
      from = -1;
    }
  }
  return pauses;
}

// How far from the expected place a pause may be, and how fast it loses value.
const REACH = 0.7;
const OFF = 0.9;

// The pause that separates two sentences whose words meet near [a, b]: long
// pauses count for more, distance from the interval counts against.
function bestPause(pauses, a, b, reach) {
  let best = null;
  let bestScore = 0;
  for (const p of pauses) {
    if (p.end < a - reach) continue;
    if (p.start > b + reach) break;
    const off = Math.max(0, a - p.end, p.start - b);
    const score = Math.min(p.end - p.start, 1) - OFF * off;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

// Start and end of every sentence.
//   sentences: the user's sentences; heard: [{text, start, end}] in seconds
//   samples, rate: the recording (used to find the pauses)
// `matched` is the share of the user's words that were heard: a low value
// means that text and recording do not belong together.
export function alignSentences(sentences, heard, samples, rate) {
  const total = samples.length / rate;
  const words = [];
  sentences.forEach((s, si) => {
    for (const w of s.split(/\s+/)) {
      const key = normalizeWord(w);
      if (key) words.push({ key, si });
    }
  });
  const spoken = [];
  for (const h of heard) {
    const parts = h.text.trim().split(/\s+/).map(normalizeWord).filter(Boolean);
    const end = Math.max(h.end, h.start);
    parts.forEach((key, k) => spoken.push({
      key, start: h.start + ((end - h.start) * k) / parts.length, end: h.start + ((end - h.start) * (k + 1)) / parts.length,
    }));
  }
  const match = matchWords(words.map((w) => w.key), spoken.map((w) => w.key));
  const hits = match.filter((j) => j >= 0).length;
  const matched = words.length ? hits / words.length : 0;
  if (!hits) return { times: sentences.map(() => ({ start: 0, end: total })), matched: 0 };

  // Time of every word: heard, or spread evenly between its heard neighbours.
  const secondsPerLetter = 0.07;
  const at = words.map((w, i) => (match[i] >= 0 ? { start: spoken[match[i]].start, end: spoken[match[i]].end } : null));
  for (let i = 0; i < at.length; i++) {
    if (at[i]) continue;
    let j = i;
    while (j < at.length && !at[j]) j++;
    const letters = words.slice(i, j).reduce((n, w) => n + w.key.length, 0);
    const need = letters * secondsPerLetter;
    let before = i > 0 ? at[i - 1].end : Math.max(0, at[j].start - need);
    let after = j < at.length ? at[j].start : Math.min(total, before + need);
    // Words misheard here ("under" for "on the") still show when they were said.
    const h0 = i > 0 ? match[i - 1] + 1 : 0;
    const h1 = j < at.length ? match[j] - 1 : spoken.length - 1;
    if (h1 >= h0 && (i > 0 || h1 - h0 < j - i + 2) && (j < at.length || h1 - h0 < j - i + 2)) {
      before = Math.max(before, spoken[h0].start);
      after = Math.max(before, Math.min(j < at.length ? after : total, spoken[h1].end));
    }
    let t = before;
    for (let k = i; k < j; k++) {
      const step = (Math.max(after - before, 0) * words[k].key.length) / letters;
      at[k] = { start: t, end: t + step };
      t += step;
    }
    i = j - 1;
  }

  const first = new Array(sentences.length).fill(-1);
  const last = new Array(sentences.length).fill(-1);
  words.forEach((w, i) => { if (first[w.si] < 0) first[w.si] = i; last[w.si] = i; });
  const pauses = findPauses(samples, rate);
  const times = sentences.map((_, si) => (first[si] < 0
    ? { start: 0, end: 0 } : { start: at[first[si]].start, end: at[last[si]].end }));

  const MARGIN = 0.08; // keep a little of the pause around the speech
  const lead = bestPause(pauses, times[0].start, times[0].start, REACH);
  times[0].start = lead ? Math.max(lead.start, lead.end - MARGIN) : Math.max(0, times[0].start - 0.1);
  for (let k = 0; k + 1 < times.length; k++) {
    const a = times[k].end;
    const b = times[k + 1].start;
    if (b - a <= 1.5) {
      const p = bestPause(pauses, Math.min(a, b), Math.max(a, b), REACH);
      if (p) {
        times[k].end = Math.min(p.end, p.start + MARGIN);
        times[k + 1].start = Math.max(p.start, p.end - MARGIN);
      } else times[k].end = times[k + 1].start = (a + b) / 2;
    } else { // something that is not in the text was said in between
      const p = bestPause(pauses, a, a, REACH);
      const q = bestPause(pauses, b, b, REACH);
      if (p) times[k].end = Math.min(p.end, p.start + MARGIN);
      if (q) times[k + 1].start = Math.max(q.start, q.end - MARGIN);
    }
  }
  const tail = times[times.length - 1];
  const p = bestPause(pauses, tail.end, tail.end, REACH);
  tail.end = p ? Math.min(p.end, p.start + MARGIN) : Math.min(total, tail.end + 0.2);

  // Never overlapping, never empty.
  let floor = 0;
  for (const t of times) {
    t.start = Math.min(Math.max(t.start, floor), total);
    t.end = Math.min(Math.max(t.end, t.start + 0.05), total);
    floor = t.end;
  }
  return { times, matched };
}
