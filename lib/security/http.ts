import { z } from "zod";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const buckets = new Map<string, { count: number; reset: number }>();
export function guard(req: Request, limit = 60) {
  const url = new URL(req.url);
  const origin = req.headers.get("origin");
  const host = req.headers.get("host") ?? url.host;
  if (
    req.headers.get("sec-fetch-site") === "cross-site" ||
    (origin && new URL(origin).host !== host)
  )
    throw new HttpError(403, "Cross-origin requests are blocked.");
  // Single-user local app: one process-wide bucket per route, independent of spoofable proxy headers.
  const key = url.pathname;
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) {
    b = { count: 0, reset: now + 60000 };
    buckets.set(key, b);
  }
  if (++b.count > limit)
    throw new HttpError(429, "Too many requests. Try again in a minute.");
}
export async function jsonBody<T>(
  req: Request,
  schema: z.ZodType<T>,
  max = 16384,
): Promise<T> {
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body required.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new HttpError(413, "Request is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  try {
    return schema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    throw new HttpError(400, "Invalid request fields.");
  }
}
export function failure(err: unknown) {
  if (err instanceof HttpError)
    return Response.json({ error: err.message }, { status: err.status });
  if (err instanceof z.ZodError)
    return Response.json({ error: "Invalid input." }, { status: 400 });
  return Response.json(
    {
      error:
        "The request could not be completed. Check configuration and try again.",
    },
    { status: 500 },
  );
}
