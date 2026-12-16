"""Build the static demo files used when the page runs without the API.

Writes ``app/static/demo/sample.json``: the alignment of the bundled clip,
made from the real stable-ts output in ``outputs/alignment.json``. The audio
itself is not copied; ``vercel.json`` serves ``data/sample.wav`` at
``/demo/sample.wav``, so a static host can show a working read-only demo.

    python app/build_demo.py
"""

from __future__ import annotations

import json
from pathlib import Path

from textalign import RecordedAligner, align
from textalign.export import to_json, to_srt, to_vtt

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "static" / "demo"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    wav = ROOT / "data" / "sample.wav"
    text = (ROOT / "data" / "sample.txt").read_text(encoding="utf-8")
    result = align(str(wav), text, "en", RecordedAligner(str(ROOT / "outputs" / "alignment.json")))
    body = result.to_dict()
    body["exports"] = {"srt": to_srt(result), "vtt": to_vtt(result),
                       "words_srt": to_srt(result, "word"), "json": to_json(result)}
    body["text"] = text.strip()
    (OUT / "sample.json").write_text(json.dumps(body, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {OUT / 'sample.json'} ")


if __name__ == "__main__":
    main()
