import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  dedupeExistingPaths,
  expandTilde,
  getLocalAppData,
  getRoamingAppData,
  getXdgDataHome,
  isDirectorySync,
  isFileSync,
  normalizeTimestamp,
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
  NormalizedToolResult,
} from '../types.js';
import { buildNormalizedSession, extractStructuredBlocks, isRecord, stringifyContent, stripToSummary } from './shared.js';

function resolveKiroRoots(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    candidates.push(expandTilde(ctx.customPath, ctx.homeDir));
  }
  if (ctx.env['KIRO_HOME']) {
    candidates.push(expandTilde(ctx.env['KIRO_HOME'], ctx.homeDir));
  }
  candidates.push(
    path.join(getRoamingAppData(ctx), 'Kiro', 'User', 'globalStorage', 'kiro.kiroagent'),
    path.join(ctx.homeDir, '.kiro'),
    path.join(getXdgDataHome(ctx), 'kiro-cli'),
    path.join(getLocalAppData(ctx), 'kiro-cli'),
    path.join(getRoamingAppData(ctx), 'kiro-cli'),
  );
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p) || isFileSync(p));
}

async function parseKiroChatFile(filePath: string): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return null;
  }
  const obj = await safeReadJson(filePath);
  if (!obj) return null;

  const rawList = Array.isArray(obj['chat'])
    ? obj['chat']
    : Array.isArray(obj['messages'])
      ? obj['messages']
      : Array.isArray(obj['history'])
        ? obj['history']
        : [];
  if (rawList.length === 0) return null;

  const sessionId =
    (typeof obj['executionId'] === 'string' && obj['executionId'].trim()) ||
    (typeof obj['sessionId'] === 'string' && obj['sessionId'].trim()) ||
    (typeof obj['id'] === 'string' && obj['id'].trim()) ||
    path.basename(filePath, path.extname(filePath));

  const cwd =
    cleanWorkspacePath(obj['workspaceDirectory']) ??
    cleanWorkspacePath(obj['workspacePath']) ??
    cleanWorkspacePath(obj['cwd']);

  const title =
    (typeof obj['title'] === 'string' && obj['title'].trim()) ||
    (typeof obj['name'] === 'string' && obj['name'].trim()) ||
    null;

  const baseTs = normalizeTimestamp(obj['createdAt'] ?? obj['startTime'], stat.birthtimeMs || stat.mtimeMs);
  const messages: NormalizedMessage[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!isRecord(item)) continue;
    const role = String(item['role'] ?? item['sender'] ?? '').toLowerCase();
    const ts = normalizeTimestamp(item['timestamp'] ?? item['createdAt'], baseTs + i * 100);
    const blocks = extractStructuredBlocks(item['content'] ?? item['message'] ?? item['text']);

    if (role === 'human' || role === 'user') {
      if (blocks.text) messages.push({ role: 'user', timestamp: ts, text: blocks.text });
    } else if (role === 'bot' || role === 'assistant' || role === 'agent' || role === 'model') {
      if (blocks.text || blocks.reasoning || blocks.toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: blocks.text,
          reasoning: blocks.reasoning || undefined,
          toolCalls: blocks.toolCalls.length > 0 ? blocks.toolCalls : undefined,
          model: typeof item['model'] === 'string' ? item['model'] : undefined,
          provider: 'imported-kiro',
        });
      }
    }
  }

  return buildNormalizedSession({
    harnessId: 'kiro',
    sourceSessionId: sessionId,
    sourcePath: filePath,
    cwd,
    title,
    createdAt: baseTs,
    updatedAt: normalizeTimestamp(obj['updatedAt'] ?? obj['lastUpdatedAt'], stat.mtimeMs),
    messages,
    locator: { kind: 'chat-file' },
  });
}

