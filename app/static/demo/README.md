# demo

Files for the read-only demo that the page shows when it is hosted without the Python API (for example on Vercel).

| File | What it is |
|------|------------|
| `sample.ogg` | `data/sample.wav` compressed to 16 kbit/s Opus (25 KB) for the web: `ffmpeg -i data/sample.wav -c:a libopus -b:a 16k -ac 1 app/static/demo/sample.ogg` |
| `sample.json` | Sentence and word times for `data/sample.wav`, built from the real stable-ts output in `outputs/alignment.json` |

Rebuild after changing the pipeline: `python app/build_demo.py` (from the repo root, with the package installed).
