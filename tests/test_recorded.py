"""Pipeline on real stable-ts output saved by the demo notebook (outputs/alignment.json)."""

from pathlib import Path

from textalign import RecordedAligner, align

ROOT = Path(__file__).resolve().parent.parent


def test_real_stable_ts_output_maps_onto_transcript():
    text = (ROOT / "data" / "sample.txt").read_text()
    r = align(str(ROOT / "data" / "sample.wav"), text,
              aligner=RecordedAligner(str(ROOT / "outputs" / "alignment.json")))
    assert len(r.words) == 32 and not any(w.interpolated for w in r.words)
    assert (r.words[0].start, r.words[-1].end) == (0.0, 11.86)
    assert r.unit == "phrase"
    # The pause after "YEAR" (noted in STATUS.md) starts a new phrase at "WITH".
    assert any(s.text.startswith("WITH") for s in r.sentences)
    assert r.sentences[-1].text.endswith("MIND")


def test_recorded_output_with_punctuated_text():
    text = ("He tells us that at this festive season of the year, with Christmas and roast beef "
            "looming before us, similes drawn from eating and its results occur most readily to the mind.")
    r = align(str(ROOT / "data" / "sample.wav"), text,
              aligner=RecordedAligner(str(ROOT / "outputs" / "alignment.json")))
    assert r.unit == "sentence" and len(r.sentences) == 1
    assert r.sentences[0].end == 11.86
