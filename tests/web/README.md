# web

Tests of the page's JavaScript that need no browser, run with Node's built-in test runner (Node 22 or newer). No Google account or network is used. `pytest` runs them too (skipped if Node is not installed).

```bash
node --test tests/web/*.test.*
```

| File | What it is |
|------|------------|
| `practice_text.test.mjs` | Cleaning pasted text and cutting it into sentences (same cases as the Python package, `../sentences.json`) |
| `practice_sound.test.mjs` | WAV files, exact sentence times, matching heard words to the text, boundaries in pauses |
| `practice_player.test.mjs` | Repeat, next, repeat count, auto-pause, speed, waiting for a sentence that is still being made |
| `practice_lessons.test.mjs` | Lessons and progress in Drive; cross-user tests; damaged files |
| `drive_core.test.js` | The word-level page's Drive mode: align, save, list and reopen; cross-user tests |
| `fake_drive.js` | The fake Drive: a token sees only its owner's files |

The fake enforces the file separation itself, so these tests check the app's side (which token is used, nothing carried over to the next user). That Google really keeps users apart has to be checked once with two real accounts; see [DEPLOY.md](../../DEPLOY.md).
