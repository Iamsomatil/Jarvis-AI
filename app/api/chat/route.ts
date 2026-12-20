import { z } from "zod";
import { guard, jsonBody, failure, HttpError } from "@/lib/security/http";
import { generate, providerError, serviceStatus } from "@/lib/ai/grok-client";
import { grokReady } from "@/lib/config/env";
import { messages, saveMessage, metric, historyVersion } from "@/lib/memory/db";
import type { Message } from "@/lib/types";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
let active = false;
export async function POST(req: Request) {
  try {
    guard(req, 20);
    const body = await jsonBody(
      req,
      z
        .object({
          id: z.string().uuid(),
          text: z.string().trim().min(1).max(8000),
        })
        .strict(),
    );
    if (!grokReady)
      throw new HttpError(
        503,
        "Add XAI_API_KEY and XAI_MODEL to .env.local, then restart JARVIS.",
      );
    if (active)
      throw new HttpError(
        409,
        "Another response is still finishing. Please retry shortly.",
      );
    if (messages().some((m) => m.id === body.id))
      throw new HttpError(409, "This command has already been submitted.");
    const user: Message = {
      id: body.id,
      role: "user",
      content: body.text,
      status: "complete",
      createdAt: new Date().toISOString(),
    };
    const history = messages().slice(-30);
    while (history.reduce((sum, m) => sum + m.content.length, 0) > 40000)
      history.shift();
    const revision = historyVersion();
    history.push(user);
    saveMessage(user);
    active = true;
    const controller = new AbortController();
    req.signal.addEventListener("abort", () => controller.abort(), {
      once: true,
    });
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(180000),
    ]);
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(out) {
        let text = "";
        let status: Message["status"] = "complete";
        let closed = false;
        const start = performance.now();
        const emit = (event: string, data: unknown) => {
          if (closed || signal.aborted) return;
          if (event === "delta") text += (data as { text: string }).text;
          try {
            out.enqueue(
              encoder.encode(
                `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
              ),
            );
          } catch {
            closed = true;
            controller.abort();
          }
        };
        const heartbeat = setInterval(() => {
          if (!closed && !signal.aborted)
            try {
              out.enqueue(encoder.encode(": heartbeat\n\n"));
            } catch {
              controller.abort();
            }
        }, 15000);
        try {
          emit("start", { id: body.id });
          await generate(history, signal, emit);
          emit("done", { id: body.id });
        } catch (err) {
          status = signal.aborted ? "interrupted" : "error";
          const error = providerError(err);
          serviceStatus.grok.lastError = error;
          emit("error", { error });
          metric("api_error", 0);
        } finally {
          clearInterval(heartbeat);
          if (text && revision === historyVersion())
            saveMessage({
              id: body.id + "-reply",
              role: "assistant",
              content: text,
              status,
              createdAt: new Date().toISOString(),
            });
          metric("end_to_end", performance.now() - start);
          active = false;
          closed = true;
          try {
            out.close();
          } catch {}
        }
      },
      cancel() {
        controller.abort();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
