import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { authorized, nativeInput, validateStartup } from "../security.mjs";
const token = randomBytes(32).toString("hex");
const req = (headers = {}) => ({
  headers: {
    host: "127.0.0.1:12345",
    cookie: `jarvis_session=${token}`,
    ...headers,
  },
});
test("local session requires token, exact host and same origin", () => {
  assert.equal(authorized(req(), token, 12345), true);
  for (const headers of [
    { cookie: "" },
    { cookie: "jarvis_session=wrong" },
    { host: "evil.example:12345" },
    { origin: "https://evil.example" },
    { "sec-fetch-site": "cross-site" },
  ])
    assert.equal(authorized(req(headers), token, 12345), false);
  assert.equal(
    authorized(req({ origin: "http://127.0.0.1:12345" }), token, 12345),
    true,
  );
});
test("startup config rejects environment injection and relative databases", () => {
  const good = {
    token,
    database: "/tmp/example.sqlite",
    config: { XAI_MODEL: "fixture-model" },
  };
  assert.deepEqual(validateStartup(good), good);
  for (const bad of [
    { ...good, token: "weak" },
    { ...good, database: "./data.sqlite" },
    { ...good, config: { NODE_OPTIONS: "--inspect" } },
    { ...good, config: { XAI_API_KEY: "line\nbreak" } },
  ])
    assert.throws(() => validateStartup(bad));
});
test("native registry admits exactly the three constrained operations", () => {
  assert.equal(nativeInput("open_finder", {}), true);
  assert.equal(nativeInput("open_documents", {}), true);
  assert.equal(
    nativeInput("launch_application", { bundleId: "com.apple.calculator" }),
    true,
  );
  for (const [name, args] of [
    ["shell", { command: "id" }],
    ["open_documents", { path: "/" }],
    ["launch_application", { bundleId: "com.apple.Terminal" }],
    ["open_finder", { script: "bad" }],
    ["launch_application", { bundleId: "com.apple.calculator", args: ["bad"] }],
  ])
    assert.equal(nativeInput(name, args), false);
});
