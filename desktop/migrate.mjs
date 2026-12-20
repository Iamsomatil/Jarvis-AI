// SQLite online backup includes committed WAL data without touching the source.
import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, chmodSync, linkSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
export async function migrateDatabase(source, destination) {
  if (existsSync(destination)) throw Error("Destination exists");
  const temp = `${destination}.${randomUUID()}.pending`;
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    const check = db.prepare("PRAGMA quick_check").get();
    if (check.quick_check !== "ok")
      throw Error("Source failed integrity check");
    await backup(db, temp);
    chmodSync(temp, 0o600);
    // Atomic no-clobber publication. Never overwrite an existing database.
    linkSync(temp, destination);
  } finally {
    db.close();
    if (existsSync(temp)) unlinkSync(temp);
  }
}
if (process.argv[1]?.endsWith("/migrate.mjs")) {
  try {
    if (process.argv.length !== 4) throw Error("Two paths required");
    await migrateDatabase(process.argv[2], process.argv[3]);
  } catch {
    process.stderr.write(
      "Database import failed; source and existing destination were preserved.\n",
    );
    process.exitCode = 1;
  }
}
