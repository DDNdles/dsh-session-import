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
import { buildNormalizedSession, isRecord, stringifyContent, stripToSummary } from './shared.js';

function resolveOpenCodeRoots(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    candidates.push(expandTilde(ctx.customPath, ctx.homeDir));
  }
  if (ctx.env['OPENCODE_DATA_DIR']) {
    candidates.push(expandTilde(ctx.env['OPENCODE_DATA_DIR'], ctx.homeDir));
  }
  candidates.push(
    path.join(getXdgDataHome(ctx), 'opencode'),
    path.join(ctx.homeDir, '.local', 'share', 'opencode'),
    path.join(getLocalAppData(ctx), 'opencode'),
    path.join(getRoamingAppData(ctx), 'opencode'),
  );
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p) || isFileSync(p));
}

function parseOpenCodeSqlite(dbPath: string, targetSessionId?: string): NormalizedSession[] {
  const handle = openReadOnlySqlite(dbPath);
  if (!handle) return [];
  const results: NormalizedSession[] = [];

  try {
    const projectMap = new Map<string, string>();
    if (handle.tableExists('project')) {
      for (const p of handle.all('SELECT id, worktree FROM project')) {
        if (typeof p['id'] === 'string' && typeof p['worktree'] === 'string') {
          projectMap.set(p['id'], p['worktree']);
        }
      }
    }

    // Modern OpenCode v2 schema: `session_v2` + `session_message`
    if (handle.tableExists('session_v2') && handle.tableExists('session_message')) {
      const rows = targetSessionId
        ? handle.all('SELECT * FROM session_v2 WHERE id = ?', targetSessionId)
        : handle.all('SELECT * FROM session_v2 ORDER BY time_updated DESC');

      for (const row of rows) {
        const id = String(row['id'] ?? '').trim();
        if (!id) continue;
        // Skip child subagent sessions when scanning top-level sessions unless requested directly
        if (!targetSessionId && row['parent_id']) continue;

        const msgRows = handle.all(
          'SELECT * FROM session_message WHERE session_id = ? ORDER BY seq ASC, time_created ASC',
          id,
        );
        if (msgRows.length === 0) continue;

        const cwd =
          cleanWorkspacePath(row['directory']) ??
          cleanWorkspacePath(typeof row['project_id'] === 'string' ? projectMap.get(row['project_id']) : null);
        const title = typeof row['title'] === 'string' && row['title'].trim() ? row['title'].trim() : null;

        let detectedModel: string | undefined;
        const messages: NormalizedMessage[] = [];

        for (const mr of msgRows) {
          const msgType = String(mr['type'] ?? '').toLowerCase();
          const ts = normalizeTimestamp(mr['time_created'], Date.now());
          let data: Record<string, unknown> = {};
          if (typeof mr['data'] === 'string') {
            try {
              const parsed = JSON.parse(mr['data']);
              if (isRecord(parsed)) data = parsed;
            } catch {
              // ignore
            }
          }

          if (msgType === 'user') {
            const text =
              (typeof data['text'] === 'string' && data['text'].trim()) ||
              (isRecord(data['metadata']) && typeof data['metadata']['displayText'] === 'string'
                ? data['metadata']['displayText'].trim()
                : '');
            if (text) {
              messages.push({ role: 'user', timestamp: ts, text });
            }
          } else if (msgType === 'assistant') {
            const modelObj = isRecord(data['model']) ? data['model'] : null;
            const mId =
              (modelObj && typeof modelObj['id'] === 'string' && modelObj['id']) ||
              (modelObj && typeof modelObj['modelID'] === 'string' && modelObj['modelID']) ||
              undefined;
            if (mId && !detectedModel) detectedModel = mId;

            const texts: string[] = [];
            const reasonings: string[] = [];
            const toolCalls: NormalizedToolCall[] = [];
            const toolResults: NormalizedToolResult[] = [];
            const contentArr = Array.isArray(data['content']) ? data['content'] : [];

            for (let ci = 0; ci < contentArr.length; ci += 1) {
              const part = contentArr[ci];
              if (!isRecord(part)) continue;
              const pType = String(part['type'] ?? '').toLowerCase();
              if (pType === 'text') {
                const t = stringifyContent(part['text']);
                if (t) texts.push(t);
              } else if (pType === 'reasoning' || pType === 'thinking') {
                const r = stringifyContent(part['text'] ?? part['thinking']);
                if (r) reasonings.push(r);
              } else if (pType === 'tool' || pType === 'tool-invocation' || pType === 'tool_use' || pType === 'tool-call') {
                const callId = String(part['callID'] ?? part['callId'] ?? part['id'] ?? `oc_call_${mr['seq']}_${ci}`);
                const name = String(part['tool'] ?? part['name'] ?? 'tool');
                const state = isRecord(part['state']) ? part['state'] : part;
                const rawInput = state['input'] ?? part['input'] ?? part['args'] ?? {};
                toolCalls.push({
                  id: callId,
                  name,
                  arguments: typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput),
                });
                const output = stringifyContent(state['output'] ?? state['error'] ?? part['output']);
                if (output) {
                  toolResults.push({
                    callId,
                    name,
                    output,
                    isError: state['status'] === 'error' || Boolean(state['error']),
                  });
                }
              }
            }

            const textStr = texts.join('\n').trim();
            const reasoningStr = reasonings.join('\n\n').trim();
            if (textStr || reasoningStr || toolCalls.length > 0) {
              messages.push({
                role: 'assistant',
                timestamp: ts,
                text: textStr,
                reasoning: reasoningStr || undefined,
                toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
                toolResults: toolResults.length > 0 ? toolResults : undefined,
                model: mId,
                provider: 'imported-opencode',
              });
            }
          }
        }

        const built = buildNormalizedSession({
          harnessId: 'opencode',
          sourceSessionId: id,
          sourcePath: dbPath,
          cwd,
          title,
          createdAt: row['time_created'],
          updatedAt: row['time_updated'] ?? row['time_created'],
          model: detectedModel,
          messages,
          locator: { kind: 'sqlite-v2', dbPath },
        });
        if (built) results.push(built);
      }
    }

    // Legacy OpenCode v1 SQLite schema: `session` + `message` + `part`
    if (handle.tableExists('session') && handle.tableExists('message')) {
      const hasPart = handle.tableExists('part');
      const rows = targetSessionId
        ? handle.all('SELECT * FROM session WHERE id = ?', targetSessionId)
        : handle.all('SELECT * FROM session ORDER BY time_updated DESC');

      for (const row of rows) {
        const id = String(row['id'] ?? '').trim();
        if (!id) continue;
        if (!targetSessionId && row['parent_id']) continue;

        const msgRows = handle.all('SELECT * FROM message WHERE session_id = ? ORDER BY time_created ASC', id);
        if (msgRows.length === 0) continue;

        const cwd =
          cleanWorkspacePath(row['directory']) ??
          cleanWorkspacePath(typeof row['project_id'] === 'string' ? projectMap.get(row['project_id']) : null);
        const title = typeof row['title'] === 'string' && row['title'].trim() ? row['title'].trim() : null;
        const messages: NormalizedMessage[] = [];
        let detectedModel: string | undefined;

        for (const mr of msgRows) {
          const msgId = String(mr['id'] ?? '');
          const ts = normalizeTimestamp(mr['time_created'], Date.now());
          let meta: Record<string, unknown> = {};
          if (typeof mr['data'] === 'string') {
            try {
              const p = JSON.parse(mr['data']);
              if (isRecord(p)) meta = p;
            } catch {
              // ignore
            }
          }
          const role = String(meta['role'] ?? mr['role'] ?? '').toLowerCase();
          const mId = typeof meta['modelID'] === 'string' ? meta['modelID'] : undefined;
          if (mId && !detectedModel) detectedModel = mId;

          const partRows = hasPart
            ? handle.all('SELECT * FROM part WHERE message_id = ? ORDER BY time_created ASC', msgId)
            : [];

          const texts: string[] = [];
          const reasonings: string[] = [];
          const toolCalls: NormalizedToolCall[] = [];
          const toolResults: NormalizedToolResult[] = [];

          for (let pi = 0; pi < partRows.length; pi += 1) {
            let pData: Record<string, unknown> = {};
            if (typeof partRows[pi]?.['data'] === 'string') {
              try {
                const parsed = JSON.parse(partRows[pi]!['data'] as string);
                if (isRecord(parsed)) pData = parsed;
              } catch {
                // ignore
              }
            }
            const pType = String(pData['type'] ?? '').toLowerCase();
            if (pType === 'text') {
              const t = stringifyContent(pData['text']);
              if (t) texts.push(t);
            } else if (pType === 'reasoning') {
              const r = stringifyContent(pData['text']);
              if (r) reasonings.push(r);
            } else if (pType === 'tool') {
              const callId = String(pData['callID'] ?? `oc1_call_${pi}`);
              const name = String(pData['tool'] ?? 'tool');
              const st = isRecord(pData['state']) ? pData['state'] : {};
              toolCalls.push({
                id: callId,
                name,
                arguments: typeof st['input'] === 'string' ? st['input'] : JSON.stringify(st['input'] ?? {}),
              });
              const out = stringifyContent(st['output'] ?? st['error']);
              if (out) {
                toolResults.push({ callId, name, output: out, isError: st['status'] === 'error' });
              }
            }
          }

          const textStr = texts.join('\n').trim();
          const reasoningStr = reasonings.join('\n\n').trim();
          if (role === 'user' && textStr) {
            messages.push({ role: 'user', timestamp: ts, text: textStr });
          } else if (role === 'assistant' && (textStr || reasoningStr || toolCalls.length > 0)) {
            messages.push({
              role: 'assistant',
              timestamp: ts,
              text: textStr,
              reasoning: reasoningStr || undefined,
              toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
              toolResults: toolResults.length > 0 ? toolResults : undefined,
              model: mId,
              provider: 'imported-opencode',
            });
          }
        }

        const built = buildNormalizedSession({
          harnessId: 'opencode',
          sourceSessionId: id,
          sourcePath: dbPath,
          cwd,
          title,
          createdAt: row['time_created'],
          updatedAt: row['time_updated'] ?? row['time_created'],
          model: detectedModel,
          messages,
          locator: { kind: 'sqlite-v1', dbPath },
        });
        if (built) results.push(built);
      }
    }
  } finally {
    handle.close();
  }

  return results;
}

