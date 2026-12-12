<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-session-import" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="../../package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="../../src/core/adapters/index.ts"><img alt="14 Harnesses" src="https://img.shields.io/badge/harnesses-14_supported-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="https://www.npmjs.com/package/@ddnoodles/dsh-session-import"><img alt="npm" src="https://img.shields.io/npm/v/@ddnoodles/dsh-session-import?style=flat-square&labelColor=24292F&color=3A7BE0&logo=npm&logoColor=white" /></a>
  <a href="https://github.com/DDNdles/dsh-session-import/releases"><img alt="Release" src="https://img.shields.io/github/v/release/DDNdles/dsh-session-import?style=flat-square&labelColor=24292F&color=3A7BE0&label=release" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src="../assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <a href="../../README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architecture">01 Architecture</a> &nbsp;&nbsp;
  <a href="#installation--usage">02 Installation &amp; Usage</a> &nbsp;&nbsp;
  <a href="#supported-harnesses--ui">03 Supported Harnesses &amp; UI</a> &nbsp;&nbsp;
  <a href="#ecosystem">04 Ecosystem</a> &nbsp;&nbsp;
  <a href="#repository-layout">05 Repository Layout</a>
</p>
</div>

A **multi-harness local session and project migration plugin** for **DeepSeek Harness (DSH)**, inspired by ZCode's local migration workflow. It scans local history and workspaces across **14 coding harnesses** (Codex, ZCode, Qoder, Qoder CN, WorkBuddy Domestic & International, Claude Code, Pi, Hermes, Antigravity, Cursor, OpenCode, Kiro, and Kimi Code), lets you preview transcripts and selectively pick projects or sessions, and converts them into native, validated DSH v4 sessions under **Settings → Session Import**.

<p align="center">
  <img alt="Session Import Preview" src="../../docs/preview.svg" width="100%" />
</p>

> **Design Boundaries & Attribution**: Zero custom session event types, strictly read-only source scanning, and native integration inside **Settings → Session Import** built exclusively with `@deepseek-ai/dsh-client-ui-primitives`. SQLite databases are opened read-only via Node 24's built-in `node:sqlite` with automatic WAL snapshot fallback (zero native addons), and every imported session is validated via DSH's real `Session.create()` before persistence. See [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architecture

| Layer | Core Modules | Responsibility |
| --- | --- | --- |
| **14 Harness Adapters** | `src/core/adapters/*.ts` | Cross-platform discovery and parsing across JSONL, JSON, Pi DAG trees, SQLite (`opencode.db` v2/v1, Cursor `state.vscdb`, Hermes `state.db`, Kiro CLI `data.sqlite3`, WorkBuddy), Kimi `wire.jsonl`, and Antigravity transcripts |
| **Read-Only Storage Layer** | `src/core/paths.ts` + `sqlite.ts` | Zero-dependency Node 24 `node:sqlite` reader with WAL-safe temp snapshot fallback, greedy encoded-path decoding, and `file://` URI resolution |
| **Canonical DSH v4 Converter** | `src/core/converter.ts` | Translates normalized messages, reasoning blocks, and tool call/result pairs into DSH v4 session events validated with `Session.create()` |
| **Host Migration Service** | `src/host/service.ts` + `storage.ts` + `rpc.ts` | Persists via native `sessionPersistence`, warms `sessionProjectionCache`, matches or creates workspaces via `workspaceRegistry`, tracks dedup history, and enforces owner RPC auth |
| **Native Settings UI** | `src/client/settings.tsx` | ZCode-style migration workbench built with `@deepseek-ai/dsh-client-ui-primitives`: source filter pills, project-grouped checkboxes, transcript preview modal, and custom path overrides |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Installation & Usage

### Requirements

- **DeepSeek Harness**: `>= 0.2.2-rc.1 < 0.3.0` (CLI, Web, and Desktop)
- **Node.js**: `>= 24.0.0` (built-in ESM & `node:sqlite`)

### Build & Install (`0.1.6`)

Published on npm as [`@ddnoodles/dsh-session-import`](https://www.npmjs.com/package/@ddnoodles/dsh-session-import). Install directly from npm:

```bash
# CLI / Web profile
dsh plugin --profile web add @ddnoodles/dsh-session-import

# Desktop profile (after closing Desktop)
dsh plugin --profile desktop add @ddnoodles/dsh-session-import
```

```bash
git clone https://github.com/DDNdles/dsh-session-import.git
cd dsh-session-import
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**CLI / Web profile:**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/ddnoodles-dsh-session-import-0.1.7.tgz
node scripts/verify-profile.mjs --profile web
```

**Desktop client:**

Install the `.tgz` from **Settings → Plugins → Install from file**, or run:

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\ddnoodles-dsh-session-import-0.1.7.tgz"
node scripts/verify-profile.mjs --profile desktop
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Supported Harnesses & UI

Supports all 14 coding harnesses out of the box with environment-variable and custom-directory overrides:
**Codex**, **ZCode**, **Qoder**, **Qoder CN**, **WorkBuddy (Domestic)**, **WorkBuddy AI**, **Claude Code**, **Pi (`pi-coding-agent`)**, **Hermes Agent**, **Antigravity**, **Cursor**, **OpenCode**, **Kiro**, and **Kimi Code**.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Ecosystem

Migrated sessions are 100% native DeepSeek Harness v4 logs attached to real DSH workspaces—immediately resumable and fully compatible with [`dsh-toolsearch`](https://github.com/DDNdles/dsh-toolsearch), [`dsh-share`](https://github.com/DDNdles/dsh-share), [`dsh-archive-manager`](https://github.com/DDNdles/dsh-archive-manager), and [`dsh-autocompact`](https://github.com/DDNdles/dsh-autocompact).

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Repository Layout

```text
dsh-session-import/
├── src/core/          # 14 harness adapters, read-only SQLite wrapper, path decoder, DSH v4 converter
├── src/host/          # Cordis plugin entry, scan/preview/import service, dedup state, Typert RPC
├── src/client/        # Native Settings → Session Import UI using @deepseek-ai/dsh-client-ui-primitives
├── locale/            # 8 UI locale bundles (zh / en / ja / de / es / fr / pt / ru)
├── docs/              # Plugin detail docs and schematic preview SVGs
├── scripts/           # build / verify / verify-profile
└── tests/             # All 14 adapters + Session.create() validation + host service + install-context
```
