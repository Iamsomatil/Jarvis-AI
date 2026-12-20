import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  stateOf,
  initialMachine,
  machineReducer,
} from "@/lib/assistant-machine";
import { splitSpeech } from "@/lib/voice/sentences";
import { readEvents } from "@/lib/sse";
import * as store from "@/lib/memory/db";
import { executeTool } from "@/lib/tools/registry";
import { redact } from "@/lib/config/env";
import { defaultSettings, settingsSchema } from "@/lib/config/settings";
import { jsonBody, guard } from "@/lib/security/http";
import { generate } from "@/lib/ai/grok-client";
import { synthesize, transcribe } from "@/lib/voice/fish-audio-client";
const message = {
  id: crypto.randomUUID(),
  role: "user" as const,
  content: "Hello",
  status: "complete" as const,
  createdAt: new Date().toISOString(),
};
beforeEach(() => {
  store.db.exec(
    "DELETE FROM messages;DELETE FROM memories;DELETE FROM tasks;DELETE FROM confirmations;DELETE FROM metrics;DELETE FROM settings;",
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.reject(Error("Unexpected network request blocked in tests.")),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());
describe("assistant coordination", () => {
  it("starts initializing, then enters standby", () => {
    expect(stateOf(initialMachine)).toBe("INITIALIZING");
    expect(stateOf(machineReducer(initialMachine, { ready: true }))).toBe(
      "STANDBY",
    );
  });
  it("only speaks while audio really plays", () => {
    const m = { ...initialMachine, ready: true, generating: true };
    expect(stateOf(m)).toBe("THINKING");
    expect(stateOf({ ...m, playing: true })).toBe("SPEAKING");
    expect(stateOf({ ...m, listening: true, playing: false })).toBe(
      "LISTENING",
    );
  });
  it("reset clears a generation and error", () => {
    expect(
      stateOf(
        machineReducer(
          { ...initialMachine, ready: true, error: true, playing: true },
          "reset",
        ),
      ),
    ).toBe("STANDBY");
  });
  it("handles offline before all other activity", () => {
    expect(
      stateOf({ ...initialMachine, ready: true, online: false, playing: true }),
    ).toBe("OFFLINE");
  });
});
describe("speech segmentation", () => {
  it("retains incomplete sentences", () => {
    expect(splitSpeech("Hello Samson. Let us")).toEqual({
      segments: ["Hello Samson."],
      rest: "Let us",
    });
  });
  it("flushes the final fragment", () => {
    expect(splitSpeech("Ready", true)).toEqual({
      segments: ["Ready"],
      rest: "",
    });
  });
  it("bounds unpunctuated segments without dropping text", () => {
    const input = "word ".repeat(100);
    const r = splitSpeech(input, true);
    expect(r.segments.join(" ").replace(/\s/g, "")).toBe(
      input.replace(/\s/g, ""),
    );
    expect(r.segments.every((s) => s.length <= 300)).toBe(true);
  });
});
describe("SQLite and tool permissions", () => {
  it("persists messages and preserves statuses", () => {
    store.saveMessage({ ...message, status: "interrupted" });
    expect(store.messages()[0]).toMatchObject({
      content: "Hello",
      status: "interrupted",
    });
  });
  it("redacts configured secrets", () => {
    store.saveMessage({
      ...message,
      content: "test-key-never-real sk-abcdef123456",
    });
    expect(store.messages()[0].content).not.toContain("test-key-never-real");
    expect(redact("Bearer abc")).toBe("Bearer [REDACTED]");
  });
  it("retrieves relevant memory and honors memory opt-out", () => {
    store.addMemory("project", "Build the orbital interface");
    expect(store.relevantMemories("orbital")).toHaveLength(1);
    store.saveSettings({ ...defaultSettings, memoryEnabled: false });
    expect(store.relevantMemories("orbital")).toEqual([]);
    expect(() => store.addMemory("note", "hidden")).toThrow();
  });
  it("requires a server-owned confirmation before deletion", () => {
    const task = store.addTask("Review release");
    const r = executeTool("delete_task", { id: task.id }) as {
      confirmation: { id: string };
    };
    expect(store.tasks()).toHaveLength(1);
    const c = store.consumeConfirmation(r.confirmation.id)!;
    expect(executeTool(c.name, c.args, true)).toEqual({ deleted: true });
    expect(store.tasks()).toHaveLength(0);
    expect(store.consumeConfirmation(c.id)).toBeNull();
  });
  it("rejects expired confirmations", () => {
    const c = store.pending("delete_task", { id: crypto.randomUUID() });
    store.db
      .prepare("UPDATE confirmations SET expiresAt=0 WHERE id=?")
      .run(c.id);
    expect(store.consumeConfirmation(c.id)).toBeNull();
  });
  it("rejects unknown tools and malformed IDs", () => {
    expect(executeTool("shell", { cmd: "ls" })).toHaveProperty("error");
    expect(executeTool("delete_task", { id: "bad" })).toHaveProperty("error");
    expect(
      executeTool("delete_task", { id: crypto.randomUUID(), confirmed: true }),
    ).toHaveProperty("error");
  });
  it("creates notes and completes tasks", () => {
    executeTool("create_note", { content: "Remember to test voice" });
    const t = executeTool("create_task", { title: "Test voice" }) as {
      id: string;
    };
    expect(executeTool("complete_task", { id: t.id })).toEqual({
      updated: true,
    });
    expect(store.tasks()[0].completed).toBe(1);
    expect(store.memories()[0].content).toContain("test voice");
  });
  it("prunes retained history", () => {
    store.saveMessage({ ...message, createdAt: "2000-01-01T00:00:00.000Z" });
    expect(store.messages()).toHaveLength(0);
  });
  it("edits and deletes memories", () => {
    const m = store.addMemory("note", "One");
    expect(store.editMemory(m.id, "Two")).toBe(true);
    expect(store.memories()[0].content).toBe("Two");
    expect(store.deleteMemory(m.id)).toBe(true);
  });
});
describe("request boundaries", () => {
  it("rejects invalid timezones and unexpected settings", () => {
    expect(settingsSchema.safeParse({ timeZone: "Moon/Here" }).success).toBe(
      false,
    );
    expect(settingsSchema.safeParse({ apiKey: "secret" }).success).toBe(false);
  });
  it("blocks cross-site access", () => {
    expect(() =>
      guard(
        new Request("http://localhost/api/tools", {
          headers: { origin: "https://evil.test" },
        }),
      ),
    ).toThrow("Cross-origin");
  });
  it("limits streamed request size even without content length", async () => {
    const r = new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ value: "x".repeat(100) }),
    });
    await expect(jsonBody(r, settingsSchema, 20)).rejects.toThrow("large");
  });
});
describe("provider contracts with mocked transport", () => {
  it("parses fragmented SSE and ignores comments", async () => {
    const bytes = new TextEncoder().encode(
      ': heartbeat\n\nevent: delta\ndata: {"text":"héllo"}\n\n',
    );
    const events: unknown[] = [];
    await readEvents(
      new ReadableStream({
        start(c) {
          for (let i = 0; i < bytes.length; i += 3)
            c.enqueue(bytes.slice(i, i + 3));
          c.close();
        },
      }),
      (e, d) => events.push([e, d]),
    );
    expect(events).toEqual([["delta", { text: "héllo" }]]);
  });
  function providerStream(events: unknown[]) {
    return new Response(
      events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }
  it("streams Grok text using configured model without remote storage", async () => {
    const mock = vi.fn().mockResolvedValue(
      providerStream([
        { type: "response.output_text.delta", delta: "Good morning." },
        { type: "response.completed", response: { id: "r", output: [] } },
      ]),
    );
    vi.stubGlobal("fetch", mock);
    const events: unknown[] = [];
    await generate([message], new AbortController().signal, (e, d) =>
      events.push([e, d]),
    );
    expect(events).toContainEqual(["delta", { text: "Good morning." }]);
    const options = mock.mock.calls[0][1];
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      model: "test-model",
      store: false,
      stream: true,
    });
  });
  it("executes structured calls and returns the actual result to Grok", async () => {
    const call = {
      type: "function_call",
      id: "f",
      call_id: "c",
      name: "create_task",
      arguments: '{"title":"Ship tests"}',
    };
    const mock = vi
      .fn()
      .mockResolvedValueOnce(
        providerStream([
          { type: "response.output_item.done", item: call },
          { type: "response.completed", response: { id: "r", output: [call] } },
        ]),
      )
      .mockResolvedValueOnce(
        providerStream([
          { type: "response.output_text.delta", delta: "Task created." },
          { type: "response.completed", response: { id: "r2", output: [] } },
        ]),
      );
    vi.stubGlobal("fetch", mock);
    await generate([message], new AbortController().signal, () => {});
    expect(store.tasks()[0].title).toBe("Ship tests");
    const next = JSON.parse(mock.mock.calls[1][1].body);
    expect(
      next.input.some(
        (i: { type: string; output?: string }) =>
          i.type === "function_call_output" && i.output?.includes("Ship tests"),
      ),
    ).toBe(true);
  });
  it("rejects a truncated provider stream", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          providerStream([
            { type: "response.output_text.delta", delta: "Partial" },
          ]),
        ),
    );
    await expect(
      generate([message], new AbortController().signal, () => {}),
    ).rejects.toThrow("before completion");
  });
  it("sends separate Fish voice and model values", async () => {
    const mock = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2]), {
        headers: { "Content-Type": "audio/mpeg" },
      }),
    );
    vi.stubGlobal("fetch", mock);
    await synthesize("Hello", 1.2, new AbortController().signal);
    expect(mock.mock.calls[0][1].headers.model).toBe("s3-pro");
    expect(JSON.parse(mock.mock.calls[0][1].body)).toMatchObject({
      reference_id: "authorized-voice",
      prosody: { speed: 1.2 },
    });
  });
  it("uploads transcription as multipart with model in header", async () => {
    const mock = vi
      .fn()
      .mockResolvedValue(Response.json({ text: "Hello Samson" }));
    vi.stubGlobal("fetch", mock);
    expect(
      await transcribe(
        new File(["audio"], "voice.webm", { type: "audio/webm" }),
        "en",
        new AbortController().signal,
      ),
    ).toEqual({ text: "Hello Samson" });
    const options = mock.mock.calls[0][1];
    expect(options.headers.model).toBe("transcribe-2-pro");
    expect(options.body.get("audio")).toBeInstanceOf(File);
    expect(options.headers["Content-Type"]).toBeUndefined();
  });
  it("provides a safe error on synthesis failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("secret provider diagnostic", { status: 403 }),
        ),
    );
    await expect(
      synthesize("Hello", 1, new AbortController().signal),
    ).rejects.toThrow("rejected");
  });
  it("does not initiate an already cancelled turn", async () => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    const ac = new AbortController();
    ac.abort();
    await expect(generate([message], ac.signal, () => {})).rejects.toThrow();
    expect(mock).not.toHaveBeenCalled();
  });
});

it("validates settings before writing so invalid tool preferences cannot poison storage", () => {
  store.saveSettings({ ...defaultSettings, name: "Samson" });
  expect(() =>
    store.saveSettings({ ...defaultSettings, timeZone: "Invalid/Zone" }),
  ).toThrow();
  expect(store.getSettings().timeZone).toBe("Africa/Lagos");
});
