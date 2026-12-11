import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { getIndexDbPath } from "./paths.ts";

/**
 * 打开（或创建）索引数据库并确保表结构存在。
 * @param dbPath 可选自定义路径
 * @returns Database 实例
 */
export function openDb(dbPath: string = getIndexDbPath()): Database {
  mkdirSync(dirname(dbPath), { recursive: true });

  let db: Database;
  try {
    db = new Database(dbPath, { create: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new DbCorruptError(
      `索引库无法打开：${message}。请执行 mdsearch index --force 重建。`,
    );
  }

  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  migrate(db);
  return db;
}

/**
 * 创建/迁移表结构（含 Phase 2 的 FTS5）。
 * @param db 数据库实例
 */
export function migrate(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS collections (
      id          INTEGER PRIMARY KEY,
      path        TEXT    NOT NULL UNIQUE,
      last_scan   INTEGER
    );

    CREATE TABLE IF NOT EXISTS documents (
      id            INTEGER PRIMARY KEY,
      collection_id INTEGER NOT NULL REFERENCES collections(id),
      rel_path      TEXT    NOT NULL,
      title         TEXT,
      tags          TEXT,
      mtime         INTEGER NOT NULL,
      size          INTEGER NOT NULL,
      fingerprint   TEXT    NOT NULL,
      UNIQUE(collection_id, rel_path)
    );

    CREATE TABLE IF NOT EXISTS doc_chunks (
      id          INTEGER PRIMARY KEY,
      doc_id      INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      content     TEXT    NOT NULL
    );
  `);

  // FTS5 虚拟表（若不存在则创建）
  const ftsExists = db
    .query(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='chunks_fts'`,
    )
    .get();

  if (!ftsExists) {
    db.exec(
      `CREATE VIRTUAL TABLE chunks_fts USING fts5(content, doc_id UNINDEXED)`,
    );
  }
}

/**
 * 索引库损坏/无法打开时抛出。
 */
export class DbCorruptError extends Error {
  /**
   * @param message 错误信息
   */
  constructor(message: string) {
    super(message);
    this.name = "DbCorruptError";
  }
}
