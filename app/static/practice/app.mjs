// The page: library, new lesson, practice. The parts that can be tested
// without a browser are in the other files of this folder.

import { Account } from "./account.mjs";
import {
  alignOnThisComputer, clipBlob, decodeRecording, hasDeviceVoice, hearSentences, speakSentences, speakWithDevice,
} from "./engines.mjs";
import { checkLesson, createLesson, hasTimes, markPlayed, restart, setPosition, setTimes, summary } from "./lesson.mjs";
import { HEARING_RATE, VOICES, VOICE_RATE } from "./models.mjs";
import { Player } from "./player.mjs";
import { canRecord, startRecording } from "./recorder.mjs";
import { cut, encodeWav, joinClips } from "./sound.mjs";
import { DeviceStore, DriveStore } from "./stores.mjs";
import { MAX_SENTENCES, MAX_RECORDING_CHARS, MAX_VOICE_CHARS, dirOf, lessonSentences, looksEnglish, titleFrom } from "./text.mjs";

const $ = (id) => document.getElementById(id);
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_RECORDING_SECONDS = 30 * 60;
const LANGUAGES = {
  en: "English", ar: "Arabic", nl: "Dutch", fr: "French", de: "German", hi: "Hindi", it: "Italian", ko: "Korean", fa: "Persian", pl: "Polish", pt: "Portuguese", ru: "Russian", es: "Spanish", tr: "Turkish", ur: "Urdu",
};

const deviceStore = new DeviceStore();
let driveStore = null; // set while a user is signed in
let pickedAudio = null; // a recording taken from Drive
let creating = null; // the running "listen to my recording" job

// The lesson that is open. Everything in it belongs to one user and is thrown
// away by closeLesson().
let current = null;

function say(id, message, isError = false) {
  $(id).textContent = message;
  $(id).classList.toggle("error", isError);
}

const megabytes = (n) => `${Math.round(n / 1e6)} MB`;

// ---- Settings, kept in this browser ----------------------------------------

const settings = { speed: "1", times: "1", autoPause: true, hideText: false, voice: "af_heart", gpu: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem("practice-settings") || "{}")); } catch { /* use the defaults */ }
function keep(name, value) {
  settings[name] = value;
  try { localStorage.setItem("practice-settings", JSON.stringify(settings)); } catch { /* private mode */ }
}

// ---- Views -----------------------------------------------------------------

function show(view) {
  for (const id of ["home", "create", "practice"]) $(id).hidden = id !== view;
  if (view !== "practice") leavePractice();
  window.scrollTo(0, 0);
  $(view).querySelector("h1").focus({ preventScroll: true }); // tells screen readers where they are
}

// Each view is an address (#new, #practice), so the phone's back button works.
function go(view) {
  const hash = view === "home" ? "" : `#${view === "create" ? "new" : view}`;
  if (window.location.hash !== hash) history.pushState(null, "", hash || window.location.pathname + window.location.search);
  show(view);
  if (view === "home") refreshLibrary();
}

window.addEventListener("popstate", () => {
  const { hash } = window.location;
  if (hash === "#practice" && current) show("practice");
  else if (hash === "#new") show("create");
  else { show("home"); refreshLibrary(); }
});

// ---- Library ---------------------------------------------------------------

const store = () => driveStore || deviceStore;

// Run a request to the user's Drive or to this browser's store.
async function attempt(statusId, action) {
  const before = driveStore;
  try {
    return await action();
  } catch (err) {
    if (before !== driveStore || err.name === "SessionEnded") return undefined;
    if (err.status === 401) account.expired();
    else say(statusId, err.message, true);
    return undefined;
  }
}

