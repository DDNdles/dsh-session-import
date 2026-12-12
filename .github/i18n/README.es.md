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
  <strong>Español</strong> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
</div>

Plugin de **migración local de sesiones y proyectos multi-Harness** para **DeepSeek Harness (DSH)** (inspirado en ZCode). Escanea en modo solo lectura **14 harnesses** (Codex, ZCode, Qoder, Qoder CN, WorkBuddy, WorkBuddy AI, Claude Code, Pi, Hermes, Antigravity, Cursor, OpenCode, Kiro y Kimi Code) desde **Configuración → Importar sesiones**, permitiendo vista previa y migración selectiva a sesiones nativas DSH v4 con creación automática de workspaces.

<p align="center">
  <img alt="Session Import Preview" src="../../docs/preview.svg" width="100%" />
</p>

## Instalación (`0.1.6`)

Instala directamente desde npm ([`@ddnoodles/dsh-session-import`](https://www.npmjs.com/package/@ddnoodles/dsh-session-import)):

```bash
# Perfil CLI / Web
dsh plugin --profile web add @ddnoodles/dsh-session-import

# Perfil Desktop (tras cerrar Desktop)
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
