import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { env, redact } from "@/lib/config/env";
import {
  defaultSettings,
  settingsSchema,
  type Settings,
} from "@/lib/config/settings";
import type { Message, Memory, Task, Confirmation } from "@/lib/types";
const path = resolve(env.DATABASE_URL.slice(5));
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
const globalDb = globalThis as unknown as {
  jarvisDb?: DatabaseSync;
  jarvisHistoryVersion?: number;
};
export const db = globalDb.jarvisDb ?? new DatabaseSync(path);
globalDb.jarvisDb = db;
chmodSync(path, 0o600);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,role TEXT NOT NULL,content TEXT NOT NULL,status TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS memories(id TEXT PRIMARY KEY,category TEXT NOT NULL,content TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,title TEXT NOT NULL,completed INTEGER DEFAULT 0,createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS confirmations(id TEXT PRIMARY KEY,name TEXT NOT NULL,args TEXT NOT NULL,expiresAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS metrics(id INTEGER PRIMARY KEY, name TEXT,ms REAL,createdAt TEXT);`);
export function getSettings(): Settings {
  const row = db.prepare("SELECT value FROM settings WHERE id=1").get() as
    { value: string } | undefined;
  return row ? settingsSchema.parse(JSON.parse(row.value)) : defaultSettings;
}
export function saveSettings(value: Settings) {
  const validated = settingsSchema.parse(value);
  db.prepare(
    "INSERT INTO settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
  ).run(redact(JSON.stringify(validated)));
  return getSettings();
}
export function prune() {
  db.prepare("DELETE FROM messages WHERE createdAt < ?").run(
    new Date(Date.now() - getSettings().retentionDays * 86400000).toISOString(),
  );
  db.prepare("DELETE FROM confirmations WHERE expiresAt < ?").run(Date.now());
}
export function messages(): Message[] {
  prune();
  return db
    .prepare(
      "SELECT id,role,content,status,createdAt FROM (SELECT *,rowid AS seq FROM messages ORDER BY createdAt DESC,rowid DESC LIMIT 100) ORDER BY createdAt,seq",
    )
    .all() as unknown as Message[];
}
export function saveMessage(m: Message) {
  db.prepare(
    "INSERT INTO messages VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,status=excluded.status",
  ).run(m.id, m.role, redact(m.content), m.status, m.createdAt);
}
export function historyVersion() {
  return globalDb.jarvisHistoryVersion ?? 0;
}
export function clearHistory() {
  globalDb.jarvisHistoryVersion = historyVersion() + 1;
  db.exec("DELETE FROM messages; DELETE FROM confirmations;");
}
export function memories(): Memory[] {
  return db
    .prepare("SELECT * FROM memories ORDER BY createdAt DESC LIMIT 200")
    .all() as unknown as Memory[];
}
export function relevantMemories(query: string) {
  if (!getSettings().memoryEnabled) return [];
  const words = [
    ...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []),
  ].slice(0, 64);
  return memories()
    .map((m) => ({
      m,
      score:
        words.filter((w) => m.content.toLowerCase().includes(w)).length +
        (m.category === "preference" ? 1 : 0),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((x) => x.m);
}
export function addMemory(category: Memory["category"], content: string) {
  if (!getSettings().memoryEnabled)
    throw Error("Persistent memory is disabled.");
  const m = {
    id: crypto.randomUUID(),
    category,
    content: redact(content),
    createdAt: new Date().toISOString(),
  };
  db.prepare("INSERT INTO memories VALUES(?,?,?,?)").run(
    m.id,
    m.category,
    m.content,
    m.createdAt,
  );
  return m;
}
export function editMemory(id: string, content: string) {
  return (
    db
      .prepare("UPDATE memories SET content=? WHERE id=?")
      .run(redact(content), id).changes > 0
  );
}
export function deleteMemory(id: string) {
  return db.prepare("DELETE FROM memories WHERE id=?").run(id).changes > 0;
}
export function tasks(): Task[] {
  return db
    .prepare("SELECT * FROM tasks ORDER BY createdAt DESC LIMIT 200")
    .all() as unknown as Task[];
}
export function addTask(title: string) {
  const t = {
    id: crypto.randomUUID(),
    title: redact(title),
    completed: 0,
    createdAt: new Date().toISOString(),
  };
  db.prepare("INSERT INTO tasks VALUES(?,?,?,?)").run(
    t.id,
    t.title,
    0,
    t.createdAt,
  );
  return t;
}
export function completeTask(id: string) {
  return {
    updated:
      db.prepare("UPDATE tasks SET completed=1 WHERE id=?").run(id).changes > 0,
  };
}
export function deleteTask(id: string) {
  return {
    deleted: db.prepare("DELETE FROM tasks WHERE id=?").run(id).changes > 0,
  };
}
export function pending(
  name: string,
  args: Record<string, unknown>,
): Confirmation {
  const c = {
    id: crypto.randomUUID(),
    name,
    args,
    expiresAt: Date.now() + 300000,
  };
  db.prepare("INSERT INTO confirmations VALUES(?,?,?,?)").run(
    c.id,
    c.name,
    redact(JSON.stringify(args)),
    c.expiresAt,
  );
  return c;
}
export function consumeConfirmation(id: string) {
  const row = db
    .prepare("DELETE FROM confirmations WHERE id=? RETURNING *")
    .get(id) as
    { id: string; name: string; args: string; expiresAt: number } | undefined;
  return row && row.expiresAt > Date.now()
    ? { ...row, args: JSON.parse(row.args) as Record<string, unknown> }
    : null;
}
export function metric(name: string, ms: number) {
  db.prepare("INSERT INTO metrics(name,ms,createdAt) VALUES(?,?,?)").run(
    name,
    ms,
    new Date().toISOString(),
  );
  db.exec(
    "DELETE FROM metrics WHERE id NOT IN (SELECT id FROM metrics ORDER BY id DESC LIMIT 200)",
  );
}
export function metrics() {
  return db
    .prepare("SELECT name,ms,createdAt FROM metrics ORDER BY id DESC LIMIT 20")
    .all();
}
