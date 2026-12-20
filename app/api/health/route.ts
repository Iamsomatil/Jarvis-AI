import {
  grokReady,
  ttsReady,
  sttReady,
  missing,
  models,
} from "@/lib/config/env";
import { serviceStatus } from "@/lib/ai/grok-client";
import { guard, failure } from "@/lib/security/http";
import { metrics } from "@/lib/memory/db";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    guard(req, 120);
    return Response.json({
      grok: { configured: grokReady, ...serviceStatus.grok },
      fish: { configured: ttsReady && sttReady, ...serviceStatus.fish },
      ttsConfigured: ttsReady,
      sttConfigured: sttReady,
      missing,
      models,
      version: "1.0.0",
      desktop: process.env.JARVIS_DESKTOP === "1",
      metrics: metrics(),
    });
  } catch (e) {
    return failure(e);
  }
}
