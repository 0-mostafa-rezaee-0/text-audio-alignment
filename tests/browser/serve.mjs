// Serve app/static the way Vercel does: the files, plus the headers of
// vercel.json. Usage: node serve.mjs [port]
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"));
const files = path.join(root, vercel.outputDirectory);
const headers = Object.fromEntries(vercel.headers.flatMap((h) => h.headers).map(({ key, value }) => [key, value]));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
};

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const file = path.join(files, path.normalize(decodeURIComponent(pathname === "/" ? "/index.html" : pathname)));
  let info = null;
  try { info = statSync(file); } catch { /* not there */ }
  if (!file.startsWith(files) || !info || !info.isFile()) return res.writeHead(404, headers).end("not found");
  res.writeHead(200, { ...headers, "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Content-Length": info.size });
  createReadStream(file).pipe(res);
}).listen(Number(process.argv[2]) || 4173);
