import fs from 'node:fs';
import path from 'node:path';
import {
  cleanWorkspacePath,
  decodeFileUri,
  dedupeExistingPaths,
  expandTilde,
  getRoamingAppData,
  isDirectorySync,
  isFileSync,
  normalizeTimestamp,
} from '../paths.js';
import { openReadOnlySqlite, type ReadOnlySqliteHandle } from '../sqlite.js';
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
import { buildNormalizedSession, isRecord, stringifyContent, stripToSummary } from './shared.js';

function resolveCursorUserDirs(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    const custom = expandTilde(ctx.customPath, ctx.homeDir);
    candidates.push(path.join(custom, 'User'), custom);
  }
  if (ctx.env['CURSOR_USER_DATA_DIR']) {
    const envDir = expandTilde(ctx.env['CURSOR_USER_DATA_DIR'], ctx.homeDir);
    candidates.push(path.join(envDir, 'User'), envDir);
  }
  candidates.push(
    path.join(getRoamingAppData(ctx), 'Cursor', 'User'),
    path.join(ctx.homeDir, '.config', 'Cursor', 'User'),
  );
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p) || isFileSync(p));
}

function decodeBlobToString(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) return Buffer.from(val).toString('utf8');
  return '';
}

function collectWorkspaceComposerMap(userDir: string): Map<string, string> {
  const composerToCwd = new Map<string, string>();
  const wsStorage = path.join(userDir, 'workspaceStorage');
  if (!isDirectorySync(wsStorage)) return composerToCwd;

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(wsStorage, { withFileTypes: true });
  } catch {
    return composerToCwd;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(wsStorage, entry.name);
    const wsJsonPath = path.join(dir, 'workspace.json');
    let cwd: string | null = null;
    if (isFileSync(wsJsonPath)) {
      try {
        const wsObj = JSON.parse(fs.readFileSync(wsJsonPath, 'utf8'));
        const folder = typeof wsObj?.folder === 'string' ? wsObj.folder : typeof wsObj?.workspace === 'string' ? wsObj.workspace : '';
        if (folder) cwd = cleanWorkspacePath(decodeFileUri(folder));
      } catch {
        // ignore
      }
    }
    if (!cwd) continue;

    const wsDbPath = path.join(dir, 'state.vscdb');
    if (!isFileSync(wsDbPath)) continue;
    const handle = openReadOnlySqlite(wsDbPath);
    if (!handle) continue;
    try {
      if (handle.tableExists('ItemTable')) {
        const row = handle.get<{ value?: unknown }>(
          "SELECT value FROM ItemTable WHERE key = 'composer.composerData' LIMIT 1",
        );
        if (row?.value) {
          const parsed = JSON.parse(decodeBlobToString(row.value));
          const allComposers = Array.isArray(parsed?.allComposers) ? parsed.allComposers : [];
          for (const item of allComposers) {
            if (isRecord(item) && typeof item['composerId'] === 'string') {
              composerToCwd.set(item['composerId'], cwd);
            }
          }
        }
      }
    } catch {
      // ignore
    } finally {
      handle.close();
    }
  }

  return composerToCwd;
}

function parseBubbleObject(
  bubble: Record<string, unknown>,
  fallbackTs: number,
  index: number,
): NormalizedMessage | null {
  const rawType = bubble['type'];
  const role =
    rawType === 1 || rawType === 'user'
      ? 'user'
      : rawType === 2 || rawType === 'ai' || rawType === 'assistant'
        ? 'assistant'
        : null;
  if (!role) return null;

  const ts = normalizeTimestamp(bubble['createdAt'] ?? bubble['timestamp'], fallbackTs + index * 10);
  const text = stringifyContent(bubble['text'] ?? bubble['richText'] ?? bubble['rawText']);
  const thinkingObj = bubble['thinking'];
  const reasoning = isRecord(thinkingObj)
    ? stringifyContent(thinkingObj['text'] ?? thinkingObj['thinking'])
    : stringifyContent(thinkingObj);

  const toolCalls: NormalizedToolCall[] = [];
  const toolResults: NormalizedToolResult[] = [];

  if (isRecord(bubble['toolFormerData'])) {
    const tf = bubble['toolFormerData'];
    const callId = String(tf['toolCallId'] ?? tf['id'] ?? `cursor_tool_${index}`);
    const name = String(tf['name'] ?? tf['toolName'] ?? 'cursor_tool');
    const rawArgs = tf['rawArgs'] ?? tf['params'] ?? tf['input'] ?? {};
    const argsStr = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs);
    toolCalls.push({ id: callId, name, arguments: argsStr });

    const out = stringifyContent(tf['result'] ?? tf['output'] ?? tf['additionalData']);
    if (out) {
      toolResults.push({
        callId,
        name,
        output: out,
        isError: tf['status'] === 'error' || tf['status'] === 'cancelled',
      });
    }
  }

  if (role === 'user') {
    if (!text) return null;
    return { role: 'user', timestamp: ts, text };
  }

  if (!text && !reasoning && toolCalls.length === 0) return null;
  return {
    role: 'assistant',
    timestamp: ts,
    text,
    reasoning: reasoning || undefined,
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    toolResults: toolResults.length > 0 ? toolResults : undefined,
    model: typeof bubble['modelType'] === 'string' ? bubble['modelType'] : undefined,
    provider: 'imported-cursor',
  };
}

