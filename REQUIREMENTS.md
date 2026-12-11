# Markdown 笔记检索 CLI（mdsearch）需求文档

> **文档版本**：v1.0
> **状态**：待开发
> **适用范围**：面向 Cursor / Claude Code / 各类 AI 编程代理（Agent）执行的需求规格说明
> **一句话定位**：一个完全本地运行、零外部服务依赖的命令行工具，用于扫描、索引并检索本地 Markdown 笔记。

---

## 0. 给 AI Agent 的执行约定（必读）

本节是给执行本需求的 AI 编程代理看的约束，**优先级高于后文所有内容**。

- **运行时**：必须使用 **Bun >= 1.2**。禁止引入 Node 专属 API 或需要 `npm` 才能装的构建链。
- **语言**：TypeScript（`.ts`），直接由 Bun 执行，不配置独立的转译/打包步骤（发布阶段除外）。
- **包管理**：只用 `bun install` / `bun add`。禁止生成 `package-lock.json` 或 `node_modules` 由 npm 管理。
- **数据库**：只用 Bun 内置 `bun:sqlite`。**禁止**引入 `better-sqlite3`、`sqlite3`、`duckdb` 等第三方驱动。
- **测试**：只用 `bun test`。禁止引入 jest / vitest / mocha。
- **CLI 参数解析**：优先使用 Bun 内置 `Bun.argv` 的极简解析；如确需第三方库，只用 `commander` 或 `cac`，并在 `dependencies` 中显式声明。
- **不得引入**：任何需要联网、需要 API Key、需要 Docker 的依赖（如 Meilisearch、OpenAI、Ollama）。本项目**全程离线**。
- **文件边界**：源码放 `src/`，测试放 `test/`，产物放 `dist/`。不要生成 `src/index.js` 与 `src/index.ts` 并存的情况。
- **提交节奏**：每完成一个 Phase（见 §7）必须能通过 `bun test` 且能手动跑通该 Phase 的验收命令，再进入下一 Phase。
- **不确定时**：停下并询问，不要臆造 API。`bun:sqlite`、`Bun.file`、`Bun.write`、`Bun.argv`、 `$` shell API 的用法以官方文档为准。

---

## 1. 项目背景与目标

### 1.1 背景

用户的 Markdown 笔记散落在多个目录中（如 `~/notes`、`~/docs/obsidian`、`~/work/memo`），缺少一个能快速定位内容的检索手段。现有方案要么依赖云端（隐私风险），要么过重（需要 Elasticsearch / Meilisearch / Docker）。

### 1.2 目标

构建一个**单文件可分发**的 CLI 工具 `mdsearch`，让用户在本机完成"扫描 → 索引 → 检索"闭环：

```bash
mdsearch index  ~/notes            # 建立/更新索引
mdsearch search "查询关键词"        # 全文检索并高亮
mdsearch tags                      # 列出所有标签及其出现次数
mdsearch status                    # 查看索引状态
mdsearch --help                    # 帮助
```

### 1.3 非目标（明确不做）

- ❌ 不做 Web UI / 桌面 GUI（仅 CLI）
- ❌ 不做多用户 / 权限系统
- ❌ 不做云端同步 / 备份
- ❌ 不做向量语义检索 / LLM 重排（列为远期可选，见 §9）
- ❌ 不解析非 Markdown 文件（`.txt` / `.html` / PDF 均不支持）

---

## 2. 用户场景（User Stories）

