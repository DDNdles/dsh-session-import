import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  dedupeExistingPaths,
  expandTilde,
  isDirectorySync,
  normalizeTimestamp,
  readJsonlRecords,
  walkFiles,
} from '../paths.js';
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

function resolveCodexHomes(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    candidates.push(expandTilde(ctx.customPath, ctx.homeDir));
  }
  if (ctx.env['CODEX_HOME']) {
    candidates.push(expandTilde(ctx.env['CODEX_HOME'], ctx.homeDir));
  }
  candidates.push(path.join(ctx.homeDir, '.codex'));
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
}

async function readCodexThreadTitles(codexHomes: readonly string[]): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  for (const home of codexHomes) {
    const idxPath = path.join(home, 'session_index.jsonl');
    if (!fs.existsSync(idxPath)) continue;
    try {
      const records = await readJsonlRecords(idxPath);
      for (const rec of records) {
        const id = typeof rec['id'] === 'string' ? rec['id'].trim() : '';
        const name = typeof rec['thread_name'] === 'string' ? rec['thread_name'].trim() : '';
        if (id && name) titles.set(id, name);
      }
    } catch {
      // ignore
    }
  }
  return titles;
}

function isCodexBoilerplateUserText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (/^<(?:app-context|multi_agent_role|environment_context|INSTRUCTIONS|permissions instructions|collaboration_mode|AGENTS\.md|user_instructions)\b/i.test(trimmed)) {
    return true;
  }
  if (trimmed.startsWith('# AGENTS.md instructions for ')) return true;
  return false;
}

async function parseCodexRollout(
  filePath: string,
  threadTitles: ReadonlyMap<string, string>,
): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return null;
  }
  const records = await readJsonlRecords(filePath);
  if (records.length === 0) return null;

  let sessionId = path.basename(filePath, '.jsonl');
  let cwd: string | null = null;
  let createdAt: number | undefined;
  let updatedAt: number | undefined;
  let model: string | undefined;

  const messages: NormalizedMessage[] = [];
  let pendingReasoning = '';
  let pendingToolCalls: NormalizedToolCall[] = [];
  let sawResponseItemMessages = false;

  const flushPendingAssistantCalls = (ts: number): void => {
    if (pendingToolCalls.length === 0 && !pendingReasoning) return;
    messages.push({
      role: 'assistant',
      timestamp: ts,
      text: '',
      reasoning: pendingReasoning || undefined,
      toolCalls: pendingToolCalls.length > 0 ? [...pendingToolCalls] : undefined,
      model,
      provider: 'imported-codex',
    });
    pendingReasoning = '';
    pendingToolCalls = [];
  };

  for (const rec of records) {
    const ts = normalizeTimestamp(rec['timestamp'], stat.mtimeMs);
    if (createdAt === undefined || ts < createdAt) createdAt = ts;
    if (updatedAt === undefined || ts > updatedAt) updatedAt = ts;

    const type = typeof rec['type'] === 'string' ? rec['type'] : '';
    const payload = isRecord(rec['payload']) ? rec['payload'] : null;

    if (type === 'session_meta' && payload) {
      if (typeof payload['session_id'] === 'string' && payload['session_id'].trim()) {
        sessionId = payload['session_id'].trim();
      } else if (typeof payload['id'] === 'string' && payload['id'].trim()) {
        sessionId = payload['id'].trim();
      }
      if (typeof payload['cwd'] === 'string') cwd = cleanWorkspacePath(payload['cwd']) ?? cwd;
      if (typeof payload['model'] === 'string') model = payload['model'];
      if (payload['timestamp']) createdAt = normalizeTimestamp(payload['timestamp'], createdAt ?? stat.mtimeMs);
      continue;
    }

    if (type === 'turn_context' && payload) {
      if (typeof payload['cwd'] === 'string') cwd = cleanWorkspacePath(payload['cwd']) ?? cwd;
      if (typeof payload['model'] === 'string') model = payload['model'];
      continue;
    }

    if (type === 'response_item' && payload) {
      const pType = typeof payload['type'] === 'string' ? payload['type'] : '';

      if (pType === 'message') {
        const role = typeof payload['role'] === 'string' ? payload['role'] : '';
        if (role === 'developer' || role === 'system') continue;

        const blocks = extractStructuredBlocks(payload['content']);
        if (role === 'user') {
          if (isCodexBoilerplateUserText(blocks.text)) continue;
          flushPendingAssistantCalls(ts);
          sawResponseItemMessages = true;
          messages.push({
            role: 'user',
            timestamp: ts,
            text: blocks.text,
          });
        } else if (role === 'assistant') {
          sawResponseItemMessages = true;
          const reasoning = [pendingReasoning, blocks.reasoning].filter(Boolean).join('\n\n');
          const toolCalls = [...pendingToolCalls, ...blocks.toolCalls];
          pendingReasoning = '';
          pendingToolCalls = [];
          if (blocks.text || reasoning || toolCalls.length > 0) {
            messages.push({
              role: 'assistant',
              timestamp: ts,
              text: blocks.text,
              reasoning: reasoning || undefined,
              toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
              model,
              provider: 'imported-codex',
            });
          }
        }
        continue;
      }

      if (pType === 'reasoning') {
        const summary = Array.isArray(payload['summary'])
          ? payload['summary']
              .map((s) => (isRecord(s) && typeof s['text'] === 'string' ? s['text'] : ''))
              .filter(Boolean)
              .join('\n')
          : typeof payload['text'] === 'string'
            ? payload['text']
            : '';
        if (summary.trim()) {
          pendingReasoning = pendingReasoning ? `${pendingReasoning}\n\n${summary.trim()}` : summary.trim();
        }
        continue;
      }

      if (pType === 'function_call' || pType === 'custom_tool_call') {
        const callId = String(payload['call_id'] ?? payload['id'] ?? `codex_call_${messages.length}_${pendingToolCalls.length}`);
        const name = String(payload['name'] ?? 'tool');
        const rawArgs = payload['arguments'] ?? payload['input'] ?? '{}';
        const args = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs);
        pendingToolCalls.push({ id: callId, name, arguments: args });
        continue;
      }

      if (pType === 'function_call_output' || pType === 'custom_tool_call_output') {
        flushPendingAssistantCalls(ts);
        const callId = String(payload['call_id'] ?? payload['id'] ?? '');
        const output = stringifyContent(payload['output'] ?? payload['result'] ?? '');
        if (callId) {
          const result: NormalizedToolResult = {
            callId,
            output,
            isError: payload['is_error'] === true || payload['status'] === 'error',
          };
          messages.push({
            role: 'tool',
            timestamp: ts,
            text: '',
            toolResults: [result],
          });
        }
        continue;
      }
    }

    // Fallback for older Codex rollouts that logged messages only via `event_msg`
    if (type === 'event_msg' && payload && !sawResponseItemMessages) {
      const evType = typeof payload['type'] === 'string' ? payload['type'] : '';
      if (evType === 'user_message' && typeof payload['message'] === 'string' && !isCodexBoilerplateUserText(payload['message'])) {
        messages.push({
          role: 'user',
          timestamp: ts,
          text: payload['message'].trim(),
        });
      } else if (evType === 'agent_message' && typeof payload['message'] === 'string' && payload['message'].trim()) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: payload['message'].trim(),
          model,
          provider: 'imported-codex',
        });
      }
    }
  }

  flushPendingAssistantCalls(updatedAt ?? stat.mtimeMs);

  return buildNormalizedSession({
    harnessId: 'codex',
    sourceSessionId: sessionId,
    sourcePath: filePath,
    cwd,
    title: threadTitles.get(sessionId) ?? null,
    createdAt: createdAt ?? stat.mtimeMs,
    updatedAt: updatedAt ?? stat.mtimeMs,
    model,
    messages,
  });
}

