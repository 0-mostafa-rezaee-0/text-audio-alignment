import json
from pathlib import Path

from textalign.text import has_sentence_punctuation, normalize, split_sentences, tokenize


def spans_text(text):
    return [text[a:b] for a, b in split_sentences(text)]


def test_basic_sentences():
    t = "Hello there. How are you? I am fine!"
    assert spans_text(t) == ["Hello there.", "How are you?", "I am fine!"]


def test_abbreviation_and_initial_do_not_split():
    t = "Dr. Smith met J. Doe today. They talked."
    assert spans_text(t) == ["Dr. Smith met J. Doe today.", "They talked."]


def test_closing_quote_stays_with_sentence():
    t = 'She said "stop." Then she left.'
    assert spans_text(t) == ['She said "stop."', "Then she left."]


def test_decimal_number_does_not_split():
    assert spans_text("It costs 3.50 dollars. Cheap.") == ["It costs 3.50 dollars.", "Cheap."]


def test_blank_line_splits_paragraphs():
    assert spans_text("First part\n\nSecond part") == ["First part", "Second part"]


def test_persian_question_mark():
    t = "سلام؟ خوبی."
    assert len(split_sentences(t)) == 2


def test_tokens_keep_offsets_and_sentence_ids():
    t = "One two. Three"
    toks = tokenize(t)
    assert [x.text for x in toks] == ["One", "two.", "Three"]
    assert [x.sentence for x in toks] == [0, 0, 1]
    assert all(t[x.char_start:x.char_end] == x.text for x in toks)


def test_helpers():
    assert has_sentence_punctuation("a. b") and not has_sentence_punctuation("A B C")
    assert normalize("Don't!") == "dont"


def test_same_sentences_as_the_practice_page():
    """tests/web/practice_text.test.mjs checks the JavaScript against this file."""
    cases = json.loads((Path(__file__).parent / "sentences.json").read_text(encoding="utf-8"))
    for case in cases:
        got = [" ".join(s.split()) for s in spans_text(case["text"])]
        assert got == case["sentences"], case["text"]
