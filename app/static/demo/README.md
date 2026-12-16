# demo

Files for the read-only demo that the page shows when it is hosted without the Python API (for example on Vercel).

The audio is not duplicated here: `vercel.json` serves `data/sample.wav` at `/demo/sample.wav`.

| File | What it is |
|------|------------|
| `sample.json` | Sentence and word times for `data/sample.wav`, built from the real stable-ts output in `outputs/alignment.json` |

Rebuild after changing the pipeline: `python app/build_demo.py` (from the repo root, with the package installed).
