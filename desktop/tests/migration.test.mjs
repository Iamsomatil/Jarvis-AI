import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrateDatabase } from "../migrate.mjs";
test("online backup preserves committed WAL history, preferences, memories and tasks without overwriting", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jarvis-migration-"));
  const source = join(dir, "source.sqlite"),
    destination = join(dir, "copy.sqlite");
  const db = new DatabaseSync(source);
  try {
    db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE messages(content); CREATE TABLE settings(value); CREATE TABLE memories(content); CREATE TABLE tasks(title); INSERT INTO messages VALUES('fixture conversation'); INSERT INTO settings VALUES('fixture preference'); INSERT INTO memories VALUES('fixture note'); INSERT INTO tasks VALUES('fixture task');",
    );
    await migrateDatabase(source, destination);
    const copy = new DatabaseSync(destination, { readOnly: true });
    for (const table of ["messages", "settings", "memories", "tasks"])
      assert.deepEqual(
        copy.prepare(`SELECT * FROM ${table}`).all(),
        db.prepare(`SELECT * FROM ${table}`).all(),
      );
    copy.close();
    const before = readFileSync(destination);
    await assert.rejects(migrateDatabase(source, destination));
    assert.deepEqual(readFileSync(destination), before);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM messages").get().count,
      1,
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
