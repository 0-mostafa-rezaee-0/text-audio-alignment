// Single-page front end: upload, align, play with highlighting, export.
"use strict";

const $ = (sel) => document.querySelector(sel);
const state = { result: null, audioUrl: null, sampleBlob: null, sentenceEls: [], wordEls: [], current: -1, currentWord: -1,
  focus: 0, once: false,
  epoch: 0 }; // bumped when the page is cleared, so late results are dropped

function setStatus(msg, isError = false) {
  const el = $("#status");
  el.textContent = msg;
  el.classList.toggle("error", isError);
}

function fmt(t) {
  const m = Math.floor(t / 60);
  const s = (t - m * 60).toFixed(2).padStart(5, "0");
  return `${m}:${s}`;
}

// Text direction per sentence, so Persian/Arabic transcripts read right to left.
function dirOf(text) {
  return /[֐-ࣿ]/.test(text) ? "rtl" : "ltr";
}

// Show a result with its audio (also used by drive.js).
function showPractice(data, audioBlob) {
  if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
  state.audioUrl = URL.createObjectURL(audioBlob);
  render(data);
}

// Remove the transcript, audio and form contents, e.g. when a user signs out.
function clearPractice() {
  state.epoch += 1;
  state.result = null;
  state.sampleBlob = null;
  state.sentenceEls = [];
  state.wordEls = [];
  const player = $("#player");
  player.pause();
  player.removeAttribute("src");
  player.load();
  if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
  state.audioUrl = null;
  $("#form").reset();
  $("#go").disabled = false;
  $("#transcript").replaceChildren();
  $("#table tbody").replaceChildren();
  $("#notes").replaceChildren();
  $("#meta").textContent = "";
  $("#result").classList.add("hidden");
  setStatus("");
}

async function loadSample() {
  const epoch = state.epoch;
  setStatus("Loading sample...");
  const info = await (await fetch("/api/sample")).json();
  const blob = await (await fetch(info.audio_url)).blob();
  if (epoch !== state.epoch) return;
  state.sampleBlob = blob;
  $("#text").value = info.text;
  $("#language").value = info.language;
  $("#audio").value = "";
  setStatus(`Sample loaded: ${info.source}. Press Align.`);
}

