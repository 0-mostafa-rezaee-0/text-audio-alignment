// The practice page in a real browser. No model is downloaded here: the demo
// lesson has its sound, and the device voice, Google and Drive are stand-ins.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const require = createRequire(import.meta.url);
const { fakeDrive } = require("../web/fake_drive.js");

const TEXT = "I led a small team. We shipped it in **March**.\n\n- It saved a lot of time.";
const SENTENCES = ["I led a small team.", "We shipped it in March.", "It saved a lot of time."];

const now = (page) => page.locator("#sentences .now");
const place = (page) => page.locator("#place");

// Fail on any error in the page.
test.beforeEach(async ({ page }) => {
  page.problems = [];
  page.on("pageerror", (err) => page.problems.push(String(err)));
  // A device voice that "speaks" for 80 ms.
  await page.addInitScript(() => {
    const said = [];
    window.said = said;
    const synth = {
      getVoices: () => [], cancel() { clearTimeout(this.timer); },
      speak(u) { said.push({ text: u.text, rate: u.rate, lang: u.lang }); this.timer = setTimeout(() => u.onend && u.onend(), 80); },
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
});
test.afterEach(({ page }) => expect(page.problems).toEqual([]));

async function makeLesson(page, { text = TEXT, voice = "device" } = {}) {
  await page.getByRole("button", { name: "New lesson" }).click();
  await page.getByLabel("Your text").fill(text);
  await page.locator("#voice").selectOption(voice);
  await page.getByRole("button", { name: "Make the lesson" }).click();
  await expect(page.locator("#practice")).toBeVisible();
}

test("the demo lesson plays one sentence, pauses, and goes on with Next", async ({ page }, info) => {
  await page.goto("/");
  await page.screenshot({ path: info.outputPath("1-library.png"), fullPage: true });
  await page.getByRole("button", { name: "Try the demo lesson" }).click();
  await expect(page.locator("#sentences li")).toHaveCount(9);
  await expect(now(page)).toHaveText("Thank you for having me today.");

  await page.locator("#repeat").click();
  await expect(page.locator("#toggle")).toHaveText("Pause");
  await expect(page.locator("#toggle")).toHaveText("Play"); // auto-pause at the end of the sentence
  await expect(place(page)).toHaveText("1 / 9");
  await expect(page.locator("#sentences button").first()).toHaveClass(/played/);
  // It played this sentence only: 1.53 s, from its own clip.
  expect(await page.locator("#player").evaluate((a) => a.duration)).toBeCloseTo(1.53, 1);

  await page.locator("#next").click();
  await expect(now(page)).toHaveText(/^I'd like to tell you/);
  await expect(now(page)).toHaveCount(1);
  await page.waitForTimeout(400); // smooth scrolling
  await page.screenshot({ path: info.outputPath("2-practice.png") });
});

test("the controls fit the screen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo lesson" }).click();
  await expect(place(page)).toHaveText("1 / 9");
  const { width, height } = page.viewportSize();
  for (const id of ["repeat", "next", "previous", "toggle", "record", "playback"]) {
    const box = await page.locator(`#${id}`).boundingBox();
    expect(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height, id).toBeTruthy();
    expect(box.height, id).toBeGreaterThanOrEqual(44);
  }
  for (const id of ["repeat", "next"]) expect((await page.locator(`#${id}`).boundingBox()).height).toBeGreaterThanOrEqual(64);
  // The current sentence is not under the controls.
  const line = await now(page).boundingBox();
  const deck = await page.locator(".deck").boundingBox();
  expect(line.y + line.height).toBeLessThanOrEqual(deck.y);
  for (const view of ["#practice", "#create", "#home"]) {
    if (view === "#create") { await page.locator("#practice [data-back]").click(); await page.getByRole("button", { name: "New lesson" }).click(); }
    if (view === "#home") await page.locator("#create [data-back]").click();
    await expect(page.locator(view)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), view).toBeLessThanOrEqual(0);
  }
});

