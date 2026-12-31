# browser

[Playwright](https://playwright.dev) tests of the practice page in real browsers. GitHub runs them on every push; they have their own `package.json` so that nothing is installed for the site itself.

```bash
cd tests/browser
npm install
npx playwright install chrome webkit
npm test                 # about a minute, no model is downloaded
npm run test:models      # the real Kokoro and Whisper, about 200 MB, prints what it measured
```

| File | What it is |
|------|------------|
| `practice.spec.mjs` | Demo lesson, new lesson, progress after a reload, repeat count, keys, recording, two Google users, what happens when the voice cannot be loaded. In Chrome at desktop and phone size, and in WebKit (the engine of Safari) at iPhone size |
| `models.spec.mjs` | Kokoro speaks a text, then Whisper has to find the sentences in that recording; the true times are known. Also checks that Google's own scripts load on the page |
| `serve.mjs` | Serves `app/static` like Vercel does, with the headers of `vercel.json` |
| `playwright.config.mjs` | Browsers and screen sizes |

Stand-ins in `practice.spec.mjs`: the device voice, the microphone (Chrome's test tone), Google's sign-in and Drive. A real phone, a real microphone and real Google accounts are not tested here.