export const codexAdapter: HarnessAdapter = {
  id: 'codex',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const homes = resolveCodexHomes(ctx);
    if (homes.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const threadTitles = await readCodexThreadTitles(homes);
    const searchDirs: string[] = [];
    for (const home of homes) {
      const sessionsDir = path.join(home, 'sessions');
      const archivedDir = path.join(home, 'archived_sessions');
      if (isDirectorySync(sessionsDir)) searchDirs.push(sessionsDir);
      if (isDirectorySync(archivedDir)) searchDirs.push(archivedDir);
      if (!isDirectorySync(sessionsDir) && !isDirectorySync(archivedDir)) {
        searchDirs.push(home);
      }
    }

    const files: string[] = [];
    for (const dir of searchDirs) {
      const found = await walkFiles(dir, {
        maxDepth: 5,
        filter: (name) => name.endsWith('.jsonl') && name !== 'session_index.jsonl',
      });
      files.push(...found);
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();
    for (const file of files) {
      const parsed = await parseCodexRollout(file, threadTitles);
      if (parsed && !seen.has(parsed.sourceSessionId)) {
        seen.add(parsed.sourceSessionId);
        sessions.push(stripToSummary(parsed));
      }
    }

    return {
      detected: true,
      detectedRoots: searchDirs.length > 0 ? searchDirs : homes,
      sessions,
    };
  },

  async loadSession(ctx: HarnessAdapterContext, record: DiscoveredSessionRecord): Promise<NormalizedSession | null> {
    const homes = resolveCodexHomes(ctx);
    const threadTitles = await readCodexThreadTitles(homes);
    return parseCodexRollout(record.sourcePath, threadTitles);
  },
};
