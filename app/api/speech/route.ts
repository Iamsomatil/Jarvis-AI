import { z } from "zod";
import { synthesize } from "@/lib/voice/fish-audio-client";
import { guard, jsonBody, failure } from "@/lib/security/http";
export async function POST(req: Request) {
  try {
    guard(req, 120);
    const b = await jsonBody(
      req,
      z
        .object({
          text: z.string().trim().min(1).max(3000),
          speed: z.number().min(0.7).max(1.5),
        })
        .strict(),
    );
    const r = await synthesize(b.text, b.speed, req.signal);
    return new Response(r.body, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
