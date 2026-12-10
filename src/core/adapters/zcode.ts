import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  dedupeExistingPaths,
  expandTilde,
  isDirectorySync,
  normalizeTimestamp,
  safeReadJson,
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

function resolveZCodeRoots(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    const custom = expandTilde(ctx.customPath, ctx.homeDir);
    candidates.push(path.join(custom, 'v2', 'sessions'), path.join(custom, 'sessions'), custom);
  }
  if (ctx.env['ZCODE_HOME']) {
    const envDir = expandTilde(ctx.env['ZCODE_HOME'], ctx.homeDir);
    candidates.push(path.join(envDir, 'v2', 'sessions'), path.join(envDir, 'sessions'), envDir);
  }
  candidates.push(
    path.join(ctx.homeDir, '.zcode', 'v2', 'sessions'),
    path.join(ctx.homeDir, '.zcode', 'sessions'),
  );
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
}

async function parseZCodeSessionFile(filePath: string): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return null;
  }
  const obj = await safeReadJson(filePath);
  if (!obj) return null;

  const meta = isRecord(obj['meta']) ? obj['meta'] : obj;
  const rawMessages = Array.isArray(obj['messages'])
    ? obj['messages']
    : Array.isArray(obj['history'])
      ? obj['history']
      : [];
  if (rawMessages.length === 0) return null;

  const sessionId =
    (typeof meta['taskId'] === 'string' && meta['taskId'].trim()) ||
    (typeof meta['sessionId'] === 'string' && meta['sessionId'].trim()) ||
    (typeof meta['id'] === 'string' && meta['id'].trim()) ||
    path.basename(filePath, '.json');

  const cwd =
    cleanWorkspacePath(meta['workspacePath']) ??
    cleanWorkspacePath(meta['cwd']) ??
    cleanWorkspacePath(meta['projectPath']) ??
    cleanWorkspacePath(meta['workingDir']);

  const title =
    (typeof meta['title'] === 'string' && meta['title'].trim()) ||
    (typeof meta['name'] === 'string' && meta['name'].trim()) ||
    null;

  const model = typeof meta['model'] === 'string' ? meta['model'] : undefined;
  const createdAt = normalizeTimestamp(meta['createdAt'], stat.birthtimeMs || stat.mtimeMs);
  const updatedAt = normalizeTimestamp(meta['updatedAt'], stat.mtimeMs);

  const messages: NormalizedMessage[] = [];
  for (let i = 0; i < rawMessages.length; i += 1) {
    const item = rawMessages[i];
    if (!isRecord(item)) continue;

    const rawRole = typeof item['role'] === 'string' ? item['role'].toLowerCase() : '';
    const ts = normalizeTimestamp(item['timestamp'] ?? item['createdAt'], createdAt + i * 100);
    const blocks = extractStructuredBlocks(item['content']);
    const extraReasoning =
      typeof item['thinking'] === 'string'
        ? item['thinking']
        : typeof item['reasoning'] === 'string'
          ? item['reasoning']
          : '';
    const reasoning = [blocks.reasoning, extraReasoning].filter((s) => s.trim()).join('\n\n');

    const toolCalls: NormalizedToolCall[] = [...blocks.toolCalls];
    const toolResults: NormalizedToolResult[] = [...blocks.toolResults];

    if (Array.isArray(item['toolCalls'] ?? item['tool_calls'])) {
      const list = (item['toolCalls'] ?? item['tool_calls']) as unknown[];
      for (let ti = 0; ti < list.length; ti += 1) {
        const tc = list[ti];
        if (!isRecord(tc)) continue;
        const fn = isRecord(tc['function']) ? tc['function'] : tc;
        const id = String(tc['id'] ?? tc['callId'] ?? `zcode_call_${i}_${ti}`);
        const name = String(fn['name'] ?? tc['name'] ?? 'tool');
        const rawArgs = fn['arguments'] ?? tc['input'] ?? tc['args'] ?? {};
        const args = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs);
        toolCalls.push({ id, name, arguments: args });
        if (tc['result'] !== undefined || tc['output'] !== undefined) {
          toolResults.push({
            callId: id,
            name,
            output: stringifyContent(tc['result'] ?? tc['output']),
            isError: tc['isError'] === true || tc['status'] === 'error',
          });
        }
      }
    }

    if (rawRole === 'user' || rawRole === 'human') {
      if (blocks.text || toolResults.length > 0) {
        messages.push({
          role: 'user',
          timestamp: ts,
          text: blocks.text,
          toolResults: toolResults.length > 0 ? toolResults : undefined,
        });
      }
    } else if (rawRole === 'assistant' || rawRole === 'model' || rawRole === 'ai') {
      if (blocks.text || reasoning || toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: blocks.text,
          reasoning: reasoning || undefined,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          toolResults: toolResults.length > 0 ? toolResults : undefined,
          model: typeof item['model'] === 'string' ? item['model'] : model,
          provider: 'imported-zcode',
        });
      }
    } else if (rawRole === 'tool') {
      const callId = String(item['toolCallId'] ?? item['tool_call_id'] ?? item['callId'] ?? '');
      if (callId) {
        messages.push({
          role: 'tool',
          timestamp: ts,
          text: '',
          toolResults: [
            {
              callId,
              name: typeof item['name'] === 'string' ? item['name'] : undefined,
              output: blocks.text || stringifyContent(item['content'] ?? item['output']),
              isError: item['isError'] === true,
            },
          ],
        });
      }
    }
  }

  return buildNormalizedSession({
    harnessId: 'zcode',
    sourceSessionId: sessionId,
    sourcePath: filePath,
    cwd,
    title,
    createdAt,
    updatedAt,
    model,
    messages,
  });
}

export const zcodeAdapter: HarnessAdapter = {
  id: 'zcode',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolveZCodeRoots(ctx);
    if (roots.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const files: string[] = [];
    for (const root of roots) {
      const found = await walkFiles(root, {
        maxDepth: 3,
        filter: (name) => name.endsWith('.json'),
      });
      files.push(...found);
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();
    for (const file of files) {
      const parsed = await parseZCodeSessionFile(file);
      if (parsed && !seen.has(parsed.sourceSessionId)) {
        seen.add(parsed.sourceSessionId);
        sessions.push(stripToSummary(parsed));
      }
    }

    return {
      detected: true,
      detectedRoots: roots,
      sessions,
    };
  },

  async loadSession(_ctx: HarnessAdapterContext, record: DiscoveredSessionRecord): Promise<NormalizedSession | null> {
    return parseZCodeSessionFile(record.sourcePath);
  },
};
