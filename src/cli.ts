/** 解析后的 CLI 命令 */
export type ParsedCli =
  | { command: "help" }
  | { command: "index"; path: string; force: boolean }
  | {
      command: "search";
      query: string;
      limit: number;
      tag?: string;
      pathGlob?: string;
      json: boolean;
      context: number;
    }
  | { command: "tags"; json: boolean }
  | { command: "status" }
  | { command: "clean"; path?: string }
  | { command: "error"; message: string; exitCode: number };

/**
 * 打印帮助文本。
 */
export function printHelp(): void {
  console.log(`mdsearch — 本地 Markdown 笔记检索 CLI

用法:
  mdsearch index <dir> [--force]     建立/更新索引
  mdsearch search <query> [选项]     全文检索
  mdsearch tags [--json]             列出标签统计
  mdsearch status                    查看索引状态
  mdsearch clean [dir]               清空全部索引，或只清指定目录
  mdsearch --help                    显示帮助

search 选项:
  -n, --limit <n>     返回条数（默认 10）
  --tag <tag>         按标签过滤
  --path <glob>       按路径 glob 过滤
  --json              JSON 输出
  --context <n>       上下文行数（默认 1）

环境变量:
  MDSEARCH_HOME       覆盖索引数据目录
  NO_COLOR            禁用彩色输出
`);
}

/**
 * 从 argv 取值标志后的参数。
 * @param argv 参数列表
 * @param i 当前索引
 * @param flag 标志名
 * @returns 值与下一索引
 */
function takeValue(
  argv: string[],
  i: number,
  flag: string,
): { value: string; next: number } {
  const cur = argv[i]!;
  if (cur.includes("=")) {
    return { value: cur.slice(cur.indexOf("=") + 1), next: i + 1 };
  }
  const next = argv[i + 1];
  if (next == null || next.startsWith("-")) {
    throw new Error(`选项 ${flag} 需要参数`);
  }
  return { value: next, next: i + 2 };
}

/**
 * 解析 Bun.argv（跳过 runtime 与脚本路径）。
 * @param argv 完整 argv，默认 Bun.argv
 * @returns 解析结果
 */
export function parseArgv(argv: string[] = Bun.argv): ParsedCli {
  // Bun.argv: [bun, script, ...args]
  const args = argv.slice(2);

  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    return { command: "help" };
  }

  const cmd = args[0]!;

  try {
    if (cmd === "index") {
      let path: string | undefined;
      let force = false;
      let i = 1;
      while (i < args.length) {
        const a = args[i]!;
        if (a === "--force") {
          force = true;
          i += 1;
          continue;
        }
        if (a.startsWith("-")) {
          throw new Error(`未知选项：${a}`);
        }
        if (path != null) {
          throw new Error("index 只接受一个目录路径");
        }
        path = a;
        i += 1;
      }
      if (!path) {
        return {
          command: "error",
          message: "缺少目录路径。用法：mdsearch index <dir>",
          exitCode: 2,
        };
      }
      return { command: "index", path, force };
    }

    if (cmd === "search") {
      let query: string | undefined;
      let limit = 10;
      let tag: string | undefined;
      let pathGlob: string | undefined;
      let json = false;
      let context = 1;
      let i = 1;
      while (i < args.length) {
        const a = args[i]!;
        if (a === "--json") {
          json = true;
          i += 1;
          continue;
        }
        if (a === "-n" || a.startsWith("--limit")) {
          const { value, next } = takeValue(args, i, "--limit");
          limit = Number(value);
          if (!Number.isFinite(limit) || limit < 1) {
            throw new Error("--limit 必须为正整数");
          }
          i = next;
          continue;
        }
        if (a === "--tag" || a.startsWith("--tag=")) {
          const { value, next } = takeValue(args, i, "--tag");
          tag = value;
          i = next;
          continue;
        }
        if (a === "--path" || a.startsWith("--path=")) {
          const { value, next } = takeValue(args, i, "--path");
          pathGlob = value;
          i = next;
          continue;
        }
        if (a === "--context" || a.startsWith("--context=")) {
          const { value, next } = takeValue(args, i, "--context");
          context = Number(value);
          if (!Number.isFinite(context) || context < 0) {
            throw new Error("--context 必须为非负整数");
          }
          i = next;
          continue;
        }
        if (a.startsWith("-")) {
          throw new Error(`未知选项：${a}`);
        }
        if (query != null) {
          throw new Error("search 只接受一个查询字符串");
        }
        query = a;
        i += 1;
      }
      if (!query) {
        return {
          command: "error",
          message: "缺少查询字符串。用法：mdsearch search <query>",
          exitCode: 2,
        };
      }
      return { command: "search", query, limit, tag, pathGlob, json, context };
    }

    if (cmd === "tags") {
      let json = false;
      for (let i = 1; i < args.length; i++) {
        if (args[i] === "--json") json = true;
        else if (args[i]!.startsWith("-")) {
          throw new Error(`未知选项：${args[i]}`);
        }
      }
      return { command: "tags", json };
    }

    if (cmd === "status") {
      return { command: "status" };
    }

    if (cmd === "clean") {
      let path: string | undefined;
      let i = 1;
      while (i < args.length) {
        const a = args[i]!;
        if (a.startsWith("-")) {
          throw new Error(`未知选项：${a}`);
        }
        if (path != null) {
          throw new Error("clean 最多接受一个目录路径");
        }
        path = a;
        i += 1;
      }
      return { command: "clean", path };
    }

    if (cmd === "help") {
      return { command: "help" };
    }

    return {
      command: "error",
      message: `未知命令：${cmd}`,
      exitCode: 2,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { command: "error", message, exitCode: 2 };
  }
}
