// The free models and libraries the page can download, with fixed versions.
// Nothing here is loaded until the user makes a lesson.
//
// The library files come from jsDelivr (a mirror of npm) and are checked
// against these hashes before they run. The models come from Hugging Face.
// Sizes are the download sizes, once per browser. Licences: see README.md.

const NPM = "https://cdn.jsdelivr.net/npm/";

// The WebAssembly runtime (ONNX Runtime Web), the same file for both libraries.
export const RUNTIME = {
  mjs: { url: `${NPM}@huggingface/transformers@3.8.1/dist/ort-wasm-simd-threaded.jsep.mjs`,
    integrity: "sha384-7GJqH5vc83Yt7VHwrMXTM8bNCrt/e/8eCtok8zlB2u5dwqmhzSakzCkQWrfYGRN4" },
  wasm: { url: `${NPM}@huggingface/transformers@3.8.1/dist/ort-wasm-simd-threaded.jsep.wasm`,
    integrity: "sha384-u/bDsx39c+wt0LbHmOCydxt4fyiig3118hQgOTfOvrfkgScM4hRo2IwTtlxyoI02" },
};

export const VOICE_LIBRARY = { url: `${NPM}kokoro-js@1.2.1/dist/kokoro.web.js`,
  integrity: "sha384-suR1TeKe6Fe8fT0n/uTWoohnPJrp1zu3z0bj4VH2anmmq739wlmFSnMFJyMYszAC" };
export const VOICE_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
export const VOICE_RATE = 24000;

// The best voices of each kind, by the grades the Kokoro authors give them.
export const VOICES = [
  { name: "af_heart", label: "Heart (US, female)" },
  { name: "af_bella", label: "Bella (US, female)" },
  { name: "am_michael", label: "Michael (US, male)" },
  { name: "am_fenrir", label: "Fenrir (US, male)" },
  { name: "bf_emma", label: "Emma (UK, female)" },
  { name: "bm_george", label: "George (UK, male)" },
];

// How the voice model runs: anywhere on the processor, or on the graphics
// card where the browser has WebGPU (a larger download).
export const VOICE_RUNS = {
  wasm: { device: "wasm", dtype: "q8" },
  webgpu: { device: "webgpu", dtype: "fp32" },
};

export const HEARING_LIBRARY = { url: `${NPM}@huggingface/transformers@3.8.1/dist/transformers.min.js`,
  integrity: "sha384-sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe/eHW3dwhQ3Y6t6wQjfRrkT" };
export const HEARING_RATE = 16000;

// Whisper with word times. The .en models are better for English; the other
// one hears the remaining languages.
const HEARING_MODELS = {
  en: { id: "onnx-community/whisper-base.en_timestamped", revision: "fa239a41836c3305f6beec180e5940f3823ff5b8" },
  other: { id: "onnx-community/whisper-base_timestamped", revision: "608c49e61301901684bc36cac8f74b95ff6b5a8e" },
};
export const hearingModel = (language) => (language === "en" ? HEARING_MODELS.en : HEARING_MODELS.other);