test("a pasted text becomes a lesson, and progress is there after a reload", async ({ page }) => {
  await page.goto("/");
  await makeLesson(page);
  await expect(page.locator("#sentences .words")).toHaveText(SENTENCES);
  await page.locator("#times").selectOption("2");
  await page.locator("#speed").selectOption("0.75");
  await page.locator("#repeat").click();
  await expect.poll(() => page.evaluate(() => window.said.length)).toBe(2);
  await expect(page.locator("#toggle")).toHaveText("Play");
  await page.locator("#times").selectOption("1");
  await page.locator("#next").click();
  await expect(now(page)).toHaveText(SENTENCES[1]);
  await expect(page.locator("#toggle")).toHaveText("Play");
  expect(await page.evaluate(() => window.said.map((s) => [s.text, s.rate]))).toEqual([[SENTENCES[0], 0.75], [SENTENCES[0], 0.75], [SENTENCES[1], 0.75]]);
  await page.locator("#practice [data-back]").click();
  await expect(page.locator("#library .meta").first()).toContainText("2 of 3 sentences practised");

  await page.reload();
  await expect(page.locator("#library .name")).toHaveText("I led a small team");
  await page.locator("#library .open").click();
  await expect(place(page)).toHaveText("2 / 3");
  await expect(page.locator("#speed")).toHaveValue("0.75");
  await page.goBack();
  await expect(page.locator("#home")).toBeVisible();

  const remove = page.locator("#library .actions button").last();
  await remove.click();
  await expect(remove).toHaveText("Delete for good?");
  await remove.click();
  await expect(page.locator("#library .empty")).toBeVisible();
});

test("without auto-pause it runs to the end, then starts over", async ({ page }) => {
  await page.goto("/");
  await makeLesson(page);
  await page.locator("#auto-pause").uncheck();
  await page.locator("#toggle").click();
  await expect(place(page)).toHaveText("3 / 3");
  await expect(page.locator("#next")).toHaveText("Start over");
  await expect(page.locator("#progress")).toHaveAttribute("aria-valuenow", "3");
  await page.locator("#auto-pause").check();
  await page.locator("#next").click();
  await expect(place(page)).toHaveText("1 / 3");
});

test("keyboard shortcuts", async ({ page, isMobile }) => {
  test.skip(isMobile, "no keyboard");
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo lesson" }).click();
  await expect(place(page)).toHaveText("1 / 9");
  await page.locator("#lesson-title").click(); // nothing in focus
  await page.keyboard.press("ArrowRight");
  await expect(place(page)).toHaveText("2 / 9");
  await expect(page.locator("#toggle")).toHaveText("Pause");
  await page.keyboard.press("Space");
  await expect(page.locator("#toggle")).toHaveText("Play");
  const at = await page.locator("#player").evaluate((a) => a.currentTime);
  await page.keyboard.press("Space");
  await expect(page.locator("#toggle")).toHaveText("Pause");
  expect(await page.locator("#player").evaluate((a) => a.currentTime)).toBeGreaterThanOrEqual(at);
  await page.keyboard.press("ArrowLeft");
  await expect(place(page)).toHaveText("1 / 9");
  await page.keyboard.press("KeyH");
  await expect(page.locator("#practice")).toHaveClass(/hide-text/);
  await page.keyboard.press("KeyR");
  await expect(page.locator("#toggle")).toHaveText("Pause");
});

test("record my voice and hear it", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chrome has a stand-in microphone");
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo lesson" }).click();
  await expect(place(page)).toHaveText("1 / 9");
  await expect(page.locator("#playback")).toBeDisabled();
  await page.locator("#record").click();
  await expect(page.locator("#record")).toHaveText("Stop");
  await page.waitForTimeout(700);
  await page.locator("#record").click();
  await expect(page.locator("#playback")).toBeEnabled();
  await page.locator("#playback").click();
  await expect.poll(() => page.locator("#mine").evaluate((a) => a.currentTime)).toBeGreaterThan(0.1);
  await page.locator("#next").click(); // the lesson voice stops my recording
  await expect.poll(() => page.locator("#mine").evaluate((a) => a.paused)).toBe(true);
  await expect(page.locator("#playback")).toBeDisabled(); // another sentence, no recording yet
});

