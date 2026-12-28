// The "Your Google Drive" panel: sign in, choose a folder and files, align,
// and reopen saved results. Drive requests are in drive-core.js. The panel
// stays hidden unless a Google client is configured (see DEPLOY.md).
"use strict";

(function () {
  const config = window.APP_CONFIG || {};
  if (!config.googleClientId || !config.googleApiKey || !config.googleAppId) return;

  const Drive = window.DriveCore;
  const el = (id) => document.getElementById(id);
  const FOLDER_NAME = "Text-Audio Practice";
  const AUDIO_TYPES = "audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/ogg,audio/webm";

  // Everything below belongs to the signed-in user and is reset on sign-out.
  let session = null;
  let folder = null;
  let textFile = null;
  let audioFile = null;
  let picker = null;
  let busy = false;
  let canAlign = false;
  let tokenClient = null;

  function say(message, isError = false) {
    el("drive-status").textContent = message;
    el("drive-status").classList.toggle("error", isError);
  }

  function refreshControls() {
    el("drive-out").classList.toggle("hidden", !!session);
    el("drive-in").classList.toggle("hidden", !session);
    el("drive-files").classList.toggle("hidden", !folder);
    for (const button of el("drive-in").querySelectorAll("button")) button.disabled = busy;
    el("drive-signout").disabled = false; // always possible
    el("drive-align").disabled = busy || !canAlign || !textFile || !audioFile;
    el("drive-folder").textContent = folder ? folder.name : "none yet";
    el("drive-shared").classList.toggle("hidden", !(folder && folder.shared));
    el("drive-text").textContent = textFile ? textFile.name : "not picked";
    el("drive-audio").textContent = audioFile ? audioFile.name : "not picked";
  }

  function endSession(message = "") {
    if (session) session.end();
    session = null;
    folder = textFile = audioFile = null;
    busy = false;
    if (picker) picker.dispose();
    picker = null;
    el("drive-who").textContent = "";
    el("drive-results").replaceChildren();
    clearPractice(); // transcript, audio and form, from app.js
    say(message);
    refreshControls();
  }

  // Run one action for the current user. Nothing it does after a sign-out shows.
  async function run(message, action) {
    const s = session;
    if (!s || busy) return;
    busy = true;
    say(message);
    refreshControls();
    try {
      await action(s);
    } catch (err) {
      if (err instanceof Drive.SessionEnded || s !== session) return;
      if (err.status === 401) return endSession("Your Google session ended. Sign in again.");
      say(err.message, true);
    }
    if (s !== session) return;
    busy = false;
    refreshControls();
  }

  async function showResults(s) {
    const files = await Drive.listResults(s, folder.id);
    s.check();
    const items = files.map((file) => {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "link";
      button.textContent = file.name.replace(/\.align\.json$/, "");
      button.addEventListener("click", () => run("Opening...", async (now) => {
        const result = await Drive.openResult(now, file.id);
        now.check();
        showPractice(result.alignment, result.audioBlob);
        say("Ready to practise.");
      }));
      li.appendChild(button);
      return li;
    });
    if (!items.length) {
      const li = document.createElement("li");
      li.textContent = "Nothing saved in this folder yet.";
      items.push(li);
    }
    el("drive-results").replaceChildren(...items);
  }

  async function useFolder(s, found) {
    s.check();
    folder = found;
    textFile = audioFile = null;
    el("drive-results").replaceChildren();
    if (folder) await showResults(s);
    say(folder ? "" : "Create a practice folder, or choose one of your folders.");
  }

  function openPicker(view, onPick) {
    const s = session;
    if (picker) picker.dispose();
    picker = new google.picker.PickerBuilder()
      .setOAuthToken(tokenClient.token)
      .setDeveloperKey(config.googleApiKey)
      .setAppId(config.googleAppId)
      .setOrigin(`${window.location.protocol}//${window.location.host}`)
      .addView(view)
      .setCallback((data) => {
        if (s !== session) return;
        if (data[google.picker.Response.ACTION] !== google.picker.Action.PICKED) return;
        const doc = data[google.picker.Response.DOCUMENTS][0];
        onPick({ id: doc[google.picker.Document.ID], name: doc[google.picker.Document.NAME] });
      })
      .build();
    picker.setVisible(true);
  }

  function filesInFolder(mimeTypes) {
    return new google.picker.DocsView(google.picker.ViewId.DOCS)
      .setParent(folder.id)
      .setIncludeFolders(false)
      .setMimeTypes(mimeTypes)
      .setMode(google.picker.DocsViewMode.LIST);
  }

  async function alignOnThisComputer(blob, name, text, signal) {
    const body = new FormData();
    body.append("audio", blob, name);
    body.append("text", text);
    body.append("language", el("language").value.trim() || "en");
    body.append("model", el("model").value);
    body.append("engine", el("engine").value);
    const res = await fetch("/api/align", { method: "POST", body, signal });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || res.statusText);
    return data;
  }

  function onToken(response) {
    if (response.error) return say(`Sign-in failed: ${response.error}`, true);
    if (!google.accounts.oauth2.hasGrantedAllScopes(response, Drive.SCOPE)) {
      return say("The app needs permission for the Drive files you use with it. Sign in again and tick it.", true);
    }
    endSession();
    session = Drive.createSession(response.access_token, window.fetch.bind(window));
    tokenClient.token = response.access_token; // the Picker needs it too
    refreshControls();
    run("Loading your folder...", async (s) => {
      const user = await Drive.getUser(s);
      s.check();
      el("drive-who").textContent = user.emailAddress || user.displayName;
      await useFolder(s, await Drive.findFolder(s));
    });
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`could not load ${src}`));
      document.head.appendChild(script);
    });
  }

  el("drive-signin").addEventListener("click", () => tokenClient.client.requestAccessToken({ prompt: "select_account" }));
  el("drive-signout").addEventListener("click", () => {
    if (tokenClient) tokenClient.token = null;
    endSession("Signed out.");
  });
  el("drive-create").addEventListener("click", () => run("Creating the folder...", async (s) => {
    await useFolder(s, await Drive.createFolder(s, FOLDER_NAME));
  }));
  el("drive-choose").addEventListener("click", () => {
    const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
      .setSelectFolderEnabled(true)
      .setIncludeFolders(true)
      .setMimeTypes(Drive.FOLDER_MIME);
    openPicker(view, (picked) => run("Connecting the folder...", async (s) => {
      await useFolder(s, await Drive.connectFolder(s, picked.id));
    }));
  });
  el("drive-upload").addEventListener("click", () => {
    openPicker(new google.picker.DocsUploadView().setParent(folder.id), () => say("Uploaded. Now pick the text and audio files."));
  });
  el("drive-pick-text").addEventListener("click", () => {
    openPicker(filesInFolder(`text/plain,${Drive.DOC_MIME}`), (picked) => { textFile = picked; refreshControls(); });
  });
  el("drive-pick-audio").addEventListener("click", () => {
    openPicker(filesInFolder(AUDIO_TYPES), (picked) => { audioFile = picked; refreshControls(); });
  });
  el("drive-align").addEventListener("click", () => run("Aligning... the first run downloads the model.", async (s) => {
    const out = await Drive.alignAndSave(s, {
      folderId: folder.id, textId: textFile.id, audioId: audioFile.id, alignFn: alignOnThisComputer,
    });
    s.check();
    showPractice(out.alignment, out.audioBlob);
    if (out.saveError) return say(`Aligned, but not saved to Drive: ${out.saveError.message}`, true);
    await showResults(s);
    say("Aligned and saved in your folder.");
  }));
  el("drive-refresh").addEventListener("click", () => run("Loading...", async (s) => {
    await showResults(s);
    say("");
  }));

  el("drive").classList.remove("hidden");
  el("drive-signin").disabled = true;
  refreshControls();
  alignerHealth.then((ok) => { // from app.js
    canAlign = ok;
    el("drive-no-aligner").classList.toggle("hidden", ok);
    refreshControls();
  });
  Promise.all([loadScript("https://accounts.google.com/gsi/client"), loadScript("https://apis.google.com/js/api.js")])
    .then(() => new Promise((resolve) => gapi.load("picker", resolve)))
    .then(() => {
      tokenClient = {
        token: null,
        client: google.accounts.oauth2.initTokenClient({
          client_id: config.googleClientId,
          scope: Drive.SCOPE,
          callback: onToken,
          error_callback: (err) => say(`Sign-in did not finish (${err.type}).`, true),
        }),
      };
      el("drive-signin").disabled = false;
    })
    .catch((err) => say(err.message, true));
})();