function readCursorGlobalDb(
  dbPath: string,
  composerToCwd: ReadonlyMap<string, string>,
  targetComposerId?: string,
): NormalizedSession[] {
  const handle = openReadOnlySqlite(dbPath);
  if (!handle) return [];
  const sessions: NormalizedSession[] = [];

  try {
    const kvTable = handle.tableExists('cursorDiskKV')
      ? 'cursorDiskKV'
      : handle.tableExists('ItemTable')
        ? 'ItemTable'
        : null;
    if (!kvTable) return [];

    const composerRows = targetComposerId
      ? handle.all<{ key: string; value: unknown }>(
          `SELECT key, value FROM "${kvTable}" WHERE key = ?`,
          `composerData:${targetComposerId}`,
        )
      : handle.all<{ key: string; value: unknown }>(
          `SELECT key, value FROM "${kvTable}" WHERE key LIKE 'composerData:%'`,
        );

    for (const row of composerRows) {
      const composerId = row.key.slice('composerData:'.length);
      if (!composerId) continue;

      let data: unknown;
      try {
        data = JSON.parse(decodeBlobToString(row.value));
      } catch {
        continue;
      }
      if (!isRecord(data)) continue;

      const title =
        (typeof data['name'] === 'string' && data['name'].trim()) ||
        (typeof data['title'] === 'string' && data['title'].trim()) ||
        null;
      const createdAt = normalizeTimestamp(data['createdAt'], Date.now());
      const updatedAt = normalizeTimestamp(data['lastUpdatedAt'] ?? data['updatedAt'], createdAt);

      let cwd =
        composerToCwd.get(composerId) ??
        cleanWorkspacePath(data['workspacePath'] ?? data['cwd'] ?? data['rootPath']);
      if (!cwd && Array.isArray(data['workspaceUris']) && typeof data['workspaceUris'][0] === 'string') {
        cwd = cleanWorkspacePath(decodeFileUri(data['workspaceUris'][0]));
      }

      const bubbles = loadCursorBubbles(handle, kvTable, composerId, data);
      const messages: NormalizedMessage[] = [];
      for (let i = 0; i < bubbles.length; i += 1) {
        const msg = parseBubbleObject(bubbles[i]!, createdAt, i);
        if (msg) messages.push(msg);
      }

      const built = buildNormalizedSession({
        harnessId: 'cursor',
        sourceSessionId: composerId,
        sourcePath: dbPath,
        cwd,
        title,
        createdAt,
        updatedAt,
        messages,
        locator: { dbPath },
      });
      if (built) sessions.push(built);
    }
  } finally {
    handle.close();
  }

  return sessions;
}

function loadCursorBubbles(
  handle: ReadOnlySqliteHandle,
  kvTable: string,
  composerId: string,
  composerData: Record<string, unknown>,
): Record<string, unknown>[] {
  // Older Cursor versions embedded `conversation` directly in composerData
  if (Array.isArray(composerData['conversation']) && composerData['conversation'].length > 0) {
    return composerData['conversation'].filter((item): item is Record<string, unknown> => isRecord(item));
  }

  // Modern Cursor stores individual bubbles under `bubbleId:<composerId>:<bubbleId>` ordered by `fullConversationHeadersOnly`
  const rows = handle.all<{ key: string; value: unknown }>(
    `SELECT key, value FROM "${kvTable}" WHERE key LIKE ?`,
    `bubbleId:${composerId}:%`,
  );
  const byBubbleId = new Map<string, Record<string, unknown>>();
  const prefix = `bubbleId:${composerId}:`;
  for (const row of rows) {
    try {
      const parsed = JSON.parse(decodeBlobToString(row.value));
      if (isRecord(parsed)) {
        const bid = row.key.slice(prefix.length);
        byBubbleId.set(bid, parsed);
      }
    } catch {
      // ignore
    }
  }

  const headers = Array.isArray(composerData['fullConversationHeadersOnly'])
    ? composerData['fullConversationHeadersOnly']
    : [];
  if (headers.length > 0) {
    const ordered: Record<string, unknown>[] = [];
    for (const h of headers) {
      if (!isRecord(h) || typeof h['bubbleId'] !== 'string') continue;
      const found = byBubbleId.get(h['bubbleId']);
      if (found) ordered.push(found);
    }
    if (ordered.length > 0) return ordered;
  }

  return [...byBubbleId.values()].sort(
    (a, b) => normalizeTimestamp(a['createdAt'], 0) - normalizeTimestamp(b['createdAt'], 0),
  );
}

export const cursorAdapter: HarnessAdapter = {
  id: 'cursor',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const userDirs = resolveCursorUserDirs(ctx);
    if (userDirs.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();
    const detectedRoots: string[] = [];

    for (const dir of userDirs) {
      const dbPath = isFileSync(dir) ? dir : path.join(dir, 'globalStorage', 'state.vscdb');
      if (!isFileSync(dbPath)) continue;
      detectedRoots.push(dir);
      const composerToCwd = isDirectorySync(dir) ? collectWorkspaceComposerMap(dir) : new Map<string, string>();
      for (const s of readCursorGlobalDb(dbPath, composerToCwd)) {
        if (!seen.has(s.sourceSessionId)) {
          seen.add(s.sourceSessionId);
          sessions.push(stripToSummary(s));
        }
      }
    }

    return {
      detected: detectedRoots.length > 0,
      detectedRoots,
      sessions,
    };
  },

  async loadSession(ctx: HarnessAdapterContext, record: DiscoveredSessionRecord): Promise<NormalizedSession | null> {
    const dbPath = typeof record.locator?.['dbPath'] === 'string' ? record.locator['dbPath'] : record.sourcePath;
    const userDirs = resolveCursorUserDirs(ctx);
    const composerToCwd = userDirs[0] && isDirectorySync(userDirs[0])
      ? collectWorkspaceComposerMap(userDirs[0])
      : new Map<string, string>();
    return readCursorGlobalDb(dbPath, composerToCwd, record.sourceSessionId)[0] ?? null;
  },
};
