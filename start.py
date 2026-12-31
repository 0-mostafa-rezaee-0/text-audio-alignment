"""Install and start the app on this computer, with one command::

    python start.py              speaking practice; the models run in the browser
    python start.py --aligner    also installs stable-ts (PyTorch, a large
                                 download) and uses this computer's processor
                                 or graphics card to align recordings

It needs Python 3.10 or newer and nothing else. Everything is installed in the
folder ``.venv`` here, so nothing else on the computer changes. Running it
again just starts the app. Google sign-in is optional, see DEPLOY.md.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import venv
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def install(extras: str) -> None:
    """Create ``.venv`` and install the app, unless this was already done."""
    wanted = hashlib.sha256((ROOT / "pyproject.toml").read_bytes()).hexdigest()
    mark = VENV / f".installed-{extras.replace(',', '-')}"
    if PYTHON.exists() and mark.exists() and mark.read_text() == wanted:
        return
    if not PYTHON.exists():
        print("Creating .venv ...", flush=True)
        venv.create(VENV, with_pip=True)
    print("Installing (only the first time) ..." + (" PyTorch is large: this can take many minutes."
          if "align" in extras else ""), flush=True)
    subprocess.run([str(PYTHON), "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
                    "-e", f"{ROOT}[{extras}]"], check=True)
    mark.write_text(wanted)


def free_port(port: int) -> bool:
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


def open_when_ready(url: str) -> None:
    for _ in range(120):
        try:
            urllib.request.urlopen(f"{url}/api/health", timeout=1).close()
        except OSError:
            time.sleep(0.5)
        else:
            webbrowser.open(url)
            return


def main() -> int:
    parser = argparse.ArgumentParser(description="Install and start the speaking-practice app.")
    parser.add_argument("--aligner", action="store_true", help="also install stable-ts (PyTorch)")
    parser.add_argument("--port", type=int, default=8000, help="default: 8000 (Google sign-in is set up for this one)")
    parser.add_argument("--no-browser", action="store_true", help="do not open a browser window")
    args = parser.parse_args()

    if sys.version_info < (3, 10):
        print("Python 3.10 or newer is needed; this is " + sys.version.split()[0])
        return 1
    if not free_port(args.port):
        print(f"Port {args.port} is in use. Is the app already running? Otherwise try: python start.py --port {args.port + 1}")
        return 1
    try:
        install("app,align" if args.aligner else "app")
    except subprocess.CalledProcessError as exc:
        # On Debian and Ubuntu the venv module is a separate package.
        print(f"The installation failed ({exc}). On Debian or Ubuntu, try: sudo apt install python3-venv")
        return 1

    url = f"http://localhost:{args.port}"
    command = [str(PYTHON), "-m", "uvicorn", "app.main:app", "--port", str(args.port), "--log-level", "warning"]
    if (ROOT / ".env").exists():
        command += ["--env-file", ".env"]
    print(f"Open {url}  (Ctrl+C stops the app)", flush=True)
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
    try:
        return subprocess.run(command, cwd=ROOT).returncode
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
