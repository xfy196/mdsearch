import type { Database } from "bun:sqlite";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseMarkdown } from "./parser.ts";
import { scanMarkdownFiles } from "./scanner.ts";

/** 索引统计结果 */
export interface IndexStats {
  added: number;
  updated: number;
  deleted: number;
  skipped: number;
  warnings: string[];
  tookMs: number;
}

interface DocRow {
  id: number;
  rel_path: string;
  fingerprint: string;
}

/**
 * 路径不存在错误。
 */
export class PathNotFoundError extends Error {
  /**
   * @param message 错误信息
   */
  constructor(message: string) {
    super(message);
    this.name = "PathNotFoundError";
  }
}

/**
 * 确保路径存在且可访问。
 * @param dir 目录路径
 */
async function assertDirExists(dir: string): Promise<void> {
  try {
    await access(dir);
  } catch {
    throw new PathNotFoundError(`路径不存在：${dir}`);
  }
}

/**
 * 获取或创建 collection 记录。
 * @param db 数据库
 * @param absPath 绝对路径
 * @returns collection id
 */
function upsertCollection(db: Database, absPath: string): number {
  db.query(
    `INSERT INTO collections (path, last_scan) VALUES (?, NULL)
     ON CONFLICT(path) DO NOTHING`,
  ).run(absPath);

  const row = db
    .query<{ id: number }, [string]>(
      `SELECT id FROM collections WHERE path = ?`,
    )
    .get(absPath);

  if (!row) {
    throw new Error(`无法创建 collection：${absPath}`);
  }
  return row.id;
}

/**
 * 写入/更新单个文档及其 chunk 与 FTS。
 * @param db 数据库
 * @param collectionId collection id
 * @param relPath 相对路径
 * @param absPath 绝对路径
 * @param mtime mtime
 * @param size size
 * @param fingerprint 指纹
 * @param existingId 已存在的文档 id（更新时）
 * @param content 文件原文
 * @returns 解析警告
 */
function writeDocument(
  db: Database,
  collectionId: number,
  relPath: string,
  absPath: string,
  mtime: number,
  size: number,
  fingerprint: string,
  existingId: number | null,
  content: string,
): string[] {
  const parsed = parseMarkdown(content, absPath);
  const tagsJson = JSON.stringify(parsed.tags);

  let docId: number;

  if (existingId != null) {
    db.query(
      `UPDATE documents SET title = ?, tags = ?, mtime = ?, size = ?, fingerprint = ?
       WHERE id = ?`,
    ).run(parsed.title, tagsJson, mtime, size, fingerprint, existingId);

    db.query(`DELETE FROM doc_chunks WHERE doc_id = ?`).run(existingId);
    db.query(`DELETE FROM chunks_fts WHERE doc_id = ?`).run(existingId);
    docId = existingId;
  } else {
    const result = db
      .query(
        `INSERT INTO documents
          (collection_id, rel_path, title, tags, mtime, size, fingerprint)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        collectionId,
        relPath,
        parsed.title,
        tagsJson,
        mtime,
        size,
        fingerprint,
      );
    docId = Number(result.lastInsertRowid);
  }

  db.query(
    `INSERT INTO doc_chunks (doc_id, chunk_index, content) VALUES (?, 0, ?)`,
  ).run(docId, parsed.body);

  db.query(`INSERT INTO chunks_fts (content, doc_id) VALUES (?, ?)`).run(
    parsed.body,
    docId,
  );

  return parsed.warnings;
}

/**
 * 建立或更新指定目录的 Markdown 索引。
 * @param db 数据库
 * @param dir 笔记根目录
 * @param options.force 强制全量重建该 collection
 * @returns 统计信息
 */
export async function runIndex(
  db: Database,
  dir: string,
  options: { force?: boolean } = {},
): Promise<IndexStats> {
  const started = Date.now();
  const absRoot = resolve(dir);
  await assertDirExists(absRoot);

  const warnings: string[] = [];
  const onWarn = (msg: string) => warnings.push(msg);

  const force = options.force ?? false;
  const collectionId = upsertCollection(db, absRoot);

  if (force) {
    const docs = db
      .query<{ id: number }, [number]>(
        `SELECT id FROM documents WHERE collection_id = ?`,
      )
      .all(collectionId);
    for (const d of docs) {
      db.query(`DELETE FROM chunks_fts WHERE doc_id = ?`).run(d.id);
    }
    db.query(`DELETE FROM documents WHERE collection_id = ?`).run(collectionId);
  }

  const existing = db
    .query<DocRow, [number]>(
      `SELECT id, rel_path, fingerprint FROM documents WHERE collection_id = ?`,
    )
    .all(collectionId);
  const existingByPath = new Map(existing.map((d) => [d.rel_path, d]));

  const scanned = await scanMarkdownFiles(absRoot, onWarn);
  const seen = new Set<string>();

  let added = 0;
  let updated = 0;
  let skipped = 0;
  let deleted = 0;

  type Payload = {
    relPath: string;
    absPath: string;
    mtime: number;
    size: number;
    fingerprint: string;
    content: string;
    existingId: number | null;
    isUpdate: boolean;
  };

  const payloads: Payload[] = [];

  for (const file of scanned) {
    seen.add(file.relPath);
    const prev = existingByPath.get(file.relPath);

    if (prev && prev.fingerprint === file.fingerprint && !force) {
      skipped += 1;
      continue;
    }

    let content: string;
    try {
      content = await readFile(file.absPath, "utf8");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      warnings.push(`权限不足或无法读取 ${file.absPath}：${message}`);
      continue;
    }

    payloads.push({
      relPath: file.relPath,
      absPath: file.absPath,
      mtime: file.mtime,
      size: file.size,
      fingerprint: file.fingerprint,
      content,
      existingId: prev?.id ?? null,
      isUpdate: prev != null,
    });
  }

  db.transaction(() => {
    for (const item of payloads) {
      const w = writeDocument(
        db,
        collectionId,
        item.relPath,
        item.absPath,
        item.mtime,
        item.size,
        item.fingerprint,
        item.existingId,
        item.content,
      );
      for (const msg of w) {
        warnings.push(`${item.relPath}: ${msg}`);
      }
      if (item.isUpdate) updated += 1;
      else added += 1;
    }

    for (const prev of existing) {
      if (!seen.has(prev.rel_path)) {
        db.query(`DELETE FROM chunks_fts WHERE doc_id = ?`).run(prev.id);
        db.query(`DELETE FROM documents WHERE id = ?`).run(prev.id);
        deleted += 1;
      }
    }

    db.query(`UPDATE collections SET last_scan = ? WHERE id = ?`).run(
      Math.floor(Date.now() / 1000),
      collectionId,
    );
  })();

  return {
    added,
    updated,
    deleted,
    skipped,
    warnings,
    tookMs: Date.now() - started,
  };
}
