import { describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { makeFingerprint, scanMarkdownFiles } from "../src/scanner.ts";

describe("makeFingerprint", () => {
  test("由 mtime 与 size 组成", () => {
    expect(makeFingerprint(100, 20)).toBe("100:20");
  });
});

describe("scanMarkdownFiles", () => {
  test("递归扫描 .md 并忽略隐藏目录", async () => {
    const root = join(import.meta.dir, "tmp-scan");
    await mkdir(join(root, "sub"), { recursive: true });
    await mkdir(join(root, ".git"), { recursive: true });
    await mkdir(join(root, "node_modules"), { recursive: true });
    await writeFile(join(root, "a.md"), "# A");
    await writeFile(join(root, "sub", "b.md"), "# B");
    await writeFile(join(root, ".git", "secret.md"), "# secret");
    await writeFile(join(root, "node_modules", "pkg.md"), "# pkg");
    await writeFile(join(root, "skip.txt"), "not md");

    const files = await scanMarkdownFiles(root);
    const rels = files.map((f) => f.relPath).sort();
    expect(rels).toEqual(["a.md", "sub/b.md"]);
  });
});
