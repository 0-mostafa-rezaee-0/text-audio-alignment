// Runs the models away from the page, so buttons keep working meanwhile.
//
// In:  {type: "speak", sentences: [text], voice, run: "wasm" | "webgpu"}
//      {type: "first", index}                 make this sentence next
//      {type: "hear", samples, rate, sentences, language}
// Out: {type: "download", loaded, total}      bytes of the files being fetched
//      {type: "clip", index, samples}         one spoken sentence
//      {type: "heard", part, parts}           progress of listening
//      {type: "times", times, matched}
//      {type: "done"} or {type: "error", message}

import { alignSentences, chunkPoints } from "./match.mjs";
import { HEARING_LIBRARY, RUNTIME, VOICE_LIBRARY, VOICE_MODEL, VOICE_RATE, VOICE_RUNS, hearingModel } from "./models.mjs";
import { concat, cut, trimSilence } from "./sound.mjs";
import { speechParts } from "./text.mjs";

const files = new Map();
function onDownload({ status, file, loaded, total }) {
  if (status !== "progress" || !total) return;
  files.set(file, { loaded, total });
  let sum = 0;
  let all = 0;
  for (const f of files.values()) { sum += f.loaded; all += f.total; }
  postMessage({ type: "download", loaded: sum, total: all });
}

// Fetch a library file, refuse it if its content is not the expected one, and
// hand it out as a local URL.
async function verified({ url, integrity }, type) {
  let res;
  try {
    res = await fetch(url, { integrity, mode: "cors", credentials: "omit" });
  } catch (err) {
    throw new Error(`could not load ${new URL(url).pathname.split("/").pop()} (${err.message})`);
  }
  if (!res.ok) throw new Error(`could not load ${url} (${res.status})`);
  return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type }));
}

async function loadLibrary(library) {
  const [js, mjs, wasm] = await Promise.all([
    verified(library, "text/javascript"),
    verified(RUNTIME.mjs, "text/javascript"),
    verified(RUNTIME.wasm, "application/wasm"),
  ]);
  return { module: await import(js), wasmPaths: { mjs, wasm } };
}

let wanted = -1; // the sentence the user is waiting for

async function speak({ sentences, voice, run }) {
  const { module, wasmPaths } = await loadLibrary(VOICE_LIBRARY);
  module.env.wasmPaths = wasmPaths;
  const tts = await module.KokoroTTS.from_pretrained(VOICE_MODEL, { ...VOICE_RUNS[run], progress_callback: onDownload });
  const left = new Set(sentences.keys());
  while (left.size) {
    // Let a "first" message in between two sentences.
    await new Promise((resolve) => setTimeout(resolve));
    // From the wanted sentence on, then the ones that were skipped.
    let index = [...left].find((i) => i >= wanted);
    if (index === undefined) index = [...left][0];
    left.delete(index);
    const parts = [];
    for (const text of speechParts(sentences[index])) {
      const out = await tts.generate(text, { voice });
      parts.push(trimSilence(out.audio, VOICE_RATE));
    }
    const samples = concat(parts);
    postMessage({ type: "clip", index, samples }, [samples.buffer]);
  }
}

async function hear({ samples, rate, sentences, language }) {
  const { module, wasmPaths } = await loadLibrary(HEARING_LIBRARY);
  module.env.backends.onnx.wasm.wasmPaths = wasmPaths;
  module.env.allowLocalModels = false;
  const model = hearingModel(language);
  const listen = await module.pipeline("automatic-speech-recognition", model.id, {
    revision: model.revision, device: "wasm", dtype: "q8", progress_callback: onDownload,
  });
  const chunks = chunkPoints(samples, rate);
  const heard = [];
  for (const [part, chunk] of chunks.entries()) {
    postMessage({ type: "heard", part, parts: chunks.length });
    const options = { return_timestamps: "word" };
    if (language !== "en") Object.assign(options, { language, task: "transcribe" });
    const out = await listen(cut(samples, rate, chunk.start, chunk.end).slice(), options);
    for (const w of out.chunks || []) {
      const [start, end] = w.timestamp;
      if (start !== null) heard.push({ text: w.text, start: chunk.start + start, end: chunk.start + (end ?? start) });
    }
  }
  postMessage({ type: "times", ...alignSentences(sentences, heard, samples, rate) });
}

addEventListener("message", async ({ data }) => {
  if (data.type === "first") { wanted = data.index; return; }
  try {
    await (data.type === "speak" ? speak(data) : hear(data));
    postMessage({ type: "done" });
  } catch (err) {
    postMessage({ type: "error", message: (err && err.message) || String(err) });
  }
});
