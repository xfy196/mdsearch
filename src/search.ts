import type { Database } from "bun:sqlite";

/** 单条搜索结果 */
export interface SearchHit {
  file: string;
  title: string;
  tags: string[];
  line: number;
  score: number;
  snippet: string;
  /** 带 ANSI 高亮的 snippet（仅终端用） */
  snippetHighlighted: string;
}

/** 搜索选项 */
export interface SearchOptions {
  limit?: number;
  tag?: string;
  pathGlob?: string;
  context?: number;
}

/** 搜索响应 */
export interface SearchResult {
  query: string;
  total: number;
  tookMs: number;
  results: SearchHit[];
}

interface DocMatchRow {
  id: number;
  rel_path: string;
  title: string | null;
  tags: string | null;
  content: string;
}

/**
 * 简易 glob 匹配（支持 `*` 与 `**`，路径使用 `/`）。
 * @param pattern glob 模式
 * @param value 路径
 * @returns 是否匹配
 */
export function matchGlob(pattern: string, value: string): boolean {
  const normalized = pattern.replace(/\\/g, "/");
  const target = value.replace(/\\/g, "/");

  const escapeRegex = (s: string) =>
    s.replace(/[.+^${}()|[\]\\]/g, "\\$&");

  let regexSrc = "";
  let i = 0;
  while (i < normalized.length) {
    if (normalized[i] === "*" && normalized[i + 1] === "*") {
      regexSrc += ".*";
      i += 2;
      if (normalized[i] === "/") i += 1;
      continue;
    }
    if (normalized[i] === "*") {
      regexSrc += "[^/]*";
      i += 1;
      continue;
    }
    if (normalized[i] === "?") {
      regexSrc += "[^/]";
      i += 1;
      continue;
    }
    regexSrc += escapeRegex(normalized[i]!);
    i += 1;
  }

  return new RegExp(`^${regexSrc}$`, "i").test(target);
}

/**
 * 将用户查询转为 FTS5 MATCH 表达式（按空白分词，AND）。
 * @param query 原始查询
 * @returns FTS 查询字符串
 */
export function toFtsQuery(query: string): string {
  const terms = query
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/["']/g, ""))
    .filter(Boolean);

  if (terms.length === 0) return '""';

  return terms.map((t) => `"${t}"`).join(" AND ");
}

/**
 * 计算命中权重：标题 > 标签 > 正文。
 * @param query 查询
 * @param title 标题
 * @param tags 标签
 * @param bodyHit 正文是否命中
 * @returns 分数
 */
function scoreHit(
  query: string,
  title: string,
  tags: string[],
  bodyHit: boolean,
): number {
  const q = query.toLowerCase();
  let score = 0;
  if (title.toLowerCase().includes(q) || q.split(/\s+/).every((t) => title.toLowerCase().includes(t))) {
    score += 100;
  }
  if (tags.some((t) => t.toLowerCase().includes(q) || q.toLowerCase() === t.toLowerCase())) {
    score += 50;
  }
  if (bodyHit) score += 10;
  return score;
}

/**
 * 在正文中定位首个命中行并生成 snippet。
 * @param content 正文
 * @param query 查询
 * @param context 上下文行数
 * @returns 行号与片段
 */
export function buildSnippet(
  content: string,
  query: string,
  context: number,
): { line: number; snippet: string; snippetHighlighted: string } {
  const lines = content.split(/\r?\n/);
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.toLowerCase());

  let hitIndex = 0;
  for (let i = 0; i < lines.length; i++) {
    const lower = lines[i]!.toLowerCase();
    if (terms.length === 0 || terms.some((t) => lower.includes(t))) {
      hitIndex = i;
      break;
    }
  }

  const start = Math.max(0, hitIndex - context);
  const end = Math.min(lines.length - 1, hitIndex + context);
  const slice = lines.slice(start, end + 1);
  const snippet = slice.join("\n");

  const snippetHighlighted = highlightTerms(snippet, terms);

  return {
    line: hitIndex + 1,
    snippet,
    snippetHighlighted,
  };
}

