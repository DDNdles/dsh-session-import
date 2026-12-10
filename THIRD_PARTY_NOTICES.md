# Third-Party Notices

The local cross-harness discovery UX, project-grouped selective migration workflow, and
source-attribution model in `dsh-session-import` are inspired by [zai-org/ZCode](https://github.com/zai-org/ZCode)
(Apache License 2.0) and follow DeepSeek Harness's canonical v4 session event builder conventions.

All source harness formats (Codex, ZCode, Qoder, Qoder CN, WorkBuddy, WorkBuddy AI, Claude Code, Pi,
Hermes, Antigravity, Cursor, OpenCode, Kiro, and Kimi Code) are parsed strictly read-only from the user's
own local data directories. Official harness brand SVG logos in `src/client/assets/logos/` are sourced from
[lobehub/lobe-icons](https://github.com/lobehub/lobe-icons) (`@lobehub/icons-static-svg`, MIT License) and
the official [WorkBuddy AI](https://www.workbuddy.ai/) web brand asset. Trademarks and brand marks belong
to their respective owners.

Dependencies retain their respective licenses. React and `@deepseek-ai/dsh-client-ui-primitives`
are supplied by the DeepSeek Harness client at runtime; this plugin does not distribute duplicate
frontend runtimes.
