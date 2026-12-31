// Plays a lesson one sentence at a time.
//
// Every sentence is its own short clip, so it stops exactly where it ends and
// "repeat" is simply playing the clip again; no clock has to be watched, which
// also keeps it working in a background tab. A lesson without audio is spoken
// by the device's own voice instead.
//
// The audio element, the device voice and the timer are passed in, so the
// tests run the same code without a browser.

export class Player {
  // clip(i): Blob of sentence i, or null while it is still being made
  // speak(text, {rate}, onEnd, onError): device voice, returns a stop function
  constructor({ audio, speak, onChange, onPlayed, onError, makeUrl, dropUrl, wait = (f, ms) => setTimeout(f, ms) }) {
    Object.assign(this, { audio, speak, onChange, onPlayed, onError, makeUrl, dropUrl, wait });
    this.options = { repeat: 1, rate: 1, autoPause: true };
    this.sentences = [];
    this.clip = null;
    this.index = 0;
    this.status = "idle"; // idle, playing, paused, waiting (clip not ready), done (sentence over)
    this.turn = 0; // how many times this sentence has been played in this round
    this.run = 0; // bumped on every new start, so events of an old one are ignored
    this.stopVoice = null;
    this.url = null;
    audio.addEventListener("ended", () => { if (this.status === "playing" && !this.stopVoice) this.finished(this.run); });
    audio.addEventListener("error", () => { if (this.status === "playing" && this.url) this.fail(new Error("this sentence could not be played")); });
    // The phone or a headset can pause the element by itself.
    audio.addEventListener("pause", () => { if (this.status === "playing" && !this.stopVoice && !audio.ended && this.started) this.set("paused"); });
  }

  load(sentences, clip, index = 0) {
    this.halt();
    this.sentences = sentences;
    this.clip = clip; // null: device voice
    this.index = Math.min(Math.max(index, 0), Math.max(sentences.length - 1, 0));
    this.set("idle");
  }

  set(status) {
    this.status = status;
    this.onChange(this);
  }

  // Stop whatever sounds now, without changing the place in the lesson.
  halt() {
    this.run += 1;
    this.started = false;
    if (this.stopVoice) this.stopVoice();
    this.stopVoice = null;
    if (!this.audio.paused) this.audio.pause();
    if (this.url) {
      this.dropUrl(this.url);
      this.url = null;
    }
  }

  unload() {
    this.halt();
    this.audio.removeAttribute("src");
    this.sentences = [];
    this.clip = null;
    this.status = "idle";
  }

  // Start sentence i from its beginning, as the first of its repeats.
  play(i = this.index) {
    if (!this.sentences.length) return;
    this.index = Math.min(Math.max(i, 0), this.sentences.length - 1);
    this.turn = 0;
    this.begin();
  }

  begin() {
    this.halt();
    const run = this.run;
    if (!this.clip) {
      this.status = "playing";
      this.stopVoice = this.speak(this.sentences[this.index].text, { rate: this.options.rate },
        () => { if (run === this.run) this.finished(run); },
        (err) => { if (run === this.run) this.fail(err); });
      this.onChange(this);
      return;
    }
    const blob = this.clip(this.index);
    if (!blob) return this.set("waiting");
    this.url = this.makeUrl(blob);
    this.audio.src = this.url;
    this.setRate(this.options.rate); // loading a new clip resets it
    this.status = "playing";
    this.onChange(this);
    this.resume(run);
  }

  resume(run) {
    Promise.resolve(this.audio.play()).then(
      () => { if (run === this.run) this.started = true; },
      (err) => {
        if (run !== this.run || err.name === "AbortError") return;
        // Browsers refuse sound before the first tap on the page.
        if (err.name === "NotAllowedError") this.set("paused");
        else this.fail(err);
      });
  }

  // Called when a clip that was not ready has been made.
  clipReady(i) {
    if (this.status === "waiting" && i === this.index) this.begin();
  }

  finished(run) {
    this.turn += 1;
    this.stopVoice = null;
    this.onPlayed(this.index);
    const again = this.turn < this.options.repeat;
    const last = this.index + 1 >= this.sentences.length;
    if (!again && (this.options.autoPause || last)) return this.set("done");
    this.wait(() => {
      if (run !== this.run) return; // the user did something in the meantime
      if (!again) { this.index += 1; this.turn = 0; }
      this.begin();
    }, again ? 500 : 250);
  }

  fail(err) {
    this.halt();
    this.set("paused");
    this.onError(err);
  }

  repeat() { this.play(this.index); }

  next() {
    if (this.index + 1 < this.sentences.length) this.play(this.index + 1);
    else { this.halt(); this.set("done"); }
  }

  previous() { this.play(this.index - 1); }

  // Space bar: pause, go on, or play the sentence again.
  toggle() {
    if (this.status === "playing" || this.status === "waiting") {
      if (this.clip && this.status === "playing" && this.url && !this.audio.ended) {
        this.status = "paused"; // before pause(), whose event would do the same
        this.audio.pause();
        this.onChange(this);
      } else {
        this.halt();
        this.set("paused");
      }
    } else if (this.status === "paused" && this.url) {
      this.status = "playing";
      this.onChange(this);
      this.resume(this.run);
    } else this.play(this.index);
  }

  setRate(rate) {
    this.options.rate = rate;
    this.audio.defaultPlaybackRate = rate;
    this.audio.playbackRate = rate;
    this.audio.preservesPitch = true;
  }
}
