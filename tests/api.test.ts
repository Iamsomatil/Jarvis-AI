import { it, expect, vi, afterEach } from "vitest";
import { POST as confirm } from "@/app/api/confirmations/route";
import { POST as tools } from "@/app/api/tools/route";
import { POST as chat } from "@/app/api/chat/route";
import { POST as speech } from "@/app/api/speech/route";
import { POST as transcribe } from "@/app/api/transcribe/route";
import * as db from "@/lib/memory/db";
function request(path: string, body: unknown) {
  return new Request("http://localhost/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});
it("does not accept forged confirmation payloads", async () => {
  const task = db.addTask("Must keep");
  const r = await tools(
    request("tools", {
      name: "delete_task",
      args: { id: task.id },
      confirmed: true,
    }),
  );
  expect(r.status).toBe(400);
  expect(db.tasks().some((t) => t.id === task.id)).toBe(true);
  const forged = await confirm(
    request("confirmations", { id: crypto.randomUUID(), approve: true }),
  );
  expect(forged.status).toBe(410);
});
it("only uses the exact server-stored arguments on confirmation", async () => {
  const task = db.addTask("Delete me");
  const r = await tools(
    request("tools", { name: "delete_task", args: { id: task.id } }),
  );
  const pending = (await r.json()).result.confirmation;
  const confirmed = await confirm(
    request("confirmations", { id: pending.id, approve: true }),
  );
  expect(await confirmed.json()).toEqual({ result: { deleted: true } });
  expect(
    (await confirm(request("confirmations", { id: pending.id, approve: true })))
      .status,
  ).toBe(410);
});
it("validates chat input before contacting a provider", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const r = await chat(
    request("chat", { id: crypto.randomUUID(), text: "", role: "system" }),
  );
  expect(r.status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
});
it("rejects invalid speech speed", async () => {
  expect(
    (await speech(request("speech", { text: "Hello", speed: 10 }))).status,
  ).toBe(400);
});
it("rejects unsupported recording types", async () => {
  const form = new FormData();
  form.set("audio", new File(["text"], "bad.txt", { type: "text/plain" }));
  const r = await transcribe(
    new Request("http://localhost/api/transcribe", {
      method: "POST",
      body: form,
    }),
  );
  expect(r.status).toBe(400);
});
it("reports missing credentials clearly, without contacting a provider", async () => {
  vi.stubEnv("XAI_API_KEY", "");
  vi.resetModules();
  const { POST } = await import("@/app/api/chat/route");
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const r = await POST(
    request("chat", { id: crypto.randomUUID(), text: "Hello" }),
  );
  expect(r.status).toBe(503);
  expect((await r.json()).error).toContain("XAI_API_KEY");
  expect(fetcher).not.toHaveBeenCalled();
});

it("does not restore an in-flight reply after history is cleared", async () => {
  db.clearHistory();
  let provider!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            provider = c;
            c.enqueue(
              encoder.encode(
                "data: " +
                  JSON.stringify({
                    type: "response.output_text.delta",
                    delta: "Partial reply",
                  }) +
                  "\n\n",
              ),
            );
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
    ),
  );
  const response = await chat(
    request("chat", {
      id: crypto.randomUUID(),
      text: "Test clear during response",
    }),
  );
  expect(response.status).toBe(200);
  const reader = response.body!.getReader();
  let seen = "";
  while (!seen.includes("Partial reply")) {
    const { value } = await reader.read();
    seen += new TextDecoder().decode(value);
  }
  db.clearHistory();
  provider.enqueue(
    encoder.encode(
      "data: " +
        JSON.stringify({
          type: "response.completed",
          response: { id: "r", output: [] },
        }) +
        "\n\n",
    ),
  );
  provider.close();
  while (!(await reader.read()).done) {}
  expect(db.messages()).toEqual([]);
});
