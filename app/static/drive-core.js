// Google Drive access for the multi-user mode: no page elements here, so the
// same file runs in the browser and in the Node tests (tests/web/).
//
// There is no server-side user data. Each signed-in user is one "session" that
// holds their access token; every Drive request goes through it, and the
// session refuses to do anything more once it has ended. That is what keeps a
// slow job started by one user from finishing under the next one.
"use strict";

(function (root) {
  const API = "https://www.googleapis.com/drive/v3";
  const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
  // Least privilege: only files the user picks and files this app creates.
  const SCOPE = "https://www.googleapis.com/auth/drive.file";
  const FOLDER_MIME = "application/vnd.google-apps.folder";
  const DOC_MIME = "application/vnd.google-apps.document";
  const MAX_AUDIO_BYTES = 50 * 1024 * 1024; // same default as the server
  const MAX_TEXT_CHARS = 50000;

  class SessionEnded extends Error {
    constructor() {
      super("signed out");
      this.name = "SessionEnded";
    }
  }

  class DriveError extends Error {
    constructor(status, message) {
      super(message || `Google Drive request failed (${status})`);
      this.name = "DriveError";
      this.status = status;
    }
  }

  function createSession(accessToken, fetchImpl) {
    let token = accessToken;
    const controller = new AbortController();
    const session = {
      signal: controller.signal,
      end() {
        token = null;
        controller.abort();
      },
      check() {
        if (token === null) throw new SessionEnded();
      },
      // Run one step for this user; its result is dropped if they have left.
      async step(promise) {
        try {
          const value = await promise;
          session.check();
          return value;
        } catch (err) {
          session.check();
          throw err;
        }
      },
      async request(url, options = {}) {
        session.check();
        const res = await session.step(fetchImpl(url, {
          ...options,
          cache: "no-store",
          signal: controller.signal,
          headers: { ...options.headers, Authorization: `Bearer ${token}` },
        }));
        if (!res.ok) {
          const body = await session.step(res.json().catch(() => null));
          throw new DriveError(res.status, body && body.error && body.error.message);
        }
        return res;
      },
      async json(url, options) {
        const res = await session.request(url, options);
        return session.step(res.json());
      },
    };
    return session;
  }

  function fileId(id) {
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("invalid Drive file id");
    return id;
  }

  async function getUser(session) {
    const data = await session.json(`${API}/about?fields=user(displayName,emailAddress,permissionId)`);
    return data.user;
  }

  async function listFiles(session, q) {
    const files = [];
    let pageToken = "";
    do {
      const params = new URLSearchParams({
        q, pageSize: "100", orderBy: "modifiedTime desc",
        fields: "nextPageToken,files(id,name,modifiedTime,appProperties)",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const data = await session.json(`${API}/files?${params}`);
      files.push(...(data.files || []));
      pageToken = data.nextPageToken || "";
    } while (pageToken);
    return files;
  }

  function getMeta(session, id) {
    return session.json(`${API}/files/${fileId(id)}?fields=id,name,mimeType,size,shared`);
  }

  function patchFile(session, id, body) {
    return session.json(`${API}/files/${fileId(id)}?fields=id`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  // The folders this user connected before (only ones they own, so nobody else
  // can plant a folder that is picked up automatically).
  function connectedFolders(session) {
    return listFiles(session, `mimeType = '${FOLDER_MIME}' and 'me' in owners and trashed = false ` +
      "and appProperties has { key='textalign' and value='folder' }");
  }

  async function findFolder(session) {
    const [first] = await connectedFolders(session);
    return first ? getMeta(session, first.id) : null;
  }

  async function connectFolder(session, id) {
    const meta = await getMeta(session, id);
    if (meta.mimeType !== FOLDER_MIME) throw new Error("that is not a folder");
    await patchFile(session, id, { appProperties: { textalign: "folder" } });
    for (const old of await connectedFolders(session)) {
      if (old.id !== id) await patchFile(session, old.id, { appProperties: { textalign: null } });
    }
    return meta;
  }

  async function createFolder(session, name) {
    const data = await session.json(`${API}/files?fields=id`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME }),
    });
    return connectFolder(session, data.id);
  }

  function listResults(session, folderId) {
    return listFiles(session, `'${fileId(folderId)}' in parents and trashed = false ` +
      "and appProperties has { key='textalign' and value='result' }");
  }

  async function downloadAudio(session, id) {
    const meta = await getMeta(session, id);
    if (Number(meta.size) > MAX_AUDIO_BYTES) throw new Error("the audio file is larger than 50 MB");
    const res = await session.request(`${API}/files/${fileId(id)}?alt=media`);
    return { id, name: meta.name, blob: await session.step(res.blob()) };
  }

  // A plain text file, or a Google Doc exported as plain text.
  async function readText(session, id) {
    const meta = await getMeta(session, id);
    if (Number(meta.size) > 4 * MAX_TEXT_CHARS) throw new Error("the text file is too long");
    const url = meta.mimeType === DOC_MIME
      ? `${API}/files/${fileId(id)}/export?mimeType=text%2Fplain`
      : `${API}/files/${fileId(id)}?alt=media`;
    const res = await session.request(url);
    const text = (await session.step(res.text())).trim();
    if (!text) throw new Error("the text file is empty");
    if (text.length > MAX_TEXT_CHARS) throw new Error(`the text is longer than ${MAX_TEXT_CHARS} characters`);
    return { id, name: meta.name, text };
  }

  // Result files live in the user's Drive, where they can be edited by hand,
  // so check the shape before drawing one.
  function checkResult(record) {
    const bad = () => new Error("this file is not a saved alignment");
    const num = (v) => typeof v === "number" && Number.isFinite(v);
    const str = (v) => typeof v === "string";
    if (!record || record.format !== "textalign-result" || record.version !== 1) throw bad();
    const a = record.alignment;
    if (!record.audio || !str(record.audio.id) || !a) throw bad();
    if (!Array.isArray(a.words) || !Array.isArray(a.sentences) || !a.sentences.length) throw bad();
    if (!Array.isArray(a.notes) || !a.notes.every(str) || !num(a.duration) || !str(a.unit)) throw bad();
    if (!a.exports || !Object.values(a.exports).every(str)) throw bad();
    if (!a.words.every((w) => w && str(w.text) && num(w.start) && num(w.end))) throw bad();
    const inRange = (i) => Number.isInteger(i) && i >= 0 && i < a.words.length;
    if (!a.sentences.every((s) => s && str(s.text) && num(s.start) && num(s.end) &&
        inRange(s.first_word) && inRange(s.last_word))) throw bad();
    return record;
  }

  // Write a JSON file and its metadata in one request: a new file, or a new
  // version of file `id`.
  function writeJson(session, metadata, record, id = null) {
    const boundary = `textalign-${Math.random().toString(36).slice(2)}${Date.now()}`;
    const part = (value) => `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(value)}\r\n`;
    return session.json(`${UPLOAD}/files${id ? `/${fileId(id)}` : ""}?uploadType=multipart&fields=id,name`, {
      method: id ? "PATCH" : "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body: `${part(metadata)}${part(record)}--${boundary}--`,
    });
  }

  function saveResult(session, folderId, name, record) {
    return writeJson(session, {
      name, parents: [fileId(folderId)], mimeType: "application/json",
      appProperties: { textalign: "result" },
    }, record);
  }

  // ---- Practice lessons ----------------------------------------------------
  // A lesson is a JSON file (text, times, progress) and, if it has sound, an
  // audio file next to it. The numbers that the library list shows are also
  // kept as file properties, so listing needs no downloads.

  function lessonProperties({ total, done, position }) {
    return { textalign: "lesson", total: String(total), done: String(done), position: String(position) };
  }

  const safeName = (title) => title.replace(/[\\/:*?"<>|\u0000-\u001f\s]+/g, " ").trim().slice(0, 80) || "Lesson";

  async function uploadAudio(session, folderId, name, blob) {
    if (blob.size > MAX_AUDIO_BYTES) throw new Error("the audio is larger than 50 MB");
    const type = blob.type || "application/octet-stream";
    const start = await session.request(`${UPLOAD}/files?uploadType=resumable&fields=id,name`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": type },
      body: JSON.stringify({ name, parents: [fileId(folderId)], mimeType: type, appProperties: { textalign: "lesson-audio" } }),
    });
    const target = start.headers.get("Location") || "";
    if (!target.startsWith(`${UPLOAD}/`)) throw new Error("Google Drive did not accept the upload");
    return session.json(target, { method: "PUT", headers: { "Content-Type": type }, body: blob });
  }

  async function uploadLessonAudio(session, folderId, title, blob) {
    const extension = /wav/.test(blob.type) ? ".wav" : "";
    const file = await uploadAudio(session, folderId, `${safeName(title)} (audio)${extension}`, blob);
    return { id: file.id };
  }

  // `numbers` is {total, done, position}. Returns the new record, with its id.
  async function createLesson(session, folderId, lesson, numbers, audioBlob) {
    const name = safeName(lesson.title);
    const audio = audioBlob ? await uploadLessonAudio(session, folderId, lesson.title, audioBlob) : null;
    const record = { ...lesson, id: "", audio };
    const file = await writeJson(session, {
      name: `${name}.lesson.json`, parents: [fileId(folderId)], mimeType: "application/json",
      appProperties: lessonProperties(numbers),
    }, record);
    return { ...record, id: file.id };
  }

  function updateLesson(session, lesson, numbers) {
    return writeJson(session, { appProperties: lessonProperties(numbers) }, { ...lesson, id: "" }, lesson.id);
  }

  async function listLessons(session, folderId) {
    const files = await listFiles(session, `'${fileId(folderId)}' in parents and trashed = false ` +
      "and appProperties has { key='textalign' and value='lesson' }");
    const count = (v) => Math.max(0, Number.parseInt(v, 10) || 0);
    return files.map(({ id, name, modifiedTime, appProperties: p = {} }) => ({
      id, title: name.replace(/\.lesson\.json$/, ""), updated: modifiedTime || null,
      total: count(p.total), done: count(p.done), position: count(p.position),
    }));
  }

  // The record as it stands in Drive (the caller checks its shape) and its audio.
  async function openLesson(session, id) {
    const res = await session.request(`${API}/files/${fileId(id)}?alt=media`);
    const record = await session.step(res.json());
    const audio = record && record.audio ? (await downloadAudio(session, record.audio.id)).blob : null;
    return { record: { ...record, id }, audio };
  }

  // To the Drive bin, where the user can still get it back.
  async function trashLesson(session, id) {
    const res = await session.request(`${API}/files/${fileId(id)}?alt=media`);
    const record = await session.step(res.json().catch(() => null));
    await patchFile(session, id, { trashed: true });
    const audioId = record && record.audio && record.audio.id;
    if (audioId) {
      const meta = await session.json(`${API}/files/${fileId(audioId)}?fields=id,appProperties`);
      // Only a copy this app made, never a recording the user picked.
      if (meta.appProperties && meta.appProperties.textalign === "lesson-audio") await patchFile(session, audioId, { trashed: true });
    }
  }

  // Read the two files, align them, and save the result next to them.
  // `alignFn(audioBlob, audioName, text, signal)` talks to the aligner; it is
  // never given the Drive token.
  async function alignAndSave(session, { folderId, textId, audioId, alignFn, now = new Date() }) {
    const text = await readText(session, textId);
    const audio = await downloadAudio(session, audioId);
    const alignment = await session.step(alignFn(audio.blob, audio.name, text.text, session.signal));
    const record = {
      format: "textalign-result", version: 1, created: now.toISOString(),
      audio: { id: audio.id, name: audio.name }, text: { id: text.id, name: text.name },
      alignment,
    };
    const stamp = now.toISOString().slice(0, 16).replace("T", " ").replace(":", ".");
    const name = `${audio.name.replace(/\.[^.]*$/, "")} (${stamp}).align.json`;
    try {
      await saveResult(session, folderId, name, record);
      return { alignment, audioBlob: audio.blob, saveError: null };
    } catch (saveError) {
      if (saveError instanceof SessionEnded) throw saveError;
      return { alignment, audioBlob: audio.blob, saveError };
    }
  }

  async function openResult(session, id) {
    const res = await session.request(`${API}/files/${fileId(id)}?alt=media`);
    const record = checkResult(await session.step(res.json()));
    const audio = await downloadAudio(session, record.audio.id);
    return { alignment: record.alignment, audioBlob: audio.blob };
  }

  const api = {
    SCOPE, FOLDER_MIME, DOC_MIME, SessionEnded, DriveError, createSession, getUser,
    findFolder, connectFolder, createFolder, listResults, alignAndSave, openResult, checkResult,
    readText, downloadAudio, uploadLessonAudio, createLesson, updateLesson, listLessons, openLesson, trashLesson,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DriveCore = api;
})(this);
