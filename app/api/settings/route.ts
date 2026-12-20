import { getSettings, saveSettings } from "@/lib/memory/db";
import { settingsSchema } from "@/lib/config/settings";
import { guard, jsonBody, failure, HttpError } from "@/lib/security/http";
import { models } from "@/lib/config/env";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    guard(req, 120);
    return Response.json(getSettings());
  } catch (e) {
    return failure(e);
  }
}
export async function PUT(req: Request) {
  try {
    guard(req);
    const s = await jsonBody(req, settingsSchema);
    if (s.model && !models.includes(s.model))
      throw new HttpError(400, "Model is not in XAI_ALLOWED_MODELS.");
    return Response.json(saveSettings(s));
  } catch (e) {
    return failure(e);
  }
}
