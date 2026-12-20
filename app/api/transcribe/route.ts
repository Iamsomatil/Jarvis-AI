import { transcribe } from "@/lib/voice/fish-audio-client";
import { guard, failure, HttpError } from "@/lib/security/http";
export async function POST(req: Request) {
  try {
    guard(req, 20);
    if (Number(req.headers.get("content-length") ?? 0) > 8_000_000)
      throw new HttpError(413, "Recording too large (8 MB maximum).");
    const reader = req.body?.getReader();
    if (!reader) throw new HttpError(400, "Audio required.");
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 8_000_000) {
        await reader.cancel();
        throw new HttpError(413, "Recording too large (8 MB maximum).");
      }
      chunks.push(value);
    }
    const buffer = new Uint8Array(size);
    let n = 0;
    for (const c of chunks) {
      buffer.set(c, n);
      n += c.length;
    }
    const parsed = new Request(req.url, {
      method: "POST",
      headers: { "Content-Type": req.headers.get("content-type") ?? "" },
      body: buffer,
    });
    const form = await parsed.formData();
    const audio = form.get("audio");
    if (
      !(audio instanceof File) ||
      !audio.size ||
      !/^audio\/(webm|ogg|mp4|mpeg|wav)/.test(audio.type)
    )
      throw new HttpError(400, "A supported audio recording is required.");
    const language = String(form.get("language") ?? "en");
    if (language.length > 35) throw new HttpError(400, "Invalid language.");
    return Response.json(await transcribe(audio, language, req.signal));
  } catch (e) {
    return failure(e);
  }
}
