<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero.svg" />
  <img alt="dsh-session-import" src=".github/assets/hero.svg" width="100%" />
</picture>
<p>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="src/core/adapters/index.ts"><img alt="14 Harnesses" src="https://img.shields.io/badge/harnesses-14_supported-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="https://www.npmjs.com/package/@ddnoodles/dsh-session-import"><img alt="npm" src="https://img.shields.io/npm/v/@ddnoodles/dsh-session-import?style=flat-square&labelColor=24292F&color=3A7BE0&logo=npm&logoColor=white" /></a>
  <a href="https://github.com/DDNdles/dsh-session-import/releases"><img alt="Release" src="https://img.shields.io/github/v/release/DDNdles/dsh-session-import?style=flat-square&labelColor=24292F&color=3A7BE0&label=release" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src=".github/assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <strong>简体中文</strong> ·
  <a href=".github/i18n/README.en.md">English</a> ·
  <a href=".github/i18n/README.ja.md">日本語</a> ·
  <a href=".github/i18n/README.de.md">Deutsch</a> ·
  <a href=".github/i18n/README.es.md">Español</a> ·
  <a href=".github/i18n/README.fr.md">Français</a> ·
  <a href=".github/i18n/README.pt.md">Português</a> ·
  <a href=".github/i18n/README.ru.md">Русский</a>
</p>
<p>
  <a href="#核心架构">01 核心架构</a> &nbsp;&nbsp;
  <a href="#安装与使用">02 安装与使用</a> &nbsp;&nbsp;
  <a href="#支持列表与界面">03 支持列表与界面</a> &nbsp;&nbsp;
  <a href="#生态联动">04 生态联动</a> &nbsp;&nbsp;
  <a href="#仓库结构">05 仓库结构</a>
</p>
</div>

面向 **DeepSeek Harness (DSH)** 的**跨 Harness 会话与项目迁移插件**（仿 ZCode 迁移体验）。自动只读扫描本机 **14 款主流 AI 编码 Harness**（Codex、ZCode、Qoder、Qoder CN、WorkBuddy 国内版/海外版、Claude Code、Pi、Hermes、Antigravity、Cursor、OpenCode、Kiro、Kimi Code）的历史会话与项目目录，支持按项目分组预览、可选择勾选迁移，并自动转换校验为 DSH 原生 v4 会话与工作区，设置入口位于「设置 → 会话迁移」。

<p align="center">
  <img alt="跨 Harness 会话迁移界面预览" src="docs/preview.zh.svg" width="100%" />
</p>

> **设计边界与致谢**：插件坚持零自定义会话事件类型、严格只读扫描与最小侵入原则——所有交互融入客户端原生「设置 → 会话迁移」页并完全复用官方 `@deepseek-ai/dsh-client-ui-primitives` 组件，SQLite 源库通过 Node 24 内置 `node:sqlite` 只读模式及 WAL 临时快照安全读取（零原生编译依赖、绝不改动原工具数据），写入前均经 DSH 真实 `Session.create()` 校验。跨工具迁移交互与项目分组选择体验参照 ZCode 设计，完整归属见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [LICENSE](LICENSE)。

<img alt="01" src=".github/assets/route-01.svg" width="100%" />

## 核心架构

| 层级 | 核心组件 | 职责说明 |
| --- | --- | --- |
| **14 款 Harness 适配器** | `src/core/adapters/*.ts` | 跨平台（Windows / macOS / Linux + 环境变量 + 自定义目录）统一发现与解析 14 款主流工具的 JSONL、JSON、树状 DAG（Pi）、SQLite（OpenCode v2/v1、Cursor、Hermes、Kiro CLI、WorkBuddy）、Event Stream（Kimi Code）及 Antigravity Transcript |
| **只读安全存储层** | `src/core/paths.ts` + `sqlite.ts` | 基于 Node 24 原生 `node:sqlite` 实现零原生编译依赖的只读 SQLite 读取（锁库时自动回退至 WAL 临时只读快照）；内置编码路径贪心文件系统还原与 `file://` URI 解码 |
| **原生 DSH v4 转换器** | `src/core/converter.ts` | 对齐 DSH 官方 `LogBuilder` 规范，将异构对话无损转换为标准 `turn/start`、`step/start`、`user/message`、`assistant/message`（含 `reasoning`）、`tool/call`、`tool/result` 与 `session/title` 事件，写入前经 `Session.create()` 真实验证 |
| **工作区与幂等服务** | `src/host/service.ts` + `storage.ts` + `rpc.ts` | 通过 DSH 原生 `sessionPersistence`、`sessionProjectionCache` 与 `workspaceRegistry` 完成会话落盘与工作区自动匹配/新建，并通过 `~/.dsh/dsh-session-import/state.json` 实现来源去重与 Owner 权限校验 |
| **原生设置迁移台** | `src/client/settings.tsx` | 复用 `@deepseek-ai/dsh-client-ui-primitives` 构建 ZCode 风格迁移工作台：来源徽章筛选、项目树多选、对话预览弹窗、一键仅添加项目工作区及高级路径覆盖 |

