# app

The web app: a FastAPI server that exposes the `textalign` package as an API and serves the pages.

| File / folder | What it is |
|---------------|------------|
| `main.py` | FastAPI app. `POST /api/align` (audio file + transcript, returns sentence and word times plus SRT/VTT/JSON), `GET /api/sample`, `GET /api/health`, `GET /config.js` (Google settings from the environment), and the pages (`/` is the practice app). |
| `build_demo.py` | Rebuilds `static/demo/` (the word-level page's read-only demo). |
| [`static/`](static/) | The pages: HTML, CSS and plain JavaScript, no build step. |

Run from the repo root:

```bash
python start.py                  # installs what is missing, then starts
uvicorn app.main:app --reload    # the same server, if you installed it yourself
```

Settings (environment variables): `TEXTALIGN_ENGINE` (`stable-ts` or `uniform`, default `stable-ts`), `TEXTALIGN_MAX_AUDIO_MB` (default 50); `GOOGLE_CLIENT_ID`, `GOOGLE_API_KEY`, `GOOGLE_APP_ID` turn on the Drive mode (see [DEPLOY.md](../DEPLOY.md)).

Alignment is CPU-heavy, so requests are handled one at a time; the Whisper model is loaded once and kept in memory.
