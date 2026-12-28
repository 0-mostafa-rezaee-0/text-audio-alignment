"""The shared server keeps nothing between users, and serves the page settings."""

import json
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
SAMPLE = Path(__file__).resolve().parent.parent / "data" / "sample.wav"


def test_cross_user_requests_do_not_mix_or_leave_files(tmp_path, monkeypatch):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    audio = SAMPLE.read_bytes()

    def align(name):
        res = client.post("/api/align", files={"audio": (f"{name}.wav", audio, "audio/wav")},
                          data={"text": f"{name} one. {name} two.", "engine": "uniform"})
        assert res.status_code == 200, res.text
        return name, res.json()

    names = ["alice", "bob"] * 5
    with ThreadPoolExecutor(max_workers=4) as pool:
        for name, body in pool.map(align, names):
            other = "bob" if name == "alice" else "alice"
            assert name in json.dumps(body) and other not in json.dumps(body)
    assert list(tmp_path.iterdir()) == []


def test_config_is_off_by_default_and_read_from_the_environment(monkeypatch):
    for name in ("GOOGLE_CLIENT_ID", "GOOGLE_API_KEY", "GOOGLE_APP_ID"):
        monkeypatch.delenv(name, raising=False)

    def config():
        res = client.get("/config.js")
        assert res.headers["content-type"].startswith("application/javascript")
        return json.loads(res.text.removeprefix("window.APP_CONFIG = ").removesuffix(";\n"))

    assert set(config().values()) == {""}
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "abc.apps.googleusercontent.com")
    assert config()["googleClientId"] == "abc.apps.googleusercontent.com"
