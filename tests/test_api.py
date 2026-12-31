import re
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
DATA = Path(__file__).resolve().parent.parent / "data"


def test_health_and_pages():
    health = client.get("/api/health").json()
    assert health["status"] == "ok" and isinstance(health["stable_ts"], bool)
    assert "<title>Speaking practice</title>" in client.get("/").text
    assert "Text-audio alignment" in client.get("/aligner.html").text


def test_page_files_are_served_as_the_browser_needs_them():
    """Module scripts only run with a JavaScript type; the header allows several cores."""
    for path in ("/practice/app.mjs", "/practice/ai-worker.mjs", "/drive-core.js"):
        res = client.get(path)
        assert res.status_code == 200 and "javascript" in res.headers["content-type"], path
        assert res.headers["document-isolation-policy"] == "isolate-and-credentialless"
    assert client.get("/demo/lesson.json").json()["format"] == "speaking-lesson"
    assert client.get("/demo/lesson.mp3").headers["content-type"] == "audio/mpeg"


def test_every_file_the_pages_name_exists():
    static = DATA.parent / "app" / "static"
    for page in ("index.html", "aligner.html"):
        for name in re.findall(r'(?:src|href)="(?!https?:|data:|\./")([^"#]+)"', (static / page).read_text(encoding="utf-8")):
            assert (static / name).is_file(), f"{page}: {name}"
    app = (static / "practice" / "app.mjs").read_text(encoding="utf-8")
    ids = set(re.findall(r'id="([^"]+)"', (static / "index.html").read_text(encoding="utf-8")))
    used = set(re.findall(r'\$\("([^"]+)"\)', app)) | set(re.findall(r'(?:say|attempt)\("([^"]+)"', app))
    assert used and used <= ids, used - ids


def test_sample_endpoints():
    info = client.get("/api/sample").json()
    assert info["text"].startswith("HE TELLS US")
    assert client.get(info["audio_url"]).headers["content-type"] == "audio/wav"


def test_align_with_placeholder_engine():
    with open(DATA / "sample.wav", "rb") as f:
        res = client.post(
            "/api/align",
            files={"audio": ("sample.wav", f, "audio/wav")},
            data={"text": "He tells us. That is all of it.", "engine": "uniform"},
        )
    assert res.status_code == 200, res.text
    body = res.json()
    assert len(body["sentences"]) == 2
    assert body["exports"]["srt"].startswith("1\n00:00:00,000")


def test_rejects_bad_input():
    with open(DATA / "sample.wav", "rb") as f:
        res = client.post("/api/align", files={"audio": ("a.wav", f, "audio/wav")},
                          data={"text": "   ", "engine": "uniform"})
    assert res.status_code == 422
    with open(DATA / "sample.wav", "rb") as f:
        res = client.post("/api/align", files={"audio": ("a.wav", f, "audio/wav")},
                          data={"text": "x", "engine": "nope"})
    assert res.status_code == 422
