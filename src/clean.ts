import type { Database } from "bun:sqlite";
import { existsSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { openDb } from "./db.ts";
import { getIndexDbPath } from "./paths.ts";

/** clean 结果 */
export interface CleanResult {
  mode: "all" | "collection";
  dbPath: string;
  removedDocs: number;
  collectionPath?: string;
  message: string;
}

/**
 * 删除 SQLite 主库及其 WAL/SHM 附属文件。
 * @param dbPath 主库路径
 */
function removeDbFiles(dbPath: string): void {
  for (const p of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    if (existsSync(p)) {
      unlinkSync(p);
    }
  }
}

/**
 * 清空整个索引库（删除数据库文件）。
 * @param dbPath 库路径
 * @returns 清理结果
 */
export function cleanAll(dbPath: string = getIndexDbPath()): CleanResult {
  const existed = existsSync(dbPath);
  let removedDocs = 0;

  if (existed) {
    const db = openDb(dbPath);
    try {
      const row = db
        .query<{ c: number }, []>(`SELECT COUNT(*) AS c FROM documents`)
        .get();
      removedDocs = row?.c ?? 0;
    } finally {
      db.close();
    }
    removeDbFiles(dbPath);
  }

  return {
    mode: "all",
    dbPath,
    removedDocs,
    message: existed
      ? `已清空索引库（删除 ${removedDocs} 个文档）：${dbPath}`
      : `索引库不存在，无需清理：${dbPath}`,
  };
}

/**
 * 清除指定目录对应的 collection 及其文档。
 * @param dir 笔记根目录（与 index 时路径一致）
 * @param dbPath 库路径
 * @returns 清理结果
 */
export function cleanCollection(
  dir: string,
  dbPath: string = getIndexDbPath(),
): CleanResult {
  const absPath = resolve(dir);

  if (!existsSync(dbPath)) {
    return {
      mode: "collection",
      dbPath,
      removedDocs: 0,
      collectionPath: absPath,
      message: `索引库不存在，无需清理：${dbPath}`,
    };
  }

  const db = openDb(dbPath);
  try {
    return cleanCollectionInDb(db, absPath, dbPath);
  } finally {
    db.close();
  }
}

/**
 * 在已打开的数据库中清除指定 collection。
 * @param db 数据库
 * @param absPath collection 绝对路径
 * @param dbPath 库路径（用于结果展示）
 * @returns 清理结果
 */
export function cleanCollectionInDb(
  db: Database,
  absPath: string,
  dbPath: string = getIndexDbPath(),
): CleanResult {
  const collection = db
    .query<{ id: number }, [string]>(
      `SELECT id FROM collections WHERE path = ?`,
    )
    .get(absPath);

  if (!collection) {
    return {
      mode: "collection",
      dbPath,
      removedDocs: 0,
      collectionPath: absPath,
      message: `未找到该目录的索引：${absPath}`,
    };
  }

  const countRow = db
    .query<{ c: number }, [number]>(
      `SELECT COUNT(*) AS c FROM documents WHERE collection_id = ?`,
    )
    .get(collection.id);
  const removedDocs = countRow?.c ?? 0;

  db.transaction(() => {
    const docs = db
      .query<{ id: number }, [number]>(
        `SELECT id FROM documents WHERE collection_id = ?`,
      )
      .all(collection.id);
    for (const d of docs) {
      db.query(`DELETE FROM chunks_fts WHERE doc_id = ?`).run(d.id);
    }
    db.query(`DELETE FROM documents WHERE collection_id = ?`).run(
      collection.id,
    );
    db.query(`DELETE FROM collections WHERE id = ?`).run(collection.id);
  })();

  return {
    mode: "collection",
    dbPath,
    removedDocs,
    collectionPath: absPath,
    message: `已清除目录索引：${absPath}（删除 ${removedDocs} 个文档）`,
  };
}
