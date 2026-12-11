import { readdir, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

/** 单文件大小上限（字节），超出跳过 */
export const MAX_FILE_SIZE = 1 * 1024 * 1024;

/** 扫描得到的 Markdown 文件元信息 */
export interface ScannedFile {
  absPath: string;
  relPath: string;
  mtime: number;
  size: number;
  fingerprint: string;
}

/** 应忽略的目录名 */
const SKIP_DIRS = new Set(["node_modules", ".git", ".obsidian"]);

/**
 * 根据 mtime + size 生成指纹。
 * @param mtime 修改时间（ms）
 * @param size 字节数
 * @returns 指纹字符串
 */
export function makeFingerprint(mtime: number, size: number): string {
  return `${mtime}:${size}`;
}

/**
 * 判断目录名是否应跳过（隐藏目录或黑名单）。
 * @param name 目录名
 * @returns 是否跳过
 */
function shouldSkipDir(name: string): boolean {
  if (SKIP_DIRS.has(name)) return true;
  if (name.startsWith(".")) return true;
  return false;
}

/**
 * 递归扫描目录下所有 `.md` 文件。
 * @param rootDir 根目录
 * @param onWarn 警告回调（如超大文件）
 * @returns 扫描结果列表
 */
export async function scanMarkdownFiles(
  rootDir: string,
  onWarn: (msg: string) => void = () => {},
): Promise<ScannedFile[]> {
  const root = resolve(rootDir);
  const results: ScannedFile[] = [];

  /**
   * 深度优先遍历。
   * @param dir 当前目录
   */
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onWarn(`无法读取目录 ${dir}：${message}`);
      return;
    }

    for (const entry of entries) {
      const abs = join(dir, entry.name);

      if (entry.isDirectory()) {
        if (shouldSkipDir(entry.name)) continue;
        await walk(abs);
        continue;
      }

      if (!entry.isFile()) continue;
      if (!entry.name.toLowerCase().endsWith(".md")) continue;

      let info;
      try {
        info = await stat(abs);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        onWarn(`无法读取文件 ${abs}：${message}`);
        continue;
      }

      if (info.size > MAX_FILE_SIZE) {
        onWarn(`跳过超大文件（>${MAX_FILE_SIZE} 字节）：${abs}`);
        continue;
      }

      const mtime = Math.floor(info.mtimeMs);
      const size = info.size;
      results.push({
        absPath: abs,
        relPath: relative(root, abs).split("\\").join("/"),
        mtime,
        size,
        fingerprint: makeFingerprint(mtime, size),
      });
    }
  }

  await walk(root);
  return results;
}
