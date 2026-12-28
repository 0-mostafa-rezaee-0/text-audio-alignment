// Write app/static/config.js from environment variables (Vercel build step).
// These three values are public by design: they appear in the page. They are
// restricted by origin in Google Cloud. Never put a client secret here.
"use strict";

const fs = require("fs");
const path = require("path");

const config = {
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleApiKey: process.env.GOOGLE_API_KEY || "",
  googleAppId: process.env.GOOGLE_APP_ID || "",
};
const target = path.join(__dirname, "..", "app", "static", "config.js");
fs.writeFileSync(target, `window.APP_CONFIG = ${JSON.stringify(config)};\n`);
console.log(`wrote ${target}; Drive mode ${config.googleClientId ? "on" : "off (no GOOGLE_CLIENT_ID)"}`);
