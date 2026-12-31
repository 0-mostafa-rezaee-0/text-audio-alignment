# practice

The speaking-practice app: the code behind `../index.html`. Plain JavaScript modules, no framework and no build step.

| File | What it does |
|------|--------------|
| `app.mjs` | The page: library, new lesson, practice, saving progress, buttons and keys |
| `text.mjs` | Cleans pasted text (Markdown marks are not read aloud), cuts it into sentences, cuts very long sentences into parts the voice can say |
| `lesson.mjs` | What a lesson is: sentences, times, progress; checks files read from Drive |
| `player.mjs` | Plays one sentence at a time: repeat, next, repeat count, auto-pause, speed |
| `stores.mjs` | Keeps lessons in this browser (no sign-in) or in the user's Google Drive folder |
| `account.mjs` | Google sign-in, the folder, the Google file picker |
| `engines.mjs` | Starts and stops the models, the device's own voice, the aligner on this computer, reads audio files |
| `ai-worker.mjs` | Runs the models away from the page, so the buttons keep working |
| `models.mjs` | Which libraries and models, in fixed versions, with checksums |
| `match.mjs` | Matches the words Whisper heard to the user's text and puts each sentence boundary in a pause |
| `sound.mjs` | WAV reading and writing, silence, joining clips |
| `recorder.mjs` | Records the user's voice; it stays in the page's memory |
| `practice.css` | Layout, phone first, light and dark |

## How it works

**From text.** The voice is made sentence by sentence, so the start and end of each sentence are known exactly by counting samples: no aligner is involved. A sentence can be practised as soon as it is ready, while the next ones are being made. If the natural voice cannot be loaded, or the language is not English, the device's own voice (`speechSynthesis`) is used.

**From a recording.** Whisper hears the recording in pieces of at most 28 seconds, cut in pauses, and gives each word a time. Those words are matched to the user's text, which also works when some are misheard, and each sentence boundary is moved to the pause nearest to it.

**Playing.** Every sentence is its own clip. It ends where the sentence ends, so nothing has to watch a clock, so it does not depend on the page being visible.

## Models and licences

Everything is free and runs on the user's device. Nothing is downloaded until a lesson needs it; then the browser keeps it.

| Part | Download | Licence |
|------|----------|---------|
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) voice model, 8-bit ([ONNX files](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)) | 92 MB (326 MB for the graphics card) | Apache-2.0 |
| [kokoro-js](https://www.npmjs.com/package/kokoro-js) 1.2.1 | 2 MB | Apache-2.0 |
| eSpeak NG, inside kokoro-js (turns text into sounds) | included | GPL-3.0 or later |
| [Whisper base](https://huggingface.co/openai/whisper-base.en), 8-bit ([ONNX files](https://huggingface.co/onnx-community/whisper-base.en_timestamped)) | 77 MB | Apache-2.0 on Hugging Face, MIT on GitHub |
| [Transformers.js](https://www.npmjs.com/package/@huggingface/transformers) 3.8.1 | 1 MB | Apache-2.0 |
| ONNX Runtime Web | 22 MB, shared by both | MIT |

Because kokoro-js contains GPL code and this repo is MIT, no library file is copied into the repo or the site: the browser fetches them from jsDelivr, in fixed versions, and refuses a file whose SHA-384 checksum is not the one in `models.mjs`. The model files come from Hugging Face without such a check; the Kokoro version cannot be fixed through kokoro-js.

To change a version, edit `models.mjs` and take the new checksum with `openssl dgst -sha384 -binary FILE | base64`.
