"""Plain data classes for alignment results.

Everything is JSON-friendly through ``to_dict`` so the API, the CLI and the
exporters share one shape.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field


@dataclass
class Word:
    """One word of the input text with its time span in seconds."""

    index: int
    text: str
    start: float
    end: float
    sentence: int
    # True when the aligner returned no time for this token (for example a
    # stand-alone dash) and the time was copied from its neighbours.
    interpolated: bool = False


@dataclass
class Sentence:
    """A sentence (or, for unpunctuated text, a pause-delimited phrase)."""

    index: int
    text: str
    start: float
    end: float
    first_word: int
    last_word: int


@dataclass
class Alignment:
    """Full result: words, sentences and how they were produced."""

    words: list[Word]
    sentences: list[Sentence]
    duration: float
    language: str
    engine: str
    unit: str  # "sentence" or "phrase"
    notes: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "duration": round(self.duration, 3),
            "language": self.language,
            "engine": self.engine,
            "unit": self.unit,
            "notes": list(self.notes),
            "sentences": [_rounded(asdict(s)) for s in self.sentences],
            "words": [_rounded(asdict(w)) for w in self.words],
        }


def _rounded(d: dict) -> dict:
    for key in ("start", "end"):
        if key in d:
            d[key] = round(d[key], 3)
    return d
