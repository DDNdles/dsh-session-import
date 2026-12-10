![本机 14 款主流 Harness 历史会话与项目扫描并一键迁移为 DeepSeek Harness 原生会话示意图](preview.zh.svg)

## 功能亮点

- **一站式扫描 14 款主流 Harness**：自动发现本机 **Codex、ZCode、Qoder、Qoder CN、WorkBuddy、WorkBuddy AI、Claude Code、Pi、Hermes、Antigravity、Cursor、OpenCode、Kiro、Kimi Code** 的本地历史会话与项目目录，严格只读扫描（SQLite 采用只读与 WAL 快照隔离），绝不改动源工具文件。
- **仿 ZCode 按项目分组勾选迁移**：在原生 **设置 → 会话迁移** 中按项目路径聚合全部来源会话（默认折叠项目目录，按需展开），支持 14 款工具品牌 Logo 筛选、项目级/会话级多选、关键词筛选、排序与导入前对话预览。
- **原生 DSH v4 校验写入 + 工作区自动创建**：迁移前经 DSH 真实 `Session.create()` 校验并写入原生 `session.v4.jsonl.zstd` 与投影缓存，完整保留多轮对话、思考过程（`reasoning`）与工具调用轨迹；同路径项目自动关联现有工作区，缺失的本地项目目录自动创建 DSH 工作区。
- **本地扫描缓存与幂等去重**：扫描结果自动持久化缓存，重复打开设置页秒开不重复扫描（点击「重新扫描」可手动刷新）；持久化记录已迁移来源 ID 防止重复导入，支持自定义各 Harness 数据目录。