test("if the natural voice cannot be loaded, the device voice takes over", async ({ page }) => {
  await page.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto("/");
  await makeLesson(page, { voice: "af_heart" });
  await expect(page.locator("#practice-status")).toContainText("device's own voice is used");
  await page.locator("#repeat").click();
  await expect.poll(() => page.evaluate(() => window.said.length)).toBe(1);
});

test("a recording is aligned by stable-ts on this computer", async ({ page }) => {
  // The server's answer is a stand-in; the recording is the real demo sound.
  const lesson = JSON.parse(readFileSync(new URL("../../app/static/demo/lesson.json", import.meta.url), "utf8"));
  const words = lesson.sentences.flatMap(({ text, start, end }) => {
    const all = text.split(" ");
    const step = (end - start) / all.length;
    return all.map((w, i) => ({ text: w, start: start + i * step + 0.1, end: start + (i + 1) * step + 0.1 })); // a little late
  });
  let sent = "";
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok", stable_ts: true } }));
  await page.route("**/api/align", (route) => { sent = (route.request().postDataBuffer() || Buffer.alloc(0)).toString("latin1"); return route.fulfill({ json: { words } }); });
  await page.goto("/");
  await page.getByRole("button", { name: "New lesson" }).click();
  await page.getByLabel("Your text").fill(lesson.sentences.map((s) => s.text).join(" "));
  await page.getByLabel("I have a recording of this text").check();
  await page.locator("#recording").setInputFiles(fileURLToPath(new URL("../../app/static/demo/lesson.mp3", import.meta.url)));
  await page.locator("#aligner").selectOption("small");
  await page.getByRole("button", { name: "Make the lesson" }).click();
  await expect(place(page)).toHaveText("1 / 9");
  expect(sent).toMatch(/name="model"\s+small/);
  await page.locator("#sentences button").nth(4).click();
  const { start, end } = lesson.sentences[4];
  await expect.poll(() => page.locator("#player").evaluate((a) => a.duration)).toBeGreaterThan(end - start - 0.15);
  expect(await page.locator("#player").evaluate((a) => a.duration)).toBeLessThan(end - start + 0.3);
});

// A stand-in for the model: a worker that "speaks" a tone for each sentence,
// 150 ms apart, in the order the page asks for.
const fakeWorker = `
  let wanted = -1;
  addEventListener("message", async ({ data }) => {
    if (data.type === "first") { wanted = data.index; return; }
    const left = new Set(data.sentences.keys());
    while (left.size) {
      await new Promise((r) => setTimeout(r, 150));
      const index = [...left].find((i) => i >= wanted) ?? [...left][0];
      left.delete(index);
      const samples = Float32Array.from({ length: 2400 * (index + 1) }, (_, i) => 0.2 * Math.sin(i / 9));
      postMessage({ type: "clip", index, samples }, [samples.buffer]);
    }
    postMessage({ type: "done" });
  });`;

test("practise while the voice is being made; the sound is saved with exact times", async ({ page }) => {
  await page.route("**/ai-worker.mjs", (route) => route.fulfill({ contentType: "text/javascript", body: fakeWorker }));
  await page.goto("/");
  const text = Array.from({ length: 8 }, (_, i) => `This is sentence number ${i + 1}.`).join(" ");
  await makeLesson(page, { text, voice: "af_heart" });
  await page.locator("#sentences button").nth(5).click(); // not ready yet: it is made next
  await expect(page.locator("#sentences button").nth(5)).toHaveClass(/played/);
  await expect(page.locator("#practice-status")).toHaveText("");
  await expect(place(page)).toHaveText("6 / 8");
  await expect.poll(() => page.locator("#player").evaluate((a) => a.duration)).toBeCloseTo(0.6, 2);

  await page.locator("#practice [data-back]").click();
  await page.reload(); // now from the saved sound, without the worker
  await page.unroute("**/ai-worker.mjs");
  await page.route("**/ai-worker.mjs", (route) => route.abort());
  await page.locator("#library .open").click();
  await expect(place(page)).toHaveText("6 / 8");
  await page.locator("#next").click();
  await expect(page.locator("#sentences button").nth(6)).toHaveClass(/played/);
  expect(await page.locator("#player").evaluate((a) => a.duration)).toBeCloseTo(0.7, 2);
});

