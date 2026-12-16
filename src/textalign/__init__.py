"""textalign: align a transcript to speech and get word and sentence times.

Typical use::

    from textalign import align, to_srt
    result = align("talk.wav", open("talk.txt").read(), language="en")
    print(to_srt(result))
"""

from .aligners import RecordedAligner, StableTsAligner, UniformAligner, get_aligner
from .export import to_json, to_srt, to_vtt
from .models import Alignment, Sentence, Word
from .pipeline import align

__all__ = [
    "align", "get_aligner", "RecordedAligner", "StableTsAligner", "UniformAligner",
    "Alignment", "Sentence", "Word", "to_json", "to_srt", "to_vtt",
]
__version__ = "0.1.0"
