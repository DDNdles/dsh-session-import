import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  decodeEncodedProjectDir,
  dedupeExistingPaths,
  expandTilde,
  getRoamingAppData,
  isDirectorySync,
  isFileSync,
  normalizeTimestamp,
  readJsonlRecords,
  walkFiles,
} from '../paths.js';
import { openReadOnlySqlite } from '../sqlite.js';
import type {
  DiscoveredSessionRecord,
  HarnessAdapter,
  HarnessAdapterContext,
  HarnessAdapterScanResult,
  NormalizedMessage,
  NormalizedSession,
  NormalizedToolCall,
} from '../types.js';
import { buildNormalizedSession, extractStructuredBlocks, isRecord, parseClaudeStyleJsonl, stringifyContent, stripToSummary } from './shared.js';

function createWorkBuddyAdapter(variant: 'workbuddy' | 'workbuddy-intl'): HarnessAdapter {
  const isIntl = variant === 'workbuddy-intl';

  function resolveRoots(ctx: HarnessAdapterContext): string[] {
    const candidates: string[] = [];
    if (ctx.customPath) {
      candidates.push(expandTilde(ctx.customPath, ctx.homeDir));
    }
    if (isIntl) {
      if (ctx.env['WORKBUDDY_INTL_CONFIG_DIR']) {
        candidates.push(expandTilde(ctx.env['WORKBUDDY_INTL_CONFIG_DIR'], ctx.homeDir));
      }
      candidates.push(
        path.join(ctx.homeDir, '.workbuddy-ai'),
        path.join(getRoamingAppData(ctx), 'WorkBuddy AI'),
        path.join(getRoamingAppData(ctx), 'WorkBuddy International'),
        path.join(getRoamingAppData(ctx), 'WorkBuddy Global'),
      );
    } else {
      if (ctx.env['WORKBUDDY_CONFIG_DIR']) {
        candidates.push(expandTilde(ctx.env['WORKBUDDY_CONFIG_DIR'], ctx.homeDir));
      }
      if (ctx.env['CODEBUDDY_CONFIG_DIR']) {
        candidates.push(expandTilde(ctx.env['CODEBUDDY_CONFIG_DIR'], ctx.homeDir));
      }
      candidates.push(
        path.join(ctx.homeDir, '.workbuddy'),
        path.join(ctx.homeDir, '.codebuddy'),
        path.join(getRoamingAppData(ctx), 'WorkBuddy'),
      );
    }
    return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
  }

  function readSqliteMetaAndSessions(
    dbPath: string,
    targetSessionId?: string,
  ): {
    metaById: Map<string, { title?: string; cwd?: string }>;
    dbSessions: NormalizedSession[];
  } {
    const metaById = new Map<string, { title?: string; cwd?: string }>();
    const dbSessions: NormalizedSession[] = [];
    const handle = openReadOnlySqlite(dbPath);
    if (!handle) return { metaById, dbSessions };

    try {
      const sessionTable = handle.tableExists('sessions')
        ? 'sessions'
        : handle.tableExists('conversations')
          ? 'conversations'
          : null;
      if (!sessionTable) return { metaById, dbSessions };

      const rows = targetSessionId
        ? handle.all(`SELECT * FROM "${sessionTable}" WHERE id = ?`, targetSessionId)
        : handle.all(`SELECT * FROM "${sessionTable}"`);

      const hasMessagesTable = handle.tableExists('messages');

      for (const row of rows) {
        const id = String(row['id'] ?? row['session_id'] ?? '').trim();
        if (!id) continue;
        const title = typeof row['title'] === 'string' && row['title'].trim() ? row['title'].trim() : undefined;
        const cwd =
          cleanWorkspacePath(row['cwd'] ?? row['workspace_path'] ?? row['project_path'] ?? row['directory']) ?? undefined;
        metaById.set(id, { title, cwd });

        if (!hasMessagesTable) continue;
        const msgRows = handle.all(
          'SELECT * FROM "messages" WHERE session_id = ? ORDER BY id ASC',
          id,
        );
        if (msgRows.length === 0) continue;

        const messages: NormalizedMessage[] = [];
        for (const mr of msgRows) {
          const role = String(mr['role'] ?? '').toLowerCase();
          const ts = normalizeTimestamp(mr['timestamp'] ?? mr['created_at'], Date.now());
          let rawContent: unknown = mr['content'];
          if (typeof rawContent === 'string' && (rawContent.startsWith('[') || rawContent.startsWith('{'))) {
            try {
              rawContent = JSON.parse(rawContent);
            } catch {
              // keep string
            }
          }
          const blocks = extractStructuredBlocks(rawContent);
          const toolCalls: NormalizedToolCall[] = [...blocks.toolCalls];
          if (typeof mr['tool_calls'] === 'string' && mr['tool_calls'].trim()) {
            try {
              const parsedCalls = JSON.parse(mr['tool_calls']);
              if (Array.isArray(parsedCalls)) {
                for (let ci = 0; ci < parsedCalls.length; ci += 1) {
                  const c = parsedCalls[ci];
                  if (!isRecord(c)) continue;
                  const fn = isRecord(c['function']) ? c['function'] : c;
                  toolCalls.push({
                    id: String(c['id'] ?? `wb_call_${ci}`),
                    name: String(fn['name'] ?? 'tool'),
                    arguments:
                      typeof fn['arguments'] === 'string'
                        ? fn['arguments']
                        : JSON.stringify(fn['arguments'] ?? {}),
                  });
                }
              }
            } catch {
              // ignore
            }
          }

          if (role === 'user') {
            if (blocks.text || blocks.toolResults.length > 0) {
              messages.push({
                role: 'user',
                timestamp: ts,
                text: blocks.text,
                toolResults: blocks.toolResults.length > 0 ? blocks.toolResults : undefined,
              });
            }
          } else if (role === 'assistant') {
            if (blocks.text || blocks.reasoning || toolCalls.length > 0) {
              messages.push({
                role: 'assistant',
                timestamp: ts,
                text: blocks.text,
                reasoning: blocks.reasoning || undefined,
                toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
                model: typeof mr['model'] === 'string' ? mr['model'] : typeof row['model'] === 'string' ? row['model'] : undefined,
                provider: `imported-${variant}`,
              });
            }
          } else if (role === 'tool') {
            const callId = String(mr['tool_call_id'] ?? mr['call_id'] ?? '');
            if (callId) {
              messages.push({
                role: 'tool',
                timestamp: ts,
                text: '',
                toolResults: [
                  {
                    callId,
                    name: typeof mr['tool_name'] === 'string' ? mr['tool_name'] : undefined,
                    output: blocks.text || stringifyContent(mr['content']),
                    isError: mr['is_error'] === 1 || mr['is_error'] === true,
                  },
                ],
              });
            }
          }
        }

        const built = buildNormalizedSession({
          harnessId: variant,
          sourceSessionId: id,
          sourcePath: dbPath,
          cwd,
          title,
          createdAt: row['created_at'] ?? row['started_at'],
          updatedAt: row['updated_at'] ?? row['ended_at'],
          model: typeof row['model'] === 'string' ? row['model'] : undefined,
          messages,
          locator: { kind: 'sqlite', dbPath },
        });
        if (built) dbSessions.push(built);
      }
    } finally {
      handle.close();
    }

    return { metaById, dbSessions };
  }

  async function parseJsonlSession(
    filePath: string,
    metaById: ReadonlyMap<string, { title?: string; cwd?: string }>,
  ): Promise<NormalizedSession | null> {
    let stat: fs.Stats;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      return null;
    }
    const records = await readJsonlRecords(filePath);
    if (records.length === 0) return null;

    const fallbackId = path.basename(filePath, '.jsonl');
    const meta = metaById.get(fallbackId);
    const parentName = path.basename(path.dirname(filePath));
    const fallbackCwd = cleanWorkspacePath(meta?.cwd) ?? decodeEncodedProjectDir(parentName);

    return parseClaudeStyleJsonl(records, {
      harnessId: variant,
      fallbackSessionId: fallbackId,
      sourcePath: filePath,
      fallbackCwd,
      fallbackTitle: meta?.title ?? null,
      fileMtimeMs: stat.mtimeMs,
      skipSidechain: true,
    });
  }

  return {
    id: variant,

    async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
      const roots = resolveRoots(ctx);
      if (roots.length === 0) {
        return { detected: false, detectedRoots: [], sessions: [] };
      }

      const sessions: DiscoveredSessionRecord[] = [];
      const seen = new Set<string>();
      const metaById = new Map<string, { title?: string; cwd?: string }>();

      for (const root of roots) {
        // 1. Check workbuddy.db / codebuddy.db if present
        for (const dbName of ['workbuddy.db', 'codebuddy.db', 'sessions.db']) {
          const dbPath = path.join(root, dbName);
          if (!isFileSync(dbPath)) continue;
          const { metaById: m, dbSessions } = readSqliteMetaAndSessions(dbPath);
          for (const [k, v] of m) metaById.set(k, v);
          for (const s of dbSessions) {
            if (!seen.has(s.sourceSessionId)) {
              seen.add(s.sourceSessionId);
              sessions.push(stripToSummary(s));
            }
          }
        }

        // 2. Scan JSONL files under projects/ or sessions/
        const jsonlRoots = dedupeExistingPaths([
          path.join(root, 'projects'),
          path.join(root, 'sessions'),
        ]).filter((p) => isDirectorySync(p));

        for (const jr of jsonlRoots) {
          const files = await walkFiles(jr, {
            maxDepth: 3,
            filter: (name) => name.endsWith('.jsonl'),
          });
          for (const file of files) {
            const parsed = await parseJsonlSession(file, metaById);
            if (parsed && !seen.has(parsed.sourceSessionId)) {
              seen.add(parsed.sourceSessionId);
              sessions.push(stripToSummary(parsed));
            }
          }
        }
      }

      return {
        detected: true,
        detectedRoots: roots,
        sessions,
      };
    },

    async loadSession(_ctx: HarnessAdapterContext, record: DiscoveredSessionRecord): Promise<NormalizedSession | null> {
      if (record.locator?.['kind'] === 'sqlite' && typeof record.locator['dbPath'] === 'string') {
        const { dbSessions } = readSqliteMetaAndSessions(record.locator['dbPath'], record.sourceSessionId);
        return dbSessions[0] ?? null;
      }
      return parseJsonlSession(record.sourcePath, new Map());
    },
  };
}

export const workbuddyAdapter: HarnessAdapter = createWorkBuddyAdapter('workbuddy');
export const workbuddyIntlAdapter: HarnessAdapter = createWorkBuddyAdapter('workbuddy-intl');
