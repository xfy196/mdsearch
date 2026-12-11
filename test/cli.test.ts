import { describe, expect, test } from "bun:test";
import { parseArgv } from "../src/cli.ts";
import { matchGlob, toFtsQuery } from "../src/search.ts";

describe("parseArgv", () => {
  test("解析 index --force", () => {
    const r = parseArgv(["bun", "src/index.ts", "index", "./notes", "--force"]);
    expect(r).toEqual({
      command: "index",
      path: "./notes",
      force: true,
    });
  });

  test("解析 search 选项", () => {
    const r = parseArgv([
      "bun",
      "src/index.ts",
      "search",
      "hello",
      "-n",
      "5",
      "--tag",
      "work",
      "--json",
      "--context",
      "2",
    ]);
    expect(r.command).toBe("search");
    if (r.command === "search") {
      expect(r.query).toBe("hello");
      expect(r.limit).toBe(5);
      expect(r.tag).toBe("work");
      expect(r.json).toBe(true);
      expect(r.context).toBe(2);
    }
  });

  test("未知命令返回 error", () => {
    const r = parseArgv(["bun", "src/index.ts", "foo"]);
    expect(r.command).toBe("error");
    if (r.command === "error") expect(r.exitCode).toBe(2);
  });
});

describe("matchGlob / toFtsQuery", () => {
  test("glob 匹配嵌套路径", () => {
    expect(matchGlob("nested/*", "nested/deep.md")).toBe(true);
    expect(matchGlob("**/*.md", "nested/deep.md")).toBe(true);
    expect(matchGlob("hello.md", "todo.md")).toBe(false);
  });

  test("FTS 查询按词 AND", () => {
    expect(toFtsQuery("hello world")).toBe('"hello" AND "world"');
  });
});
