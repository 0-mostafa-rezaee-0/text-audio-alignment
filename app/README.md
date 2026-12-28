# app

The web app: a FastAPI server that exposes the `textalign` package as an API and serves a single page.

| File / folder | What it is |
|---------------|------------|
| `main.py` | FastAPI app. `POST /api/align` (audio file + transcript, returns sentence and word times plus SRT/VTT/JSON), `GET /api/sample`, `GET /api/health`, `GET /config.js` (Google settings from the environment), and the page itself at `/`. |
| `build_demo.py` | Rebuilds `static/demo/` (the read-only demo used when the page is hosted without the API). |
| [`static/`](static/) | The page: HTML, CSS and plain JavaScript, no build step. |

Run from the repo root:

```bash
uvicorn app.main:app --reload
# open http://127.0.0.1:8000
```

Settings (environment variables): `TEXTALIGN_ENGINE` (`stable-ts` or `uniform`, default `stable-ts`), `TEXTALIGN_MAX_AUDIO_MB` (default 50); `GOOGLE_CLIENT_ID`, `GOOGLE_API_KEY`, `GOOGLE_APP_ID` turn on the Drive mode (see [DEPLOY.md](../DEPLOY.md)).

Alignment is CPU-heavy, so requests are handled one at a time; the Whisper model is loaded once and kept in memory.