<img alt="02" src=".github/assets/route-02.svg" width="100%" />

## 安装与使用

### 运行要求

| 依赖 | 要求 | 说明 |
| --- | --- | --- |
| <img alt="DSH" src=".github/assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | 同时兼容 CLI、Web 与 Desktop 客户端 |
| Node.js | `>= 24.0.0` | 原生 ESM 运行时与内置 `node:sqlite`（零原生依赖编译） |
| 搭配推荐 | [`dsh-share`](https://github.com/DDNdles/dsh-share) · [`dsh-archive-manager`](https://github.com/DDNdles/dsh-archive-manager) | 迁移后的原生会话可直接分享导出、归档管理或继续对话 |

### 安装插件

已发布至 npm（[`@ddnoodles/dsh-session-import`](https://www.npmjs.com/package/@ddnoodles/dsh-session-import)），推荐直接一键安装：

```bash
# CLI / Web profile
dsh plugin --profile web add @ddnoodles/dsh-session-import

# Desktop 客户端（退出 Desktop 后执行）
dsh plugin --profile desktop add @ddnoodles/dsh-session-import
```

可从 [Releases](https://github.com/DDNdles/dsh-session-import/releases) 下载已发布版本。下方命令从源码构建并安装 `0.1.6`：

```bash
git clone https://github.com/DDNdles/dsh-session-import.git
cd dsh-session-import
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**方式一：CLI / Web profile 安装**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/ddnoodles-dsh-session-import-0.1.7.tgz
node scripts/verify-profile.mjs --profile web
```

**方式二：Desktop 客户端安装**

在客户端 **设置 → 插件 → 从文件安装** 中选择 `.tgz` 包，或在客户端退出后使用内置 CLI 安装并重启：

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\ddnoodles-dsh-session-import-0.1.7.tgz"
node scripts/verify-profile.mjs --profile desktop
```

安装重启后即可使用：
1. 打开 **设置 → 会话迁移**，插件自动扫描本机 14 款主流 Harness 并按项目目录分组呈现。
2. 可按来源工具筛选、搜索关键词、点击「预览」查看原对话详情、勾选任意项目或单条会话。
3. 选择目标策略（**按原项目自动匹配/新建 DSH 工作区** 或 **导入到指定工作区**），点击 **迁移所选会话** 即可在 DSH 侧边栏立刻看到并继续对话。

<img alt="03" src=".github/assets/route-03.svg" width="100%" />

## 支持列表与界面

| 界面 / 能力 | 位置 | 特性说明 |
| --- | --- | --- |
| **14 款来源实时扫描** | 设置 → 会话迁移 | 自动探测已安装的 Harness 根目录、项目数、会话数与已迁移计数，支持一键重新扫描与自定义目录覆盖 |
| **项目树多选与工作区关联** | 项目与会话列表 | 同路径项目自动标记「已关联 DSH 工作区」，未注册的本地目录标记「将自动创建工作区」并支持「仅添加为工作区」 |
| **导入前对话预览** | 原生 `Modal` 预览窗 | 按需解析单条会话的完整消息、模型思考过程与工具调用名，确认无误后再勾选迁移 |
| **高保真可选项** | 迁移选项区 | 自由开关「保留工具调用」「保留思考过程」「自动创建工作区」「标题附加来源前缀（如 `[Codex]`）」「跳过已导入会话」 |
| **防重复幂等记录** | `~/.dsh/dsh-session-import/state.json` | 每次导入自动登记来源 ID，重新扫描自动标记「已导入」并支持一键重置去重记录 |

<details open>
<summary>展开查看全部 14 款支持的 Harness 及默认扫描路径</summary>

| # | Harness | 默认扫描路径（跨平台 + 环境变量） | 解析格式 |
| --- | --- | --- | --- |
| 1 | **OpenAI Codex** | `$CODEX_HOME` · `~/.codex/sessions` · `~/.codex/archived_sessions` | `rollout-*.jsonl` + `session_index.jsonl`（自动过滤系统/开发者模板） |
| 2 | **ZCode** | `$ZCODE_HOME` · `~/.zcode/v2/sessions` · `~/.zcode/sessions` | `*.json`（`meta` + `messages` + `thinking` + `toolCalls`） |
| 3 | **Qoder** | `$QODER_CONFIG_DIR` · `~/.qoder/projects` · `~/.qoder-cli/projects` | `*.jsonl`（`workspace-directories` + `runtime-config` + 对话事件） |
| 4 | **Qoder CN（国内版）** | `$QODER_CN_CONFIG_DIR` · `~/.qoder-cn/projects` | `*.jsonl`（国内版独立目录隔离识别） |
| 5 | **WorkBuddy（国内版）** | `$WORKBUDDY_CONFIG_DIR` · `$CODEBUDDY_CONFIG_DIR` · `~/.workbuddy` · `~/.codebuddy` | Responses/Claude JSONL + `workbuddy.db` SQLite 混合解析 |
| 6 | **WorkBuddy 海外版** | `$WORKBUDDY_INTL_CONFIG_DIR` · `~/.workbuddy-ai` · `WorkBuddy AI` | Responses/Claude JSONL（提取 `<user_query>` 与 `reasoning`）+ SQLite |
| 7 | **Claude Code** | `$CLAUDE_CONFIG_DIR` · `~/.claude/projects` | `*.jsonl` + `sessions-index.json`（自动跳过 sidechain/meta） |
| 8 | **Pi (`pi-coding-agent`)** | `$PI_CODING_AGENT_DIR` · `~/.pi/agent/sessions` | 树状 `parentId` JSONL（自动沿最新叶子回溯重建主分支） |
| 9 | **Hermes Agent** | `$HERMES_HOME` · `~/.hermes/state.db` · `~/.hermes/sessions` | SQLite（`sessions` + `messages`）+ JSONL 回退 |
| 10 | **Antigravity** | `$ANTIGRAVITY_HOME` · `~/.gemini/antigravity/brain` | `transcript.jsonl` + `annotations/*.pbtxt` 标题 + `conversations/*.db` 工作区路径 |
| 11 | **Cursor** | `$CURSOR_USER_DATA_DIR` · `Cursor/User/globalStorage/state.vscdb` | `cursorDiskKV` / `ItemTable`（`composerData:*` + `bubbleId:*` + `workspaceStorage`） |
| 12 | **OpenCode** | `$OPENCODE_DATA_DIR` · `~/.local/share/opencode/opencode.db` | 同时兼容 **v2**（`session_v2`/`session_message`）、**v1**（`session`/`message`/`part`）与旧版 JSON |
| 13 | **Kiro** | `$KIRO_HOME` · `Kiro/User/globalStorage/kiro.kiroagent` · `kiro-cli/data.sqlite3` | Kiro IDE `.chat`/`.json` + Kiro CLI `conversations_v2` / `conversations` SQLite |
| 14 | **Kimi Code** | `$KIMI_CODE_HOME` · `$KIMI_DATA_DIR` · `~/.kimi` · `~/.kimi-code` · `kimi-desktop` | `wire.jsonl` 事件流 + `context.jsonl` + `session_index.jsonl` + `kimi.json` 路径哈希反查 |

</details>

<img alt="04" src=".github/assets/route-04.svg" width="100%" />

## 生态联动

`dsh-session-import` 生成的是 **100% 标准 DeepSeek Harness v4 原生会话与工作区**，与全部官方能力及社区插件无缝协同：

- **即刻继续对话与压缩**：导入后直接沿用 DSH 当前模型、工具权限与上下文压缩能力（如 [`dsh-toolsearch`](https://github.com/DDNdles/dsh-toolsearch)、[`dsh-autocompact`](https://github.com/DDNdles/dsh-autocompact)），无需重新向模型交代项目背景。
- **配合归档与分享插件**：迁移后的会话可直接在 [`dsh-share`](https://github.com/DDNdles/dsh-share) 中按轮次切片导出分享，或在 [`dsh-archive-manager`](https://github.com/DDNdles/dsh-archive-manager) 与 [`dsh-turn-rail`](https://github.com/DDNdles/dsh-turn-rail) 中统一检索浏览。

<img alt="05" src=".github/assets/route-05.svg" width="100%" />

## 仓库结构

```text
dsh-session-import/
├── src/
│   ├── core/
│   │   ├── adapters/             # 14 款主流 Harness 只读发现与解析适配器 + 共享块提取器
│   │   ├── converter.ts          # 规范化 DSH v4 事件流构建器（对齐官方 LogBuilder）
│   │   ├── paths.ts              # 跨平台路径解析、编码项目名还原与 JSONL/JSON 读取
│   │   ├── sqlite.ts             # 基于 Node 24 node:sqlite 的只读 WAL 安全封装
│   │   └── types.ts              # 统一领域类型与 14 款 Harness 元数据表
│   ├── host/                     # Cordis 插件入口、扫描/预览/迁移服务、原子持久化与 Typert RPC
│   └── client/                   # 原生设置页（复用 @deepseek-ai/dsh-client-ui-primitives）
├── locale/                       # 8 门 DSH 界面语言包（zh / en / ja / de / es / fr / pt / ru）
├── docs/                         # DSH 插件详情页文档与矢量预览图（DETAIL*.md / preview*.svg）
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 14 款适配器 + DSH Session.create() 校验 + 端到端迁移 + 打包激活校验
```