| 编号 | 角色 | 场景 | 期望结果 |
|------|------|------|----------|
| US-1 | 笔记作者 | 首次使用，指向笔记目录执行 `mdsearch index` | 扫描全部 `.md` 文件，建立本地索引，输出"已索引 N 个文件" |
| US-2 | 笔记作者 | 笔记新增/修改后再次 `mdsearch index` | 只处理变化的文件（增量），未变化文件跳过 |
| US-3 | 笔记作者 | 忘记某段话在哪篇笔记，用关键词 `search` | 返回文件名、命中行号、上下文片段，关键词高亮 |
| US-4 | 笔记作者 | 想按 `#todo` 标签筛笔记 | 支持 `--tag todo` 过滤结果 |
| US-5 | 笔记作者 | Obsidian 风格笔记，含 front-matter | 能解析 `title` / `tags` / `date` 字段并用于检索 |
| US-6 | 脚本作者 | 想把结果喂给其他工具 | 支持 `--json` 输出结构化数据 |
| US-7 | 分发者 | 想在没有 Bun 的机器上使用 | 提供 `bun build --compile` 产出的单文件可执行文件 |

---

## 3. 功能需求（Functional Requirements）

### FR-1：命令 `index` —— 建立/更新索引

- **输入**：目录路径（必填），可选 `--force` 强制全量重建。
- **行为**：
  1. 递归扫描目录下所有 `*.md` / `*.markdown` 文件（忽略 `node_modules`、`.git`、`.obsidian` 隐藏目录）。
  2. 对每个文件计算内容哈希（或对 `mtime + size` 做指纹），与索引库比对。
  3. 新增或内容变化的文件 → 解析并写入索引；未变化 → 跳过；已删除的文件 → 从索引移除。
  4. 输出扫描统计：新增 / 更新 / 删除 / 跳过 数量及耗时。
- **约束**：单次扫描文件数 < 10000 时应在 5 秒内完成（SSD 环境）。

### FR-2：命令 `search` —— 全文检索

- **输入**：
  - `query`：查询字符串（必填）。
  - `-n, --limit <n>`：返回条数，默认 10。
  - `--tag <tag>`：按标签过滤。
  - `--path <glob>`：按文件路径 glob 过滤。
  - `--json`：JSON 输出。
  - `--context <n>`：上下文行数，默认 1。
- **行为**：
  1. 在索引库中做全文匹配（Phase 1 用 `LIKE`，Phase 2 升级到 FTS5，见 §9）。
  2. 命中结果按"标题命中 > 标签命中 > 正文命中"的权重排序。
  3. 每条结果展示：文件相对路径、标题、命中行号、上下文片段（关键词高亮）。
- **约束**：无匹配时输出"未找到"并退出码为 1；有匹配退出码为 0。

### FR-3：Front-matter 解析

- 支持文件开头的 YAML front-matter（`---` 包裹）。
- 识别字段：`title`（string）、`tags`（string[]）、`date`（string，不校验格式）、`aliases`（string[]，可选）。
- 无 front-matter 时：标题取第一个 `# ` 标题行，无则以文件名为标题；标签为空数组。
- 解析失败的文件不中断扫描，记录警告并回退到"无 front-matter"处理。

### FR-4：命令 `tags` —— 标签统计

- 输出索引库内所有标签及其出现的文件数，按数量降序。
- 支持 `--json`。

### FR-5：命令 `status` —— 索引状态

- 输出：索引库路径、已索引文件数、上次更新时间、索引占用磁盘大小。

### FR-6：输出格式与高亮

- 默认输出：彩色（`chalk` 风格，可用 `Bun.color` 或自行实现，禁止引入 chalk 除非在 dependencies 声明）。
- 支持 `NO_COLOR` 环境变量关闭彩色。
- `--json` 输出结构固定（见 §6）。

### FR-7：配置与存储位置

- 索引数据库默认存于：
  - macOS / Linux：`~/.cache/mdsearch/index.sqlite`
  - Windows：`%LOCALAPPDATA%/mdsearch/index.sqlite`
- 可通过环境变量 `MDSEARCH_HOME` 覆盖。
- 首次运行自动创建目录与数据库表。

### FR-8：错误处理

- 路径不存在 → 友好提示 + 退出码 2。
- 数据库损坏 → 提示 `mdsearch index --force` 重建。
- 权限不足 → 提示具体文件路径与原因。
- 未知命令 → 打印 `--help` 并退出码 2。

---

