import { homedir } from "node:os";
import { join } from "node:path";

/**
 * 解析 mdsearch 数据目录（可用 MDSEARCH_HOME 覆盖）。
 * @returns 绝对路径
 */
export function getMdsearchHome(): string {
  const override = process.env.MDSEARCH_HOME;
  if (override && override.trim().length > 0) {
    return override.trim();
  }

  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");
    return join(local, "mdsearch");
  }

  return join(homedir(), ".cache", "mdsearch");
}

/**
 * 返回默认 SQLite 索引库路径。
 * @returns 绝对路径
 */
export function getIndexDbPath(): string {
  return join(getMdsearchHome(), "index.sqlite");
}
