// Packaged production entry point. No credentials on argv, disk, URLs, or stdout.
import http from "node:http";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { authorized, validateStartup, nativeInput } from "./security.mjs";
const send = (value) => process.stdout.write(JSON.stringify(value) + "\n");
// Next/provider output can contain arbitrary upstream errors; never persist or forward it.
console.log = console.info = console.warn = console.error = () => {};
let server,
  app,
  shuttingDown = false;
const pending = new Map();
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
const initial = new Promise((resolve, reject) => {
  const deadline = setTimeout(
    () => reject(Error("Startup handshake timed out")),
    10000,
  );
  lines.once("line", (line) => {
    clearTimeout(deadline);
    try {
      resolve(validateStartup(JSON.parse(line)));
    } catch {
      reject(Error("Invalid startup handshake"));
    }
  });
});
lines.on("line", (line) => {
  if (line.length > 65536) return;
  try {
    const msg = JSON.parse(line);
    if (msg.type !== "native_result" || typeof msg.id !== "string") return;
    const entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    clearTimeout(entry.timer);
    if (
      msg.ok === true &&
      typeof msg.target === "string" &&
      msg.target.length < 256
    )
      entry.resolve({ success: true, target: msg.target });
    else entry.reject(Error("Native action was declined or unavailable"));
  } catch {
    /* Fail closed; no raw input in logs. */
  }
});
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const entry of pending.values()) {
    clearTimeout(entry.timer);
    entry.reject(Error("Desktop closed"));
  }
  pending.clear();
  const deadline = setTimeout(() => process.exit(0), 2500);
  deadline.unref();
  server?.closeAllConnections();
  if (server) await new Promise((resolve) => server.close(resolve));
  await app?.close();
  process.exit(0);
}
lines.on("close", shutdown); // Parent death closes the private pipe: no orphan backend.
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
try {
  const { token, config, database } = await initial;
  Object.assign(process.env, config, {
    NODE_ENV: "production",
    JARVIS_DESKTOP: "1",
    DATABASE_URL: `file:${database}`,
    NEXT_TELEMETRY_DISABLED: "1",
  });
  globalThis.__jarvisNative = (name, args) =>
    new Promise((resolve, reject) => {
      if (shuttingDown || !nativeInput(name, args) || pending.size >= 4)
        return reject(Error("Native operation unavailable"));
      const id = randomUUID();
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error("Native action timed out"));
      }, 90000);
      pending.set(id, { resolve, reject, timer });
      send({ type: "native", id, name, args });
    });
  const dir = dirname(fileURLToPath(import.meta.url));
  process.chdir(dir);
  const nextConfig = JSON.parse(
    readFileSync(join(dir, ".next/required-server-files.json"), "utf8"),
  ).config;
  // The signed bundle is immutable. Keep ISR/route promotion caches in memory.
  nextConfig.experimental = {
    ...nextConfig.experimental,
    isrFlushToDisk: false,
  };
  // Use the traced production server directly, behind our authenticated HTTP gate.
  // The generated standalone server.js is deliberately not started (it binds its own port).
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(nextConfig);
  const { default: next } = await import("next");
  server = http.createServer();
  server.on("upgrade", (_req, socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  app = next({
    dev: false,
    dir,
    hostname: "127.0.0.1",
    port,
    httpServer: server,
    conf: nextConfig,
    quiet: true,
  });
  await app.prepare();
  const handle = app.getRequestHandler();
  server.on("request", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!authorized(req, token, port)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    if (req.url === "/desktop-health") {
      res.setHeader("Content-Type", "application/json");
      res.end('{"ready":true}');
      return;
    }
    Promise.resolve(handle(req, res)).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  send({ type: "ready", port });
} catch {
  send({
    type: "fatal",
    message:
      "The local backend could not start. Rebuild JARVIS or check Desktop Configuration.",
  });
  await shutdown();
}