/**
 * 对文本中的关键词做 ANSI 高亮。
 * @param text 原文
 * @param terms 关键词（小写）
 * @returns 高亮后文本
 */
export function highlightTerms(text: string, terms: string[]): string {
  if (terms.length === 0) return text;
  const pattern = new RegExp(
    `(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "gi",
  );
  return text.replace(pattern, "\x1b[1;33m$1\x1b[0m");
}

/**
 * 全文检索（FTS5 + 标题/标签加权）。
 * @param db 数据库
 * @param query 查询字符串
 * @param options 选项
 * @returns 搜索结果
 */
export function runSearch(
  db: Database,
  query: string,
  options: SearchOptions = {},
): SearchResult {
  const started = Date.now();
  const limit = options.limit ?? 10;
  const context = options.context ?? 1;
  const tagFilter = options.tag?.trim();
  const pathGlob = options.pathGlob?.trim();

  const q = query.trim();
  if (!q) {
    return { query, total: 0, tookMs: 0, results: [] };
  }

  const ftsQuery = toFtsQuery(q);

  // 正文 FTS 命中
  let bodyRows: DocMatchRow[] = [];
  try {
    bodyRows = db
      .query<DocMatchRow, [string]>(
        `SELECT d.id, d.rel_path, d.title, d.tags, c.content
         FROM chunks_fts f
         JOIN documents d ON d.id = f.doc_id
         JOIN doc_chunks c ON c.doc_id = d.id AND c.chunk_index = 0
         WHERE f MATCH ?
         ORDER BY rank`,
      )
      .all(ftsQuery);
  } catch {
    // FTS 语法错误时回退 LIKE
    const like = `%${q}%`;
    bodyRows = db
      .query<DocMatchRow, [string]>(
        `SELECT d.id, d.rel_path, d.title, d.tags, c.content
         FROM documents d
         JOIN doc_chunks c ON c.doc_id = d.id AND c.chunk_index = 0
         WHERE c.content LIKE ?`,
      )
      .all(like);
  }

  // 标题 / 标签命中（可能未出现在正文 FTS）
  const like = `%${q}%`;
  const metaRows = db
    .query<DocMatchRow, [string, string]>(
      `SELECT d.id, d.rel_path, d.title, d.tags, c.content
       FROM documents d
       JOIN doc_chunks c ON c.doc_id = d.id AND c.chunk_index = 0
       WHERE d.title LIKE ? OR d.tags LIKE ?`,
    )
    .all(like, like);

  const byId = new Map<number, DocMatchRow>();
  for (const row of bodyRows) byId.set(row.id, row);
  for (const row of metaRows) {
    if (!byId.has(row.id)) byId.set(row.id, row);
  }

  const bodyHitIds = new Set(bodyRows.map((r) => r.id));

  const hits: SearchHit[] = [];

  for (const row of byId.values()) {
    let tags: string[] = [];
    try {
      tags = JSON.parse(row.tags ?? "[]") as string[];
      if (!Array.isArray(tags)) tags = [];
    } catch {
      tags = [];
    }

    if (tagFilter) {
      const ok = tags.some(
        (t) => t.toLowerCase() === tagFilter.toLowerCase(),
      );
      if (!ok) continue;
    }

    if (pathGlob && !matchGlob(pathGlob, row.rel_path)) {
      continue;
    }

    const title = row.title ?? row.rel_path;
    const bodyHit = bodyHitIds.has(row.id);
    const score = scoreHit(q, title, tags, bodyHit);
    if (score <= 0 && !bodyHit) continue;

    const { line, snippet, snippetHighlighted } = buildSnippet(
      row.content,
      q,
      context,
    );

    hits.push({
      file: row.rel_path,
      title,
      tags,
      line,
      score,
      snippet,
      snippetHighlighted,
    });
  }

  hits.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  const limited = hits.slice(0, limit);

  return {
    query,
    total: hits.length,
    tookMs: Date.now() - started,
    results: limited,
  };
}
