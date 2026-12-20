import { z } from "zod";
import { executeTool } from "@/lib/tools/registry";
import { guard, jsonBody, failure } from "@/lib/security/http";
export async function POST(req: Request) {
  try {
    guard(req);
    const b = await jsonBody(
      req,
      z
        .object({
          name: z.string().max(60),
          args: z.record(z.string(), z.unknown()),
        })
        .strict(),
    );
    return Response.json({ result: await executeTool(b.name, b.args) });
  } catch (e) {
    return failure(e);
  }
}
