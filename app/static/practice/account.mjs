// Google sign-in, the user's folder, and the Google file picker.
//
// Only a client ID is needed to sign in. The picker (another folder, files
// from Drive) also needs the API key and the project number; without them its
// buttons stay hidden. See DEPLOY.md.

const Drive = window.DriveCore;
const FOLDER_NAME = "Text-Audio Practice";
const AUDIO_TYPES = "audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/ogg,audio/webm";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Google sign-in could not be loaded; check the connection or an ad blocker"));
    document.head.appendChild(script);
  });
}

export class Account {
  // onUser(account): someone signed in, or the same user signed in again
  // onExpired(): the sign-in ran out; the user is still the same
  // onLeave(): the user is gone, clear everything of theirs
  constructor(config, { onReady, onUser, onExpired, onLeave, say }) {
    this.config = config || {};
    Object.assign(this, { onReady, onUser, onExpired, onLeave, say });
    this.enabled = !!this.config.googleClientId;
    this.hasPicker = this.enabled && !!this.config.googleApiKey && !!this.config.googleAppId;
    this.session = null;
    this.user = null;
    this.folder = null;
    this.token = null;
    this.picker = null;
  }

  async start() {
    if (!this.enabled) return;
    await loadScript("https://accounts.google.com/gsi/client");
    if (this.hasPicker) {
      await loadScript("https://apis.google.com/js/api.js");
      await new Promise((resolve, reject) => gapi.load("picker", { callback: resolve, onerror: () => reject(new Error("the Google file picker could not be loaded")) }));
    }
    this.client = google.accounts.oauth2.initTokenClient({
      client_id: this.config.googleClientId,
      scope: Drive.SCOPE,
      callback: (response) => this.onToken(response),
      error_callback: (err) => this.say(err.type === "popup_closed" ? "Sign-in was closed." : `Sign-in did not finish (${err.type}).`, true),
    });
    this.onReady();
  }

  signIn() {
    this.client.requestAccessToken(this.user ? { prompt: "", login_hint: this.user.emailAddress } : { prompt: "select_account" });
  }

  async onToken(response) {
    if (response.error) return this.say(`Sign-in failed: ${response.error}`, true);
    if (!google.accounts.oauth2.hasGrantedAllScopes(response, Drive.SCOPE)) {
      return this.say("The app needs permission for its own files in your Drive. Sign in again and tick that box.", true);
    }
    const session = Drive.createSession(response.access_token, window.fetch.bind(window));
    const before = this.user;
    if (this.session) this.session.end();
    this.session = session;
    this.say("Opening your folder…");
    try {
      const user = await Drive.getUser(session);
      session.check();
      if (before && before.permissionId !== user.permissionId) { // someone else
        this.session = null; // forget() ends the session it finds
        this.forget();
        this.session = session;
      }
      this.token = response.access_token; // the picker needs it too
      this.user = user;
      if (!this.folder) {
        const folder = (await Drive.findFolder(session)) || (await Drive.createFolder(session, FOLDER_NAME));
        session.check();
        this.folder = folder;
      }
      this.say("");
      this.onUser(this);
    } catch (err) {
      if (err instanceof Drive.SessionEnded) return;
      if (this.folder) this.expired(err.message); // keep what is open
      else this.signOut(err.message, true);
    }
  }

  // The token lasts an hour. Keep the user, so that signing in again goes on
  // where they were.
  expired(message = "Your Google sign-in ended. Sign in again to go on saving your progress.") {
    if (this.session) this.session.end();
    this.session = null;
    this.token = null;
    this.onExpired();
    this.say(message, true);
  }

  forget() {
    if (this.session) this.session.end();
    if (this.picker) this.picker.dispose();
    this.session = this.user = this.folder = this.token = this.picker = null;
    this.onLeave();
  }

  signOut(message = "Signed out.", isError = false) {
    this.forget();
    this.say(message, isError);
  }

  openPicker(view, onPick) {
    if (!this.session) return this.say("Sign in again first.", true);
    const { session } = this;
    if (this.picker) this.picker.dispose();
    this.picker = new google.picker.PickerBuilder()
      .setOAuthToken(this.token)
      .setDeveloperKey(this.config.googleApiKey)
      .setAppId(this.config.googleAppId)
      .setOrigin(window.location.origin)
      .addView(view)
      .setCallback((data) => {
        if (session !== this.session) return;
        if (data[google.picker.Response.ACTION] !== google.picker.Action.PICKED) return;
        const doc = data[google.picker.Response.DOCUMENTS][0];
        onPick(doc[google.picker.Document.ID], session);
      })
      .build();
    this.picker.setVisible(true);
  }

  chooseFolder(onDone) {
    const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
      .setSelectFolderEnabled(true).setIncludeFolders(true).setMimeTypes(Drive.FOLDER_MIME);
    this.openPicker(view, async (id, session) => {
      try {
        const folder = await Drive.connectFolder(session, id);
        session.check();
        this.folder = folder;
        onDone();
      } catch (err) {
        if (!(err instanceof Drive.SessionEnded)) this.say(err.message, true);
      }
    });
  }

  files(mimeTypes) {
    return new google.picker.DocsView(google.picker.ViewId.DOCS)
      .setIncludeFolders(true).setMimeTypes(mimeTypes).setMode(google.picker.DocsViewMode.LIST);
  }

  pickText(onPick) { this.openPicker(this.files(`text/plain,${Drive.DOC_MIME}`), onPick); }

  pickAudio(onPick) { this.openPicker(this.files(AUDIO_TYPES), onPick); }
}
