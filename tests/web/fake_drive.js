// A very small in-memory stand-in for the Google Drive API, for tests.
// Like Drive with the drive.file scope, a token only ever sees its owner's files.
"use strict";

function fakeDrive() {
  const users = { "token-a": "alice", "token-b": "bob" };
  const files = new Map();
  const log = []; // one {user, method, url} per request
  let next = 0;

  function add(owner, file) {
    const id = file.id || `id${++next}`;
    files.set(id, { appProperties: {}, parents: [], ...file, id, owner });
    return id;
  }

  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const notFound = () => json({ error: { message: "File not found" } }, 404);

  async function fetch(url, options = {}) {
    const u = new URL(url);
    const method = options.method || "GET";
    const token = (options.headers.Authorization || "").replace("Bearer ", "");
    const user = users[token];
    log.push({ user, method, url });
    if (!user) return json({ error: { message: "Invalid Credentials" } }, 401);
    const mine = (id) => (files.get(id) && files.get(id).owner === user ? files.get(id) : null);

    if (u.pathname === "/drive/v3/about") return json({ user: { emailAddress: `${user}@example.com` } });

    if (u.pathname === "/upload/drive/v3/files") {
      const boundary = options.headers["Content-Type"].split("boundary=")[1];
      const [meta, content] = options.body.split(`--${boundary}`).slice(1, 3)
        .map((p) => JSON.parse(p.slice(p.indexOf("\r\n\r\n") + 4)));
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
      const found = [...files.values()].filter((f) => f.owner === user &&
        f.appProperties[key] === value && (!parent || f.parents.includes(parent)));
      return json({ files: found.map(({ id, name }) => ({ id, name })) });
    }

    const [, id, exporting] = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)(\/export)?$/) || [];
    const file = mine(id);
    if (!file) return notFound();
    if (method === "PATCH") {
      Object.assign(file.appProperties, JSON.parse(options.body).appProperties);
      return json({ id });
    }
    if (exporting || u.searchParams.get("alt") === "media") return new Response(file.content);
    return json({ id, name: file.name, mimeType: file.mimeType, size: String((file.content || "").length) });
  }

  return { fetch, add, files, log };
}

module.exports = { fakeDrive };
