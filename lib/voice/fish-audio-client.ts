import {
  env,
  ttsReady,
  sttReady,
  configurationLocation,
} from "@/lib/config/env";
import { serviceStatus } from "@/lib/ai/grok-client";
import { HttpError } from "@/lib/security/http";
import { metric } from "@/lib/memory/db";
async function request(path: string, init: RequestInit, signal: AbortSignal) {
  const start = performance.now();
  let response: Response;
  try {
    response = await fetch("https://api.fish.audio/v1/" + path, {
      ...init,
      signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    });
  } catch {
    metric("fish_" + path + "_error", 0);
    serviceStatus.fish.lastError = "Fish Audio connection failed or timed out.";
    throw new HttpError(502, serviceStatus.fish.lastError);
  }
  if (!response.ok) {
    const message =
      response.status === 429
        ? "Fish Audio rate limit reached. Please retry shortly."
        : response.status === 401 || response.status === 403
          ? "Fish Audio rejected the configured credentials or voice access."
          : "Fish Audio could not process the request. Check model and voice configuration.";
    metric("fish_" + path + "_error", 0);
    serviceStatus.fish.lastError = message;
    await response.body?.cancel();
    throw new HttpError(response.status === 429 ? 429 : 502, message);
  }
  serviceStatus.fish = {
    verifiedAt: new Date().toISOString(),
    lastError: null,
  };
  metric("fish_" + path + "_headers", performance.now() - start);
  return response;
}
export async function synthesize(
  text: string,
  speed: number,
  signal: AbortSignal,
) {
  if (!ttsReady)
    throw new HttpError(
      503,
      `Configure Fish Audio key, voice reference ID and TTS model in ${configurationLocation}.`,
    );
  return request(
    "tts",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.FISH_AUDIO_API_KEY}`,
        "Content-Type": "application/json",
        model: env.FISH_AUDIO_TTS_MODEL,
      },
      body: JSON.stringify({
        text,
        reference_id: env.FISH_AUDIO_VOICE_REFERENCE_ID,
        format: "mp3",
        latency: "balanced",
        prosody: { speed, volume: 0 },
      }),
    },
    signal,
  );
}
export async function transcribe(
  audio: File,
  language: string,
  signal: AbortSignal,
) {
  if (!sttReady)
    throw new HttpError(
      503,
      `Configure FISH_AUDIO_API_KEY and FISH_AUDIO_STT_MODEL in ${configurationLocation}.`,
    );
  const form = new FormData();
  form.set("audio", audio);
  form.set("language", language);
  form.set("ignore_timestamps", "true");
  if (env.FISH_AUDIO_STT_MODEL.includes("pro")) {
    form.set("diarize", "false");
    form.set("tag_audio_events", "false");
  }
  const start = performance.now();
  const response = await request(
    "asr",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.FISH_AUDIO_API_KEY}`,
        model: env.FISH_AUDIO_STT_MODEL,
      },
      body: form,
    },
    signal,
  );
  const result = await response.json();
  if (typeof result.text !== "string")
    throw new HttpError(502, "Transcription returned no text.");
  metric("transcription", performance.now() - start);
  return { text: result.text.replace(/<\|speaker:\d+\|>/g, "").trim() };
}
