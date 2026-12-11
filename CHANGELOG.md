# Changelog

## 1.0.0 — 2026-12-11

### Added

- `index`：递归扫描 `.md`，解析 YAML front-matter 与行内 `#tag`，增量索引（指纹跳过）
- `search`：SQLite FTS5 全文检索，标题/标签/正文加权，支持 `--tag` / `--path` / `--json` / `--context`
- `tags`：标签出现文件数统计
- `status`：索引库路径、文件数、上次更新、磁盘占用
- `clean`：清空整个索引库，或只清除指定目录的 collection
- 彩色终端输出（尊重 `NO_COLOR`）
- `MDSEARCH_HOME` 覆盖数据目录
- `bun run build.ts` 产出 macOS arm64 / Linux x64 / Windows x64 单文件二进制
