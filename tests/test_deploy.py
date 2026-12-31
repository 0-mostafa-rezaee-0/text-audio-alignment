"""What Vercel needs: no installs, and the Google settings from its variables."""

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


def test_vercel_installs_nothing_and_serves_only_static_files():
    """Without the empty install command, Vercel finds requirements.txt and tries PyTorch."""
    config = json.loads((ROOT / "vercel.json").read_text())
    assert config["installCommand"] == "" and config["framework"] is None
    assert (ROOT / config["outputDirectory"] / "index.html").is_file()
    assert not (ROOT / "package.json").exists() and not (ROOT / "api").exists()


@pytest.mark.skipif(not shutil.which("node"), reason="Node is not installed")
@pytest.mark.parametrize("client_id", ["", "abc.apps.googleusercontent.com"])
def test_build_command_writes_the_settings(tmp_path, client_id):
    config = json.loads((ROOT / "vercel.json").read_text())
    shutil.copytree(ROOT / "scripts", tmp_path / "scripts")
    (tmp_path / "app" / "static").mkdir(parents=True)
    env = {k: v for k, v in os.environ.items() if not k.startswith("GOOGLE_")}
    subprocess.run(config["buildCommand"].split(), cwd=tmp_path, check=True, capture_output=True,
                   env={**env, "GOOGLE_CLIENT_ID": client_id})
    text = (tmp_path / "app" / "static" / "config.js").read_text()
    settings = json.loads(text.removeprefix("window.APP_CONFIG = ").removesuffix(";\n"))
    assert settings == {"googleClientId": client_id, "googleApiKey": "", "googleAppId": ""}
