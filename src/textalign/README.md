# textalign

The alignment pipeline as an importable package. The web app and the command line are thin layers on top of it.

```python
from textalign import align, to_srt
result = align("talk.wav", open("talk.txt", encoding="utf-8").read(), language="en")
print(to_srt(result))            # one subtitle cue per sentence
print(result.sentences[0].start)  # seconds
```

Command line (after `pip install -e .`):

```bash
textalign data/sample.wav data/sample.txt --out outputs/ --model base
```

## How it works

1. **`text.py`** splits the transcript into sentences (`. ! ? ؟ …`, closing quotes, blank lines; "Dr." and initials do not end a sentence) and into words, keeping each word's position in the original text.
2. **`aligners.py`** runs forced alignment. `StableTsAligner` calls stable-ts `model.align()` on a Whisper model (CPU is fine for `tiny` and `base`). `UniformAligner` is a labelled placeholder that spreads words evenly; it exists for tests and for trying the interface without a model. `RecordedAligner` replays a saved stable-ts JSON file.
3. **`mapping.py`** puts the aligner's word times back onto the user's own words. Aligners change case, drop punctuation and split words, so both sides are reduced to letters and digits and matched character by character.
4. **`pipeline.py`** groups words into sentences. If the text has no sentence punctuation at all (for example a LibriSpeech transcript), it groups words into phrases at pauses of 0.35 s or more, at most 14 words each.
5. **`export.py`** writes SRT, WebVTT (sentence or word level) and JSON.

| File | Role |
|------|------|
| `__init__.py` | Public API |
| `models.py` | `Word`, `Sentence`, `Alignment` data classes |
| `text.py` | Sentence and word splitting |
| `aligners.py` | stable-ts, placeholder and recorded back-ends |
| `mapping.py` | Character-level mapping of times onto words |
| `pipeline.py` | `align()`: the end-to-end function |
| `export.py` | SRT / VTT / JSON |
| `cli.py`, `__main__.py` | `textalign` command and `python -m textalign` |
