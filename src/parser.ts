import matter from "gray-matter";
import { basename } from "node:path";

/** 解析后的笔记元数据与正文 */
export interface ParsedNote {
  title: string;
  tags: string[];
  date: string | null;
  aliases: string[];
  body: string;
  warnings: string[];
}

/**
 * 将任意 front-matter 字段规范为字符串数组。
 * @param value 原始值
 * @returns 字符串数组
 */
function toStringArray(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [String(value).trim()].filter(Boolean);
}

/**
 * 从正文提取第一个 ATX 一级标题。
 * @param body Markdown 正文
 * @returns 标题文本或 null
 */
function extractFirstHeading(body: string): string | null {
  const match = body.match(/^#\s+(.+)$/m);
  return match ? match[1]!.trim() : null;
}

/**
 * 从正文提取 Obsidian 风格行内标签（如 `#todo`）。
 * 忽略标题行开头的 `# `，以及明显的标题锚点。
 * @param body Markdown 正文
 * @returns 去重后的标签列表
 */
export function extractInlineTags(body: string): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  // 匹配不以行首标题形式出现的 #tag（字母/数字/_/-/中文）
  const re = /(^|[^#\w/])#([\w\u4e00-\u9fff/-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const tag = m[2]!;
    // 跳过纯数字（如 #1）与空
    if (!tag || /^\d+$/.test(tag)) continue;
    if (seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
  }
  return tags;
}

/**
 * 解析 Markdown 文件内容（YAML front-matter + 标题回退）。
 * 解析失败不抛错，回退到无 front-matter 处理并记录警告。
 * @param content 文件原文
 * @param filePath 文件路径（用于文件名回退）
 * @returns 解析结果
 */
export function parseMarkdown(content: string, filePath: string): ParsedNote {
  const warnings: string[] = [];
  const fileTitle = basename(filePath).replace(/\.md$/i, "");

  let data: Record<string, unknown> = {};
  let body = content;

  try {
    const parsed = matter(content);
    data = (parsed.data ?? {}) as Record<string, unknown>;
    body = parsed.content ?? "";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    warnings.push(`front-matter 解析失败，已回退：${message}`);
    body = content;
    data = {};
  }

  const fmTitle =
    typeof data.title === "string" && data.title.trim().length > 0
      ? data.title.trim()
      : null;
  const heading = extractFirstHeading(body);
  const title = fmTitle ?? heading ?? fileTitle;

  const fmTags = toStringArray(data.tags);
  const inlineTags = extractInlineTags(body);
  const tagSeen = new Set<string>();
  const tags: string[] = [];
  for (const t of [...fmTags, ...inlineTags]) {
    if (tagSeen.has(t)) continue;
    tagSeen.add(t);
    tags.push(t);
  }

  const aliases = toStringArray(data.aliases);
  const date =
    data.date == null
      ? null
      : typeof data.date === "string"
        ? data.date
        : String(data.date);

  return { title, tags, date, aliases, body, warnings };
}
