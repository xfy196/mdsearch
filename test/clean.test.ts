import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { cleanAll, cleanCollection } from "../src/clean.ts";
import { openDb } from "../src/db.ts";
import { runIndex } from "../src/indexer.ts";
import { getStatus } from "../src/status.ts";
import { parseArgv } from "../src/cli.ts";

const fixtures = join(import.meta.dir, "fixtures");
const tmpDb = join(import.meta.dir, "tmp-clean.sqlite");

describe("clean", () => {
  beforeEach(() => {
    for (const p of [tmpDb, `${tmpDb}-wal`, `${tmpDb}-shm`]) {
      try {
        rmSync(p);
      } catch {
        // ignore
      }
    }
  });

  afterEach(() => {
    for (const p of [tmpDb, `${tmpDb}-wal`, `${tmpDb}-shm`]) {
      try {
        rmSync(p);
      } catch {
        // ignore
      }
    }
  });

  test("cleanAll 删除整个库文件", async () => {
    const db = openDb(tmpDb);
    await runIndex(db, fixtures);
    db.close();
    expect(existsSync(tmpDb)).toBe(true);

    const result = cleanAll(tmpDb);
    expect(result.mode).toBe("all");
    expect(result.removedDocs).toBeGreaterThan(0);
    expect(existsSync(tmpDb)).toBe(false);
  });

  test("cleanCollection 只清除指定目录", async () => {
    const db = openDb(tmpDb);
    await runIndex(db, fixtures);
    db.close();

    const result = cleanCollection(fixtures, tmpDb);
    expect(result.mode).toBe("collection");
    expect(result.removedDocs).toBeGreaterThan(0);

    const db2 = openDb(tmpDb);
    const status = getStatus(db2, tmpDb);
    expect(status.documentCount).toBe(0);
    db2.close();
  });

  test("cleanCollection 找不到目录时提示", () => {
    const db = openDb(tmpDb);
    db.close();
    const result = cleanCollection("/nonexistent/path/xyz", tmpDb);
    expect(result.removedDocs).toBe(0);
    expect(result.message).toContain("未找到");
  });
});

describe("parseArgv clean", () => {
  test("clean 无参数", () => {
    expect(parseArgv(["bun", "x", "clean"])).toEqual({
      command: "clean",
      path: undefined,
    });
  });

  test("clean 带目录", () => {
    expect(parseArgv(["bun", "x", "clean", "~/Desktop"])).toEqual({
      command: "clean",
      path: "~/Desktop",
    });
  });
});
