import { z } from "zod";
import { consumeConfirmation, saveMessage } from "@/lib/memory/db";
import { executeTool } from "@/lib/tools/registry";
import { guard, jsonBody, failure, HttpError } from "@/lib/security/http";
export async function POST(req: Request) {
  try {
    guard(req);
    const b = await jsonBody(
      req,
      z.object({ id: z.string().uuid(), approve: z.boolean() }).strict(),
    );
    const c = consumeConfirmation(b.id);
    if (!c) throw new HttpError(410, "Confirmation expired or already used.");
    const result = b.approve
      ? await executeTool(c.name, c.args, true)
      : { cancelled: true };
    saveMessage({
      id: crypto.randomUUID(),
      role: "assistant",
      content: `${b.approve ? "Action result" : "Action cancelled"}: ${JSON.stringify(result)}`,
      status: "complete",
      createdAt: new Date().toISOString(),
    });
    return Response.json({ result });
  } catch (e) {
    return failure(e);
  }
}
