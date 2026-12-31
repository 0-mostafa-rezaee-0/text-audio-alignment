# .github

GitHub settings for this repo.

- `workflows/tests.yml`: on every push and pull request, installs the package with its app and test extras (without stable-ts and PyTorch, to stay fast) and runs `pytest` on Python 3.11 and 3.12, then the practice page in real browsers. The slow test that downloads a Whisper model and runs real alignment is skipped; run it locally with `TEXTALIGN_SLOW=1 pytest tests/test_stable_ts.py`. It also checks that the page's JavaScript parses.
