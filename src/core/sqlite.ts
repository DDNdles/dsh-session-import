import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export interface ReadOnlySqliteHandle {
  readonly db: DatabaseSync;
  tableExists(tableName: string): boolean;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[];
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined;
  close(): void;
}

/**
 * Safely open a local harness SQLite database in strictly read-only mode.
 * If the source application currently holds a WAL/write lock, falls back to a
 * temporary read-only snapshot (db + wal + shm) and cleans it up on `close()`.
 */
export function openReadOnlySqlite(dbPath: string): ReadOnlySqliteHandle | null {
  if (!fs.existsSync(dbPath)) return null;

  let tempDir: string | null = null;
  let db: DatabaseSync | null = null;

  const openPath = (target: string): DatabaseSync =>
    new DatabaseSync(target, { readOnly: true, timeout: 1500 });

  try {
    db = openPath(dbPath);
    // Probe sqlite_master immediately to verify lock/readability.
    db.prepare("SELECT name FROM sqlite_master WHERE type='table' LIMIT 1").get();
  } catch {
    if (db) {
      try {
        db.close();
      } catch {
        // ignore
      }
      db = null;
    }
    try {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `dsh-si-db-${randomUUID().slice(0, 8)}-`));
      const base = path.basename(dbPath);
      const copyTarget = path.join(tempDir, base);
      fs.copyFileSync(dbPath, copyTarget);
      for (const suffix of ['-wal', '-shm']) {
        const src = `${dbPath}${suffix}`;
        if (fs.existsSync(src)) {
          try {
            fs.copyFileSync(src, `${copyTarget}${suffix}`);
          } catch {
            // ignore optional WAL sidecar copy failures
          }
        }
      }
      db = openPath(copyTarget);
    } catch {
      if (tempDir) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
      return null;
    }
  }

  const database = db;
  let closed = false;
  const knownTables = new Set<string>();
  try {
    const rows = database
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name?: string }>;
    for (const row of rows) {
      if (typeof row.name === 'string') knownTables.add(row.name);
    }
  } catch {
    // ignore
  }

  return {
    db: database,
    tableExists(tableName: string): boolean {
      return knownTables.has(tableName);
    },
    all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
      return database.prepare(sql).all(...(params as any[])) as T[];
    },
    get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined {
      return database.prepare(sql).get(...(params as any[])) as T | undefined;
    },
    close(): void {
      if (closed) return;
      closed = true;
      try {
        database.close();
      } catch {
        // ignore
      }
      if (tempDir) {
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
    },
  };
}
