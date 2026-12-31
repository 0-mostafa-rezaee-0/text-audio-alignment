"""Split a transcript into sentences and words, keeping character offsets.

The aligner only needs the text, but the app needs to know which word belongs
to which sentence and where each word sits in the original text, so that the
original punctuation and casing are shown back to the user unchanged.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# Sentence-ending marks: Latin, Arabic/Persian question mark, Urdu full stop,
# Hindi danda, ellipsis character.
_END = ".!?؟۔।…"
# Closing quotes and brackets that may follow the end mark.
_CLOSERS = "\"'”’)]}»"

# Common abbreviations that end in a period but do not end a sentence.
_ABBREVIATIONS = {
    "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc",
    "e.g", "i.e", "no", "fig", "inc", "ltd", "co", "u.s", "u.k",
}

_SENTENCE_END = re.compile(rf"[{re.escape(_END)}]+[{re.escape(_CLOSERS)}]*(?=\s|$)")
_WORD = re.compile(r"\S+")


@dataclass
class Token:
    """A whitespace-delimited word of the original text."""

    text: str
    char_start: int
    char_end: int
    sentence: int


def split_sentences(text: str) -> list[tuple[int, int]]:
    """Return ``(start, end)`` character spans of the sentences in ``text``.

    A sentence ends at ``. ! ? ؟ …`` (optionally followed by a closing quote or
    bracket) when whitespace or the end of the text follows, and also at a
    blank line. Known abbreviations such as "Dr." do not end a sentence.
    """
    cuts: set[int] = set()
    for m in _SENTENCE_END.finditer(text):
        word_start = max(text.rfind(ch, 0, m.start()) for ch in " \n\t") + 1
        before = text[word_start:m.start()].lower().strip("\"'(“‘")
        if m.group().startswith(".") and len(m.group()) == 1 and (
            before in _ABBREVIATIONS or re.fullmatch(r"[a-z]", before or "")
        ):
            continue  # "Dr." or an initial like "J."
        cuts.add(m.end())
    for m in re.finditer(r"\n\s*\n", text):
        cuts.add(m.start())
    cuts.add(len(text))

    spans: list[tuple[int, int]] = []
    pos = 0
    for cut in sorted(cuts):
        chunk = text[pos:cut]
        if chunk.strip():
            lead = len(chunk) - len(chunk.lstrip())
            trail = len(chunk) - len(chunk.rstrip())
            spans.append((pos + lead, cut - trail))
        pos = cut
    return spans


def tokenize(text: str) -> list[Token]:
    """Split ``text`` into whitespace tokens, each tagged with its sentence."""
    spans = split_sentences(text)
    tokens: list[Token] = []
    for s_idx, (s_start, s_end) in enumerate(spans):
        for m in _WORD.finditer(text, s_start, s_end):
            tokens.append(Token(m.group(), m.start(), m.end(), s_idx))
    return tokens


def has_sentence_punctuation(text: str) -> bool:
    """True when the text has at least one sentence-ending mark."""
    return any(ch in _END for ch in text)


def normalize(word: str) -> str:
    """Lower-case and keep letters and digits only (any script)."""
    return "".join(ch for ch in word.lower() if ch.isalnum())