function parseKiroCliSqlite(dbPath: string, targetSessionId?: string): NormalizedSession[] {
  const handle = openReadOnlySqlite(dbPath);
  if (!handle) return [];
  const results: NormalizedSession[] = [];

  try {
    const tableName = handle.tableExists('conversations_v2')
      ? 'conversations_v2'
      : handle.tableExists('conversations')
        ? 'conversations'
        : null;
    if (!tableName) return [];

    const rows =
      tableName === 'conversations_v2' && targetSessionId
        ? handle.all(`SELECT * FROM "${tableName}" WHERE conversation_id = ?`, targetSessionId)
        : handle.all(`SELECT * FROM "${tableName}"`);

    for (const row of rows) {
      const cwd = cleanWorkspacePath(row['key']);
      const convId = String(row['conversation_id'] ?? row['key'] ?? '').trim();
      if (!convId) continue;
      if (targetSessionId && convId !== targetSessionId) continue;

      let payload: unknown;
      try {
        payload = typeof row['value'] === 'string' ? JSON.parse(row['value']) : null;
      } catch {
        continue;
      }
      if (!isRecord(payload)) continue;

      const history = Array.isArray(payload['history']) ? payload['history'] : [];
      if (history.length === 0) continue;

      const createdAt = normalizeTimestamp(row['created_at'], Date.now());
      const updatedAt = normalizeTimestamp(row['updated_at'], createdAt);
      const messages: NormalizedMessage[] = [];

      for (let i = 0; i < history.length; i += 1) {
        const entry = history[i];
        if (!isRecord(entry)) continue;
        const ts = normalizeTimestamp(entry['timestamp'], createdAt + i * 100);

        // Kiro CLI / Amazon Q history entries often come as `{ user: {...}, assistant: {...} }` pairs
        if (isRecord(entry['user'])) {
          const u = entry['user'];
          const content = isRecord(u['content']) ? u['content'] : u;
          const prompt = stringifyContent(
            (isRecord(content['Prompt']) ? content['Prompt']['prompt'] : undefined) ??
              content['prompt'] ??
              content['text'] ??
              u['content'],
          );
          if (prompt) messages.push({ role: 'user', timestamp: ts, text: prompt });
        }
        if (isRecord(entry['assistant'])) {
          const a = entry['assistant'];
          const resp = isRecord(a['Response']) ? a['Response'] : isRecord(a['ToolUse']) ? a['ToolUse'] : a;
          const text = stringifyContent(resp['content'] ?? resp['text'] ?? a['content']);
          const toolCalls: NormalizedToolCall[] = [];
          const toolResults: NormalizedToolResult[] = [];
          if (Array.isArray(resp['tool_uses'])) {
            for (let ti = 0; ti < resp['tool_uses'].length; ti += 1) {
              const tu = resp['tool_uses'][ti];
              if (!isRecord(tu)) continue;
              toolCalls.push({
                id: String(tu['id'] ?? `kiro_call_${i}_${ti}`),
                name: String(tu['name'] ?? 'tool'),
                arguments: typeof tu['args'] === 'string' ? tu['args'] : JSON.stringify(tu['args'] ?? {}),
              });
            }
          }
          if (text || toolCalls.length > 0) {
            messages.push({
              role: 'assistant',
              timestamp: ts + 10,
              text,
              toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
              toolResults: toolResults.length > 0 ? toolResults : undefined,
              provider: 'imported-kiro',
            });
          }
        }
      }

      const built = buildNormalizedSession({
        harnessId: 'kiro',
        sourceSessionId: convId,
        sourcePath: dbPath,
        cwd,
        title: typeof payload['title'] === 'string' ? payload['title'] : null,
        createdAt,
        updatedAt,
        messages,
        locator: { kind: 'sqlite', dbPath },
      });
      if (built) results.push(built);
    }
  } finally {
    handle.close();
  }

  return results;
}

export const kiroAdapter: HarnessAdapter = {
  id: 'kiro',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolveKiroRoots(ctx);
    if (roots.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();

    for (const root of roots) {
      // 1. Kiro CLI SQLite (`data.sqlite3`)
      const dbPath = isFileSync(root) ? root : path.join(root, 'data.sqlite3');
      if (isFileSync(dbPath)) {
        for (const s of parseKiroCliSqlite(dbPath)) {
          if (!seen.has(s.sourceSessionId)) {
            seen.add(s.sourceSessionId);
            sessions.push(stripToSummary(s));
          }
        }
      }

      // 2. Kiro IDE `.chat` / session `.json` files
      if (isDirectorySync(root)) {
        const files = await walkFiles(root, {
          maxDepth: 4,
          filter: (name) =>
            name.endsWith('.chat') ||
            (name.endsWith('.json') &&
              !['settings.json', 'mcp.json', 'package.json', 'preferences.json'].includes(name.toLowerCase())),
        });
        for (const file of files) {
          const parsed = await parseKiroChatFile(file);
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
      return parseKiroCliSqlite(record.locator['dbPath'], record.sourceSessionId)[0] ?? null;
    }
    return parseKiroChatFile(record.sourcePath);
  },
};
