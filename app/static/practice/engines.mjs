// The page's side of the models: start a job in the worker, follow it, stop
// it. Also the device's own voice, and the aligner on this computer.

import { alignSentences } from "./match.mjs";
import { HEARING_RATE, VOICE_RATE } from "./models.mjs";
import { decodeWav, encodeWav } from "./sound.mjs";

// Start one job. handlers: {[message type]: function}. Resolves when the job is
// done. `stop()` ends the worker at once and frees its memory.
function startJob(message, transfer, handlers) {
  const worker = new Worker(new URL("./ai-worker.mjs", import.meta.url), { type: "module" });
  let settle;
  const finished = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  const end = (how, value) => { worker.terminate(); settle[how](value); };
  worker.onmessage = ({ data }) => {
    if (data.type === "done") end("resolve", true);
    else if (data.type === "error") end("reject", new Error(data.message));
    else if (handlers[data.type]) handlers[data.type](data);
  };
  worker.onerror = (ev) => end("reject", new Error(ev.message || "the browser could not start the model"));
  worker.postMessage(message, transfer);
  return { finished, first: (index) => worker.postMessage({ type: "first", index }), stop: () => end("resolve", false) };
}

// Speak every sentence with the natural voice. Resolves to false if stopped.
export const speakSentences = ({ sentences, voice, run }, handlers) =>
  startJob({ type: "speak", sentences, voice, run }, [], handlers);

// When is each sentence spoken in this recording? Resolves to {times, matched}.
export function hearSentences({ samples, sentences, language }, handlers) {
  let answer = null;
  const copy = samples.slice();
  const job = startJob({ type: "hear", samples: copy, rate: HEARING_RATE, sentences, language }, [copy.buffer],
    { ...handlers, times: ({ times, matched }) => { answer = { times, matched }; } });
  return { stop: job.stop, finished: job.finished.then((ok) => (ok ? answer : null)) };
}

// The same question for stable-ts, when the page is served by app/main.py. It
// answers with word times; the pauses are found here, as for the browser model.
export function alignOnThisComputer({ samples, sentences, language, model }) {
  const controller = new AbortController();
  const body = new FormData();
  body.append("audio", new Blob([encodeWav(samples, HEARING_RATE)], { type: "audio/wav" }), "recording.wav");
  body.append("text", sentences.join("\n\n"));
  body.append("language", language);
  body.append("model", model);
  body.append("engine", "stable-ts");
  const finished = (async () => {
    try {
      const res = await fetch("api/align", { method: "POST", body, signal: controller.signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `the aligner answered ${res.status}`);
      return alignSentences(sentences, data.words, samples, HEARING_RATE);
    } catch (err) {
      if (err.name === "AbortError") return null;
      throw err;
    }
  })();
  return { finished, stop: () => controller.abort() };
}

// Decode a recording to mono samples at `rate`.
export async function decodeRecording(blob, rate) {
  const buffer = await blob.arrayBuffer();
  const wav = decodeWav(buffer);
  if (wav && wav.rate === rate) return wav.samples;
  const context = new OfflineAudioContext(1, 1, rate); // resamples while decoding
  let audio;
  try {
    audio = await context.decodeAudioData(buffer);
  } catch {
    throw new Error("this browser cannot read that audio file; try MP3, M4A or WAV");
  }
  if (audio.numberOfChannels === 1) return audio.getChannelData(0);
  const mix = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < mix.length; i++) mix[i] += channel[i] / audio.numberOfChannels;
  }
  return mix;
}

export const clipBlob = (samples, rate = VOICE_RATE) => new Blob([encodeWav(samples, rate)], { type: "audio/wav" });

// ---- The device's own voice (speechSynthesis) ------------------------------

export const hasDeviceVoice = () => "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

// Say one text; returns a function that stops it.
export function speakWithDevice(text, { rate, language }, onEnd, onError) {
  if (!hasDeviceVoice()) {
    queueMicrotask(() => onError(new Error("this browser has no voice of its own")));
    return () => {};
  }
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language === "en" ? "en-US" : language;
  const voices = synth.getVoices().filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(language));
  const best = voices.find((v) => /natural|enhanced|premium|google/i.test(v.name)) || voices.find((v) => v.default) || voices[0];
  if (best) utterance.voice = best;
  utterance.rate = rate;
  let stopped = false;
  utterance.onend = () => { if (!stopped) onEnd(); };
  utterance.onerror = (ev) => { if (!stopped) onError(new Error(`the device voice stopped (${ev.error})`)); };
  if (synth.speaking || synth.pending) synth.cancel();
  synth.speak(utterance);
  speakWithDevice.last = utterance; // Chrome drops the events of a collected utterance
  return () => { stopped = true; synth.cancel(); };
}
