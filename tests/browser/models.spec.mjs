// The real models in a real browser: Kokoro speaks a text, and Whisper then
// finds the sentences in that recording. The true times are known, because
// the app joined the sentences itself. Slow: downloads about 200 MB.
import { expect, test } from "@playwright/test";

const TEXT = `Thank you for the question. In my last job, I was responsible for the weekly report.
It took two days to prepare, and nobody liked doing it. I wrote a small program that did the same work in ten minutes.
After that, we had time to look at what the numbers meant. Would you like to hear what we found?`;

test("Kokoro makes a lesson and Whisper finds its sentences", async ({ page }) => {
  page.on("pageerror", (err) => console.log("page error:", String(err)));
  page.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 300)); });
  await page.goto("/");
  const cores = await page.evaluate(() => ({ isolated: window.crossOriginIsolated, cores: navigator.hardwareConcurrency, webgpu: "gpu" in navigator }));
  console.log("MEASURED page", JSON.stringify(cores));

  await page.getByRole("button", { name: "New lesson" }).click();
  await page.getByLabel("Your text").fill(TEXT);
  let from = Date.now();
  await page.getByRole("button", { name: "Make the lesson" }).click();
  const status = page.locator("#practice-status");
  await expect(status).toContainText(/Voice ready for 1 of 6|device's own voice/, { timeout: 300000 });
  console.log("MEASURED status:", await status.textContent());
  const first = Date.now();
  await page.locator("#repeat").click(); // practise while the rest is being made
  await expect(page.locator("#sentences button").first()).toHaveClass(/played/, { timeout: 30000 });
  await expect(status).toHaveText("", { timeout: 300000 });
  const done = Date.now();

  const saved = () => page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open("speaking-practice"); r.onsuccess = () => resolve(r.result); r.onerror = reject; });
    const all = (name) => new Promise((resolve) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => resolve(r.result); });
    const [lessons, audio] = [await all("lessons"), await all("audio")];
    db.close();
    const bytes = audio[0] ? new Uint8Array(await audio[0].arrayBuffer()) : null;
    let binary = "";
    if (bytes) for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { lessons, audio: btoa(binary) };
  });
  await expect.poll(async () => (await saved()).audio.length, { timeout: 20000 }).toBeGreaterThan(100000);
  const { lessons: [made], audio } = await saved();
  const seconds = made.sentences.at(-1).end;
  console.log(`MEASURED Kokoro q8 on WebAssembly: first sentence after ${((first - from) / 1000).toFixed(1)} s including the download; the other 5 in ${((done - first) / 1000).toFixed(1)} s; ${seconds.toFixed(1)} s of speech`);

  // A second lesson, from the browser's cache: the plain speed.
  await page.locator("#practice [data-back]").click();
  await page.getByRole("button", { name: "New lesson" }).click();
  await page.getByLabel("Your text").fill(TEXT);
  from = Date.now();
  await page.getByRole("button", { name: "Make the lesson" }).click();
  await expect(status).toContainText("Voice ready for 1 of 6", { timeout: 300000 });
  const cachedFirst = Date.now();
  await expect(status).toHaveText("", { timeout: 300000 });
  console.log(`MEASURED Kokoro from cache: first sentence after ${((cachedFirst - from) / 1000).toFixed(1)} s, all after ${((Date.now() - from) / 1000).toFixed(1)} s, ${((Date.now() - cachedFirst) / 1000 / (seconds * 5 / 6)).toFixed(2)} s of work per second of speech`);

  // Now the other way round: the recording and the text go in, times come out.
  await page.locator("#practice [data-back]").click();
  await page.getByRole("button", { name: "New lesson" }).click();
  await page.getByLabel("Your text").fill(TEXT);
  await page.getByLabel("I have a recording of this text").check();
  await page.locator("#recording").setInputFiles({ name: "answer.wav", mimeType: "audio/wav", buffer: Buffer.from(audio, "base64") });
  from = Date.now();
  await page.getByRole("button", { name: "Make the lesson" }).click();
  await expect(page.locator("#create-status")).toContainText("Listening", { timeout: 300000 });
  const listening = Date.now();
  await expect(page.locator("#practice")).toBeVisible({ timeout: 300000 });
  console.log(`MEASURED Whisper base.en q8 on WebAssembly: ready after ${((listening - from) / 1000).toFixed(1)} s including the download, then ${((Date.now() - listening) / 1000).toFixed(1)} s for ${seconds.toFixed(1)} s of speech`);
  await expect(status).toHaveText("");
  const found = (await saved()).lessons.find((l) => l.voice === null);
  const off = found.sentences.flatMap((s, i) => [Math.abs(s.start - made.sentences[i].start), Math.abs(s.end - made.sentences[i].end)]);
  console.log(`MEASURED sentence boundaries: largest error ${Math.max(...off).toFixed(2)} s, mean ${(off.reduce((a, b) => a + b) / off.length).toFixed(2)} s`);
  expect(Math.max(...off)).toBeLessThan(0.35);
});

test("Google's sign-in and file picker load on this page", async ({ page }) => {
  // The real Google scripts with a made-up client: shows that the page's
  // headers do not get in their way. Signing in needs a real client.
  await page.route("**/config.js", (route) => route.fulfill({ contentType: "text/javascript",
    body: "window.APP_CONFIG = {googleClientId: 'x.apps.googleusercontent.com', googleApiKey: 'x', googleAppId: '1'};" }));
  await page.goto("/");
  await expect(page.locator("#sign-in")).toBeEnabled({ timeout: 60000 });
  expect(await page.evaluate(() => typeof google.picker.PickerBuilder)).toBe("function");
  console.log("MEASURED Google scripts loaded, isolated page:", await page.evaluate(() => window.crossOriginIsolated));
});
