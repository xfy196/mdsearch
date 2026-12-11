import { describe, expect, test } from "bun:test";
import { extractInlineTags, parseMarkdown } from "../src/parser.ts";

describe("parseMarkdown", () => {
  test("解析 front-matter 字段", () => {
    const content = `---
title: My Title
tags:
  - a
  - b
date: "2024-06-01"
aliases: [x, y]
---

Body text here.
`;
    const parsed = parseMarkdown(content, "/tmp/note.md");
    expect(parsed.title).toBe("My Title");
    expect(parsed.tags).toEqual(["a", "b"]);
    expect(parsed.date).toBe("2024-06-01");
    expect(parsed.aliases).toEqual(["x", "y"]);
    expect(parsed.body).toContain("Body text");
    expect(parsed.warnings).toEqual([]);
  });

  test("无 front-matter 时取一级标题", () => {
    const parsed = parseMarkdown("# Heading One\n\nbody", "/tmp/file.md");
    expect(parsed.title).toBe("Heading One");
    expect(parsed.tags).toEqual([]);
  });

  test("无标题时回退文件名", () => {
    const parsed = parseMarkdown("just text", "/notes/my-note.md");
    expect(parsed.title).toBe("my-note");
  });

  test("tags 为逗号分隔字符串时拆分", () => {
    const content = `---
title: T
tags: foo, bar
---
x
`;
    const parsed = parseMarkdown(content, "/t.md");
    expect(parsed.tags).toEqual(["foo", "bar"]);
  });

  test("合并 front-matter 与行内 #tag", () => {
    const content = `---
tags: [work]
---

# Hello
#todo 世界
`;
    const parsed = parseMarkdown(content, "/a.md");
    expect(parsed.tags).toContain("work");
    expect(parsed.tags).toContain("todo");
  });
});

describe("extractInlineTags", () => {
  test("提取 #todo", () => {
    expect(extractInlineTags("# Hello\n#todo 世界\n")).toEqual(["todo"]);
  });
});
