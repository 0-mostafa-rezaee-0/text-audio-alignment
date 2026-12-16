"""Command line: ``textalign AUDIO TEXT [--out DIR]``.

Writes ``<name>.json``, ``<name>.srt`` and ``<name>.vtt`` (sentence level) and
``<name>.words.srt`` (word level) into the output folder.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from .aligners import get_aligner
from .export import to_json, to_srt, to_vtt
from .pipeline import align


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="textalign", description=__doc__.splitlines()[0])
    p.add_argument("audio", help="audio file (wav, mp3, m4a, ...; non-WAV needs ffmpeg)")
    p.add_argument("text", help="UTF-8 text file with the exact transcript")
    p.add_argument("--out", default="outputs", help="output folder (default: outputs)")
    p.add_argument("--language", default="en", help="language code, e.g. en, fa (default: en)")
    p.add_argument("--model", default="base", help="Whisper model for stable-ts: tiny, base, small")
    p.add_argument("--engine", default="stable-ts", choices=["stable-ts", "uniform"])
    args = p.parse_args(argv)

    text = Path(args.text).read_text(encoding="utf-8")
    result = align(args.audio, text, args.language, get_aligner(args.engine, args.model))

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    stem = Path(args.audio).stem
    (out / f"{stem}.json").write_text(to_json(result), encoding="utf-8")
    (out / f"{stem}.srt").write_text(to_srt(result), encoding="utf-8")
    (out / f"{stem}.vtt").write_text(to_vtt(result), encoding="utf-8")
    (out / f"{stem}.words.srt").write_text(to_srt(result, "word"), encoding="utf-8")
    print(f"{len(result.words)} words, {len(result.sentences)} {result.unit}s -> {out}/")
    for s in result.sentences:
        print(f"  [{s.start:7.2f} - {s.end:7.2f}] {s.text}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
