import type { SearchResult } from "./search.ts";
import type { TagStat } from "./tags.ts";
import type { IndexStatus } from "./status.ts";
import type { IndexStats } from "./indexer.ts";

/**
 * 是否启用彩色输出（尊重 NO_COLOR）。
 * @returns 是否彩色
 */
export function useColor(): boolean {
  if (process.env.NO_COLOR != null && process.env.NO_COLOR !== "") {
    return false;
  }
  return Boolean(process.stdout.isTTY);
}

/**
 * 包装 ANSI 颜色（禁用彩色时原样返回）。
 * @param code ANSI 码
 * @param text 文本
 * @returns 着色文本
 */
function paint(code: string, text: string): string {
  if (!useColor()) return text;
  return `\x1b[${code}m${text}\x1b[0m`;
}

/**
 * 打印 index 命令统计。
 * @param stats 统计
 */
export function printIndexStats(stats: IndexStats): void {
  for (const w of stats.warnings) {
    console.error(paint("33", `警告: ${w}`));
  }

  const total = stats.added + stats.updated;
  console.log(
    `索引完成：新增 ${stats.added}，更新 ${stats.updated}，删除 ${stats.deleted}，跳过 ${stats.skipped}（耗时 ${stats.tookMs}ms）`,
  );
  console.log(`已索引 ${total} 个文件（本轮写入）`);
}

/**
 * 打印搜索结果（终端）。
 * @param result 搜索结果
 */
export function printSearchHuman(result: SearchResult): void {
  if (result.results.length === 0) {
    console.log("未找到");
    return;
  }

  for (const hit of result.results) {
    const header = `${paint("36", hit.file)}  ${paint("1", hit.title)}  ${paint("90", `L${hit.line}`)}`;
    console.log(header);
    if (hit.tags.length > 0) {
      console.log(paint("90", `  tags: ${hit.tags.join(", ")}`));
    }
    const snippet = useColor() ? hit.snippetHighlighted : hit.snippet;
    for (const line of snippet.split("\n")) {
      console.log(`  ${line}`);
    }
    console.log();
  }
  console.log(
    paint("90", `共 ${result.total} 条，显示 ${result.results.length} 条，耗时 ${result.tookMs}ms`),
  );
}

/**
 * 打印搜索 JSON（snippet 不含高亮标记）。
 * @param result 搜索结果
 */
export function printSearchJson(result: SearchResult): void {
  const payload = {
    query: result.query,
    total: result.total,
    took_ms: result.tookMs,
    results: result.results.map((r) => ({
      file: r.file,
      title: r.title,
      tags: r.tags,
      line: r.line,
      score: r.score,
      snippet: r.snippet,
    })),
  };
  console.log(JSON.stringify(payload, null, 2));
}

/**
 * 打印标签列表。
 * @param tags 标签统计
 * @param asJson 是否 JSON
 */
export function printTags(tags: TagStat[], asJson: boolean): void {
  if (asJson) {
    console.log(JSON.stringify({ tags }, null, 2));
    return;
  }
  if (tags.length === 0) {
    console.log("暂无标签");
    return;
  }
  for (const t of tags) {
    console.log(`${t.tag}\t${t.count}`);
  }
}

/**
 * 格式化字节大小。
 * @param bytes 字节数
 * @returns 可读字符串
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * 打印索引状态。
 * @param status 状态
 */
export function printStatus(status: IndexStatus): void {
  const last =
    status.lastScan == null
      ? "从未扫描"
      : new Date(status.lastScan * 1000).toISOString();

  console.log(`索引库路径: ${status.dbPath}`);
  console.log(`已索引文件: ${status.documentCount}`);
  console.log(`上次更新:   ${last}`);
  console.log(`占用磁盘:   ${formatBytes(status.sizeBytes)}`);
}