function lessonItem(item, from) {
  const li = document.createElement("li");
  const open = document.createElement("button");
  open.type = "button";
  open.className = "open";
  const name = document.createElement("span");
  name.className = "name";
  name.dir = dirOf(item.title);
  name.textContent = item.title;
  const meta = document.createElement("span");
  meta.className = "meta";
  const day = item.updated ? new Date(item.updated).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  meta.textContent = [`${item.done} of ${item.total} sentences practised`, day].filter(Boolean).join(" · ");
  open.append(name, meta);
  open.addEventListener("click", () => openLesson(from, item.id));
  const actions = document.createElement("div");
  actions.className = "actions";
  if (driveStore && from === deviceStore) {
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copy to my Drive";
    copy.addEventListener("click", async () => {
      copy.disabled = true;
      say("account-status", "Copying…");
      const done = await attempt("account-status", async () => {
        const target = driveStore;
        const { lesson, audio } = await deviceStore.open(item.id);
        return target.create(lesson, audio);
      });
      copy.disabled = false;
      if (done) { say("account-status", "Copied to your Drive."); refreshLibrary(); }
    });
    actions.append(copy);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Delete";
  remove.setAttribute("aria-label", `Delete ${item.title}`);
  remove.addEventListener("click", async () => {
    // A second press confirms, without a browser dialog.
    if (!remove.dataset.sure) {
      remove.dataset.sure = "1";
      remove.textContent = from === deviceStore ? "Delete for good?" : "Move to Drive bin?";
      setTimeout(() => { delete remove.dataset.sure; remove.textContent = "Delete"; }, 4000);
      return;
    }
    remove.disabled = true;
    if (current && current.lesson.id === item.id && current.store === from) closeLesson();
    await attempt("account-status", () => from.remove(item.id));
    refreshLibrary();
  });
  actions.append(remove);
  li.append(open, actions);
  return li;
}

function empty(text) {
  const li = document.createElement("li");
  li.className = "empty";
  li.textContent = text;
  return li;
}

let refreshes = 0;
async function refreshLibrary() {
  const turn = ++refreshes;
  const from = store();
  $("library-note").textContent = driveStore ? "" : "Kept in this browser only. Clearing its data removes them.";
  const items = await attempt("library-note", () => from.list());
  let onDevice = [];
  if (driveStore) onDevice = await deviceStore.list().catch(() => []);
  if (turn !== refreshes || from !== store()) return; // a newer list is on its way
  if (items) {
    // The lesson that is open is newer here than in the store.
    const open = current && current.store === from ? items.find((i) => i.id === current.lesson.id) : null;
    if (open) Object.assign(open, summary(current.lesson));
    items.sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")));
    $("library").replaceChildren(...(items.length ? items.map((i) => lessonItem(i, from))
      : [empty("Nothing here yet. Make your first lesson, or try the demo.")]));
  }
  $("device-lessons").hidden = !onDevice.length;
  $("device-library").replaceChildren(...onDevice.map((i) => lessonItem(i, deviceStore)));
}

async function openLesson(from, id) {
  if (current && current.lesson.id === id && current.store === from) return go("practice"); // still open, maybe still being made
  say("library-note", "Opening…");
  const opened = await attempt("library-note", () => from.open(id));
  if (!opened || (from !== deviceStore && from !== driveStore)) return;
  await startLesson(opened.lesson, opened.audio, from);
}

// ---- New lesson ------------------------------------------------------------

const soundChoice = () => document.querySelector("input[name=sound]:checked").value;

function refreshForm() {
  const sentences = lessonSentences($("text").value);
  const n = sentences.length;
  $("text-count").textContent = n ? `${n} sentence${n === 1 ? "" : "s"}` : "No sentences yet";
  $("text").dir = dirOf($("text").value);
  const recording = soundChoice() === "recording";
  $("voice-options").hidden = recording;
  $("recording-options").hidden = !recording;
  const device = $("voice").value === "device" || $("language").value !== "en";
  $("gpu-row").hidden = device || !navigator.gpu;
  $("voice-hint").textContent = $("language").value !== "en"
    ? "The natural voices speak English only, so this device's own voice is used for other languages."
    : device ? "Starts at once. How it sounds depends on your device."
      : "A natural voice (Kokoro), made on your own device. The first time it downloads the voice, about 92 MB, or 115 MB with its engine; use Wi-Fi.";
}

async function submitLesson(ev) {
  ev.preventDefault();
  if (creating) return;
  const sentences = lessonSentences($("text").value);
  const language = $("language").value;
  if (!sentences.length) return say("create-status", "Paste some text first.", true);
  const longest = soundChoice() === "recording" ? MAX_RECORDING_CHARS : MAX_VOICE_CHARS;
  if ($("text").value.length > longest || sentences.length > MAX_SENTENCES) {
    return say("create-status", `That is long for one lesson. Keep it under ${MAX_SENTENCES} sentences and ${longest} characters.`, true);
  }
  const title = $("title").value.trim() || titleFrom(sentences);
  say("create-status", "");
  if (soundChoice() === "recording") return lessonFromRecording({ title, sentences, language });

  if (language === "en" && !looksEnglish(sentences.join(" "))) {
    return say("create-status", "This text does not look like English. Choose its language below.", true);
  }
  const engine = language !== "en" || $("voice").value === "device" ? "device" : "kokoro";
  if (engine === "device" && !hasDeviceVoice()) return say("create-status", "This browser has no voice of its own.", true);
  await finishCreating(createLesson({
    title, sentences, language, voice: engine === "device" ? { engine } : { engine, name: $("voice").value },
  }), null);
}

async function finishCreating(lesson, audio) {
  const to = store();
  $("make").disabled = true;
  const saved = await attempt("create-status", () => to.create(lesson, audio));
  $("make").disabled = false;
  if (!saved || to !== store()) return;
  // Ask the browser not to clear this site's data when space gets short.
  if (to === deviceStore && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const elsewhere = $("create").hidden; // the user went on with something else
  $("lesson-form").reset();
  pickedAudio = null;
  $("picked-audio").textContent = "";
  $("voice").value = settings.voice;
  $("gpu").checked = settings.gpu;
  say("create-status", "");
  refreshForm();
  if (elsewhere) return refreshLibrary();
  await startLesson(saved, audio, to);
}

async function lessonFromRecording({ title, sentences, language }) {
  const file = $("recording").files[0] || pickedAudio;
  if (!file) return say("create-status", "Choose the recording first.", true);
  if (file.size > MAX_FILE_BYTES) return say("create-status", "The recording is larger than 50 MB.", true);
  const mine = { stop: null, stopped: false };
  creating = mine;
  $("make").disabled = true;
  $("cancel").hidden = false;
  const alive = () => creating === mine;
  try {
    say("create-status", "Reading the recording…");
    const samples = await decodeRecording(file, HEARING_RATE);
    if (!alive()) return;
    if (samples.length / HEARING_RATE > MAX_RECORDING_SECONDS) throw new Error("the recording is longer than 30 minutes");
    if (samples.length < HEARING_RATE / 2) throw new Error("the recording is too short");
    const aligner = $("aligner-row").hidden ? "browser" : $("aligner").value;
    let job;
    if (aligner === "browser") {
      say("create-status", "Getting Whisper ready…");
      job = hearSentences({ samples, sentences, language }, {
        download: ({ loaded, total }) => alive() && say("create-status", `Downloading Whisper: ${megabytes(loaded)} of ${megabytes(total)} (only once)`),
        heard: ({ part, parts }) => alive() && say("create-status", `Listening for your sentences: part ${part + 1} of ${parts}`),
      });
    } else {
      say("create-status", "stable-ts is working on this computer. The first time it downloads its model…");
      job = alignOnThisComputer({ samples, sentences, language, model: aligner });
    }
    mine.stop = job.stop;
    const answer = await job.finished;
    if (!alive() || !answer) return;
    if (answer.matched < 0.25) throw new Error("the recording does not seem to say this text; check both, and the language");
    creating = null;
    const lesson = createLesson({ title, sentences, language, times: answer.times });
    await finishCreating(lesson, new Blob([file], { type: file.type || "audio/mpeg" }));
    if (answer.matched < 0.6 && current && current.lesson.title === title) {
      say("practice-status", `Only ${Math.round(answer.matched * 100)}% of the words were heard in the recording, so some sentences may start or stop in the wrong place.`, true);
    }
  } catch (err) {
    if (alive()) say("create-status", err.message, true);
  } finally {
    if (creating === mine) creating = null;
    if (!creating) {
      $("make").disabled = false;
      $("cancel").hidden = true;
    }
  }
}

function stopCreating(message = "Stopped.") {
  if (!creating) return;
  const job = creating;
  creating = null;
  if (job.stop) job.stop();
  $("make").disabled = false;
  $("cancel").hidden = true;
  say("create-status", message);
}

// ---- Practice --------------------------------------------------------------

const player = new Player({
  audio: $("player"),
  speak: (text, { rate }, onEnd, onError) => speakWithDevice(text, { rate, language: current.lesson.language }, onEnd, onError),
  onChange: drawPlayer,
  onPlayed: (i) => {
    markPlayed(current.lesson, i);
    drawProgress();
    saveSoon();
  },
  onError: (err) => say("practice-status", err.message, true),
  makeUrl: (blob) => URL.createObjectURL(blob),
  dropUrl: (url) => URL.revokeObjectURL(url),
});

async function startLesson(lesson, audio, from) {
  closeLesson();
  const mine = { lesson, store: from, clips: new Map(), job: null, recordings: new Map(), recorder: null, dirty: false, unsaved: null, saving: Promise.resolve(), timer: 0, shown: -1 };
  current = mine;
  drawLesson();
  for (const id of ["repeat", "next", "previous", "toggle"]) $(id).disabled = true; // until there is something to play
  go("practice");
  say("practice-status", "");
  $("practice-help").hidden = true;
  const voice = lesson.voice;
  if (voice && voice.engine === "device") {
    player.load(lesson.sentences, null, lesson.progress.position);
  } else if (audio && hasTimes(lesson)) {
    say("practice-status", "Reading the audio…");
    let samples;
    try {
      samples = await decodeRecording(audio, VOICE_RATE);
    } catch (err) {
      if (current === mine) say("practice-status", err.message, true);
      return;
    }
    if (current !== mine) return;
    say("practice-status", "");
    const clip = (i) => clipBlob(cut(samples, VOICE_RATE, lesson.sentences[i].start, lesson.sentences[i].end));
    player.load(lesson.sentences, clip, lesson.progress.position);
  } else if (voice) {
    makeVoice(mine);
  } else {
    say("practice-status", "The recording of this lesson is missing.", true);
  }
}

// Speak all sentences with the natural voice. Each one can be practised as
// soon as it is ready; the finished recording is saved with the lesson.
async function makeVoice(mine) {
  const { lesson } = mine;
  const alive = () => current === mine;
  let ready = 0;
  const total = lesson.sentences.length;
  player.load(lesson.sentences, (i) => {
    const samples = mine.clips.get(i);
    if (!samples && mine.job) mine.job.first(i);
    return samples ? clipBlob(samples) : null;
  }, lesson.progress.position);
  $("practice-help").hidden = !hasDeviceVoice();
  say("practice-status", "Getting the voice ready…");
  mine.job = speakSentences({
    sentences: lesson.sentences.map((s) => s.text), voice: lesson.voice.name, run: settings.gpu && navigator.gpu ? "webgpu" : "wasm",
  }, {
    download: ({ loaded, total: all }) => alive() && say("practice-status", `Downloading the voice: ${megabytes(loaded)} of ${megabytes(all)} (only once)`),
    clip: ({ index, samples }) => {
      if (!alive()) return;
      mine.clips.set(index, samples);
      ready += 1;
      $("practice-help").hidden = true;
      say("practice-status", ready < total ? `Voice ready for ${ready} of ${total} sentences. You can start.` : "");
      player.clipReady(index);
    },
  });
  mine.job.first(lesson.progress.position);
  let finished;
  try {
    finished = await mine.job.finished;
  } catch (err) {
    if (!alive()) return;
    mine.job = null;
    if (!hasDeviceVoice()) return say("practice-status", `The natural voice did not start: ${err.message}.`, true);
    useDeviceVoice(`The natural voice did not start (${err.message}). This device's own voice is used for now.`);
    return;
  }
  mine.job = null;
  if (!finished || !alive()) return;
  const { samples, times } = joinClips(lesson.sentences.map((_, i) => mine.clips.get(i)), VOICE_RATE);
  setTimes(lesson, times);
  mine.unsaved = new Blob([encodeWav(samples, VOICE_RATE)], { type: "audio/wav" });
  saveSound(mine);
}

// Save the finished voice with the lesson. If the Google sign-in has run out,
// it is kept and saved after the next one.
function saveSound(mine) {
  mine.saving = mine.saving.then(async () => {
    if (!mine.unsaved || (mine.store === driveStore && !account.session)) return;
    const saved = await attempt("practice-status", () => mine.store.attachAudio(mine.lesson, mine.unsaved));
    if (saved) mine.unsaved = null;
  });
}

function useDeviceVoice(message) {
  const mine = current;
  if (!mine) return;
  if (mine.job) mine.job.stop();
  mine.job = null;
  mine.clips.clear();
  $("practice-help").hidden = true;
  const again = player.status === "waiting" || player.status === "playing";
  player.load(mine.lesson.sentences, null, player.index);
  say("practice-status", message);
  if (again) player.play();
}

function drawLesson() {
  const { lesson } = current;
  $("lesson-title").textContent = lesson.title;
  $("lesson-title").dir = dirOf(lesson.title);
  $("sentences").replaceChildren(...lesson.sentences.map((s, i) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.dir = dirOf(s.text);
    const words = document.createElement("span");
    words.className = "words";
    words.textContent = s.text;
    button.append(words);
    button.addEventListener("click", () => player.play(i));
    li.append(button);
    return li;
  }));
  drawProgress();
}

function drawProgress() {
  const { lesson } = current;
  const { done, total } = summary(lesson);
  $("progress").setAttribute("aria-valuemax", total);
  $("progress").setAttribute("aria-valuenow", done);
  $("progress").firstElementChild.style.width = `${(100 * done) / total}%`;
  [...$("sentences").children].forEach((li, i) => li.firstElementChild.classList.toggle("played", lesson.progress.plays[i] > 0));
}

function drawPlayer() {
  if (!current || !player.sentences.length) return;
  const { lesson } = current;
  const i = player.index;
  if (i !== current.shown) {
    const items = $("sentences").children;
    if (items[current.shown]) {
      items[current.shown].firstElementChild.classList.remove("now");
      items[current.shown].firstElementChild.removeAttribute("aria-current");
    }
    const now = items[i].firstElementChild;
    now.classList.add("now");
    now.setAttribute("aria-current", "step");
    if (!$("practice").hidden) items[i].scrollIntoView({ block: "center", behavior: current.shown < 0 ? "auto" : "smooth" });
    current.shown = i;
    if (i !== lesson.progress.position) { setPosition(lesson, i); saveSoon(); }
    $("playback").disabled = !current.recordings.has(i);
  }
  $("place").textContent = `${i + 1} / ${lesson.sentences.length}`;
  const sounding = player.status === "playing" || player.status === "waiting";
  $("toggle").textContent = sounding ? "Pause" : "Play";
  $("repeat").disabled = $("next").disabled = $("toggle").disabled = false;
  $("previous").disabled = i === 0;
  const over = player.status === "done" && i === lesson.sentences.length - 1;
  $("next").textContent = over ? "Start over" : "Next";
  if (sounding && !$("mine").paused) $("mine").pause();
}

// ---- Saving progress -------------------------------------------------------

function saveSoon() {
  const mine = current;
  mine.dirty = true;
  clearTimeout(mine.timer);
  mine.timer = setTimeout(() => saveNow(mine), 1500);
}

function saveNow(mine = current) {
  if (!mine) return;
  clearTimeout(mine.timer);
  if (!mine.dirty || !mine.store || !mine.lesson.id) return;
  if (mine.store === driveStore && !account.session) return; // saved after the next sign-in
  mine.dirty = false;
  mine.saving = mine.saving.then(async () => {
    try {
      await mine.store.update(mine.lesson);
    } catch (err) {
      if (err.name === "SessionEnded") return;
      mine.dirty = true;
      if (err.status === 401) {
        account.expired();
        if (current === mine) say("practice-status", "Your Google sign-in ended. Go to the library and sign in again; your progress here is kept until you close the page.", true);
      } else if (current === mine) say("practice-status", `Your progress was not saved: ${err.message}`, true);
    }
  });
}

document.addEventListener("visibilitychange", () => { if (document.hidden) saveNow(); });

// Another view is shown: be quiet, but keep the lesson and a voice in the making.
function leavePractice() {
  if (!current) return;
  if (player.status === "playing" || player.status === "waiting") player.toggle();
  if (current.recorder) current.recorder.stop();
  $("mine").pause();
  saveNow();
}

function closeLesson() {
  if (!current) return;
  const mine = current;
  saveNow(mine);
  if (mine.job) mine.job.stop();
  if (mine.recorder) mine.recorder.stop();
  player.unload();
  $("mine").pause();
  if (mine.mineUrl) URL.revokeObjectURL(mine.mineUrl);
  $("mine").removeAttribute("src");
  current = null;
  $("sentences").replaceChildren();
  $("lesson-title").textContent = "";
  $("place").textContent = "";
  say("practice-status", "");
}

// ---- Recording -------------------------------------------------------------

async function toggleRecording() {
  const mine = current;
  if (!mine) return;
  if (mine.recorder) return mine.recorder.stop();
  if (mine.asking) return;
  if (player.status === "playing" || player.status === "waiting") player.toggle();
  $("mine").pause();
  const i = player.index;
  let recorder;
  mine.asking = true;
  try {
    recorder = await startRecording();
  } catch (err) {
    if (current === mine) say("practice-status", err.message, true);
    return;
  } finally {
    mine.asking = false;
  }
  if (current !== mine) return recorder.stop();
  mine.recorder = recorder;
  $("record").textContent = "Stop";
  $("record").classList.add("recording");
  const blob = await recorder.finished;
  mine.recorder = null;
  $("record").textContent = "Record me";
  $("record").classList.remove("recording");
  if (current !== mine || !blob) return;
  mine.recordings.set(i, blob);
  $("playback").disabled = !mine.recordings.has(player.index);
}

function playMine() {
  const blob = current && current.recordings.get(player.index);
  if (!blob || current.recorder) return;
  if (player.status === "playing" || player.status === "waiting") player.toggle();
  if (current.mineUrl) URL.revokeObjectURL(current.mineUrl);
  current.mineUrl = URL.createObjectURL(blob);
  $("mine").src = current.mineUrl;
  $("mine").play().catch((err) => say("practice-status", `The recording could not be played (${err.name}).`, true));
}

// ---- Buttons and keys ------------------------------------------------------

// Starting a sentence ends a recording that is still running.
function press(action) {
  if (!current || !player.sentences.length) return;
  if (current.recorder) current.recorder.stop();
  action();
}

function next() {
  if (player.status === "done" && player.index === player.sentences.length - 1) {
    restart(current.lesson);
    drawProgress();
    saveSoon();
    player.play(0);
  } else player.next();
}

const actions = {
  repeat: () => press(() => player.repeat()),
  next: () => press(next),
  previous: () => press(() => player.previous()),
  toggle: () => press(() => player.toggle()),
  record: toggleRecording,
  playback: playMine,
};
for (const [id, action] of Object.entries(actions)) $(id).addEventListener("click", action);

document.addEventListener("keydown", (ev) => {
  if ($("practice").hidden || !current || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.target.closest("select, textarea, input:not([type=checkbox])")) return;
  const key = { KeyR: "repeat", ArrowRight: "next", ArrowLeft: "previous", Space: "toggle", KeyV: "record", KeyB: "playback" }[ev.code];
  if (ev.code === "Space" && ev.target.closest("button, input")) return; // it presses that control
  if (ev.repeat) return;
  if (ev.code === "KeyH") $("hide-text").click();
  else if (key) actions[key]();
  else return;
  ev.preventDefault();
});

function applySettings() {
  $("speed").value = settings.speed;
  $("times").value = settings.times;
  $("auto-pause").checked = settings.autoPause;
  $("hide-text").checked = settings.hideText;
  player.setRate(Number($("speed").value) || 1);
  player.options.repeat = Number($("times").value) || 1;
  player.options.autoPause = settings.autoPause;
  $("practice").classList.toggle("hide-text", settings.hideText);
}
$("speed").addEventListener("change", () => { keep("speed", $("speed").value); applySettings(); });
$("times").addEventListener("change", () => { keep("times", $("times").value); applySettings(); });
$("auto-pause").addEventListener("change", () => { keep("autoPause", $("auto-pause").checked); applySettings(); });
$("hide-text").addEventListener("change", () => { keep("hideText", $("hide-text").checked); applySettings(); });

// Headset and lock-screen buttons.
if ("mediaSession" in navigator) {
  for (const [name, action] of [["nexttrack", "next"], ["previoustrack", "previous"], ["play", "toggle"], ["pause", "toggle"]]) {
    try { navigator.mediaSession.setActionHandler(name, actions[action]); } catch { /* not supported here */ }
  }
}

$("new-lesson").addEventListener("click", () => go("create"));
document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => go("home")));
$("lesson-form").addEventListener("submit", submitLesson);
$("cancel").addEventListener("click", () => stopCreating());
$("text").addEventListener("input", refreshForm);
document.querySelectorAll("input[name=sound]").forEach((r) => r.addEventListener("change", refreshForm));
$("language").addEventListener("change", refreshForm);
$("voice").addEventListener("change", () => { keep("voice", $("voice").value); refreshForm(); });
$("gpu").addEventListener("change", () => keep("gpu", $("gpu").checked));
$("recording").addEventListener("change", () => { pickedAudio = null; $("picked-audio").textContent = ""; });
$("use-device-voice").addEventListener("click", () => useDeviceVoice("This device's own voice is used for now."));

