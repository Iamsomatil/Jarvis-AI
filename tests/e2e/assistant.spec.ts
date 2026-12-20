import { test, expect } from "@playwright/test";
test.beforeEach(async ({ request }) => {
  await request.delete("/api/history");
  await request.put("/api/settings", {
    data: {
      name: "Samson",
      language: "en",
      timeZone: "Africa/Lagos",
      reducedMotion: true,
      conversationMode: false,
      voiceEnabled: false,
      speed: 1,
      volume: 0.8,
      microphoneId: "",
      interruptOnMic: true,
      model: "",
      style: "balanced",
      memoryEnabled: true,
      retentionDays: 90,
    },
  });
});
test("renders a restrained responsive assistant and settings", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Samson/ })).toBeVisible();
  await expect(page.getByRole("status").first()).toContainText(
    "Ready when you are",
  );
  await page.screenshot({
    path: "test-results/jarvis-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open settings" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Your name").fill("Samson");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status").last()).toContainText(
    "Preferences saved",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("Message JARVIS")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/jarvis-mobile.png",
    fullPage: true,
  });
});
test("streams real route responses through a test-only provider and persists history", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Message JARVIS").fill("Hello");
  await page.getByRole("button", { name: "Send command" }).click();
  await expect(page.getByLabel("Latest response")).toContainText(
    "Ready to help",
  );
  await page.reload();
  await expect(page.getByLabel("Latest response")).toContainText(
    "Ready to help",
  );
  await page.getByRole("button", { name: /Conversation/ }).click();
  await expect(page.getByLabel("Conversation history")).toContainText("Hello");
});
test("interrupts generation and preserves partial output", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status").first()).toContainText(
    "Ready when you are",
  );
  await page.getByLabel("Message JARVIS").fill("slow response");
  await page.getByRole("button", { name: "Send command" }).click();
  await expect(page.getByLabel("Latest response")).toContainText(
    "Working on it.",
  );
  await page
    .getByRole("button", { name: "Stop response", exact: true })
    .click();
  await expect(page.getByRole("status").first()).toContainText(
    "Ready when you are",
  );
  await page.waitForTimeout(500);
  await expect(page.getByLabel("Latest response")).not.toContainText(
    "Finished.",
  );
});
test("manages memory and tasks without an AI connection", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "Privacy", exact: true }).click();
  await page.getByLabel("New memory").fill("An authorized local note");
  await page.getByRole("button", { name: "Save memory", exact: true }).click();
  await expect(page.getByText("An authorized local note")).toBeVisible();
  await page.getByRole("button", { name: "Intelligence", exact: true }).click();
  await page.getByLabel("New task").fill("Review launch checklist");
  await page.getByRole("button", { name: "Create task", exact: true }).click();
  await expect(page.getByText("Review launch checklist")).toBeVisible();
  await page
    .getByRole("button", { name: "Delete Review launch checklist" })
    .click();
  await expect(page.getByText("Delete this task permanently?")).toBeVisible();
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await expect(page.getByText("Review launch checklist")).toBeVisible();
});
test("reports voice configuration failures without losing text", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).click();
  await page.getByRole("button", { name: "Voice", exact: true }).click();
  await page
    .getByRole("button", { name: "Preview saved voice settings" })
    .click();
  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(page.getByText(/Configure Fish Audio key/)).toBeVisible();
  await expect(page.getByRole("status").first()).not.toContainText("Speaking");
});
test("guards against cross-site mutations", async ({ request }) => {
  const r = await request.post("/api/tools", {
    headers: { Origin: "https://untrusted.example" },
    data: { name: "create_task", args: { title: "Should never save" } },
  });
  expect(r.status()).toBe(403);
});

test("records a microphone turn and submits the recognized command once", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["microphone"]);
  let transcriptions = 0;
  await page.route("**/api/transcribe", async (route) => {
    transcriptions++;
    expect(route.request().postDataBuffer()!.length).toBeGreaterThan(100);
    await route.fulfill({ json: { text: "A recognized voice command" } });
  });
  await page.goto("/");
  await expect(page.getByRole("status").first()).toContainText(
    "Ready when you are",
  );
  await page.getByRole("button", { name: "Start voice command" }).click();
  await expect(page.getByRole("status").first()).toContainText(
    "Listening to you",
  );
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Finish recording" }).click();
  await expect(page.getByLabel("Latest response")).toContainText(
    "Ready to help",
  );
  expect(transcriptions).toBe(1);
  await page.getByRole("button", { name: /Conversation/ }).click();
  await expect(page.getByLabel("Conversation history")).toContainText(
    "A recognized voice command",
  );
});

test("enters speaking only during audio playback and interrupts the active queue", async ({
  page,
  request,
}) => {
  const current = await (await request.get("/api/settings")).json();
  await request.put("/api/settings", {
    data: { ...current, voiceEnabled: true },
  });
  const sampleRate = 16000;
  const bytes = Buffer.alloc(44 + sampleRate * 2 * 3);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  for (let i = 0; i < sampleRate * 3; i++)
    bytes.writeInt16LE(
      Math.round(Math.sin((i / sampleRate) * 2 * Math.PI * 220) * 5000),
      44 + i * 2,
    );
  await page.route("**/api/speech", (route) =>
    route.fulfill({ contentType: "audio/wav", body: bytes }),
  );
  await page.goto("/");
  await expect(page.getByRole("status").first()).toContainText(
    "Ready when you are",
  );
  await page.getByLabel("Message JARVIS").fill("Speak to me");
  await page.getByRole("button", { name: "Send command" }).click();
  await expect(page.getByRole("status").first()).toContainText("Speaking");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Resume", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("status").first()).not.toContainText("Speaking");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(page.getByRole("status").first()).toContainText("Speaking");
  await page
    .getByRole("button", { name: "Stop response", exact: true })
    .click();
  await expect(page.getByRole("status").first()).toContainText(
    "Ready when you are",
  );
  await page.waitForTimeout(400);
  await expect(page.getByRole("status").first()).not.toContainText("Speaking");
});
