import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SqlDatabase, SqlParam, SqlStatement } from './db.ts';

/**
 * Node 22 built-in SQLite adapter for local dev, preview, and automated tests.
 * Never import this module from `src/` or `worker/index.ts`.
 */
export function createNodeSqliteAdapter(dbPath: string): { db: SqlDatabase; close: () => void } {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const db: SqlDatabase = {
    async run(sql: string, params: SqlParam[] = []) {
      const stmt = sqlite.prepare(sql);
      stmt.run(...params);
    },
    async first<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...params) as T | undefined;
      return row ?? null;
    },
    async all<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const stmt = sqlite.prepare(sql);
      return stmt.all(...params) as T[];
    },
    async batch(statements: SqlStatement[]) {
      if (statements.length === 0) return;
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        for (const s of statements) {
          const stmt = sqlite.prepare(s.sql);
          stmt.run(...(s.params ?? []));
        }
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql: string) {
      sqlite.exec(sql);
    },
  };

  return {
    db,
    close: () => {
      sqlite.close();
    },
  };
}
