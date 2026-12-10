import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  dedupeExistingPaths,
  expandTilde,
  isDirectorySync,
  isFileSync,
  normalizeTimestamp,
  readJsonlRecords,
  safeReadJson,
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
import { buildNormalizedSession, extractStructuredBlocks, isRecord, stringifyContent, stripToSummary } from './shared.js';

function resolveHermesHomes(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    candidates.push(expandTilde(ctx.customPath, ctx.homeDir));
  }
  if (ctx.env['HERMES_HOME']) {
    candidates.push(expandTilde(ctx.env['HERMES_HOME'], ctx.homeDir));
  }
  candidates.push(path.join(ctx.homeDir, '.hermes'));
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p) || isFileSync(p));
}

function parseHermesSqlite(dbPath: string, targetSessionId?: string): NormalizedSession[] {
  const handle = openReadOnlySqlite(dbPath);
  if (!handle) return [];
  const out: NormalizedSession[] = [];

  try {
    if (!handle.tableExists('sessions') || !handle.tableExists('messages')) return [];

    const sessionRows = targetSessionId
      ? handle.all('SELECT * FROM sessions WHERE id = ?', targetSessionId)
      : handle.all('SELECT * FROM sessions ORDER BY started_at DESC');

    for (const row of sessionRows) {
      const id = String(row['id'] ?? '').trim();
      if (!id) continue;

      const msgRows = handle.all(
        'SELECT * FROM messages WHERE session_id = ? ORDER BY id ASC',
        id,
      );
      if (msgRows.length === 0) continue;

      let cwd = cleanWorkspacePath(row['cwd'] ?? row['working_dir'] ?? row['workspace_path']);
      if (!cwd && typeof row['model_config'] === 'string') {
        try {
          const cfg = JSON.parse(row['model_config']);
          if (isRecord(cfg)) cwd = cleanWorkspacePath(cfg['cwd'] ?? cfg['workspace']);
        } catch {
          // ignore
        }
      }

      const model = typeof row['model'] === 'string' ? row['model'] : undefined;
      const title = typeof row['title'] === 'string' && row['title'].trim() ? row['title'].trim() : null;

      const messages: NormalizedMessage[] = [];
      for (const mr of msgRows) {
        const role = String(mr['role'] ?? '').toLowerCase();
        if (role === 'system') continue;
        const ts = normalizeTimestamp(mr['timestamp'], normalizeTimestamp(row['started_at'], Date.now()));

        let rawContent: unknown = mr['content'];
        if (typeof rawContent === 'string' && (rawContent.startsWith('[') || rawContent.startsWith('{'))) {
          try {
            rawContent = JSON.parse(rawContent);
          } catch {
            // keep text
          }
        }
        const blocks = extractStructuredBlocks(rawContent);
        const reasoning = [
          blocks.reasoning,
          typeof mr['reasoning'] === 'string' ? mr['reasoning'] : '',
        ]
          .filter((s) => s.trim())
          .join('\n\n');

        const toolCalls: NormalizedToolCall[] = [...blocks.toolCalls];
        if (typeof mr['tool_calls'] === 'string' && mr['tool_calls'].trim()) {
          try {
            const parsed = JSON.parse(mr['tool_calls']);
            if (Array.isArray(parsed)) {
              for (let ci = 0; ci < parsed.length; ci += 1) {
                const tc = parsed[ci];
                if (!isRecord(tc)) continue;
                const fn = isRecord(tc['function']) ? tc['function'] : tc;
                toolCalls.push({
                  id: String(tc['id'] ?? `hermes_call_${mr['id']}_${ci}`),
                  name: String(fn['name'] ?? tc['name'] ?? 'tool'),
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
          if (blocks.text) {
            messages.push({ role: 'user', timestamp: ts, text: blocks.text });
          }
        } else if (role === 'assistant') {
          if (blocks.text || reasoning || toolCalls.length > 0) {
            messages.push({
              role: 'assistant',
              timestamp: ts,
              text: blocks.text,
              reasoning: reasoning || undefined,
              toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
              model,
              provider: 'imported-hermes',
            });
          }
        } else if (role === 'tool') {
          const callId = String(mr['tool_call_id'] ?? '');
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
                  isError: false,
                },
              ],
            });
          }
        }
      }

      const built = buildNormalizedSession({
        harnessId: 'hermes',
        sourceSessionId: id,
        sourcePath: dbPath,
        cwd,
        title,
        createdAt: row['started_at'],
        updatedAt: row['ended_at'] ?? row['started_at'],
        model,
        messages,
        locator: { kind: 'sqlite', dbPath },
      });
      if (built) out.push(built);
    }
  } finally {
    handle.close();
  }

  return out;
}

