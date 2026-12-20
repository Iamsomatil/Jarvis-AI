import "server-only";
import { z } from "zod";
const schema = z.object({
  XAI_API_KEY: z.string().default(""),
  XAI_MODEL: z.string().default(""),
  XAI_ALLOWED_MODELS: z.string().default(""),
  XAI_BASE_URL: z.url().default("https://api.grok.com/v1"),
  FISH_AUDIO_API_KEY: z.string().default(""),
  FISH_AUDIO_VOICE_REFERENCE_ID: z.string().default(""),
  FISH_AUDIO_TTS_MODEL: z
    .enum([
      "",
      "s1",
      "s2-pro",
      "s2.1-pro",
      "s2.1-pro-free",
      "drama-3",
      "s3-pro",
      "s3-pro-free",
    ])
    .default(""),
  FISH_AUDIO_STT_MODEL: z
    .enum(["", "transcribe-1-pro", "transcribe-2-pro"])
    .default(""),
  DATABASE_URL: z
    .string()
    .startsWith("file:")
    .default("file:./data/jarvis.sqlite"),
});
export const env = schema.parse(process.env);
export const models = [
  ...new Set(
    [env.XAI_MODEL, ...env.XAI_ALLOWED_MODELS.split(",")]
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];
export const missing = Object.entries(env)
  .filter(([k, v]) => !v && !["XAI_ALLOWED_MODELS"].includes(k))
  .map(([k]) => k);
export const grokReady = !!(env.XAI_API_KEY && env.XAI_MODEL);
export const ttsReady = !!(
  env.FISH_AUDIO_API_KEY &&
  env.FISH_AUDIO_TTS_MODEL &&
  env.FISH_AUDIO_VOICE_REFERENCE_ID
);
export const sttReady = !!(env.FISH_AUDIO_API_KEY && env.FISH_AUDIO_STT_MODEL);
export function redact(text: string) {
  let out = text
    .replace(/(?:sk-|sk_|ek-fish-)[\w-]+/g, "[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]");
  for (const s of [env.XAI_API_KEY, env.FISH_AUDIO_API_KEY])
    if (s) out = out.replaceAll(s, "[REDACTED]");
  return out;
}

export const configurationLocation =
  process.env.JARVIS_DESKTOP === "1"
    ? "JARVIS → Desktop Configuration"
    : ".env.local";
