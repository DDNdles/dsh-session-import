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
  <strong>Français</strong> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
</div>

Plugin de **migration locale multi-Harness de sessions et projets** pour **DeepSeek Harness (DSH)** (inspiré de ZCode). Analyse en lecture seule **14 harnesses** (Codex, ZCode, Qoder, Qoder CN, WorkBuddy, WorkBuddy AI, Claude Code, Pi, Hermes, Antigravity, Cursor, OpenCode, Kiro et Kimi Code) dans **Paramètres → Import de sessions** pour prévisualiser et migrer sélectivement vers des sessions natives DSH v4.

<p align="center">
  <img alt="Session Import Preview" src="../../docs/preview.svg" width="100%" />
</p>

## Installation (`0.1.6`)

Installez directement depuis npm ([`@ddnoodles/dsh-session-import`](https://www.npmjs.com/package/@ddnoodles/dsh-session-import)) :

```bash
# Profil CLI / Web
dsh plugin --profile web add @ddnoodles/dsh-session-import

# Profil Desktop (après avoir fermé Desktop)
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
