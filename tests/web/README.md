# web

Tests of the Drive mode's browser code (`app/static/drive-core.js`), run with Node's built-in test runner against an in-memory fake Drive. No Google account or network is used. `pytest` runs them too (skipped if Node is not installed).

```bash
node --test tests/web/drive_core.test.js
```

| File | What it is |
|------|------------|
| `drive_core.test.js` | Align, save, list and reopen; cross-user tests (another user sees nothing; a job running at sign-out is dropped) |
| `fake_drive.js` | The fake Drive: a token sees only its owner's files |

The fake enforces the file separation itself, so these tests check the app's side (which token is used, nothing carried over to the next user). That Google really keeps users apart has to be checked once with two real accounts; see [DEPLOY.md](../../DEPLOY.md).
