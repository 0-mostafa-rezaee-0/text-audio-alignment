# scripts

| File | What it is |
|------|------------|
| `make-demo-lesson.mjs` | Rebuilds the demo lesson (`app/static/demo/lesson.json` and `lesson.mp3`) from `data/demo_lesson.txt` with the real Kokoro voice. Needs Node, ffmpeg and `npm install --no-save kokoro-js@1.2.1`. |
| `make-config.js` | Vercel build step: writes `app/static/config.js` from `GOOGLE_CLIENT_ID`, `GOOGLE_API_KEY` and `GOOGLE_APP_ID`. See [DEPLOY.md](../DEPLOY.md). Running it locally overwrites the committed empty file; you do not need it locally. |
