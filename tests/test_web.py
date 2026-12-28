"""Run the Node tests of the Drive mode, so one ``pytest`` covers both."""

import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(not shutil.which("node"), reason="Node is not installed")
def test_drive_mode_javascript():
    run = subprocess.run(["node", "--test", "tests/web/drive_core.test.js"], cwd=ROOT,
                         capture_output=True, text=True, timeout=120)
    assert run.returncode == 0, run.stdout + run.stderr
