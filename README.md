# mdsearch

完全本地运行的 Markdown 笔记检索 CLI：扫描 → 索引 → 全文检索，零外部服务依赖。

## 要求

- [Bun](https://bun.sh) >= 1.2

## 安装

```bash
bun install
```

开发时直接运行：

```bash
bun run src/index.ts --help
```

## 用法

```bash
# 建立 / 更新索引
bun run src/index.ts index ~/notes
bun run src/index.ts index ~/notes --force   # 强制全量重建

# 全文检索
bun run src/index.ts search "关键词"
bun run src/index.ts search "关键词" --tag work -n 20
bun run src/index.ts search "关键词" --path "projects/**/*.md"
bun run src/index.ts search "关键词" --json --context 2

# 标签统计
bun run src/index.ts tags
bun run src/index.ts tags --json

# 索引状态
bun run src/index.ts status

# 清理索引
bun run src/index.ts clean              # 清空整个索引库
bun run src/index.ts clean ~/Desktop    # 只清除该目录的索引
```


也可通过 `package.json` 脚本：

```bash
bun start index ./test/fixtures
bun start search "hello"
```

## 配置

| 变量 | 说明 |
|------|------|
| `MDSEARCH_HOME` | 覆盖数据目录（默认 macOS/Linux：`~/.cache/mdsearch`，Windows：`%LOCALAPPDATA%/mdsearch`） |
| `NO_COLOR` | 设置任意非空值则关闭彩色输出 |

索引库文件：`$MDSEARCH_HOME/index.sqlite`。

## Front-matter

支持 Obsidian 风格 YAML front-matter：

```yaml
---
title: 笔记标题
tags: [work, todo]
date: "2024-01-01"
aliases: [别名]
---
```

无 front-matter 时：标题取第一个 `# ` 标题，否则用文件名。正文中的 Obsidian 行内标签（如 `#todo`）会与 front-matter `tags` 合并入库。

## 编译单文件二进制

```bash
bun run build.ts
```

产物位于 `dist/`：

- `mdsearch-macos-arm64`
- `mdsearch-linux-x64`
- `mdsearch-windows-x64.exe`

也可本地编译当前平台：

```bash
bun build src/index.ts --compile --outfile ./mdsearch
```

## 测试

```bash
bun test
```

## 设计决策（v1）

- 仅索引 `.md`（不含 `.markdown` / `.mdx`）
- `--json` 的 `snippet` 为纯文本，不含高亮标记
- 索引库不加密（依赖本机文件权限）
- 单文件超过 1MB 跳过并警告
- 生产依赖仅 `gray-matter`；CLI 参数用手写 `Bun.argv` 解析

## License

MIT
