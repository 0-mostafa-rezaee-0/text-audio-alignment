import { defineConfig, devices } from "@playwright/test";

// The page is served by serve.mjs, which reads vercel.json, so the tests see
// what Vercel serves: static files, the same headers, no Python API.
const models = !!process.env.PRACTICE_MODELS;
const fakeMicrophone = { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] };

export default defineConfig({
  testDir: ".",
  outputDir: "results",
  forbidOnly: true,
  workers: models ? 1 : undefined,
  timeout: models ? 15 * 60 * 1000 : 30 * 1000,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4173", screenshot: "only-on-failure" },
  webServer: { command: "node serve.mjs 4173", url: "http://localhost:4173/", reuseExistingServer: false },
  projects: models ? [
    { name: "models", testMatch: "models.spec.mjs", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
  ] : [
    { name: "desktop-chrome", testIgnore: "models.spec.mjs", use: { ...devices["Desktop Chrome"], channel: "chrome", launchOptions: fakeMicrophone } },
    { name: "phone-chrome", testIgnore: "models.spec.mjs", use: { ...devices["Pixel 7"], channel: "chrome", launchOptions: fakeMicrophone } },
    { name: "phone-webkit", testIgnore: "models.spec.mjs", use: { ...devices["iPhone 14"] } },
  ],
});