$("try-demo").addEventListener("click", async () => {
  if (current && current.lesson.demo) return go("practice");
  say("library-note", "Opening the demo…");
  try {
    const [record, audio] = await Promise.all([
      fetch("demo/lesson.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch("demo/lesson.mp3").then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }),
    ]);
    const lesson = checkLesson(record);
    lesson.demo = true;
    await startLesson(lesson, audio, null);
  } catch (err) {
    say("library-note", `The demo could not be opened (${err.message}).`, true);
  }
});

// ---- Account ---------------------------------------------------------------

const account = new Account(window.APP_CONFIG, {
  say: (message, isError) => say("account-status", message, isError),
  onReady: () => { $("sign-in").disabled = false; },
  onUser: (now) => {
    $("signed-out").hidden = true;
    $("signed-in").hidden = false;
    $("who").textContent = now.user.emailAddress || now.user.displayName;
    if (driveStore) { // the same user, after the sign-in had ended
      driveStore.session = now.session;
      driveStore.folderId = now.folder.id;
      if (current && current.store === driveStore) { current.dirty = true; saveNow(); saveSound(current); }
    } else driveStore = new DriveStore(window.DriveCore, now.session, now.folder.id);
    drawFolder();
    refreshLibrary();
  },
  onExpired: () => { $("signed-out").hidden = false; },
  onLeave: () => {
    // Nothing of this user may stay on the page.
    const theirs = driveStore;
    driveStore = null;
    stopCreating("");
    if (current && (current.store === theirs || current.store === null)) closeLesson();
    $("signed-out").hidden = false;
    $("signed-in").hidden = true;
    $("who").textContent = "";
    $("folder").textContent = "";
    $("library").replaceChildren();
    $("lesson-form").reset();
    pickedAudio = null;
    $("picked-audio").textContent = "";
    drawFolder();
    $("voice").value = settings.voice;
    refreshForm();
    go("home");
  },
});

function drawFolder() {
  $("folder").textContent = account.folder ? account.folder.name : "";
  $("folder-shared").hidden = !(account.folder && account.folder.shared);
  $("choose-folder").hidden = !account.hasPicker;
  $("drive-text-row").hidden = $("drive-audio-row").hidden = !(account.hasPicker && driveStore);
}

$("sign-in").addEventListener("click", () => account.signIn());
$("sign-out").addEventListener("click", async () => {
  if (current && current.store === driveStore) { // give the last progress a moment to be saved
    saveNow();
    await Promise.race([current.saving, new Promise((resolve) => setTimeout(resolve, 2000))]);
  }
  account.signOut();
});
$("choose-folder").addEventListener("click", () => account.chooseFolder(() => {
  driveStore.folderId = account.folder.id;
  drawFolder();
  refreshLibrary();
}));
$("pick-text").addEventListener("click", () => account.pickText((id, session) => attempt("create-status", async () => {
  const file = await window.DriveCore.readText(session, id);
  session.check();
  $("text").value = file.text;
  if (!$("title").value) $("title").value = file.name.replace(/\.[^.]*$/, "");
  refreshForm();
})));
$("pick-audio").addEventListener("click", () => account.pickAudio((id, session) => attempt("create-status", async () => {
  $("picked-audio").textContent = "Loading…";
  const file = await window.DriveCore.downloadAudio(session, id).catch((err) => { $("picked-audio").textContent = ""; throw err; });
  session.check();
  pickedAudio = file.blob;
  $("recording").value = "";
  $("picked-audio").textContent = file.name;
})));

// ---- Start -----------------------------------------------------------------

for (const { name, label } of VOICES) $("voice").add(new Option(label, name));
$("voice").add(new Option("This device's own voice (no download)", "device"));
for (const [code, name] of Object.entries(LANGUAGES)) $("language").add(new Option(name, code));
$("voice").value = settings.voice;
if (!$("voice").value) $("voice").value = VOICES[0].name;
$("gpu").checked = settings.gpu;
$("record").disabled = !canRecord();
applySettings();
refreshForm();
if (hasDeviceVoice()) window.speechSynthesis.getVoices(); // some browsers load the list on first use

if (account.enabled) {
  $("account").hidden = false;
  account.start().catch((err) => say("account-status", err.message, true));
}
drawFolder();

// stable-ts is offered only when this page is served by app/main.py with it installed.
fetch("api/health").then((r) => (r.ok ? r.json() : null)).catch(() => null)
  .then((health) => { $("aligner-row").hidden = !(health && health.stable_ts); });

if (window.location.hash) history.replaceState(null, "", window.location.pathname + window.location.search);
show("home");
refreshLibrary();
