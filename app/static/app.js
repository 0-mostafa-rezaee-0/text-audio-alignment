// Single-page front end: upload, align, play with highlighting, export.
"use strict";

const $ = (sel) => document.querySelector(sel);
const state = { result: null, audioUrl: null, sampleBlob: null, sentenceEls: [], wordEls: [], current: -1, currentWord: -1 };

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

async function loadSample() {
  setStatus("Loading sample...");
  const info = await (await fetch("/api/sample")).json();
  state.sampleBlob = await (await fetch(info.audio_url)).blob();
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
  const t0 = performance.now();
  try {
    const res = await fetch("/api/align", { method: "POST", body });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || res.statusText);
    if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = URL.createObjectURL(file);
    render(data);
    setStatus(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
  } catch (err) {
    setStatus(`Alignment failed: ${err.message}`, true);
  } finally {
    $("#go").disabled = false;
  }
}

function render(data) {
  state.result = data;
  state.current = -1;
  state.currentWord = -1;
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
  for (const s of data.sentences) {
    const sEl = document.createElement("span");
    sEl.className = "sentence";
    sEl.dir = dirOf(s.text);
    sEl.title = `${fmt(s.start)} - ${fmt(s.end)}`;
    sEl.addEventListener("click", () => { const p = $("#player"); p.currentTime = s.start; p.play(); });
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
  }

  const tbody = $("#table tbody");
  tbody.innerHTML = "";
  data.sentences.forEach((s, i) => {
    const tr = document.createElement("tr");
    for (const v of [i + 1, fmt(s.start), fmt(s.end), s.text]) {
      const td = document.createElement("td");
      td.textContent = v;
      tr.appendChild(td);
    }
    tr.addEventListener("click", () => { $("#player").currentTime = s.start; $("#player").play(); });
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

function tick() {
  const r = state.result;
  if (r) {
    const t = $("#player").currentTime;
    let si = findIndex(r.sentences, t);
    if (si >= 0 && t > r.sentences[si].end + 0.6) si = -1; // in a long pause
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
requestAnimationFrame(tick);

// Static hosting (no Python API): show the bundled, pre-computed demo instead.
const DEMO_CDN = "https://cdn.jsdelivr.net/gh/0-mostafa-rezaee-0/text-audio-alignment@main/app/static/demo/";
async function startDemoMode() {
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
  $("#text").value = data.text;
  state.audioUrl = base + "sample.ogg";
  render(data);
}

fetch("/api/health")
  .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
  .then((h) => { if (h.status !== "ok") throw new Error(); })
  .catch(() => startDemoMode().catch((e) => setStatus(e.message, true)));
