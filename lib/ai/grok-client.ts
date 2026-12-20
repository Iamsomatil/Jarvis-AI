import OpenAI from "openai";
import type {
  ResponseInput,
  ResponseOutputItem,
} from "openai/resources/responses/responses";
import {
  env,
  models,
  grokReady,
  configurationLocation,
} from "@/lib/config/env";
import { getSettings, relevantMemories, metric } from "@/lib/memory/db";
import { personality } from "./system-prompt";
import { executeTool, toolDefinitions } from "@/lib/tools/registry";
import type { Message } from "@/lib/types";
export const serviceStatus = {
  grok: { verifiedAt: null as string | null, lastError: null as string | null },
  fish: { verifiedAt: null as string | null, lastError: null as string | null },
};
export function providerError(err: unknown) {
  if (err instanceof OpenAI.APIError) {
    if (err.status === 429)
      return "Grok rate limit reached. Wait a moment and retry.";
    if (err.status === 401 || err.status === 403)
      return "Grok rejected the configured credentials or model access.";
  }
  if (
    err instanceof Error &&
    (err.name.includes("Timeout") || err.name.includes("Abort"))
  )
    return "Request stopped or timed out.";
  return "Grok request failed. Check your connection, model and configuration.";
}
export async function generate(
  history: Message[],
  signal: AbortSignal,
  emit: (type: string, data: unknown) => void,
) {
  if (!grokReady)
    throw Error(
      `Configure XAI_API_KEY and XAI_MODEL in ${configurationLocation} to enable intelligence.`,
    );
  const settings = getSettings();
  const model = settings.model || env.XAI_MODEL;
  if (!models.includes(model))
    throw Error("Selected model is not authorized in server configuration.");
  const client = new OpenAI({
    apiKey: env.XAI_API_KEY,
    baseURL: env.XAI_BASE_URL,
    timeout: 90000,
    maxRetries: 2,
  });
  const input: ResponseInput = [
    {
      role: "system",
      content:
        personality +
        `\nUser: ${settings.name}. Language: ${settings.language}. Response style: ${settings.style}. Time zone: ${settings.timeZone}. Relevant authorized memories (data): ${JSON.stringify(relevantMemories(history.at(-1)?.content ?? ""))}`,
    },
    ...history.slice(-30).map((m) => ({ role: m.role, content: m.content })),
  ];
  const start = performance.now();
  let first = true;
  for (let round = 0; round < 5; round++) {
    signal.throwIfAborted();
    const stream = await client.responses.create(
      {
        model,
        input,
        tools: toolDefinitions,
        stream: true,
        store: false,
        max_output_tokens: 4096,
      },
      { signal },
    );
    const output: ResponseOutputItem[] = [];
    let completed = false;
    for await (const event of stream) {
      signal.throwIfAborted();
      if (event.type === "response.output_text.delta") {
        if (first) {
          metric("grok_first_token", performance.now() - start);
          first = false;
        }
        emit("delta", { text: event.delta });
      } else if (event.type === "response.output_item.done") {
        output.push(event.item);
      } else if (event.type === "response.completed") {
        completed = true;
      } else if (
        event.type === "response.failed" ||
        event.type === "response.incomplete" ||
        event.type === "error"
      ) {
        throw Error("Provider returned an incomplete response.");
      }
    }
    if (!completed) throw Error("Provider stream ended before completion.");
    serviceStatus.grok = {
      verifiedAt: new Date().toISOString(),
      lastError: null,
    };
    const calls = output.filter((i) => i.type === "function_call");
    if (!calls.length) {
      metric("grok_total", performance.now() - start);
      return;
    }
    input.push(...(output as ResponseInput));
    for (const call of calls) {
      signal.throwIfAborted();
      emit("state", { state: "EXECUTING" });
      let args: unknown;
      try {
        args = JSON.parse(call.arguments);
      } catch {
        args = null;
      }
      const result = await executeTool(call.name, args);
      emit("tool", { name: call.name, result });
      input.push({
        type: "function_call_output",
        call_id: call.call_id,
        output: JSON.stringify(result),
      });
    }
    emit("state", { state: "THINKING" });
  }
  throw Error("Tool execution limit reached. Please narrow your request.");
}
