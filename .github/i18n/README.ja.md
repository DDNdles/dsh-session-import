<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-session-import" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../README.md">简体中文</a> ·
  <a href="README.en.md">English</a> ·
  <strong>日本語</strong> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
</div>

**DeepSeek Harness (DSH)** 向けの **マルチ Harness セッション・プロジェクト移行プラグイン**（ZCode 風の移行体験）。ローカルにある主要 **14 種の AI コーディング Harness**（Codex、ZCode、Qoder、Qoder CN、WorkBuddy 国内/海外版、Claude Code、Pi、Hermes、Antigravity、Cursor、OpenCode、Kiro、Kimi Code）の履歴とプロジェクトを読み取り専用で自動スキャンし、**設定 → セッション移行** からプレビューしてネイティブ DSH v4 セッションへ選択移行できます。

<p align="center">
  <img alt="Session Import Preview" src="../../docs/preview.svg" width="100%" />
</p>

## 主な機能

- **14 種 Harness 対応**：JSONL / JSON / Pi DAG / SQLite（Node 24 内蔵 `node:sqlite` + WAL スナップショット）/ Kimi `wire.jsonl` / Antigravity `transcript.jsonl` をゼロネイティブ依存で安全に読み込み。
- **プロジェクト単位の選択＆ワークスペース自動作成**：元プロジェクトパスで既存の DSH ワークスペースを自動一致し、未登録のローカルディレクトリは自動作成可能。
- **ネイティブ DSH v4 検証**：書き込み前に DSH の `Session.create()` で検証し、思考ブロック（`reasoning`）とツール呼び出し履歴を忠実に保持。

## インストール（`0.1.6`）

npm（[`@ddnoodles/dsh-session-import`](https://www.npmjs.com/package/@ddnoodles/dsh-session-import)）から直接インストールできます：

```bash
# CLI / Web profile
dsh plugin --profile web add @ddnoodles/dsh-session-import

# Desktop クライアント（終了後に実行）
dsh plugin --profile desktop add @ddnoodles/dsh-session-import
```

```bash
git clone https://github.com/DDNdles/dsh-session-import.git
cd dsh-session-import
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/ddnoodles-dsh-session-import-0.1.7.tgz
```
