import { timingSafeEqual } from "node:crypto";
export const configKeys = Object.freeze([
  "XAI_API_KEY",
  "XAI_MODEL",
  "XAI_ALLOWED_MODELS",
  "XAI_BASE_URL",
  "FISH_AUDIO_API_KEY",
  "FISH_AUDIO_VOICE_REFERENCE_ID",
  "FISH_AUDIO_TTS_MODEL",
  "FISH_AUDIO_STT_MODEL",
]);
export function validateStartup(value) {
  if (
    !value ||
    !/^[a-f0-9]{64}$/.test(value.token) ||
    typeof value.database !== "string" ||
    !value.database.startsWith("/") ||
    !value.config ||
    typeof value.config !== "object" ||
    Array.isArray(value.config)
  )
    throw Error("Invalid desktop startup configuration");
  for (const [key, val] of Object.entries(value.config)) {
    if (
      !configKeys.includes(key) ||
      typeof val !== "string" ||
      val.length > 8192 ||
      /[\r\n\0]/.test(val)
    )
      throw Error("Unsupported desktop configuration");
  }
  return value;
}
export function authorized(req, token, port) {
  if (
    req.headers.host !== `127.0.0.1:${port}` ||
    (req.headers.origin && req.headers.origin !== `http://127.0.0.1:${port}`) ||
    req.headers["sec-fetch-site"] === "cross-site"
  )
    return false;
  const cookies = (req.headers.cookie || "").split(";").map((s) => s.trim());
  const candidate =
    cookies.find((s) => s.startsWith("jarvis_session="))?.slice(15) || "";
  const a = Buffer.from(candidate),
    b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function nativeInput(name, args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return false;
  if (name === "open_finder" || name === "open_documents")
    return Object.keys(args).length === 0;
  return (
    name === "launch_application" &&
    Object.keys(args).length === 1 &&
    [
      "com.apple.finder",
      "com.apple.Safari",
      "com.apple.TextEdit",
      "com.apple.calculator",
      "com.apple.Notes",
    ].includes(args.bundleId)
  );
}