async function parseLegacyJsonSession(storageDir: string, infoPath: string): Promise<NormalizedSession | null> {
  const info = await safeReadJson(infoPath);
  if (!info) return null;
  const sessionId = typeof info['id'] === 'string' ? info['id'] : path.basename(infoPath, '.json');
  const msgDir = path.join(storageDir, 'message', sessionId);
  if (!isDirectorySync(msgDir)) return null;

  const msgFiles = await walkFiles(msgDir, { maxDepth: 1, filter: (n) => n.endsWith('.json') });
  const rawMsgs: Array<{ id: string; role: string; ts: number; model?: string }> = [];
  for (const mf of msgFiles) {
    const obj = await safeReadJson(mf);
    if (!obj) continue;
    const timeObj = isRecord(obj['time']) ? obj['time'] : {};
    rawMsgs.push({
      id: typeof obj['id'] === 'string' ? obj['id'] : path.basename(mf, '.json'),
      role: String(obj['role'] ?? '').toLowerCase(),
      ts: normalizeTimestamp(timeObj['created'] ?? obj['createdAt'], Date.now()),
      model: typeof obj['modelID'] === 'string' ? obj['modelID'] : undefined,
    });
  }
  rawMsgs.sort((a, b) => a.ts - b.ts);

  const messages: NormalizedMessage[] = [];
  for (const rm of rawMsgs) {
    const partDir = path.join(storageDir, 'part', rm.id);
    const partFiles = isDirectorySync(partDir)
      ? await walkFiles(partDir, { maxDepth: 1, filter: (n) => n.endsWith('.json') })
      : [];
    const texts: string[] = [];
    for (const pf of partFiles) {
      const pObj = await safeReadJson(pf);
      if (pObj?.['type'] === 'text' && typeof pObj['text'] === 'string') texts.push(pObj['text']);
    }
    const text = texts.join('\n').trim();
    if (!text) continue;
    if (rm.role === 'user') messages.push({ role: 'user', timestamp: rm.ts, text });
    else if (rm.role === 'assistant') {
      messages.push({ role: 'assistant', timestamp: rm.ts, text, model: rm.model, provider: 'imported-opencode' });
    }
  }

  const timeObj = isRecord(info['time']) ? info['time'] : {};
  return buildNormalizedSession({
    harnessId: 'opencode',
    sourceSessionId: sessionId,
    sourcePath: infoPath,
    cwd: cleanWorkspacePath(info['directory']),
    title: typeof info['title'] === 'string' ? info['title'] : null,
    createdAt: timeObj['created'],
    updatedAt: timeObj['updated'] ?? timeObj['created'],
    messages,
    locator: { kind: 'legacy-json', storageDir },
  });
}

