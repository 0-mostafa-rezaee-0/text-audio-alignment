"""Run the Node tests of the page's JavaScript, so one ``pytest`` covers both."""

import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(not shutil.which("node"), reason="Node is not installed")
def test_page_javascript():
    files = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "tests" / "web").glob("*.test.*"))
    assert len(files) >= 5
    run = subprocess.run(["node", "--test", *files], cwd=ROOT,
                         capture_output=True, text=True, timeout=120)
    assert run.returncode == 0, run.stdout + run.stderr
