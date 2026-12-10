import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  decodeEncodedProjectDir,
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
} from '../types.js';
import { buildNormalizedSession, extractStructuredBlocks, isRecord, stringifyContent, stripToSummary } from './shared.js';

function resolvePiRoots(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    const custom = expandTilde(ctx.customPath, ctx.homeDir);
    candidates.push(path.join(custom, 'sessions'), path.join(custom, 'agent', 'sessions'), custom);
  }
  if (ctx.env['PI_CODING_AGENT_DIR']) {
    const envDir = expandTilde(ctx.env['PI_CODING_AGENT_DIR'], ctx.homeDir);
    candidates.push(path.join(envDir, 'sessions'), envDir);
  }
  candidates.push(
    path.join(ctx.homeDir, '.pi', 'agent', 'sessions'),
    path.join(ctx.homeDir, '.pi', 'sessions'),
  );
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
}

async function parsePiSessionFile(filePath: string): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return null;
  }
  const records = await readJsonlRecords(filePath);
  if (records.length === 0) return null;

  let sessionId = path.basename(filePath, '.jsonl');
  let cwd: string | null = decodeEncodedProjectDir(path.basename(path.dirname(filePath)));
  let title: string | null = null;
  let model: string | undefined;
  let createdAt: number | undefined;
  let updatedAt: number | undefined;

  const byId = new Map<string, Record<string, unknown>>();
  const orderedEntries: Record<string, unknown>[] = [];

  for (const rec of records) {
    const type = typeof rec['type'] === 'string' ? rec['type'] : '';
    const ts = normalizeTimestamp(rec['timestamp'], stat.mtimeMs);
    if (createdAt === undefined || ts < createdAt) createdAt = ts;
    if (updatedAt === undefined || ts > updatedAt) updatedAt = ts;

    if (type === 'session') {
      if (typeof rec['id'] === 'string' && rec['id'].trim()) sessionId = rec['id'].trim();
      if (typeof rec['cwd'] === 'string' && rec['cwd'].trim()) cwd = cleanWorkspacePath(rec['cwd']) ?? cwd;
      continue;
    }
    if (type === 'session_info') {
      if (typeof rec['name'] === 'string' && rec['name'].trim()) title = rec['name'].trim();
      continue;
    }
    if (type === 'model_change') {
      if (typeof rec['modelId'] === 'string' && rec['modelId'].trim()) model = rec['modelId'].trim();
      else if (typeof rec['model'] === 'string' && rec['model'].trim()) model = rec['model'].trim();
      continue;
    }

    if (typeof rec['id'] === 'string') {
      byId.set(rec['id'], rec);
    }
    orderedEntries.push(rec);
  }

  // Pi sessions form a parentId-linked DAG/tree. Walk back from the latest message entry to reconstruct the active branch.
  const messageEntries = orderedEntries.filter((r) => r['type'] === 'message' || r['type'] === 'custom_message');
  if (messageEntries.length === 0) return null;

  let activeBranch: Record<string, unknown>[];
  const lastEntry = messageEntries[messageEntries.length - 1]!;
  if (typeof lastEntry['id'] === 'string' && byId.size > 0 && typeof lastEntry['parentId'] === 'string') {
    const chain: Record<string, unknown>[] = [];
    const visited = new Set<string>();
    let cur: Record<string, unknown> | undefined = lastEntry;
    while (cur) {
      const cid = typeof cur['id'] === 'string' ? cur['id'] : '';
      if (cid && visited.has(cid)) break;
      if (cid) visited.add(cid);
      chain.push(cur);
      const pid: string = typeof cur['parentId'] === 'string' ? cur['parentId'] : '';
      cur = pid ? byId.get(pid) : undefined;
    }
    activeBranch = chain.reverse();
  } else {
    activeBranch = messageEntries;
  }

  const messages: NormalizedMessage[] = [];
  for (const entry of activeBranch) {
    if (entry['type'] !== 'message' && entry['type'] !== 'custom_message') continue;
    const msg = isRecord(entry['message']) ? entry['message'] : entry;
    const role = typeof msg['role'] === 'string' ? msg['role'].toLowerCase() : '';
    const ts = normalizeTimestamp(msg['timestamp'] ?? entry['timestamp'], stat.mtimeMs);
    const entryModel = typeof msg['model'] === 'string' ? msg['model'] : model;
    if (entryModel && !model) model = entryModel;

    if (role === 'user') {
      const blocks = extractStructuredBlocks(msg['content']);
      if (blocks.text) {
        messages.push({ role: 'user', timestamp: ts, text: blocks.text });
      }
    } else if (role === 'assistant') {
      const blocks = extractStructuredBlocks(msg['content'], 'pi_call');
      if (blocks.text || blocks.reasoning || blocks.toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: blocks.text,
          reasoning: blocks.reasoning || undefined,
          toolCalls: blocks.toolCalls.length > 0 ? blocks.toolCalls : undefined,
          model: entryModel,
          provider: 'imported-pi',
        });
      }
    } else if (role === 'toolresult' || role === 'tool_result' || role === 'tool') {
      const callId = String(msg['toolCallId'] ?? msg['tool_call_id'] ?? msg['callId'] ?? '');
      const blocks = extractStructuredBlocks(msg['content']);
      if (callId) {
        messages.push({
          role: 'tool',
          timestamp: ts,
          text: '',
          toolResults: [
            {
              callId,
              name: typeof msg['toolName'] === 'string' ? msg['toolName'] : undefined,
              output: blocks.text || stringifyContent(msg['content']),
              isError: msg['isError'] === true,
            },
          ],
        });
      }
    }
  }

  return buildNormalizedSession({
    harnessId: 'pi',
    sourceSessionId: sessionId,
    sourcePath: filePath,
    cwd,
    title,
    createdAt: createdAt ?? stat.mtimeMs,
    updatedAt: updatedAt ?? stat.mtimeMs,
    model,
    messages,
  });
}

export const piAdapter: HarnessAdapter = {
  id: 'pi',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolvePiRoots(ctx);
    if (roots.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const files: string[] = [];
    for (const root of roots) {
      const found = await walkFiles(root, {
        maxDepth: 3,
        filter: (name) => name.endsWith('.jsonl'),
      });
      files.push(...found);
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();
    for (const file of files) {
      const parsed = await parsePiSessionFile(file);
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
    return parsePiSessionFile(record.sourcePath);
  },
};
