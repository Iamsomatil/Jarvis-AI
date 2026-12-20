import { z } from "zod";
import { memories, addMemory, editMemory, deleteMemory } from "@/lib/memory/db";
import { guard, jsonBody, failure } from "@/lib/security/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    guard(req);
    return Response.json(memories());
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    guard(req);
    const b = await jsonBody(
      req,
      z
        .object({
          category: z.enum(["preference", "project", "personal", "note"]),
          content: z.string().trim().min(1).max(2000),
        })
        .strict(),
    );
    return Response.json(addMemory(b.category, b.content));
  } catch (e) {
    return failure(e);
  }
}
export async function PUT(req: Request) {
  try {
    guard(req);
    const b = await jsonBody(
      req,
      z
        .object({
          id: z.string().uuid(),
          content: z.string().trim().min(1).max(2000),
        })
        .strict(),
    );
    return Response.json({ updated: editMemory(b.id, b.content) });
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(req: Request) {
  try {
    guard(req);
    const b = await jsonBody(req, z.object({ id: z.string().uuid() }).strict());
    return Response.json({ deleted: deleteMemory(b.id) });
  } catch (e) {
    return failure(e);
  }
}
