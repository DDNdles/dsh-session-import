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
  <strong>Deutsch</strong> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
</div>

Ein **Multi-Harness-Plugin für Sitzungs- und Projektmigration** in **DeepSeek Harness (DSH)** (inspiriert von ZCode). Durchsucht lokal und streng schreibgeschützt **14 Coding-Harnesses** (Codex, ZCode, Qoder, Qoder CN, WorkBuddy, WorkBuddy International, Claude Code, Pi, Hermes, Antigravity, Cursor, OpenCode, Kiro, Kimi Code) und migriert ausgewählte Projekte und Verläufe unter **Einstellungen → Sitzungsimport** direkt als validierte native DSH-v4-Sitzungen.

<p align="center">
  <img alt="Session Import Preview" src="../../docs/preview.svg" width="100%" />
</p>

## Installation (`0.1.0`)

```bash
git clone https://github.com/DDNdles/dsh-session-import.git
cd dsh-session-import
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-session-import-0.1.0.tgz
```