export const opencodeAdapter: HarnessAdapter = {
  id: 'opencode',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolveOpenCodeRoots(ctx);
    if (roots.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();

    for (const root of roots) {
      const dbPath = isFileSync(root) ? root : path.join(root, 'opencode.db');
      if (isFileSync(dbPath)) {
        for (const s of parseOpenCodeSqlite(dbPath)) {
          if (!seen.has(s.sourceSessionId)) {
            seen.add(s.sourceSessionId);
            sessions.push(stripToSummary(s));
          }
        }
      }

      const storageDir = isDirectorySync(root) ? path.join(root, 'storage') : null;
      if (storageDir && isDirectorySync(path.join(storageDir, 'session'))) {
        const infoFiles = await walkFiles(path.join(storageDir, 'session'), {
          maxDepth: 3,
          filter: (name) => name.endsWith('.json'),
        });
        for (const infoFile of infoFiles) {
          const parsed = await parseLegacyJsonSession(storageDir, infoFile);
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
    if (
      (record.locator?.['kind'] === 'sqlite-v2' || record.locator?.['kind'] === 'sqlite-v1') &&
      typeof record.locator['dbPath'] === 'string'
    ) {
      return parseOpenCodeSqlite(record.locator['dbPath'], record.sourceSessionId)[0] ?? null;
    }
    if (record.locator?.['kind'] === 'legacy-json' && typeof record.locator['storageDir'] === 'string') {
      return parseLegacyJsonSession(record.locator['storageDir'], record.sourcePath);
    }
    return null;
  },
};
