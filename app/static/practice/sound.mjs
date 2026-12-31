// Mono sample buffers (Float32, -1..1): WAV in and out, silence, joining.
// No browser API here, so the same code runs in the page, the worker and Node.

const FRAME_S = 0.01;

export function encodeWav(samples, rate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const ascii = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(s < 0 ? s * 32768 : s * 32767), true);
  }
  return view.buffer;
}

// Read a 16-bit mono PCM WAV (what encodeWav writes). Returns null for any
// other file; the page then asks the browser to decode it.
export function decodeWav(buffer) {
  const view = new DataView(buffer);
  const tag = (at) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  if (buffer.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let rate = 0;
  for (let at = 12; at + 8 <= buffer.byteLength;) {
    const size = view.getUint32(at + 4, true);
    if (tag(at) === "fmt ") {
      if (view.getUint16(at + 8, true) !== 1 || view.getUint16(at + 10, true) !== 1 || view.getUint16(at + 22, true) !== 16) return null;
      rate = view.getUint32(at + 12, true);
    } else if (tag(at) === "data") {
      if (!rate) return null;
      const n = Math.floor(Math.min(size, buffer.byteLength - at - 8) / 2);
      const samples = new Float32Array(n);
      for (let i = 0; i < n; i++) samples[i] = view.getInt16(at + 8 + i * 2, true) / 32768;
      return { samples, rate };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

// Loudness (RMS) of each 10 ms frame.
export function loudness(samples, rate) {
  const step = Math.round(rate * FRAME_S);
  const out = new Float32Array(Math.ceil(samples.length / step));
  for (let f = 0; f < out.length; f++) {
    const end = Math.min((f + 1) * step, samples.length);
    let sum = 0;
    for (let i = f * step; i < end; i++) sum += samples[i] * samples[i];
    out[f] = Math.sqrt(sum / Math.max(end - f * step, 1));
  }
  return { frames: out, frameSeconds: step / rate };
}

// The level under which a frame counts as a pause: between the background
// noise and the speech of this recording.
export function pauseLevel(frames) {
  if (!frames.length) return 0;
  const sorted = Float32Array.from(frames).sort();
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const floor = at(0.05);
  const speech = at(0.9);
  return Math.max(floor + 0.08 * (speech - floor), speech * 0.03);
}

// Cut the silence around a spoken sentence, keeping a short natural margin.
export function trimSilence(samples, rate, { before = 0.06, after = 0.12 } = {}) {
  const { frames, frameSeconds } = loudness(samples, rate);
  let peak = 0;
  for (const f of frames) if (f > peak) peak = f;
  if (peak === 0) return samples;
  const level = peak * 0.02;
  let first = 0;
  let last = frames.length - 1;
  while (first < last && frames[first] < level) first++;
  while (last > first && frames[last] < level) last--;
  const start = Math.max(0, Math.floor((first * frameSeconds - before) * rate));
  const end = Math.min(samples.length, Math.ceil(((last + 1) * frameSeconds + after) * rate));
  return samples.slice(start, end);
}

export function concat(arrays) {
  const out = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of arrays) { out.set(a, at); at += a.length; }
  return out;
}

// One recording from sentence clips, with the exact time of each sentence.
// These times come from counting samples, so no aligner is involved.
export function joinClips(clips, rate, gapSeconds = 0.35) {
  const gap = new Float32Array(Math.round(gapSeconds * rate));
  const pieces = [];
  const times = [];
  let at = 0;
  for (const clip of clips) {
    if (pieces.length) { pieces.push(gap); at += gap.length; }
    times.push({ start: at / rate, end: (at + clip.length) / rate });
    pieces.push(clip);
    at += clip.length;
  }
  return { samples: concat(pieces), times };
}

export const cut = (samples, rate, start, end) =>
  samples.subarray(Math.max(0, Math.round(start * rate)), Math.min(samples.length, Math.round(end * rate)));
