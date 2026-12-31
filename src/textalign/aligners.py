"""Aligner back-ends.

An aligner takes an audio file and the transcript and returns
``(word, start, end)`` triples in its own tokenisation; ``mapping.map_timings``
puts them back onto the user's words.

* ``StableTsAligner`` - real forced alignment with stable-ts (Whisper). Runs on
  CPU; the ``tiny`` and ``base`` models are small enough for a laptop.
* ``UniformAligner`` - no model at all. Spreads the words over the audio in
  proportion to their length. It is only a placeholder for tests and for
  trying the interface without downloading a model; it is labelled as such in
  every result.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import threading
import wave
from typing import Protocol

AlignedWords = list[tuple[str, float, float]]


class Aligner(Protocol):
    name: str

    def align(self, audio_path: str, text: str, language: str) -> AlignedWords:
        ...


def audio_duration(audio_path: str) -> float:
    """Duration in seconds; reads WAV directly, other formats via ffprobe."""
    try:
        with wave.open(audio_path, "rb") as w:
            return w.getnframes() / float(w.getframerate())
    except (wave.Error, EOFError):
        pass
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        raise RuntimeError("ffprobe is needed to read non-WAV audio; install ffmpeg")
    out = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "json", audio_path],
        capture_output=True, text=True, check=True,
    )
    return float(json.loads(out.stdout)["format"]["duration"])


def read_plain_wav(audio_path: str):
    """Samples of a 16 kHz mono 16-bit WAV as a float array, else ``None``.

    Whisper wants exactly this format, so such a file needs no ffmpeg.
    """
    try:
        with wave.open(audio_path, "rb") as w:
            if (w.getnchannels(), w.getsampwidth(), w.getframerate()) != (1, 2, 16000):
                return None
            data = w.readframes(w.getnframes())
    except (wave.Error, EOFError):
        return None
    import numpy as np  # comes with stable-ts

    return np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768


class UniformAligner:
    """Placeholder: spreads words evenly by character count. Not alignment."""

    name = "uniform (placeholder, no model)"

    def align(self, audio_path: str, text: str, language: str) -> AlignedWords:
        words = text.split()
        duration = audio_duration(audio_path)
        weights = [max(len(w), 1) for w in words]
        total = float(sum(weights)) or 1.0
        out: AlignedWords = []
        t = 0.0
        for w, k in zip(words, weights):
            step = duration * k / total
            out.append((w, t, t + step))
            t += step
        return out


class StableTsAligner:
    """Forced alignment with stable-ts (``model.align``) on a Whisper model."""

    _models: dict[str, object] = {}
    _lock = threading.Lock()

    def __init__(self, model_name: str = "base", device: str | None = None):
        self.model_name = model_name
        self.device = device
        self.name = f"stable-ts ({model_name})"

    def _model(self):
        with self._lock:
            if self.model_name not in self._models:
                import stable_whisper  # heavy import, done lazily

                kwargs = {"device": self.device} if self.device else {}
                self._models[self.model_name] = stable_whisper.load_model(self.model_name, **kwargs)
            return self._models[self.model_name]

    def align(self, audio_path: str, text: str, language: str) -> AlignedWords:
        model = self._model()
        samples = read_plain_wav(audio_path)
        with self._lock:  # one alignment at a time keeps memory predictable
            result = model.align(audio_path if samples is None else samples, text, language=language)
        if result is None:
            raise ValueError("the text could not be matched to the audio")
        return [(w.word, float(w.start), float(w.end)) for w in result.all_words()]


def get_aligner(engine: str = "stable-ts", model: str = "base") -> Aligner:
    if engine == "stable-ts":
        return StableTsAligner(model)
    if engine == "uniform":
        return UniformAligner()
    raise ValueError(f"unknown engine: {engine!r} (use 'stable-ts' or 'uniform')")


class RecordedAligner:
    """Replays word times saved earlier by stable-ts (its JSON output).

    Used for tests and for the static demo page, so both run on real
    alignment output without downloading a model.
    """

    def __init__(self, json_path: str):
        with open(json_path, encoding="utf-8") as f:
            data = json.load(f)
        self.words: AlignedWords = [
            (w["word"], float(w["start"]), float(w["end"]))
            for seg in data["segments"] for w in seg["words"]
        ]
        self.name = "stable-ts (recorded output)"

    def align(self, audio_path: str, text: str, language: str) -> AlignedWords:
        return list(self.words)
