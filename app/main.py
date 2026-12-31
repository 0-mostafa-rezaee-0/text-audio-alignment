"""FastAPI server: the alignment API plus the single-page web app.

Run from the repo root::

    uvicorn app.main:app --reload

then open http://127.0.0.1:8000 .
"""

from __future__ import annotations

import importlib.util
import json
import mimetypes
import os
import shutil
import tempfile
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from textalign import __version__, get_aligner
from textalign import align as run_alignment
from textalign.export import to_json, to_srt, to_vtt

ROOT = Path(__file__).resolve().parent.parent
STATIC = Path(__file__).resolve().parent / "static"
DATA = ROOT / "data"

MAX_AUDIO_BYTES = int(os.environ.get("TEXTALIGN_MAX_AUDIO_MB", "50")) * 1024 * 1024
MAX_TEXT_CHARS = 50_000
MODELS = ("tiny", "base", "small")
ENGINES = ("stable-ts", "uniform")
DEFAULT_ENGINE = os.environ.get("TEXTALIGN_ENGINE", "stable-ts")

# Windows can have other types registered for these, and browsers then refuse
# to run the page's modules.
for _suffix in (".js", ".mjs"):
    mimetypes.add_type("text/javascript", _suffix)

app = FastAPI(title="Text-audio alignment", version=__version__)


@app.middleware("http")
async def isolate_page(request: Request, call_next):
    """Let the browser use several processor cores for the models.

    vercel.json sends the same header. Only Chromium browsers know it; others
    ignore it and use one core. It does not touch the Google sign-in window.
    """
    response = await call_next(request)
    response.headers["Document-Isolation-Policy"] = "isolate-and-credentialless"
    return response


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": __version__, "engines": ENGINES,
            "models": MODELS, "default_engine": DEFAULT_ENGINE,
            "stable_ts": importlib.util.find_spec("stable_whisper") is not None}


# Public Google settings for the Drive mode (see DEPLOY.md); empty means off.
GOOGLE_SETTINGS = {"googleClientId": "GOOGLE_CLIENT_ID", "googleApiKey": "GOOGLE_API_KEY",
                   "googleAppId": "GOOGLE_APP_ID"}


@app.get("/config.js")
def config_js() -> Response:
    """The page's settings, taken from the environment of this server."""
    config = {key: os.environ.get(name, "") for key, name in GOOGLE_SETTINGS.items()}
    return Response(f"window.APP_CONFIG = {json.dumps(config)};\n",
                    media_type="application/javascript", headers={"Cache-Control": "no-store"})


@app.get("/api/sample")
def sample() -> dict:
    """The bundled demo clip and its transcript, for the "Try the sample" button."""
    return {
        "text": (DATA / "sample.txt").read_text(encoding="utf-8").strip(),
        "audio_url": "/api/sample/audio",
        "language": "en",
        "source": "LibriSpeech dev-clean 1272-128104-0002 (CC BY 4.0)",
    }


@app.get("/api/sample/audio")
def sample_audio() -> FileResponse:
    return FileResponse(DATA / "sample.wav", media_type="audio/wav", filename="sample.wav")


@app.post("/api/align")
def align_endpoint(
    audio: UploadFile = File(...),
    text: str = Form(...),
    language: str = Form("en"),
    model: str = Form("base"),
    engine: str = Form(DEFAULT_ENGINE),
) -> JSONResponse:
    """Align ``text`` to ``audio``; returns times plus ready-made SRT/VTT/JSON."""
    if engine not in ENGINES:
        raise HTTPException(422, f"engine must be one of {ENGINES}")
    if model not in MODELS:
        raise HTTPException(422, f"model must be one of {MODELS}")
    if not text.strip():
        raise HTTPException(422, "the transcript is empty")
    if len(text) > MAX_TEXT_CHARS:
        raise HTTPException(413, f"transcript is longer than {MAX_TEXT_CHARS} characters")

    suffix = Path(audio.filename or "audio").suffix.lower() or ".wav"
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / f"upload{suffix}"
        with path.open("wb") as f:
            shutil.copyfileobj(audio.file, f, length=1024 * 1024)
        size = path.stat().st_size
        if size == 0:
            raise HTTPException(422, "the audio file is empty")
        if size > MAX_AUDIO_BYTES:
            raise HTTPException(413, f"audio is larger than {MAX_AUDIO_BYTES // (1024 * 1024)} MB")
        try:
            result = run_alignment(str(path), text, language, get_aligner(engine, model))
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except Exception as exc:  # decoding errors, model errors
            raise HTTPException(500, f"alignment failed: {exc}") from exc

    body = result.to_dict()
    body["exports"] = {
        "srt": to_srt(result),
        "vtt": to_vtt(result),
        "words_srt": to_srt(result, "word"),
        "json": to_json(result),
    }
    return JSONResponse(body)


app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")
