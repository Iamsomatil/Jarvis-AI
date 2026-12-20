import { afterEach, expect, it, vi } from "vitest";
import { executeTool } from "@/lib/tools/registry";
import { consumeConfirmation } from "@/lib/memory/db";
afterEach(() => {
  delete (globalThis as Record<string, unknown>).__jarvisNative;
  vi.restoreAllMocks();
});
it("native tools require confirmation and return verified asynchronous results", async () => {
  const host = vi.fn(async () => ({
    success: true,
    target: "com.apple.finder",
  }));
  (globalThis as Record<string, unknown>).__jarvisNative = host;
  const pending = executeTool("open_finder", {}) as {
    confirmation: { id: string };
  };
  expect(host).not.toHaveBeenCalled();
  const approved = consumeConfirmation(pending.confirmation.id)!;
  expect(await executeTool(approved.name, approved.args, true)).toEqual({
    success: true,
    target: "com.apple.finder",
  });
  expect(host).toHaveBeenCalledWith("open_finder", {});
  expect(consumeConfirmation(pending.confirmation.id)).toBeNull();
});
it("native tools fail closed on invalid inputs, missing hosts and rejected results", async () => {
  expect(
    await executeTool(
      "launch_application",
      { bundleId: "com.apple.Terminal" },
      true,
    ),
  ).toHaveProperty("error");
  expect(
    await executeTool("open_documents", { path: "/" }, true),
  ).toHaveProperty("error");
  expect(await executeTool("open_finder", {}, true)).toHaveProperty("error");
  (globalThis as Record<string, unknown>).__jarvisNative = vi.fn(async () => ({
    unexpected: true,
  }));
  expect(await executeTool("open_finder", {}, true)).toHaveProperty("error");
});
