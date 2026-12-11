#!/usr/bin/env bun
import { cleanAll, cleanCollection } from "./clean.ts";
import { DbCorruptError, openDb } from "./db.ts";
import { PathNotFoundError, runIndex } from "./indexer.ts";
import { parseArgv, printHelp } from "./cli.ts";
import {
  printIndexStats,
  printSearchHuman,
  printSearchJson,
  printStatus,
  printTags,
} from "./output.ts";
import { getIndexDbPath } from "./paths.ts";
import { runSearch } from "./search.ts";
import { getStatus } from "./status.ts";
import { listTags } from "./tags.ts";

/**
 * CLI 主入口。
 * @returns 进程退出码
 */
async function main(): Promise<number> {
  const parsed = parseArgv();

  if (parsed.command === "help") {
    printHelp();
    return 0;
  }

  if (parsed.command === "error") {
    console.error(parsed.message);
    printHelp();
    return parsed.exitCode;
  }

  const dbPath = getIndexDbPath();

  try {
    if (parsed.command === "index") {
      const db = openDb(dbPath);
      try {
        const stats = await runIndex(db, parsed.path, {
          force: parsed.force,
        });
        printIndexStats(stats);
        return 0;
      } finally {
        db.close();
      }
    }

    if (parsed.command === "search") {
      const db = openDb(dbPath);
      try {
        const result = runSearch(db, parsed.query, {
          limit: parsed.limit,
          tag: parsed.tag,
          pathGlob: parsed.pathGlob,
          context: parsed.context,
        });
        if (parsed.json) {
          printSearchJson(result);
        } else {
          printSearchHuman(result);
        }
        return result.results.length === 0 ? 1 : 0;
      } finally {
        db.close();
      }
    }

    if (parsed.command === "tags") {
      const db = openDb(dbPath);
      try {
        printTags(listTags(db), parsed.json);
        return 0;
      } finally {
        db.close();
      }
    }

    if (parsed.command === "status") {
      const db = openDb(dbPath);
      try {
        printStatus(getStatus(db, dbPath));
        return 0;
      } finally {
        db.close();
      }
    }

    if (parsed.command === "clean") {
      const result = parsed.path
        ? cleanCollection(parsed.path, dbPath)
        : cleanAll(dbPath);
      console.log(result.message);
      if (
        parsed.path &&
        result.removedDocs === 0 &&
        result.message.startsWith("未找到")
      ) {
        return 2;
      }
      return 0;
    }

    return 2;
  } catch (err) {
    if (err instanceof PathNotFoundError) {
      console.error(err.message);
      return 2;
    }
    if (err instanceof DbCorruptError) {
      console.error(err.message);
      return 3;
    }
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes("EACCES") ||
      message.includes("permission") ||
      message.includes("Permission")
    ) {
      console.error(`权限不足：${message}`);
      return 3;
    }
    console.error(message);
    return 3;
  }
}

const code = await main();
process.exit(code);
