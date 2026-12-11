#!/usr/bin/env bun
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/** 编译目标定义 */
interface Target {
  outfile: string;
  target: string;
}

const targets: Target[] = [
  { outfile: "mdsearch-macos-arm64", target: "bun-darwin-arm64" },
  { outfile: "mdsearch-linux-x64", target: "bun-linux-x64" },
  { outfile: "mdsearch-windows-x64.exe", target: "bun-windows-x64" },
];

/**
 * 使用 bun build --compile 产出多平台单文件二进制。
 */
async function main(): Promise<void> {
  const dist = join(import.meta.dir, "dist");
  mkdirSync(dist, { recursive: true });

  const entry = join(import.meta.dir, "src", "index.ts");

  for (const t of targets) {
    const outfile = join(dist, t.outfile);
    console.log(`Building ${t.outfile} (${t.target})...`);
    const proc = Bun.spawn(
      [
        "bun",
        "build",
        entry,
        "--compile",
        `--outfile=${outfile}`,
        `--target=${t.target}`,
      ],
      { stdout: "inherit", stderr: "inherit" },
    );
    const code = await proc.exited;
    if (code !== 0) {
      console.error(`构建失败：${t.outfile}（exit ${code}）`);
      process.exit(code);
    }
  }

  console.log(`完成：产物位于 ${dist}`);
}

await main();
