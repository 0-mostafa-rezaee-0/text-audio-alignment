# Running and deploying the app

There are two ways to use it, and both are free:

- **On your own computer:** one command, see [below](#on-your-own-computer).
- **On Vercel's free plan (Hobby):** static files only, see [below](#on-vercel).

Google sign-in is optional in both. Without it everything works, and lessons are kept in the browser they were made in.

Nothing here has been deployed. The Vercel and Google steps need accounts and are for the project owner to do.

## What runs where

| Part | Where it runs | What it keeps |
|------|---------------|---------------|
| The page (`app/static/`) | Vercel, or your computer | Nothing |
| Voice (Kokoro) and listening (Whisper) | The user's browser, on their own device | The downloaded models, in the browser |
| Lessons and progress, not signed in | The user's browser | Text, audio and progress, in that browser only |
| Lessons and progress, signed in | Google Drive, called directly from the browser | The same, in the user's own Drive |
| stable-ts (optional) | The user's own computer | Nothing: each upload is in a temporary folder that is deleted after the request |

There is no database, no server-side session, no client secret and no refresh token. The browser holds a Google access token in memory for at most an hour; signing out, reloading or closing the page drops it. The user's voice recordings stay in the page's memory and are never sent or saved.

The only Google permission requested is `https://www.googleapis.com/auth/drive.file`: the app sees the files it creates and the files a user picks, and nothing else.

## On your own computer

Needs [Git](https://git-scm.com/downloads) and [Python](https://www.python.org/downloads/) 3.10 or newer.

```bash
git clone https://github.com/0-mostafa-rezaee-0/text-audio-alignment && cd text-audio-alignment && python start.py
```

On macOS and Linux the last word may have to be `python3 start.py`. The app opens at http://localhost:8000. Later, `python start.py` in that folder starts it again; `git pull` updates it.

The voice and Whisper run in your browser and use your processor, or your graphics card if you tick that option and the browser has WebGPU. To align recordings with stable-ts instead, which uses an NVIDIA card if PyTorch finds one:

```bash
python start.py --aligner
```

This also installs PyTorch (6 GB on disk on Linux, less where there is no NVIDIA support) and adds stable-ts to the choices under **I have a recording of this text**.

The server listens on this computer only. It has no sign-in check or rate limit, so do not put it on a public address.

## On Vercel

1. In Vercel: **Add New > Project**, and import this repository. Leave the settings as they are: `vercel.json` sets the build command, the output folder and the headers. The build installs nothing.
2. Deploy.

That is all for an app without sign-in. For sign-in, do the Google steps below, then add the variables under **Settings > Environment Variables** and deploy again:

| Name | Needed for | Value |
|------|------------|-------|
| `GOOGLE_CLIENT_ID` | Sign-in, lessons in Drive | the web client ID, ending in `.apps.googleusercontent.com` |
| `GOOGLE_API_KEY` | Also choosing another folder, taking files from Drive, and the word-level page's Drive panel | the restricted API key |
| `GOOGLE_APP_ID` | The same | the project number |

These are the only variables the site reads. They are visible in the page by design; the restrictions below are what protect them. With only the first one, sign-in works and the "from Drive" buttons are hidden.

The Hobby plan includes [100 GB of transfer a month](https://vercel.com/docs/plans/hobby). A visit takes less than 1 MB of it, because the libraries and models come from jsDelivr and Hugging Face.

### If the repository is already connected to Vercel

A push to `main` then deploys by itself. To check: the project's **Settings > Git** in Vercel.

## Google sign-in (once)

In the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project.
2. **APIs & Services > Library:** enable **Google Drive API**, and **Google Picker API** for the "from Drive" buttons.
3. **Google Auth Platform > Branding:** app name and support email.
4. **Google Auth Platform > Audience:** *External*. While the app is in *Testing*, only the accounts you add under *Test users* can sign in.
5. **Google Auth Platform > Data Access:** add the scope `.../auth/drive.file` only.
6. **Google Auth Platform > Clients:** create a client of type **Web application**. Under *Authorized JavaScript origins* add:
   - `https://YOUR-APP.vercel.app`
   - `http://localhost:8000`
   - `http://localhost`

   No redirect URI is needed, and the client secret is never used.
7. For the "from Drive" buttons: **APIs & Services > Credentials > Create credentials > API key.** Restrict it:
   - *Website restrictions:* `https://YOUR-APP.vercel.app/*`, `http://localhost:8000/*`, `https://docs.google.com/*` (the file picker needs the last one)
   - *API restrictions:* Google Picker API
8. The **project number** on the project's dashboard is the "App ID".

To let anyone sign up, **publish** the app on the *Audience* page. `drive.file` is a [non-sensitive scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), but Google may still ask for brand verification (a home page and a privacy policy, which this repo does not include).

To use sign-in on your own computer as well, create a file named `.env` in the repo folder (git ignores it); `start.py` reads it:

```
GOOGLE_CLIENT_ID=...
GOOGLE_API_KEY=...
GOOGLE_APP_ID=...
```

Open the app as **http://localhost:8000**, not `127.0.0.1`, to match the Google settings. Use the same Google client here and on Vercel, so that the same lessons show in both.

## Check with two real accounts

The automated tests use a stand-in for Google. Before inviting anyone, check by hand:

1. Account A: sign in, make a lesson from text, practise a few sentences, reload the page and sign in again: the lesson and the progress are there.
2. Account A on a phone: the same lesson opens and plays.
3. Sign out, sign in as account B: nothing of A is visible.
4. Account A: **Use another folder**, and confirm that a new lesson is saved there.

If a folder is shared in Drive, the people it is shared with can see what is saved there. The page warns about this.

## The header in vercel.json

`Document-Isolation-Policy` lets the models use several processor cores in Chrome and Edge on a computer (137 or newer); other browsers ignore it and use one. [Chrome's documentation](https://developer.chrome.com/blog/document-isolation-policy) says that it leaves pop-up windows and embedded frames alone. Google's sign-in and file picker scripts load with it, but a complete sign-in with it has not been tried. If the sign-in window has a problem, remove the header first: the app works without it, only slower.
