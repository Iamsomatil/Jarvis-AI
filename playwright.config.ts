import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3001",
    headless: true,
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
      args: [
        "--no-sandbox",
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node tests/mock-provider.mjs",
      port: 4319,
      reuseExistingServer: false,
    },
    {
      command: "npm run start -- --port 3001",
      port: 3001,
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        XAI_API_KEY: "test-no-real-key",
        XAI_MODEL: "test-model",
        XAI_BASE_URL: "http://127.0.0.1:4319/v1",
        FISH_AUDIO_API_KEY: "",
        FISH_AUDIO_VOICE_REFERENCE_ID: "",
        FISH_AUDIO_TTS_MODEL: "",
        FISH_AUDIO_STT_MODEL: "",
        DATABASE_URL: `file:./data/e2e-${process.pid}.sqlite`,
      },
    },
  ],
});