async function align(ev) {
  ev.preventDefault();
  const file = $("#audio").files[0] || (state.sampleBlob && new File([state.sampleBlob], "sample.wav", { type: "audio/wav" }));
  const text = $("#text").value.trim();
  if (!file) return setStatus("Choose an audio file first (or try the sample).", true);
  if (!text) return setStatus("Paste the transcript first.", true);

  const body = new FormData();
  body.append("audio", file);
  body.append("text", text);
  body.append("language", $("#language").value.trim() || "en");
  body.append("model", $("#model").value);
  body.append("engine", $("#engine").value);

  $("#go").disabled = true;
  setStatus("Aligning... the first run downloads the model, so it can take a minute.");
  const epoch = state.epoch;
  const t0 = performance.now();
  try {
    const res = await fetch("/api/align", { method: "POST", body });
    const data = await res.json();
    if (epoch !== state.epoch) return;
    if (!res.ok) throw new Error(data.detail || res.statusText);
    showPractice(data, file);
    setStatus(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
  } catch (err) {
    if (epoch !== state.epoch) return;
    setStatus(`Alignment failed: ${err.message}`, true);
  } finally {
    $("#go").disabled = false;
  }
}

function render(data) {
  state.result = data;
  state.current = -1;
  state.currentWord = -1;
  state.focus = 0;
  state.once = false;
  $("#player").src = state.audioUrl;
  $("#meta").textContent = `${data.sentences.length} ${data.unit}s, ${data.words.length} words, ${fmt(data.duration)} of audio, engine: ${data.engine}`;
  $("#notes").innerHTML = "";
  for (const n of data.notes) {
    const li = document.createElement("li");
    li.textContent = n;
    $("#notes").appendChild(li);
  }
  if (data.unit === "phrase") {
    const li = document.createElement("li");
    li.textContent = "The transcript has no sentence punctuation, so it was split into phrases at pauses.";
    $("#notes").appendChild(li);
  }

  const box = $("#transcript");
  box.innerHTML = "";
  state.sentenceEls = [];
  state.wordEls = [];
  data.sentences.forEach((s, si) => {
    const sEl = document.createElement("span");
    sEl.className = "sentence";
    sEl.dir = dirOf(s.text);
    sEl.title = `${fmt(s.start)} - ${fmt(s.end)}`;
    sEl.addEventListener("click", () => playSentence(si));
    for (let i = s.first_word; i <= s.last_word; i++) {
      const w = data.words[i];
      const wEl = document.createElement("span");
      wEl.className = "word";
      wEl.textContent = w.text;
      sEl.appendChild(wEl);
      sEl.appendChild(document.createTextNode(" "));
      state.wordEls[i] = wEl;
    }
    box.appendChild(sEl);
    state.sentenceEls.push(sEl);
  });

  const tbody = $("#table tbody");
  tbody.innerHTML = "";
  data.sentences.forEach((s, i) => {
    const tr = document.createElement("tr");
    for (const v of [i + 1, fmt(s.start), fmt(s.end), s.text]) {
      const td = document.createElement("td");
      td.textContent = v;
      tr.appendChild(td);
    }
    tr.addEventListener("click", () => playSentence(i));
    tbody.appendChild(tr);
  });
  $("#result").classList.remove("hidden");
}

// Index of the last item whose start <= t (binary search), or -1.
function findIndex(items, t) {
  let lo = 0, hi = items.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].start <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

// ---- Language practice -----------------------------------------------------
// state.focus is the sentence being practised. It follows the audio, except
// when playback is held on one sentence (replay, repeat, pause after each).

const holding = () => state.once || $("#loop").checked || $("#autopause").checked;

// Time at which sentence i is over: a little after its last word, but never
// past the start of the next sentence.
function stopTime(i) {
  const s = state.result.sentences[i];
  const next = state.result.sentences[i + 1];
  return next ? Math.min(s.end + 0.15, next.start) : s.end + 0.15;
}

// The sentence to practise from time t; in the gap after one, the next one.
function sentenceAt(t) {
  const n = state.result.sentences.length;
  const i = Math.max(findIndex(state.result.sentences, t + 0.05), 0);
  return i + 1 < n && t >= stopTime(i) ? i + 1 : i;
}

function playSentence(i, once = false) {
  if (!state.result) return;
  const p = $("#player");
  state.focus = Math.min(Math.max(i, 0), state.result.sentences.length - 1);
  state.once = once;
  p.currentTime = state.result.sentences[state.focus].start;
  p.play().catch(() => {});
}

// Repeat or stop when the sentence in focus is over.
function practise() {
  const p = $("#player");
  if (!state.result || p.paused || p.seeking) return;
  if (!holding()) {
    state.focus = Math.max(findIndex(state.result.sentences, p.currentTime + 0.05), 0);
    return;
  }
  if (p.currentTime < stopTime(state.focus)) return;
  const last = state.focus === state.result.sentences.length - 1;
  if ($("#loop").checked) p.currentTime = state.result.sentences[state.focus].start;
  else if (state.once || !last) p.pause(); // after the last one the audio just ends
}

// A jump made with the audio controls moves the focus with it.
function onSeeking() {
  if (!state.result) return;
  const t = $("#player").currentTime;
  if (Math.abs(t - state.result.sentences[state.focus].start) < 0.1) return; // our own jump
  state.once = false;
  state.focus = sentenceAt(t);
}

// Pressing play after a pause at the end of a sentence goes on to the next one.
function onPlay() {
  if (!state.result || $("#loop").checked) return;
  if ($("#player").currentTime < stopTime(state.focus) - 0.01) return;
  state.once = false;
  if (state.focus + 1 < state.result.sentences.length) state.focus += 1;
}

function onEnded() {
  if (state.result && $("#loop").checked) playSentence(state.focus);
}

function onKey(ev) {
  if (!state.result || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  // Leave keys alone while the user types or uses a control that needs them.
  if (ev.target.closest("input:not([type=checkbox]), textarea, select, audio")) return;
  const p = $("#player");
  if (ev.code === "Space") {
    if (ev.target.closest("button, input, summary, a")) return;
    if (p.paused) p.play().catch(() => {}); else p.pause();
  } else if (ev.code === "KeyR") playSentence(state.focus, true);
  else if (ev.code === "ArrowLeft") playSentence(state.focus - 1);
  else if (ev.code === "ArrowRight") playSentence(state.focus + 1);
  else return;
  ev.preventDefault();
}

function setSpeed() {
  const p = $("#player");
  p.defaultPlaybackRate = p.playbackRate = Number($("#speed").value);
}

function tick() {
  const r = state.result;
  if (r) {
    practise();
    const t = $("#player").currentTime;
    let si = findIndex(r.sentences, t);
    if (si >= 0 && t > r.sentences[si].end + 0.6) si = -1; // in a long pause
    if (holding()) si = state.focus;
    if (si !== state.current) {
      if (state.current >= 0) state.sentenceEls[state.current].classList.remove("active");
      if (si >= 0) {
        const el = state.sentenceEls[si];
        el.classList.add("active");
        el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      state.current = si;
    }
    let wi = $("#wordmode").checked ? findIndex(r.words, t) : -1;
    if (wi >= 0 && t > r.words[wi].end + 0.25) wi = -1;
    if (wi >= 0 && holding() && r.words[wi].sentence !== r.sentences[state.focus].index) wi = -1;
    if (wi !== state.currentWord) {
      if (state.currentWord >= 0) state.wordEls[state.currentWord].classList.remove("active");
      if (wi >= 0) state.wordEls[wi].classList.add("active");
      state.currentWord = wi;
    }
  }
  requestAnimationFrame(tick);
}

function download(kind) {
  const r = state.result;
  if (!r) return;
  const ext = { srt: "srt", vtt: "vtt", words_srt: "words.srt", json: "json" }[kind];
  const type = kind === "json" ? "application/json" : "text/plain";
  const blob = new Blob([r.exports[kind]], { type: `${type};charset=utf-8` });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `alignment.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$("#form").addEventListener("submit", align);
$("#sample").addEventListener("click", () => loadSample().catch((e) => setStatus(e.message, true)));
$("#audio").addEventListener("change", () => { state.sampleBlob = null; });
$("#text").addEventListener("input", () => { $("#text").dir = dirOf($("#text").value); });
document.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => download(b.dataset.export)));
$("#prev").addEventListener("click", () => playSentence(state.focus - 1));
$("#replay").addEventListener("click", () => playSentence(state.focus, true));
$("#next").addEventListener("click", () => playSentence(state.focus + 1));
$("#speed").addEventListener("change", setSpeed);
$("#hidetext").addEventListener("change", () => $("#result").classList.toggle("blind", $("#hidetext").checked));
$("#player").addEventListener("seeking", onSeeking);
$("#player").addEventListener("play", onPlay);
$("#player").addEventListener("ended", onEnded);
// Animation frames stop in a background tab; timeupdate keeps practice working.
$("#player").addEventListener("timeupdate", practise);
document.addEventListener("keydown", onKey);
setSpeed();
// Browsers may restore ticked boxes after a reload; apply "Hide text" again.
$("#result").classList.toggle("blind", $("#hidetext").checked);
requestAnimationFrame(tick);

// Static hosting (no Python API): show the bundled, pre-computed demo instead.
const DEMO_CDN = "https://cdn.jsdelivr.net/gh/0-mostafa-rezaee-0/text-audio-alignment@main/app/static/demo/";
async function startDemoMode() {
  const epoch = state.epoch;
  document.body.classList.add("demo");
  $("#demo-banner").classList.remove("hidden");
  for (const el of $("#form").elements) el.disabled = true;
  // Files next to the page first; if the host serves only the page, read them
  // from the public GitHub repo through the jsDelivr CDN.
  let base = "demo/";
  let res = await fetch(base + "sample.json").catch(() => null);
  if (!res || !res.ok) {
    base = DEMO_CDN;
    res = await fetch(base + "sample.json");
  }
  const data = await res.json();
  if (epoch !== state.epoch) return;
  $("#text").value = data.text;
  state.audioUrl = base + "sample.ogg";
  render(data);
}

// Is the alignment API there? drive.js asks too.
const alignerHealth = fetch("/api/health")
  .then((r) => (r.ok ? r.json() : null))
  .then((h) => !!h && h.status === "ok")
  .catch(() => false);
alignerHealth.then((ok) => {
  if (!ok) startDemoMode().catch((e) => setStatus(e.message, true));
});
