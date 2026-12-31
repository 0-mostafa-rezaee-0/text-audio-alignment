// A very small in-memory stand-in for the Google Drive API, for tests.
// Like Drive with the drive.file scope, a token only ever sees its owner's files.
"use strict";

function fakeDrive() {
  const users = { "token-a": "alice", "token-a2": "alice", "token-b": "bob" };
  const files = new Map();
  const log = []; // one {user, method, url} per request
  const uploads = new Map();
  let next = 0;

  function add(owner, file) {
    const id = file.id || `id${++next}`;
    files.set(id, { appProperties: {}, parents: [], ...file, id, owner });
    return id;
  }

  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const notFound = () => json({ error: { message: "File not found" } }, 404);

  // The metadata and the content of a multipart request.
  function parts(options) {
    const boundary = options.headers["Content-Type"].split("boundary=")[1];
    return options.body.split(`--${boundary}`).slice(1, 3)
      .map((p) => JSON.parse(p.slice(p.indexOf("\r\n\r\n") + 4)));
  }

  async function fetch(url, options = {}) {
    const u = new URL(url);
    const method = options.method || "GET";
    const token = (options.headers.Authorization || "").replace("Bearer ", "");
    const user = users[token];
    log.push({ user, method, url });
    if (!user) return json({ error: { message: "Invalid Credentials" } }, 401);
    const mine = (id) => (files.get(id) && files.get(id).owner === user ? files.get(id) : null);

    if (u.pathname === "/drive/v3/about") return json({ user: { emailAddress: `${user}@example.com`, permissionId: user } });

    // Resumable upload: the first request gives an address, the second the bytes.
    if (u.pathname === "/upload/drive/v3/files" && u.searchParams.get("uploadType") === "resumable") {
      const waiting = uploads.get(u.searchParams.get("upload_id"));
      if (method === "PUT") {
        if (!waiting || waiting.user !== user) return notFound();
        const id = add(user, { ...waiting.meta, content: options.body, size: options.body.size });
        return json({ id, name: waiting.meta.name });
      }
      const meta = JSON.parse(options.body);
      if (!meta.parents.every(mine)) return notFound();
      uploads.set(`up${uploads.size}`, { user, meta });
      return new Response("", { headers: { Location: `${url}&upload_id=up${uploads.size - 1}` } });
    }

    const [, changing] = u.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/) || [];
    if (changing && method === "PATCH") {
      const target = mine(changing);
      if (!target) return notFound();
      const [meta, content] = parts(options);
      Object.assign(target.appProperties, meta.appProperties);
      target.content = JSON.stringify(content);
      return json({ id: changing, name: target.name });
    }

    if (u.pathname === "/upload/drive/v3/files") {
      const [meta, content] = parts(options);
      if (!meta.parents.every(mine)) return notFound();
      const id = add(user, { ...meta, content: JSON.stringify(content) });
      return json({ id, name: meta.name });
    }

    if (u.pathname === "/drive/v3/files" && method === "POST") {
      return json({ id: add(user, JSON.parse(options.body)) });
    }

    if (u.pathname === "/drive/v3/files") {
      const q = u.searchParams.get("q");
      const parent = (q.match(/'([^']+)' in parents/) || [])[1];
      const [, key, value] = q.match(/key='([^']+)' and value='([^']+)'/);
      const found = [...files.values()].filter((f) => f.owner === user && !f.trashed &&
        f.appProperties[key] === value && (!parent || f.parents.includes(parent)));
      return json({ files: found.map(({ id, name, appProperties }) => ({ id, name, appProperties })) });
    }

    const [, id, exporting] = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)(\/export)?$/) || [];
    const file = mine(id);
    if (!file) return notFound();
    if (method === "PATCH") {
      const { appProperties, ...rest } = JSON.parse(options.body);
      Object.assign(file.appProperties, appProperties);
      Object.assign(file, rest);
      return json({ id });
    }
    if (exporting || u.searchParams.get("alt") === "media") return new Response(file.content);
    return json({ id, name: file.name, mimeType: file.mimeType, appProperties: file.appProperties,
      size: String(file.size ?? (file.content || "").length) });
  }

  const expire = (token) => { delete users[token]; };

  return { fetch, add, files, log, expire };
}

module.exports = { fakeDrive };
