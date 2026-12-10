![Local discovery across 14 coding harnesses and selective migration into native DeepSeek Harness v4 sessions](preview.svg)

## Highlights

- **14 Coding Harnesses Supported**: Automatically discovers local history and project directories from **Codex, ZCode, Qoder, Qoder CN, WorkBuddy, WorkBuddy AI, Claude Code, Pi, Hermes, Antigravity, Cursor, OpenCode, Kiro, and Kimi Code** using strictly read-only scanning and WAL-safe SQLite snapshots.
- **ZCode-Style Project-Grouped Selection**: Lives natively inside **Settings → Session Import**, grouping discovered sessions by collapsed-by-default project folders with brand logos, project/session checkboxes, search, sorting, and pre-import transcript preview.
- **Native DSH v4 Validation & Auto Workspaces**: Converts transcripts into canonical DSH v4 events validated via `Session.create()`, preserving turns, reasoning blocks, and tool call trajectories, while automatically matching or registering DSH workspaces.
- **Persistent Scan Cache & Deduplication**: Persists local scan results so reopening Settings loads instantaneously without repeated disk scans (click **Rescan** anytime to refresh), while tracking imported source IDs to prevent duplicates.
