# .github/workflows

`tests.yml` is the continuous integration. It never deploys anything.

- **test:** the fast suite on Python 3.11 and 3.12, for every push and pull request.
- **browser:** the practice page in Chrome and WebKit, for every push and pull request. Screenshots are kept with the run.
- **models:** the real Kokoro and Whisper in Chrome, for pull requests only. It prints measured times (search the log for `MEASURED`) and does not block a merge, because it depends on large downloads.
