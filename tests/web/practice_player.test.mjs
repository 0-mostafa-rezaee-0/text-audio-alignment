// The player's behaviour, with a stand-in for the audio element.
import assert from "node:assert";
import test from "node:test";
import { Player } from "../../app/static/practice/player.mjs";

class FakeAudio extends EventTarget {
  constructor() { super(); this.paused = true; this.ended = false; this.src = ""; this.starts = []; }
  play() {
    if (this.refuse) return Promise.reject(Object.assign(new Error("no"), { name: this.refuse }));
    this.paused = false;
    this.ended = false;
    this.starts.push(this.src);
    return Promise.resolve();
  }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event("pause")); } }
  removeAttribute() { this.src = ""; }
  finish() { this.ended = true; this.paused = true; this.dispatchEvent(new Event("pause")); this.dispatchEvent(new Event("ended")); }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function setUp({ count = 3, ready = () => true, device = false } = {}) {
  const audio = new FakeAudio();
  const seen = { played: [], errors: [], spoken: [], timers: [], dropped: [], urls: 0 };
  const player = new Player({
    audio,
    speak: (text, options, onEnd, onError) => { const one = { text, rate: options.rate, onEnd, onError, stopped: false }; seen.spoken.push(one); return () => { one.stopped = true; }; },
    onChange: () => {}, onPlayed: (i) => seen.played.push(i), onError: (e) => seen.errors.push(e.message),
    makeUrl: (blob) => { seen.urls += 1; return `clip:${blob}`; }, dropUrl: (u) => seen.dropped.push(u),
    wait: (f) => seen.timers.push(f),
  });
  player.load(Array.from({ length: count }, (_, i) => ({ text: `s${i}` })), device ? null : (i) => (ready(i) ? `${i}` : null));
  const tick = () => { for (const f of seen.timers.splice(0)) f(); };
  return { audio, player, seen, tick };
}

test("a sentence plays once and then waits for the user", async () => {
  const { audio, player, seen, tick } = setUp();
  player.play(0);
  await settle();
  audio.finish();
  tick();
  assert.strictEqual(player.status, "done");
  assert.deepStrictEqual(seen.played, [0]);
  assert.deepStrictEqual(audio.starts, ["clip:0"]);
  player.repeat();
  player.next();
  assert.deepStrictEqual(audio.starts, ["clip:0", "clip:0", "clip:1"]);
  player.previous();
  player.previous(); // already at the first one
  assert.strictEqual(player.index, 0);
});

test("repeat count, then the pause", async () => {
  const { audio, player, seen, tick } = setUp();
  player.options.repeat = 3;
  player.play(1);
  for (let i = 0; i < 3; i++) { await settle(); audio.finish(); tick(); }
  assert.deepStrictEqual(audio.starts, ["clip:1", "clip:1", "clip:1"]);
  assert.deepStrictEqual(seen.played, [1, 1, 1]);
  assert.strictEqual(player.status, "done");
});

test("without auto-pause it goes on to the end and stops there", async () => {
  const { audio, player, tick } = setUp();
  player.options.autoPause = false;
  player.play(0);
  for (let i = 0; i < 3; i++) { await settle(); audio.finish(); tick(); }
  assert.deepStrictEqual(audio.starts, ["clip:0", "clip:1", "clip:2"]);
  assert.strictEqual(player.status, "done");
  assert.strictEqual(player.index, 2);
});

test("pressing something during the gap cancels the automatic step", async () => {
  const { audio, player, tick } = setUp();
  player.options.autoPause = false;
  player.play(0);
  await settle();
  audio.finish();
  player.play(2);
  tick();
  assert.strictEqual(player.index, 2);
  assert.deepStrictEqual(audio.starts, ["clip:0", "clip:2"]);
});

test("pause goes on from the same place; after the end play starts the sentence again", async () => {
  const { audio, player } = setUp();
  player.play(0);
  await settle();
  player.toggle();
  assert.strictEqual(player.status, "paused");
  assert.ok(audio.paused);
  player.toggle();
  assert.strictEqual(player.status, "playing");
  assert.strictEqual(audio.src, "clip:0");
  await settle();
  audio.finish();
  player.toggle();
  assert.deepStrictEqual(audio.starts, ["clip:0", "clip:0", "clip:0"]);
});

test("a pause made by the phone is shown", async () => {
  const { audio, player } = setUp();
  player.play(0);
  await settle();
  audio.pause();
  assert.strictEqual(player.status, "paused");
});

test("it waits for a clip that is still being made", async () => {
  const ready = new Set([0]);
  const { audio, player } = setUp({ ready: (i) => ready.has(i) });
  player.play(1);
  assert.strictEqual(player.status, "waiting");
  ready.add(2);
  player.clipReady(2);
  assert.strictEqual(player.status, "waiting");
  ready.add(1);
  player.clipReady(1);
  assert.strictEqual(player.status, "playing");
  assert.deepStrictEqual(audio.starts, ["clip:1"]);
});

test("the speed is kept for every clip", async () => {
  const { audio, player } = setUp();
  player.setRate(0.75);
  player.play(0);
  audio.playbackRate = 1; // what a browser does when a clip is loaded
  player.next();
  assert.strictEqual(audio.playbackRate, 0.75);
  assert.strictEqual(audio.preservesPitch, true);
});

test("the device voice: same buttons, no audio", async () => {
  const { audio, player, seen, tick } = setUp({ device: true });
  player.options.repeat = 2;
  player.setRate(0.6);
  player.play(0);
  assert.deepStrictEqual([seen.spoken[0].text, seen.spoken[0].rate], ["s0", 0.6]);
  seen.spoken[0].onEnd();
  tick();
  seen.spoken[1].onEnd();
  assert.strictEqual(player.status, "done");
  player.next();
  player.toggle(); // it cannot pause inside a sentence: it stops
  assert.ok(seen.spoken[2].stopped);
  assert.strictEqual(player.status, "paused");
  seen.spoken[2].onEnd(); // a late event of a stopped sentence
  assert.deepStrictEqual(seen.played, [0, 0]);
  player.toggle();
  assert.strictEqual(seen.spoken[3].text, "s1");
  assert.deepStrictEqual(audio.starts, []);
});

test("refused and broken playback", async () => {
  const { audio, player, seen } = setUp();
  audio.refuse = "NotAllowedError";
  player.play(0);
  await settle();
  assert.strictEqual(player.status, "paused");
  assert.deepStrictEqual(seen.errors, []);
  audio.refuse = "NotSupportedError";
  player.play(0);
  await settle();
  assert.strictEqual(seen.errors.length, 1);
  assert.strictEqual(player.status, "paused");
});

test("no clip address is leaked, and nothing plays after unloading", async () => {
  const { audio, player, seen, tick } = setUp();
  player.options.autoPause = false;
  player.play(0);
  await settle();
  audio.finish();
  player.unload();
  tick();
  assert.strictEqual(seen.urls, seen.dropped.length);
  assert.deepStrictEqual(audio.starts, ["clip:0"]);
  player.play(0);
  assert.strictEqual(player.status, "idle");
});
