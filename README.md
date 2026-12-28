# Text–Audio Forced Alignment

[![tests](https://github.com/0-mostafa-rezaee-0/text-audio-alignment/actions/workflows/tests.yml/badge.svg)](https://github.com/0-mostafa-rezaee-0/text-audio-alignment/actions/workflows/tests.yml)

**Task:** given an audio recording and its transcript, return the start and end time of each word (or phone).

**Live demo (read-only):** https://text-audio-alignment.vercel.app

![The demo highlighting the current phrase and word while the clip plays](docs/demo.png)

This repo has three parts:

1. A **web app** (and Python package `textalign`): upload audio and its transcript, get sentence- and word-level times, watch the current sentence and word light up while the audio plays, and export SRT, WebVTT or JSON.
2. A short **timeline** of when forced alignment became usable by an ordinary engineer.
3. A **demo notebook** that aligns one standard audio clip with its known transcript using the simplest tool available today.

## App

What it does:

- **Input:** an audio file (WAV, MP3, M4A, FLAC, ...) and the exact transcript, in any language Whisper supports.
- **Alignment:** forced alignment with [stable-ts](https://github.com/jianfch/stable-ts) on a Whisper model (`tiny`, `base` or `small`; runs on CPU). No training.
- **Sentences:** split from the transcript's punctuation (`. ! ? ؟ …`, abbreviations handled). Text with no punctuation is grouped into phrases at pauses.
- **Playback:** the current sentence and word are highlighted as the audio plays; click any sentence to jump to it. Right-to-left text is shown right to left.
- **Export:** sentence-level SRT and VTT, word-level SRT, full JSON.
- **Language practice:** replay one sentence, previous/next sentence, playback speed from 0.5x to 1.25x, repeat a sentence, pause after each sentence (to repeat it aloud), and hide the text (to listen first).

### Sign in with Google and keep your recordings in Drive

With a Google client configured ([DEPLOY.md](DEPLOY.md)), the page has a **Your Google Drive** panel: sign in, create or choose a folder, pick a text file and an audio file, press **Align and save**, and reopen saved results later. Each user's files stay in their own Drive; the app asks only for the `drive.file` permission. Without that configuration the panel is hidden and nothing changes.

### Practise with your own recording

Choose your audio file, paste the exact words spoken in it (with punctuation, which is what splits the sentences) and press **Align**. Then:

| Control | Key | What it does |
|---------|-----|--------------|
| Replay sentence | `R` | Plays the current sentence once and stops |
| Previous / Next | left / right arrow | Jumps one sentence and plays on |
| Play / pause | space | Pauses or resumes |
| Speed | | Slower or faster, without changing the pitch in current browsers |
| Repeat sentence | | Loops the current sentence until unticked |
| Pause after each sentence | | Stops at the end of every sentence; press play for the next |
| Hide text | | Blurs the transcript so you listen first, then check |

Architecture: `src/textalign/` is the pipeline as a plain Python package (text splitting, aligner back-ends, mapping times back onto the user's words, export). `app/main.py` is a FastAPI layer over it, and `app/static/` is a single page in plain JavaScript with no build step. If the page is served without the Python API, it falls back to a read-only demo of the bundled clip.

### How it works

1. **Split the transcript.** The text is cut into sentences at `. ! ? ؟ …` (abbreviations such as "Dr." and initials are not treated as sentence ends) and into words, keeping each word's character position in the original text.
2. **Align.** stable-ts runs Whisper in forced-alignment mode: instead of guessing the words, it is given the transcript and finds when each word is spoken. No model is trained.
3. **Map times back.** The aligner may change case, split or join words. Its words are matched to the user's words character by character, so every original word gets a start and end time. A word with no match borrows the time of its neighbour and is flagged.
4. **Group.** A sentence starts at its first word and ends at its last. If the text has no punctuation, words are grouped into phrases at pauses longer than 0.35 s.
5. **Play and export.** In the browser, the current sentence and word are found by binary search on every animation frame and highlighted. Times are exported as SRT, WebVTT or JSON.

### Run it locally

```bash
conda env create -f environment.yml      # or: conda env update -f environment.yml
conda activate text-audio-alignment
pip install -e .
uvicorn app.main:app --reload
# open http://127.0.0.1:8000 and press "Try the sample clip", then "Align"
```

The first alignment downloads the Whisper model (about 75 MB for `tiny`, 140 MB for `base`).

Command line, without the web page:

```bash
textalign data/sample.wav data/sample.txt --out outputs/ --model base
```

Tests: `pytest` (fast, no model; also runs the Node tests in `tests/web/` if Node is installed) and `TEXTALIGN_SLOW=1 pytest tests/test_stable_ts.py` (real alignment).

### Hosting

The aligner needs PyTorch and a Whisper model, which is far beyond the size limit of a Vercel serverless function, so alignment runs on the user's computer. The page alone is served as static files (a `vercel.json` is included); there it shows the read-only demo, live at https://text-audio-alignment.vercel.app, and, once a Google client is configured, lets users practise results saved in their Drive. See [DEPLOY.md](DEPLOY.md).

## Perspective

The timeline is written from the point of view of an engineer who can pull a public library onto a laptop and integrate it into their own pipeline. Research-only systems, proprietary products and tools that needed specialist setup are left out. Dates are the earliest evidence of public availability that we found.

## Timeline: when could an engineer use this?

| Year | Tool | How an engineer would use it |
|------|------|------------------------------|
| 2015 | aeneas | `pip install`, command line or Python library; output is a sync map |
| 2016 | Gentle | Docker image or Mac app; REST API and command line; JSON output; English only |
| 2017 | Montreal Forced Aligner (MFA) | Stand-alone Kaldi-based package; word and phone boundaries; trainable on own data |
| 2022 | stable-ts | First PyPI release Nov 2022 (Whisper timestamp tooling); aligns audio to a given transcript in current versions |
| 2023 | WhisperX | Python; Whisper-based transcription plus word-level alignment |
| 2023 | PyTorch forced alignment API | GPU-accelerated Viterbi alignment inside PyTorch (torchaudio 2.1, Oct 2023) |
| 2026 | MFA 3.x | Current MFA release |

### Before 2015
Forced aligners existed but were built for phonetics research. The common ones (Prosodylab-aligner, P2FA, FAVE, MAUS) rely on the HTK toolkit. They are mentioned for context only and are not part of the timeline.

### 2015: aeneas
- Source code was published on GitHub in May 2015.
- Install: `pip install numpy`, then `pip install aeneas`. It needs `espeak`, `ffmpeg` and `ffprobe` on the PATH.
- Designed for users with no speech-processing knowledge; ships a command-line tool (`execute_task`) and a Python/C library.
- Input is an audio file plus a text file split into fragments. Output is a synchronization map.
- Debian was the only officially supported OS; other Linux distributions, macOS and Windows were reported to work.

### 2016: Gentle
- Kaldi-based aligner; version 0.9.1 was already cited in May 2016.
- Three ways to run it: Mac application, Docker image, or source.
- Integration: a local REST API (`localhost:8765`) or a command line (`python3 align.py audio.mp3 words.txt`), with JSON output.
- English only. Users reported that installing from source was difficult.

### 2017: Montreal Forced Aligner
- Presented at Interspeech 2017 as the successor to Prosodylab-aligner, using Kaldi instead of HTK.
- Triphone acoustic models and speaker adaptation; trainable on new data.
- Distributed as a stand-alone package; aligns word and phone boundaries.
- Today pretrained models are available for many languages.

### 2022–2023: neural aligners
- stable-ts (first PyPI release 1.0.0, 20 Nov 2022) builds on Whisper; its forced alignment to a given transcript (`model.align`) is what the demo uses. The release year is verified; the year the `align` feature was added is not.
- WhisperX (2023; arXiv v1, 1 March 2023) adds word-level timestamps to Whisper transcripts using a separate alignment model.
- PyTorch's forced alignment API (`torchaudio.functional.forced_align`) implements GPU-accelerated Viterbi alignment. It is absent from the torchaudio 2.0.0 docs and present in 2.1.0 (released 4 Oct 2023).

### Today (November 2026)
- MFA is at version 3.x and still maintained.
- stable-ts can force-align audio to a given transcript. This is the approach used in the demo.

> **Verification note:** years for WhisperX, the PyTorch API and stable-ts were checked against primary sources (see below and `STATUS.md`). The PyTorch year was corrected from 2024 to 2023. Still unverified: the year `align` was added to stable-ts.

## Demo

`demo.ipynb` aligns one short public-domain clip (`data/sample.wav`) with its known transcript (`data/sample.txt`) using stable-ts and prints the start and end time of every word. Outputs are written to `outputs/`.

The environment is defined in `environment.yml` (conda) so anyone can reproduce it:

```bash
conda env create -f environment.yml
conda activate text-audio-alignment
jupyter lab demo.ipynb
```

`ffmpeg` is installed by conda; no other system dependency is needed.

Prefer plain pip? Use Python 3.11, install `ffmpeg` yourself (e.g. `apt install ffmpeg` or `brew install ffmpeg`), then:

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
jupyter lab demo.ipynb
```

`requirements.txt` is the single list of Python packages; `environment.yml` reads it and adds Python and ffmpeg.

Tested with stable-ts 2.19.1 on Python 3.11.18, Windows 11 (conda env from `environment.yml`, CPU, Whisper `base` model).

## Repo structure

```
text-audio-alignment/
├── README.md          # this file: app, timeline, demo
├── CLAUDE.md          # rules for Claude Code
├── STATUS.md          # what was run, what failed, what is unverified
├── DEPLOY.md          # multi-user app: Google and Vercel setup
├── pyproject.toml     # the textalign package and its `textalign` command
├── requirements.txt   # Python packages (pip)
├── environment.yml    # conda environment: python, ffmpeg + requirements.txt
├── vercel.json        # static hosting of the page
├── scripts/           # Vercel build step for the Google settings
├── .github/workflows/ # CI: runs the tests on every push
├── docs/              # screenshot used in this README
├── demo.ipynb
├── src/textalign/     # alignment pipeline: text, aligners, mapping, export
├── app/               # FastAPI server (main.py) and the page (static/)
├── tests/             # pytest suite
├── data/
│   ├── sample.wav     # LibriSpeech dev-clean utterance, CC BY 4.0
│   ├── sample.txt     # exact transcript of the clip
│   └── SOURCES.md     # where the clip and transcript came from, license
└── outputs/           # aligned words (json, srt)
```

## Sources
- aeneas: https://github.com/readbeyond/aeneas and https://www.albertopettarin.it/blog/2016/08/03/inside-aeneas-part-1-motivation-and-design-principles.html
- Gentle: https://github.com/strob/gentle (version cited in the MFA poster: https://montreal-forced-aligner.readthedocs.io/en/v1.0/_downloads/c08c0a663da831c22b71fa189af85c9d/MFA_poster_LSA2017.pdf)
- MFA paper: https://www.isca-archive.org/interspeech_2017/mcauliffe17_interspeech.html
- MFA user guide (other tools, current version): https://montreal-forced-aligner.readthedocs.io/en/latest/user_guide/
- WhisperX paper (arXiv v1, 1 March 2023): https://arxiv.org/abs/2303.00747
- TorchAudio 2.1 paper (arXiv, 27 Oct 2023): https://arxiv.org/abs/2310.17864
- torchaudio `forced_align` docs, present in 2.1.0 (404 in 2.0.0): https://docs.pytorch.org/audio/2.1.0/generated/torchaudio.functional.forced_align.html
- torchaudio release dates (PyPI): https://pypi.org/project/torchaudio/#history
- stable-ts release history (PyPI, first release 1.0.0 on 2022-11-20): https://pypi.org/project/stable-ts/#history
