![Local discovery across 14 coding harnesses and selective migration into native DeepSeek Harness v4 sessions](preview.svg)

## Highlights

- **14 Coding Harnesses Supported**: Automatically discovers local history and project directories from **Codex, ZCode, Qoder, Qoder CN, WorkBuddy (Domestic & International), Claude Code, Pi, Hermes, Antigravity, Cursor, OpenCode, Kiro, and Kimi Code** using strictly read-only scanning and WAL-safe SQLite snapshots.
- **ZCode-Style Project-Grouped Selection**: Lives natively inside **Settings → Session Import**, grouping discovered sessions by project with project/session checkboxes, search, sorting, and pre-import transcript preview.
- **Native DSH v4 Validation & Auto Workspaces**: Converts transcripts into canonical DSH v4 events validated via `Session.create()`, preserving turns, reasoning blocks, and tool call trajectories, while automatically matching or registering DSH workspaces.
- **Idempotent Deduplication & Custom Paths**: Tracks imported source IDs to badge already-migrated sessions and prevent duplicates, with per-harness custom directory overrides and optional project-only workspace migration.
