"""End-to-end: text + audio -> words and sentences with times."""

from __future__ import annotations

from .aligners import Aligner, StableTsAligner, audio_duration
from .mapping import map_timings
from .models import Alignment, Sentence, Word
from .text import has_sentence_punctuation, tokenize

# For unpunctuated text, start a new phrase at a pause this long (seconds)
# or after this many words, whichever comes first.
PAUSE_SECONDS = 0.35
MAX_PHRASE_WORDS = 14


def align(
    audio_path: str,
    text: str,
    language: str = "en",
    aligner: Aligner | None = None,
) -> Alignment:
    """Align ``text`` to the speech in ``audio_path``.

    Sentences come from the text's punctuation. If the text has no sentence
    punctuation at all (for example a LibriSpeech transcript), words are
    grouped into phrases at pauses instead, and ``unit`` is ``"phrase"``.
    """
    text = text.strip()
    if not text:
        raise ValueError("the transcript is empty")
    aligner = aligner or StableTsAligner()
    tokens = tokenize(text)
    aligned = aligner.align(audio_path, text, language)
    timings = map_timings([t.text for t in tokens], aligned)

    notes: list[str] = []
    if "placeholder" in aligner.name:
        notes.append("Placeholder engine: times are spread evenly, not aligned to speech.")
    missing = sum(1 for _s, _e, interp in timings if interp)
    if missing:
        notes.append(f"{missing} token(s) had no letters or no match and took the previous word's time.")

    unit = "sentence" if has_sentence_punctuation(text) else "phrase"
    sentence_ids = [t.sentence for t in tokens]
    if unit == "phrase":
        sentence_ids = _phrase_ids(timings)

    words = [
        Word(index=i, text=tok.text, start=s, end=e, sentence=sid, interpolated=interp)
        for i, (tok, (s, e, interp), sid) in enumerate(zip(tokens, timings, sentence_ids))
    ]
    sentences = _sentences(words, text, tokens)
    return Alignment(
        words=words,
        sentences=sentences,
        duration=audio_duration(audio_path),
        language=language,
        engine=aligner.name,
        unit=unit,
        notes=notes,
    )


def _phrase_ids(timings: list[tuple[float, float, bool]]) -> list[int]:
    ids: list[int] = []
    current, count = 0, 0
    prev_end: float | None = None
    for s, e, _interp in timings:
        if prev_end is not None and (s - prev_end >= PAUSE_SECONDS or count >= MAX_PHRASE_WORDS):
            current += 1
            count = 0
        ids.append(current)
        count += 1
        prev_end = e
    return ids


def _sentences(words: list[Word], text: str, tokens) -> list[Sentence]:
    out: list[Sentence] = []
    for w in words:
        if not out or out[-1].index != w.sentence:
            out.append(Sentence(w.sentence, "", w.start, w.end, w.index, w.index))
        s = out[-1]
        s.end = max(s.end, w.end)
        s.last_word = w.index
    for s in out:
        s.text = text[tokens[s.first_word].char_start:tokens[s.last_word].char_end]
    return out
