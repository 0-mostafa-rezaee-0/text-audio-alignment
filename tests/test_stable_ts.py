"""Real alignment with stable-ts. Slow: downloads a Whisper model on first run.

Run with:  TEXTALIGN_SLOW=1 pytest tests/test_stable_ts.py
"""

import os
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(os.environ.get("TEXTALIGN_SLOW") != "1", reason="set TEXTALIGN_SLOW=1")

DATA = Path(__file__).resolve().parent.parent / "data"


def test_sample_clip_aligns_in_order():
    from textalign import StableTsAligner, align

    text = (DATA / "sample.txt").read_text()
    r = align(str(DATA / "sample.wav"), text, aligner=StableTsAligner("tiny"))
    assert len(r.words) == 32
    assert not any(w.interpolated for w in r.words)
    starts = [w.start for w in r.words]
    assert starts == sorted(starts)
    assert r.words[-1].end <= r.duration + 0.05
    assert r.unit == "phrase" and len(r.sentences) >= 2
