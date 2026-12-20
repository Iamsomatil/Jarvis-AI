import "server-only";
type NativeResult = { success: boolean; target: string };
type NativeHost = (
  name: string,
  args: Record<string, unknown>,
) => Promise<NativeResult>;
export function executeNative(name: string, args: Record<string, unknown>) {
  const host = (
    globalThis as typeof globalThis & { __jarvisNative?: NativeHost }
  ).__jarvisNative;
  if (!host)
    throw Error("Native tools require the JARVIS desktop application.");
  return host(name, args);
}
export function nativeAvailable() {
  return (
    typeof (globalThis as typeof globalThis & { __jarvisNative?: NativeHost })
      .__jarvisNative === "function"
  );
}
