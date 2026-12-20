import { messages, clearHistory } from "@/lib/memory/db";
import { guard, failure } from "@/lib/security/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    guard(req, 120);
    return Response.json(messages());
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(req: Request) {
  try {
    guard(req);
    clearHistory();
    return Response.json({ cleared: true });
  } catch (e) {
    return failure(e);
  }
}
