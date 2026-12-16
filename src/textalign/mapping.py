"""Map an aligner's word timings back onto the user's own words.

Aligners re-tokenise the text: they may drop punctuation, change case, split
"don't" or join numbers. Rather than hope the word counts match, both word
lists are flattened to letters and digits and matched character by character.
Each input word then takes the earliest start and latest end of the aligned
words its characters fell into.
"""

from __future__ import annotations

from difflib import SequenceMatcher
from typing import Sequence

from .text import normalize


def map_timings(
    tokens: Sequence[str],
    aligned: Sequence[tuple[str, float, float]],
) -> list[tuple[float, float, bool]]:
    """Return ``(start, end, interpolated)`` for every token.

    ``aligned`` is the aligner's output as ``(word, start, end)``. Tokens with
    no letters or digits, or that matched nothing, get the time of the
    previous word (``interpolated=True``) so the output always has one entry
    per token and start times never go backwards.
    """
    a_chars: list[str] = []
    a_owner: list[int] = []
    for i, tok in enumerate(tokens):
        for ch in normalize(tok):
            a_chars.append(ch)
            a_owner.append(i)

    b_chars: list[str] = []
    b_owner: list[int] = []
    for j, (word, _s, _e) in enumerate(aligned):
        for ch in normalize(word):
            b_chars.append(ch)
            b_owner.append(j)

    starts: list[float | None] = [None] * len(tokens)
    ends: list[float | None] = [None] * len(tokens)
    matcher = SequenceMatcher(None, a_chars, b_chars, autojunk=False)
    for block in matcher.get_matching_blocks():
        for k in range(block.size):
            i = a_owner[block.a + k]
            _w, s, e = aligned[b_owner[block.b + k]]
            starts[i] = s if starts[i] is None else min(starts[i], s)
            ends[i] = e if ends[i] is None else max(ends[i], e)

    out: list[tuple[float, float, bool]] = []
    prev_end = 0.0
    prev_start = 0.0
    for i in range(len(tokens)):
        s, e = starts[i], ends[i]
        if s is None or e is None:
            out.append((prev_end, prev_end, True))
            prev_start = prev_end
            continue
        s = max(s, prev_start)
        e = max(e, s)
        out.append((s, e, False))
        prev_start, prev_end = s, e
    return out
