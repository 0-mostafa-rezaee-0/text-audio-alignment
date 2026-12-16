from textalign.mapping import map_timings


def test_one_to_one():
    out = map_timings(["Hello,", "world."], [(" Hello", 0.0, 0.5), (" world", 0.6, 1.0)])
    assert out == [(0.0, 0.5, False), (0.6, 1.0, False)]


def test_aligner_splits_a_word():
    out = map_timings(["don't", "go"], [("don", 0.0, 0.2), ("'t", 0.2, 0.3), ("go", 0.4, 0.6)])
    assert out[0] == (0.0, 0.3, False)
    assert out[1] == (0.4, 0.6, False)


def test_case_and_punctuation_ignored():
    out = map_timings(["SIMILES"], [(" similes,", 1.0, 2.0)])
    assert out == [(1.0, 2.0, False)]


def test_punctuation_only_token_is_interpolated():
    out = map_timings(["wait", "—", "now"], [("wait", 0.0, 0.4), ("now", 0.9, 1.2)])
    assert out[1] == (0.4, 0.4, True)
    assert out[2] == (0.9, 1.2, False)


def test_starts_never_go_backwards():
    out = map_timings(["a", "b"], [("a", 1.0, 1.5), ("b", 0.8, 1.6)])
    assert out[1][0] >= out[0][0]
