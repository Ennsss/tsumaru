import Database from "better-sqlite3";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const databasePath = process.env.DATABASE_URL ?? resolve(here, "../../data/tsumaru.db");
const backupDir = process.env.BACKUP_DIR ?? resolve(here, "../../backups");
const intervalHours = positiveNumber(process.env.BACKUP_INTERVAL_HOURS, 24);
const retentionDays = positiveNumber(process.env.BACKUP_RETENTION_DAYS, 7);

function positiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`expected a positive number, got ${value}`);
  return parsed;
}

function pruneBackups(now = Date.now()) {
  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000;
  for (const name of readdirSync(backupDir)) {
    if (!/^tsumaru-.*\.db$/.test(name)) continue;
    const path = resolve(backupDir, name);
    if (statSync(path).mtimeMs < cutoff) unlinkSync(path);
  }
}

async function createBackup() {
  if (databasePath === ":memory:") throw new Error("cannot back up an in-memory database");
  mkdirSync(backupDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destination = resolve(backupDir, `tsumaru-${timestamp}.db`);
  const sqlite = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    await sqlite.backup(destination);
  } finally {
    sqlite.close();
  }
  pruneBackups();
  console.log(`backup complete: ${destination}`);
}

async function main() {
  for (;;) {
    try {
      await createBackup();
    } catch (error) {
      console.error("backup failed:", error instanceof Error ? error.message : error);
      process.exitCode = 1;
    }
    if (process.env.BACKUP_RUN_ONCE === "1") return;
    await new Promise((resolveTimer) => setTimeout(resolveTimer, intervalHours * 60 * 60 * 1000));
  }
}

await main();