## 4. 非功能需求（Non-Functional Requirements）

| 编号 | 类别 | 指标 |
|------|------|------|
| NFR-1 | 性能 | 索引 1000 篇笔记（平均 2KB） <= 3 秒；单次 search 响应 <= 200ms |
| NFR-2 | 可移植 | 同一份源码在 macOS / Linux / Windows 均可 `bun run` 运行 |
| NFR-3 | 单机离线 | 不发起任何网络请求 |
| NFR-4 | 隐私 | 笔记内容不出本机，索引库虽含正文但仅存于用户目录 |
| NFR-5 | 可维护 | 核心模块单测覆盖率 >= 70%（`bun test --coverage`） |
| NFR-6 | 可分发 | `bun build --compile` 产物 >= 3 平台（mac-arm64 / linux-x64 / win-x64） |
| NFR-7 | 依赖数 | 生产依赖 <= 3 个（`commander`/`cac` + `gray-matter` 可选） |

---

## 5. 技术栈约束（Tech Stack）

| 层次 | 选型 | 说明 |
|------|------|------|
| 运行时 | Bun >= 1.2 | 唯一运行时 |
| 语言 | TypeScript (strict) | `tsconfig.json` 开启 `strict: true` |
| CLI 解析 | Bun.argv（优先） 或 `cac` | 见 §0 |
| 文件扫描 | `readdir` from `node:fs/promises` + `fast-glob`（可选） | 递归遍历 |
| Front-matter | `gray-matter` | 生产依赖 |
| 数据库 | `bun:sqlite` | 内置，无外部驱动 |
| 测试 | `bun test` | 内置 |
| 构建分发 | `bun build --compile` | 单文件产物 |

### 5.1 允许的生产依赖（白名单）

- `gray-matter`（解析 front-matter，几乎是标准）
- `cac` 或 `commander`（仅当手写参数解析不够用）

**除以上两项外，任何新增生产依赖必须先更新本文档 §5.1 再引入。**

---

## 6. 数据契约（Data Contracts）

### 6.1 SQLite 表结构

```sql
-- 索引集合（支持的根目录）
CREATE TABLE collections (
  id          INTEGER PRIMARY KEY,
  path        TEXT    NOT NULL UNIQUE,
  last_scan   INTEGER  -- unix timestamp
);

-- 文档元信息
CREATE TABLE documents (
  id          INTEGER PRIMARY KEY,
  collection_id INTEGER NOT NULL REFERENCES collections(id),
  rel_path    TEXT    NOT NULL,     -- 相对于 collection.path
  title       TEXT,
  tags        TEXT,                 -- JSON array string，如 ["a","b"]
  mtime       INTEGER NOT NULL,
  size        INTEGER NOT NULL,
  fingerprint TEXT    NOT NULL,     -- mtime + size 的哈希
  UNIQUE(collection_id, rel_path)
);

-- 正文分块（为未来 FTS / 向量预留）
CREATE TABLE doc_chunks (
  id          INTEGER PRIMARY KEY,
  doc_id      INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content     TEXT    NOT NULL
);

-- Phase 2 起启用
CREATE VIRTUAL TABLE chunks_fts USING fts5(content, doc_id UNINDEXED);
```

### 6.2 `--json` 输出 schema（search）

```json
{
  "query": "关键词",
  "total": 2,
  "took_ms": 12,
  "results": [
    {
      "file": "notes/meeting.md",
      "title": "Q4 规划",
      "tags": ["work", "plan"],
      "line": 42,
      "score": 0.87,
      "snippet": "...讨论 **关键词** 相关的落地..."
    }
  ]
}
```

### 6.3 退出码约定

| 退出码 | 含义 |
|--------|------|
| 0 | 成功（含"搜索成功但无匹配"以外的所有成功场景） |
| 1 | 搜索无匹配 |
| 2 | 参数错误 / 路径不存在 / 未知命令 |
| 3 | 索引库损坏 / IO 错误 |

---