test("on a small phone nothing is cut off", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone sizes only");
  await page.setViewportSize({ width: 340, height: 600 });
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo lesson" }).click();
  await page.locator("#next").click();
  await expect(place(page)).toHaveText("2 / 9");
  await page.waitForTimeout(600);
  for (const button of await page.locator(".deck button").all()) {
    expect(await button.evaluate((b) => b.scrollWidth <= b.clientWidth + 1), await button.textContent()).toBe(true);
  }
  const line = await now(page).boundingBox();
  const deck = await page.locator(".deck").boundingBox();
  expect(line.y).toBeGreaterThanOrEqual(0);
  expect(line.y + line.height).toBeLessThanOrEqual(deck.y + 1);
  expect(deck.height).toBeLessThan(330);
});

test("a changed library file is refused", async ({ page }) => {
  await page.route("https://cdn.jsdelivr.net/**", (route) => route.fulfill({ body: "postMessage('evil')", contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" } }));
  await page.goto("/");
  await makeLesson(page, { voice: "af_heart" });
  await expect(page.locator("#practice-status")).toContainText("device's own voice is used");
});

test("two Google users on one computer stay apart", async ({ page }) => {
  const drive = fakeDrive();
  let token = "token-a";
  await page.route("**/config.js", (route) => route.fulfill({ contentType: "text/javascript", body: "window.APP_CONFIG = {googleClientId: 'test'};" }));
  await page.route("https://accounts.google.com/gsi/client", (route) => route.fulfill({ contentType: "text/javascript",
    body: `window.google = {accounts: {oauth2: {hasGrantedAllScopes: () => true, initTokenClient: ({callback}) => ({
      requestAccessToken: () => window.nextToken().then((t) => callback({access_token: t}))})}}};` }));
  await page.exposeFunction("nextToken", async () => token);
  await page.route("https://www.googleapis.com/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } });
    const headers = await req.allHeaders();
    const res = await drive.fetch(req.url(), { method: req.method(), body: req.postData() ?? undefined,
      headers: { Authorization: headers.authorization, "Content-Type": headers["content-type"] } });
    return route.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" } });
  });

  await page.goto("/");
  await page.locator("#sign-in").click();
  await expect(page.locator("#who")).toHaveText("alice@example.com");
  await expect(page.locator("#folder")).toHaveText("Text-Audio Practice");
  await makeLesson(page);
  await page.locator("#repeat").click();
  await expect(page.locator("#sentences button").first()).toHaveClass(/played/);
  await page.locator("#practice [data-back]").click();
  await expect(page.locator("#library .meta")).toContainText("1 of 3 sentences practised");

  // An hour later the sign-in has run out; the same user goes on.
  drive.expire("token-a");
  token = "token-a2";
  await page.locator("#library .open").click(); // still open in the page
  await page.locator("#next").click();
  await expect(page.locator("#practice-status")).toContainText("sign-in ended");
  await page.locator("#practice [data-back]").click();
  await page.locator("#sign-in").click();
  await expect(page.locator("#library .meta")).toContainText("2 of 3 sentences practised");

  await page.locator("#sign-out").click();
  await expect(page.locator("#signed-out")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("alice");
  expect(await page.evaluate(() => document.body.innerHTML.includes("small team"))).toBe(false);
  token = "token-b";
  await page.locator("#sign-in").click();
  await expect(page.locator("#who")).toHaveText("bob@example.com");
  await expect(page.locator("#library .empty")).toBeVisible();
  expect([...drive.files.values()].filter((f) => f.owner === "bob").length).toBe(1); // only the new folder
});

test("the word-level page still shows its demo", async ({ page }) => {
  await page.goto("/aligner.html");
  await expect(page.locator("#demo-banner")).toBeVisible();
  await expect(page.locator("#transcript .word")).toHaveCount(32);
});
