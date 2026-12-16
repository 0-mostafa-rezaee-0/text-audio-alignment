from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
DATA = Path(__file__).resolve().parent.parent / "data"


def test_health_and_page():
    assert client.get("/api/health").json()["status"] == "ok"
    page = client.get("/")
    assert page.status_code == 200 and "Text-audio alignment" in page.text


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
