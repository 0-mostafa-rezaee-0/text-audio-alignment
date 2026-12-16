"""Write an alignment as SRT, WebVTT or JSON."""

from __future__ import annotations

import json

from .models import Alignment


def _ts(seconds: float, sep: str) -> str:
    ms = int(round(max(seconds, 0.0) * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


def _cues(alignment: Alignment, level: str):
    if level == "word":
        return [(w.start, w.end, w.text) for w in alignment.words]
    if level == "sentence":
        return [(s.start, s.end, s.text) for s in alignment.sentences]
    raise ValueError("level must be 'sentence' or 'word'")


def to_srt(alignment: Alignment, level: str = "sentence") -> str:
    """SubRip subtitles, one cue per sentence (or per word)."""
    blocks = []
    for n, (start, end, text) in enumerate(_cues(alignment, level), 1):
        blocks.append(f"{n}\n{_ts(start, ',')} --> {_ts(end, ',')}\n{text}\n")
    return "\n".join(blocks)


def to_vtt(alignment: Alignment, level: str = "sentence") -> str:
    """WebVTT subtitles, one cue per sentence (or per word)."""
    lines = ["WEBVTT", ""]
    for start, end, text in _cues(alignment, level):
        lines += [f"{_ts(start, '.')} --> {_ts(end, '.')}", text, ""]
    return "\n".join(lines)


def to_json(alignment: Alignment) -> str:
    """Full result (sentences and words) as pretty JSON."""
    return json.dumps(alignment.to_dict(), ensure_ascii=False, indent=2)


FORMATS = {
    "srt": to_srt,
    "vtt": to_vtt,
    "json": lambda a, level="sentence": to_json(a),
}
