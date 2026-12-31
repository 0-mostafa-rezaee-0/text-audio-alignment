# Status

Last updated 2026-12-31. Labels: **fact** = confirmed from a source or from running code; **inference** = reasoned, not directly confirmed; **unverified** = not checked.

## What was run

### Environment (step 0)
- **Fact:** branch is `alignment-demo`, level with `main` (0 commits ahead or behind).
- **Fact:** inside the conda env `text-audio-alignment`: Python 3.11.18, ffmpeg 9.0.2 (from conda), `import stable_whisper` works, stable-ts 2.19.1.
- **Fact:** `conda` is not on PATH in the Bash or PowerShell tools of this session; every command was run through `C:\Users\Mostafa\miniforge3\Scripts\conda.exe run -n text-audio-alignment`. This is a local PATH matter, not a repo problem.
- **Fact (reported by the user, not re-run here):** `conda env create -f environment.yml` succeeded, including the `pip: - -r requirements.txt` line. The env was not rebuilt in this session; it was only inspected. No fallback to copying the pip packages was needed.

### Years in the README (step 1)
- **Fact:** WhisperX is 2023. arXiv 2303.00747, v1 submitted 1 March 2023 (https://arxiv.org/abs/2303.00747). README year kept.
- **Fact:** PyTorch forced alignment API is 2023, not 2024. `torchaudio.functional.forced_align` is absent from the torchaudio 2.0.0 docs (404) and present in the 2.1.0 docs (200); torchaudio 2.0.0 was released 2023-03-15 and 2.1.0 on 2023-10-04 (PyPI). The TorchAudio 2.1 paper (arXiv 2310.17864, 27 Oct 2023) mentions forced alignment tools. README corrected from 2024 to 2023, sources cited.
- **Fact:** stable-ts first PyPI release is 1.0.0 on 2022-11-20 (PyPI release history), latest in the env is 2.19.1 (2025-08-16). README now lists stable-ts under 2022, split off from the "2026 MFA 3.x" row.
- **Unverified:** the year the forced-alignment function (`align`) was added to stable-ts. 2022 is the package's first release, not necessarily the first release that could align to a transcript. This is stated in the README.
- **Unverified:** the other README years (aeneas 2015, Gentle 2016, MFA 2017, MFA 3.x / "today") were not in scope and were not rechecked.

### Clip (step 2)
- **Fact:** `data/sample.wav` is LibriSpeech `dev-clean` utterance `1272-128104-0002`, 12.485 s, 16 kHz mono PCM WAV, 32 words. LibriSpeech is CC BY 4.0 per the OpenSLR page (https://www.openslr.org/12/), so the file is committed. Details and SHA-256 are in `data/SOURCES.md`.
- **Fact:** the copy came from the Hugging Face mirror `hf-internal-testing/librispeech_asr_dummy`; its "wav" URL actually returned FLAC data, which was converted with ffmpeg to real PCM WAV.
- **Fact:** an independent Whisper `base` transcript matches the reference on 31 of 32 words. The one difference is "similarly" against "similes".
- **Inference:** the reference ("similes") is right and Whisper misheard it. Based on the sentence and the LibriSpeech transcript, not on a human listening.
- **Unverified:** nobody has listened to the clip to check the transcript by ear. The title of the source book was not looked up.

### Notebook (step 3)
- **Fact:** `demo.ipynb` ran end to end with `jupyter nbconvert --to notebook --execute` on the first attempt, with no stable-ts API errors. The calls `load_model('base')`, `model.align(..., language='en')`, `save_as_json` and `to_srt_vtt(word_level=True)` all work in 2.19.1.
- **Fact:** `outputs/words.csv`, `outputs/alignment.json` and `outputs/alignment.srt` were written. 32 of 32 words aligned, start times increase, last word ends at 11.86 s of 12.49 s.
- **Change made:** the sanity-check cell only printed values; it now asserts (word count, word order and text, increasing starts, end >= start) and passes. The stale "not yet executed" note in the notebook was updated.
- **Fact:** the word-level `.srt` is karaoke style: one cue per word with the current word wrapped in `<font color>` tags, so cues are repeated. This is how `word_level=True` behaves; the notebook was not changed for it.
- **Inference:** word boundaries look plausible (a pause is found between "year" and "with"; "similes" is long at 1.3 s, probably absorbing trailing silence or stretch). Accuracy was not measured against hand-labelled boundaries.

## Language practice and a Linux run (2026-12-28)

Requested by Mostafa Rezaee: run the full aligner for Mehran and add small language-practice features through a Pull Request. `CLAUDE.md` is unchanged, although its scope section ("no features beyond the demo notebook") predates the web app and this request.

- **Fact:** added to the page: replay sentence, previous/next, speed 0.5x to 1.25x, repeat sentence, pause after each sentence, hide text, keyboard shortcuts. No change to the Python package or the API.
- **Fact:** on Linux, Python 3.11, pip-style install of `requirements.txt` in a fresh virtual environment (with `uv`, not conda) with system ffmpeg: stable-ts 2.19.1, torch 2.16.0; `pytest` gives 24 passed, 1 skipped.
- **Fact:** the controls were checked in headless Chromium with the placeholder engine on `data/sample.wav` (four sentences), and replay was checked in the read-only demo mode. Those checks are not committed.
- **Fact:** the real-model test (`TEXTALIGN_SLOW=1`) could not run there: the network blocked the Whisper model download. `model.align()` did run end to end with a randomly initialised tiny model, which checks the code path and library versions, not accuracy.
- **Unverified:** the new controls with real stable-ts times on a user's own recording, in Safari or Firefox, and on a phone.

## Multi-user app with Google Drive (2026-12-28)

Requested by Mostafa Rezaee, on top of the language-practice controls. Setup and design are in [DEPLOY.md](DEPLOY.md). `CLAUDE.md` is unchanged (its scope section predates the web app). Nothing is deployed and no Google Cloud project or account was created.

- **Fact:** the page signs in with Google Identity Services (`drive.file` scope only), creates or connects a folder, picks files with Google Picker, aligns with the local server, saves the result as JSON in the folder, and lists saved results. No database or server-side session.
- **Decision:** the aligner runs on the user's computer; no free host that could be relied on was found (see DEPLOY.md).
- **Fact:** `pytest` gives 27 passed, 1 skipped, including 6 Node tests with a fake Drive and the cross-user tests.
- **Fact:** the whole flow ran in headless Chromium with a fake Google sign-in, picker and Drive and the placeholder engine: after sign-out nothing of the first user stayed on the page, a second user saw nothing, and an alignment still running at sign-out was neither shown nor saved. That script is not committed.
- **Unverified:** everything against real Google: sign-in, the file picker, creating a result file inside a folder the user chose, and separation with two real accounts. The checklist is in DEPLOY.md, section 4.
- **Unverified:** the real Whisper model through this flow (model download blocked in the test environment).

## Speaking-practice app (2026-12-31)

Requested by Mostafa Rezaee: a daily speaking-practice app with lessons, saved progress and a demo without sign-in; a free voice made in the browser; alignment of recordings in the browser; a one-sentence-at-a-time player; Vercel's free plan and a one-command install. `CLAUDE.md` is unchanged. Nothing is deployed and no model was trained.

### What was decided
- The new app is the start page. The word-level page is kept as `aligner.html`, unchanged apart from its title and a link.
- **Voice:** Kokoro-82M through kokoro-js, 8-bit on WebAssembly. The graphics card is an option, off by default, because it downloads 326 MB instead of 92 MB and could not be tested.
- **Recordings:** Whisper base with word times through Transformers.js 3.8.1 (the 4.x line was three days old in its newest version), matched to the user's text, boundaries placed in pauses.
- **Licence:** kokoro-js contains eSpeak NG (GPL-3.0 or later), so no library file is copied into this MIT repo or onto the site. The browser loads fixed versions from jsDelivr and checks their SHA-384.
- **Sign-in** needs only `GOOGLE_CLIENT_ID`; the other two values are for the file picker.

### What was run
- **Fact:** the real Kokoro and Whisper ran in Chrome on a GitHub test machine (4 cores, no graphics card), with files from jsDelivr and Hugging Face: 1.78 s of work per second of speech; first sentence after 7.5 s with the download and 4.3 s from the cache; Whisper took 3.8 s for 17.8 s of speech; the largest boundary error was 0.12 s, against times known from the synthesis.
- **Fact:** on 70 LibriSpeech dev-clean sentences of one speaker, joined into five recordings with pauses of 0.25 to 0.7 s, the same alignment code and Whisper files (run in Node with the browser's WebAssembly runtime, 4-core cloud machine) gave: starts median 0.08 s, 96% within 0.25 s, largest 0.80 s; ends median 0.08 s, 93% within 0.25 s, largest 1.38 s; 0.21 to 0.24 s of work per second of speech. The two settings of the pause search were chosen on these same recordings, so expect a little less on others. Whisper tiny was about as good here and 1.7 times as fast.
- **Fact:** stable-ts 2.19.1 with Whisper base.en ran for real on the same recordings (weights converted from Hugging Face, because the usual download address was blocked). Its own sentence starts were off by 0.15 s in the median; with the page's pause search, 0.08 s. So on this material the base model on the computer is not more accurate than the browser; the small model was not tried.
- **Fact:** Whisper base.en transcribed the demo lesson's Kokoro voice without a wrong word.
- **Fact:** the page's own flows pass in Chrome (desktop and Pixel 7 size) and WebKit (iPhone 14 size), with stand-ins for the device voice, the microphone, Google and Drive. Google's real sign-in and picker scripts load on the page with the isolation header.
- **Fact:** `python start.py` installed and started the app from a clean clone on Linux with Python 3.13 (8 s, 75 MB).
- **Bug fixed on the way:** an abbreviation right after a line break ("met\nDr. Lee") ended the sentence in the Python splitter.

### Review and deploy check (2026-12-31)
- **Bug, also in the version before this one:** the build of a clean clone failed. Vercel's builder finds `requirements.txt` and tries to install stable-ts and PyTorch. Seen with `vercel build` on this branch and on the version before it (the real builder, run without an account on Python 3.13; Vercel's own machines were not tried); an empty `installCommand` in `vercel.json` fixes it, and the build then finishes with the static files and the header. `tests/test_deploy.py` guards it.
- **Fact:** the only environment variables the site reads are `GOOGLE_CLIENT_ID`, `GOOGLE_API_KEY` and `GOOGLE_APP_ID`, all optional. The local server also reads `TEXTALIGN_ENGINE` and `TEXTALIGN_MAX_AUDIO_MB`.
- **Fact:** `python start.py --aligner` installed stable-ts from a clean clone (5.9 GB) and the server reported it; `.env` was read.
- **Bugs fixed in the new app:** saving sound failed in WebKit, which could also stop later saves; the library showed old progress when going back; a finished voice was lost if the Google sign-in had run out; buttons could be pressed before the sound was read; a finished recording job could close the lesson the user had moved on to.
- **Inference:** GitHub shows no Vercel deployment, status or preview for any push to this repository, so it is probably not connected to Vercel, and merging would not deploy. The owner can confirm it in Vercel under Settings > Git.

### Unverified
- A real phone, Safari itself, a real microphone, a real device voice, and how natural the voice sounds to a listener (nobody has listened to it).
- The graphics-card option (WebGPU).
- Signing in with a real Google account, the picker, and two real accounts (checklist in DEPLOY.md).
- `start.py` on Windows and macOS.
- The page with stable-ts chosen as aligner, start to finish. Its parts ran separately; the Whisper download address that stable-ts uses is blocked where this was tested.
- The deployment itself.

## Unverified
- The pip-only path in the README has been run on Linux with `uv` only (see above), not with `python -m venv` and `pip`.
- Real alignment on Linux or macOS, and on GPU, has not been tested. Only Windows 11, CPU.
- Alignment accuracy (no ground-truth word times were available).
- Years listed under "Unverified" above.

## Failures
- None. Nothing needed a second attempt apart from tooling slips (no `conda` on PATH, no `soundfile`/`pyarrow` in the env, `ffprobe` not on the Bash PATH); each was worked around without changing the repo's environment.
