import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { openDb } from "../src/db.ts";
import { runIndex } from "../src/indexer.ts";
import { runSearch } from "../src/search.ts";
import { listTags } from "../src/tags.ts";
import { getStatus } from "../src/status.ts";

const fixtures = join(import.meta.dir, "fixtures");
const tmpDb = join(import.meta.dir, "tmp-index.sqlite");

describe("index + search", () => {
  beforeEach(() => {
    try {
      rmSync(tmpDb);
      rmSync(`${tmpDb}-wal`);
      rmSync(`${tmpDb}-shm`);
    } catch {
      // ignore
    }
  });

  afterEach(() => {
    try {
      rmSync(tmpDb);
      rmSync(`${tmpDb}-wal`);
      rmSync(`${tmpDb}-shm`);
    } catch {
      // ignore
    }
  });

  test("首次索引并搜索 hello", async () => {
    const db = openDb(tmpDb);
    const stats = await runIndex(db, fixtures);
    expect(stats.added).toBeGreaterThanOrEqual(3);
    expect(stats.skipped).toBe(0);

    const result = runSearch(db, "hello");
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results.some((r) => r.file.includes("hello.md"))).toBe(true);
    db.close();
  });

  test("增量索引跳过未变化文件", async () => {
    const db = openDb(tmpDb);
    await runIndex(db, fixtures);
    const second = await runIndex(db, fixtures);
    expect(second.added).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.skipped).toBeGreaterThan(0);
    db.close();
  });

  test("--force 强制重建", async () => {
    const db = openDb(tmpDb);
    await runIndex(db, fixtures);
    const forced = await runIndex(db, fixtures, { force: true });
    expect(forced.added).toBeGreaterThan(0);
    expect(forced.skipped).toBe(0);
    db.close();
  });

  test("按 tag 过滤", async () => {
    const db = openDb(tmpDb);
    await runIndex(db, fixtures);
    const result = runSearch(db, "hello", { tag: "work" });
    expect(result.results.length).toBeGreaterThan(0);
    for (const r of result.results) {
      expect(r.tags.map((t) => t.toLowerCase())).toContain("work");
    }
    db.close();
  });

  test("tags 统计含 work / todo", async () => {
    const db = openDb(tmpDb);
    await runIndex(db, fixtures);
    const tags = listTags(db);
    const names = tags.map((t) => t.tag);
    expect(names).toContain("work");
    expect(names).toContain("todo");
    db.close();
  });

  test("status 返回文档数", async () => {
    const db = openDb(tmpDb);
    await runIndex(db, fixtures);
    const status = getStatus(db, tmpDb);
    expect(status.documentCount).toBeGreaterThan(0);
    expect(status.dbPath).toBe(tmpDb);
    db.close();
  });
});
