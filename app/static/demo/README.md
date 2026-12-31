# demo

Files for the two demos. They work on any static host.

| File | What it is |
|------|------------|
| `lesson.json`, `lesson.mp3` | The practice app's demo lesson: `data/demo_lesson.txt` spoken by Kokoro (voice Heart), 35 s, with the exact time of every sentence. Rebuild with `node scripts/make-demo-lesson.mjs` |
| `sample.ogg` | `data/sample.wav` compressed to 16 kbit/s Opus (25 KB) for the web: `ffmpeg -i data/sample.wav -c:a libopus -b:a 16k -ac 1 app/static/demo/sample.ogg` |
| `sample.json` | Sentence and word times for `data/sample.wav`, built from the real stable-ts output in `outputs/alignment.json` |

The `sample` files belong to the word-level page (`aligner.html`). Rebuild them after changing the pipeline: `python app/build_demo.py` (from the repo root, with the package installed).
