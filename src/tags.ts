import type { Database } from "bun:sqlite";

/** 标签统计项 */
export interface TagStat {
  tag: string;
  count: number;
}

/**
 * 统计索引库内所有标签及其出现的文件数（降序）。
 * @param db 数据库
 * @returns 标签列表
 */
export function listTags(db: Database): TagStat[] {
  const rows = db
    .query<{ tags: string | null }, []>(`SELECT tags FROM documents`)
    .all();

  const counts = new Map<string, number>();

  for (const row of rows) {
    let tags: string[] = [];
    try {
      tags = JSON.parse(row.tags ?? "[]") as string[];
      if (!Array.isArray(tags)) tags = [];
    } catch {
      tags = [];
    }

    const seen = new Set<string>();
    for (const raw of tags) {
      const tag = String(raw).trim();
      if (!tag || seen.has(tag)) continue;
      seen.add(tag);
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