## 7. 开发阶段（Phases）—— 给 Agent 的执行顺序

> **硬约束**：严格按 Phase 顺序执行。每个 Phase 结束必须满足"完成标准"才能进入下一 Phase。

### Phase 1：骨架 + index 命令（MVP）

**范围**：项目初始化、`bun:sqlite` 建表、`index` 命令递归扫描 + front-matter 解析 + 增量逻辑、`search` 命令用 `LIKE` 查询。

**完成标准**：
```bash
bun test                                  # 全绿
bun run src/index.ts index ./test/fixtures # 输出 "索引 N 个文件"
bun run src/index.ts search "hello"       # 能命中 test/fixtures 下的样例笔记
```

### Phase 2：FTS5 + 排序 + 标签

**范围**：启用 `chunks_fts` 虚拟表；`search` 改用 FTS5 MATCH；实现"标题 > 标签 > 正文"权重；实现 `tags` 命令与 `--tag` 过滤。

**完成标准**：
```bash
bun test                                  # 新增 FTS 相关用例
bun run src/index.ts index ./test/fixtures --force
bun run src/index.ts search "hello" --tag work   # 只返回 work 标签命中
bun run src/index.ts tags                # 输出标签统计
```

### Phase 3：输出美化 + 状态 + 编译分发

**范围**：彩色高亮、`NO_COLOR` 支持、`--json` 输出、`status` 命令、`bun build --compile` 三平台构建脚本。

**完成标准**：
```bash
bun run src/index.ts search "hello" --json | jq .total   # 结构化输出可用
bun run src/index.ts status              # 显示索引状态
bun run build.ts                         # dist/ 下产出 mdsearch-macos-arm64 等
```

### Phase 4：文档与发布

**范围**：`README.md`（安装、用法、配置项）、`CHANGELOG.md`、`LICENSE`（MIT）。

---

## 8. 验收清单（Acceptance Criteria）

执行以下脚本全部通过即视为需求完成：

```bash
# 1. 环境
bun --version                     # >= 1.2

# 2. 安装
bun install                       # 无报错

# 3. 测试
bun test                          # 全绿

# 4. 索引样例
mkdir -p /tmp/mdtest && echo '# Hello
#todo 世界' > /tmp/mdtest/a.md
bun run src/index.ts index /tmp/mdtest
# 期望输出含 "索引 1 个文件"

# 5. 搜索
bun run src/index.ts search "Hello"
# 期望退出码 0，输出含 "a.md"

# 6. 标签
bun run src/index.ts tags
# 期望输出含 "todo"

# 7. JSON 输出
bun run src/index.ts search "Hello" --json
# 期望输出合法 JSON，含 results 数组

# 8. 编译
bun build src/index.ts --compile --outfile /tmp/mdsearch
/tmp/mdsearch search "Hello"      # 独立二进制可用
```

---

## 9. 远期可选（Out of Scope for v1，仅备查）

以下功能**不在 v1 范围**，Agent 不得主动实现，仅保留接口预留：

- BM25 排序替代 FTS5 默认 rank（数据表 `doc_chunks` 已预留）
- 向量嵌入 + 语义搜索（需 Ollama 或本地 GGUF）
- MCP Server 暴露检索能力给 Claude Code / Cursor
- Obsidian wiki-link 解析（`[[link]]` 语法）
- 同义词扩展 / 查询改写

---

## 10. 开放问题（需用户确认后再动工）

> ⚠️ 以下问题如果你（用户）不指定，Agent 应按"默认选择"执行，并在 README 中标注该决策。

1. 是否支持 `.markdown` / `.mdx` 扩展名？—— **默认：仅 `.md`**
2. `--json` 输出的 snippet 是否包含高亮标记？—— **默认：不包含，纯文本**
3. 索引库是否加密？—— **默认：不加密**（用户自行控制文件权限）
4. 单个文件大小上限？—— **默认：1MB，超出跳过并警告**

---

**文档结束。Agent 请从 Phase 1 开始执行。**