async function parseHermesFile(filePath: string): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return null;
  }

  let rawMessages: Record<string, unknown>[] = [];
  let title: string | null = null;
  let cwd: string | null = null;
  let model: string | undefined;
  let sessionId = path.basename(filePath, path.extname(filePath));

  if (filePath.endsWith('.jsonl')) {
    rawMessages = await readJsonlRecords(filePath);
  } else {
    const obj = await safeReadJson(filePath);
    if (!obj) return null;
    if (typeof obj['id'] === 'string') sessionId = obj['id'];
    if (typeof obj['title'] === 'string') title = obj['title'];
    cwd = cleanWorkspacePath(obj['cwd'] ?? obj['workspace']);
    if (typeof obj['model'] === 'string') model = obj['model'];
    rawMessages = Array.isArray(obj['messages']) ? (obj['messages'] as Record<string, unknown>[]) : [];
  }

  const messages: NormalizedMessage[] = [];
  for (let i = 0; i < rawMessages.length; i += 1) {
    const rec = rawMessages[i];
    if (!isRecord(rec)) continue;
    const role = String(rec['role'] ?? '').toLowerCase();
    const ts = normalizeTimestamp(rec['timestamp'], stat.mtimeMs + i);
    const blocks = extractStructuredBlocks(rec['content']);
    if (role === 'user' && blocks.text) {
      messages.push({ role: 'user', timestamp: ts, text: blocks.text });
    } else if (role === 'assistant' && (blocks.text || blocks.reasoning || blocks.toolCalls.length > 0)) {
      messages.push({
        role: 'assistant',
        timestamp: ts,
        text: blocks.text,
        reasoning: blocks.reasoning || undefined,
        toolCalls: blocks.toolCalls.length > 0 ? blocks.toolCalls : undefined,
        model: typeof rec['model'] === 'string' ? rec['model'] : model,
        provider: 'imported-hermes',
      });
    } else if (role === 'tool' && typeof rec['tool_call_id'] === 'string') {
      messages.push({
        role: 'tool',
        timestamp: ts,
        text: '',
        toolResults: [{ callId: rec['tool_call_id'], output: blocks.text }],
      });
    }
  }

  return buildNormalizedSession({
    harnessId: 'hermes',
    sourceSessionId: sessionId,
    sourcePath: filePath,
    cwd,
    title,
    createdAt: stat.birthtimeMs || stat.mtimeMs,
    updatedAt: stat.mtimeMs,
    model,
    messages,
    locator: { kind: 'file' },
  });
}

export const hermesAdapter: HarnessAdapter = {
  id: 'hermes',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolveHermesHomes(ctx);
    if (roots.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();

    for (const root of roots) {
      const dbPath = isFileSync(root) ? root : path.join(root, 'state.db');
      if (isFileSync(dbPath)) {
        for (const s of parseHermesSqlite(dbPath)) {
          if (!seen.has(s.sourceSessionId)) {
            seen.add(s.sourceSessionId);
            sessions.push(stripToSummary(s));
          }
        }
      }

      const sessionsDir = isDirectorySync(root) ? path.join(root, 'sessions') : null;
      if (sessionsDir && isDirectorySync(sessionsDir)) {
        const files = await walkFiles(sessionsDir, {
          maxDepth: 2,
          filter: (name) => name.endsWith('.jsonl') || name.endsWith('.json'),
        });
        for (const file of files) {
          const parsed = await parseHermesFile(file);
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
      return parseHermesSqlite(record.locator['dbPath'], record.sourceSessionId)[0] ?? null;
    }
    return parseHermesFile(record.sourcePath);
  },
};
