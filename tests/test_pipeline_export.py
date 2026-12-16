from pathlib import Path

from textalign import UniformAligner, align, to_json, to_srt, to_vtt
from textalign.export import _ts

SAMPLE = Path(__file__).resolve().parent.parent / "data" / "sample.wav"


class FakeAligner:
    """Returns fixed times so tests do not need a model."""

    name = "fake"

    def __init__(self, times):
        self.times = times

    def align(self, audio_path, text, language):
        return [(w, s, e) for w, (s, e) in zip(text.split(), self.times)]


def test_sentences_from_punctuation():
    text = "Hello there. General Kenobi!"
    r = align(str(SAMPLE), text, aligner=FakeAligner([(0, .4), (.5, .9), (1.2, 1.6), (1.7, 2.3)]))
    assert r.unit == "sentence"
    assert [s.text for s in r.sentences] == ["Hello there.", "General Kenobi!"]
    assert (r.sentences[1].start, r.sentences[1].end) == (1.2, 2.3)
    assert r.sentences[1].first_word == 2 and r.sentences[1].last_word == 3


def test_phrases_from_pauses_when_unpunctuated():
    text = "A B C D"
    r = align(str(SAMPLE), text, aligner=FakeAligner([(0, .2), (.25, .4), (1.0, 1.2), (1.25, 1.4)]))
    assert r.unit == "phrase"
    assert [s.text for s in r.sentences] == ["A B", "C D"]


def test_uniform_placeholder_on_sample_clip():
    text = (SAMPLE.parent / "sample.txt").read_text()
    r = align(str(SAMPLE), text, aligner=UniformAligner())
    assert len(r.words) == 32
    assert abs(r.duration - 12.485) < 0.01
    assert abs(r.words[-1].end - r.duration) < 0.01
    assert any("Placeholder" in n for n in r.notes)


def test_exports():
    r = align(str(SAMPLE), "Hi. Bye.", aligner=FakeAligner([(0.0, 0.5), (61.25, 62.0)]))
    srt = to_srt(r)
    assert srt.startswith("1\n00:00:00,000 --> 00:00:00,500\nHi.\n")
    assert "00:01:01,250 --> 00:01:02,000\nBye." in srt
    vtt = to_vtt(r)
    assert vtt.startswith("WEBVTT\n\n00:00:00.000 --> 00:00:00.500\nHi.")
    assert '"unit": "sentence"' in to_json(r)
    assert to_srt(r, "word").count("-->") == 2


def test_timestamp_format():
    assert _ts(3725.042, ",") == "01:02:05,042"
