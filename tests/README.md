# tests

Run from the repo root:

```bash
pytest                                     # fast tests, no model download
TEXTALIGN_SLOW=1 pytest tests/test_stable_ts.py   # real alignment with Whisper tiny
```

| File | What it checks |
|------|----------------|
| `test_text.py` | Sentence splitting (abbreviations, quotes, decimals, Persian `؟`) and word offsets |
| `test_mapping.py` | Mapping aligner times onto the user's words when tokenisation differs |
| `test_pipeline_export.py` | Sentences vs. pause-based phrases, the placeholder engine on the sample clip, SRT/VTT/JSON format |
| `test_recorded.py` | The whole pipeline on real stable-ts output saved earlier (`outputs/alignment.json`) |
| `test_api.py` | The FastAPI endpoints with the placeholder engine; that every file the pages name exists |
| `test_deploy.py` | Vercel installs nothing; its build step writes the Google settings |
| `test_multiuser.py` | Cross-user check of the server (parallel requests do not mix, no files left) and `/config.js` |
| `test_web.py`, [`web/`](web/) | The pages' JavaScript, including the cross-user tests (needs Node) |
| [`browser/`](browser/) | The practice page in real browsers, and the real models (Playwright, run by GitHub) |
| `sentences.json` | Sentence-splitting cases that the Python and the JavaScript tests share |
| `test_stable_ts.py` | Real alignment of the sample clip (skipped unless `TEXTALIGN_SLOW=1`) |
