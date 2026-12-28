# Deploying the multi-user app

The app lets people sign in with Google, pick a text file and an audio file from their own Drive, align them, save the result back to the same folder and practise it later.

Nothing here has been deployed. The steps below need a Google account and a Vercel account, and are for the project owner to do.

## What runs where

| Part | Where it runs | What it keeps |
|------|---------------|---------------|
| Web page (`app/static/`) | Vercel Hobby (static files only) | Nothing |
| Sign-in and files | Google, called directly from the user's browser | The user's files, in the user's own Drive |
| Aligner (`app/main.py`) | The user's own computer | Nothing: each upload is in a temporary folder that is deleted after the request |

There is no database, no server-side session, no client secret and no refresh token. The browser holds a short-lived access token in memory only; signing out, reloading or closing the page drops it.

The only Drive permission requested is `https://www.googleapis.com/auth/drive.file`: the app sees files the user picks and files the app creates, and nothing else. A folder a user picks does not give the app the files already in it, so users pick each text and audio file (or upload it through the app).

## Why the aligner runs locally

The aligner needs PyTorch and a Whisper model, too large for a Vercel serverless function. Free Hugging Face Docker Spaces were the obvious alternative, but [users on the Hugging Face forum report](https://discuss.huggingface.co/t/docker-sdk-now-marked-as-paid-when-creating-a-new-space/177580) that since July 2026 creating one needs a paid plan (not confirmed by an official statement; checked December 2026). Running it on the user's computer costs nothing and the audio goes to no third-party server.

The trade-off: **aligning** needs a computer running the app. **Practising** saved results works on the deployed page without it.

A hosted aligner could be added later. It would need a CORS allow-list, sign-in checks and rate limits, none of which exist now, so do not put `app/main.py` on a public host as it is.

## 1. Google Cloud (once)

In the [Google Cloud console](https://console.cloud.google.com/):

1. Create a project.
2. **APIs & Services > Library:** enable **Google Drive API** and **Google Picker API**.
3. **Google Auth Platform > Branding:** app name and support email.
4. **Google Auth Platform > Audience:** *External*. While the app is in *Testing*, only the accounts you add under *Test users* can sign in.
5. **Google Auth Platform > Data Access:** add the scope `.../auth/drive.file` only.
6. **Google Auth Platform > Clients:** create a client of type **Web application**. Under *Authorized JavaScript origins* add:
   - `https://YOUR-APP.vercel.app`
   - `http://localhost:8000`
   - `http://localhost`

   No redirect URI is needed, and the client secret is never used.
7. **APIs & Services > Credentials > Create credentials > API key.** Restrict it:
   - *Website restrictions:* `https://YOUR-APP.vercel.app/*`, `http://localhost:8000/*`, `https://docs.google.com/*` (the file picker needs the last one)
   - *API restrictions:* Google Picker API
8. Note the **project number** (project dashboard). It is the "App ID".

To let anyone sign up, **publish** the app on the *Audience* page. `drive.file` is a [non-sensitive scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), but Google may still ask for brand verification (a home page and a privacy policy, which this repo does not include).

## 2. Vercel

1. In the Vercel project: **Settings > Environment Variables**, add

   | Name | Value |
   |------|-------|
   | `GOOGLE_CLIENT_ID` | the web client ID |
   | `GOOGLE_API_KEY` | the restricted API key |
   | `GOOGLE_APP_ID` | the project number |

2. Deploy. `vercel.json` runs `node scripts/make-config.js`, which writes the values into `config.js`.

These three values are visible in the page by design; the restrictions above are what protect them. Without them the site stays the read-only demo it is now.

## 3. The aligner on a user's computer

Install as in the [README](README.md#run-it-locally). Create a file named `.env` in the repo folder (git ignores it):

```
GOOGLE_CLIENT_ID=...
GOOGLE_API_KEY=...
GOOGLE_APP_ID=...
```

Then start the app and open **http://localhost:8000** (use `localhost`, not `127.0.0.1`, to match the Google settings):

```bash
uvicorn app.main:app --env-file .env
```

Use the same Google client here and on Vercel, so that results saved locally also open on the deployed page.

## 4. Check with two real accounts

The automated tests use a fake Drive. Before inviting anyone, check by hand:

1. Account A: sign in, create a practice folder, upload a text and an audio file through the app, align, and reopen the saved result.
2. Account A: choose an existing folder instead, and confirm the result is saved there.
3. Sign out, sign in as account B: no folder, file or transcript of A is visible.
4. On the deployed page, sign in as A: the saved result is listed and plays.

Note: if a user connects a folder that is shared in Drive, the people it is shared with can see what is saved there. The page warns about this.
