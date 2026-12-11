import type { Database } from "bun:sqlite";
import { statSync } from "node:fs";
import { getIndexDbPath } from "./paths.ts";

/** 索引状态信息 */
export interface IndexStatus {
  dbPath: string;
  documentCount: number;
  lastScan: number | null;
  sizeBytes: number;
}

/**
 * 读取索引状态。
 * @param db 数据库
 * @param dbPath 库文件路径
 * @returns 状态
 */
export function getStatus(
  db: Database,
  dbPath: string = getIndexDbPath(),
): IndexStatus {
  const countRow = db
    .query<{ c: number }, []>(`SELECT COUNT(*) AS c FROM documents`)
    .get();

  const scanRow = db
    .query<{ last_scan: number | null }, []>(
      `SELECT MAX(last_scan) AS last_scan FROM collections`,
    )
    .get();

  let sizeBytes = 0;
  try {
    sizeBytes = statSync(dbPath).size;
  } catch {
    sizeBytes = 0;
  }

  return {
    dbPath,
    documentCount: countRow?.c ?? 0,
    lastScan: scanRow?.last_scan ?? null,
    sizeBytes,
  };
}
