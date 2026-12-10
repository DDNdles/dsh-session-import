<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-session-import" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../README.md">简体中文</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <strong>Русский</strong>
</p>
</div>

Плагин **миграции локальных сессий и проектов из других Harness** для **DeepSeek Harness (DSH)** (в стиле ZCode). Автоматически сканирует в режиме только для чтения **14 инструментов** (Codex, ZCode, Qoder, Qoder CN, WorkBuddy, WorkBuddy International, Claude Code, Pi, Hermes, Antigravity, Cursor, OpenCode, Kiro, Kimi Code) в разделе **Настройки → Импорт сессий** и переносит выбранные диалоги и проекты в нативные сессии DSH v4.

<p align="center">
  <img alt="Session Import Preview" src="../../docs/preview.svg" width="100%" />
</p>

## Установка (`0.1.1`)

```bash
git clone https://github.com/DDNdles/dsh-session-import.git
cd dsh-session-import
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-session-import-0.1.1.tgz
```
