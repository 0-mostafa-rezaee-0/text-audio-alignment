# static

The pages the user sees. Plain HTML, CSS and JavaScript; no framework and no build step.

| File / folder | What it is |
|---------------|------------|
| `index.html`, [`practice/`](practice/) | The speaking-practice app |
| `aligner.html` | The word-level page: upload form, player, transcript, export buttons |
| `app.js` | Calls the API, draws the transcript, highlights the current sentence and word while the audio plays (binary search on start times, every animation frame), click a sentence to jump there, language-practice controls (replay, previous/next, speed, repeat, pause after each sentence, hide text, keyboard shortcuts), downloads SRT/VTT/JSON |
| `drive-core.js` | Google Drive, no page elements: sessions, folder, lessons, files. Used by both pages. Tested in [`tests/web/`](../../tests/web/) |
| `drive.js` | The word-level page's Drive panel: Google sign-in, file picker, saved results; clears the page on sign-out |
| `config.js` | Google settings, empty in the repo; filled by the server or the Vercel build |
| `style.css` | The word-level page's layout, light and dark themes, highlight colours |
| [`demo/`](demo/) | The demo lesson, and the pre-computed result for the word-level page |

Right-to-left text (Persian, Arabic, Hebrew) is detected per sentence and shown right to left.

When `aligner.html` cannot reach `/api/health` (for example on a static host), it switches to a read-only demo of the bundled clip.
