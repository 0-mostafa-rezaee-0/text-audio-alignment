# static

The page the user sees. Plain HTML, CSS and JavaScript; no framework and no build step.

| File / folder | What it is |
|---------------|------------|
| `index.html` | Upload form, player, transcript, export buttons |
| `app.js` | Calls the API, draws the transcript, highlights the current sentence and word while the audio plays (binary search on start times, every animation frame), click a sentence to jump there, language-practice controls (replay, previous/next, speed, repeat, pause after each sentence, hide text, keyboard shortcuts), downloads SRT/VTT/JSON |
| `style.css` | Layout, light and dark themes, highlight colours |
| [`demo/`](demo/) | Pre-computed result for the sample clip, used when no API is reachable |

Right-to-left text (Persian, Arabic, Hebrew) is detected per sentence and shown right to left.

When the page cannot reach `/api/health` (for example on a static host), it switches to a read-only demo of the bundled clip.
