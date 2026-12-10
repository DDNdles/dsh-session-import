import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  cleanWorkspacePath,
  dedupeExistingPaths,
  expandTilde,
  getRoamingAppData,
  isDirectorySync,
  isFileSync,
  normalizeTimestamp,
  readJsonlRecords,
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
} from '../types.js';
import { buildNormalizedSession, extractStructuredBlocks, isRecord, stringifyContent, stripToSummary } from './shared.js';

function resolveKimiRoots(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    candidates.push(expandTilde(ctx.customPath, ctx.homeDir));
  }
  if (ctx.env['KIMI_CODE_HOME']) {
    candidates.push(expandTilde(ctx.env['KIMI_CODE_HOME'], ctx.homeDir));
  }
  if (ctx.env['KIMI_DATA_DIR']) {
    candidates.push(expandTilde(ctx.env['KIMI_DATA_DIR'], ctx.homeDir));
  }
  candidates.push(
    path.join(ctx.homeDir, '.kimi-code'),
    path.join(ctx.homeDir, '.kimi'),
    path.join(getRoamingAppData(ctx), 'kimi-desktop'),
  );
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
}

async function readKimiWorkDirMap(roots: readonly string[]): Promise<{
  byHash: Map<string, string>;
  bySessionId: Map<string, { cwd?: string; title?: string }>;
}> {
  const byHash = new Map<string, string>();
  const bySessionId = new Map<string, { cwd?: string; title?: string }>();

  for (const root of roots) {
    // 1. `kimi.json` work_dirs list (Kimi CLI hashes workDir path with md5)
    const kimiJson = await safeReadJson(path.join(root, 'kimi.json'));
    if (kimiJson && Array.isArray(kimiJson['work_dirs'])) {
      for (const wd of kimiJson['work_dirs']) {
        const dirPath = typeof wd === 'string' ? wd : isRecord(wd) && typeof wd['path'] === 'string' ? wd['path'] : '';
        if (!dirPath) continue;
        const hash = createHash('md5').update(dirPath).digest('hex');
        byHash.set(hash, dirPath);
      }
    }

    // 2. `session_index.jsonl` (Kimi Code CLI)
    const idxPath = path.join(root, 'session_index.jsonl');
    if (isFileSync(idxPath)) {
      const recs = await readJsonlRecords(idxPath);
      for (const rec of recs) {
        const sid = String(rec['sessionId'] ?? rec['id'] ?? '').trim();
        if (!sid) continue;
        const cwd = typeof rec['workDir'] === 'string' ? rec['workDir'] : typeof rec['cwd'] === 'string' ? rec['cwd'] : undefined;
        const title = typeof rec['title'] === 'string' ? rec['title'] : undefined;
        bySessionId.set(sid, { cwd, title });
      }
    }

    // 3. Kimi Desktop `kimi-agent/created-workspaces.json`
    const createdWs = await safeReadJson(path.join(root, 'kimi-agent', 'created-workspaces.json'));
    if (createdWs) {
      for (const wsPath of Object.keys(createdWs)) {
        const hash = createHash('md5').update(wsPath).digest('hex');
        byHash.set(hash, wsPath);
      }
    }
  }

  return { byHash, bySessionId };
}

async function parseKimiSessionFile(
  filePath: string,
  maps: {
    byHash: ReadonlyMap<string, string>;
    bySessionId: ReadonlyMap<string, { cwd?: string; title?: string }>;
  },
): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return null;
  }
  const records = await readJsonlRecords(filePath);
  if (records.length === 0) return null;

  const sessionDir = path.dirname(filePath);
  const parentDirName = path.basename(sessionDir);
  const grandParentName = path.basename(path.dirname(sessionDir));
  const sessionId =
    parentDirName === 'main' || parentDirName === 'agents'
      ? path.basename(path.resolve(sessionDir, '..', '..'))
      : parentDirName === 'sessions'
        ? path.basename(filePath, '.jsonl')
        : parentDirName;

  // Check sibling `state.json` or `metadata.json`
  const stateObj =
    (await safeReadJson(path.join(sessionDir, 'state.json'))) ??
    (await safeReadJson(path.join(sessionDir, '..', '..', 'state.json')));

  const indexed = maps.bySessionId.get(sessionId);
  let cwd =
    cleanWorkspacePath(stateObj?.['workDir'] ?? stateObj?.['cwd']) ??
    cleanWorkspacePath(indexed?.cwd) ??
    cleanWorkspacePath(maps.byHash.get(grandParentName));

  let title =
    (typeof stateObj?.['title'] === 'string' && stateObj['title'].trim()) ||
    indexed?.title ||
    null;

  let model: string | undefined;
  let createdAt: number | undefined;
  let updatedAt: number | undefined;
  const messages: NormalizedMessage[] = [];

  // Accumulators for wire.jsonl streaming event protocol
  let wireAssistantText = '';
  let wireAssistantReasoning = '';
  let wireAssistantTs = 0;
  let wireToolCalls: NormalizedToolCall[] = [];

  const flushWireAssistant = (): void => {
    if (!wireAssistantText.trim() && !wireAssistantReasoning.trim() && wireToolCalls.length === 0) return;
    messages.push({
      role: 'assistant',
      timestamp: wireAssistantTs || stat.mtimeMs,
      text: wireAssistantText.trim(),
      reasoning: wireAssistantReasoning.trim() || undefined,
      toolCalls: wireToolCalls.length > 0 ? [...wireToolCalls] : undefined,
      model,
      provider: 'imported-kimi-code',
    });
    wireAssistantText = '';
    wireAssistantReasoning = '';
    wireToolCalls = [];
    wireAssistantTs = 0;
  };

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i]!;
    const ts = normalizeTimestamp(rec['timestamp'] ?? rec['ts'], stat.mtimeMs + i);
    if (createdAt === undefined || ts < createdAt) createdAt = ts;
    if (updatedAt === undefined || ts > updatedAt) updatedAt = ts;

    if (typeof rec['workDir'] === 'string' && !cwd) cwd = cleanWorkspacePath(rec['workDir']);
    if (typeof rec['cwd'] === 'string' && !cwd) cwd = cleanWorkspacePath(rec['cwd']);
    if (typeof rec['model'] === 'string' && !model) model = rec['model'];

    // Case A: `context.jsonl` OpenAI/Anthropic message records (`role: user | assistant | tool`)
    if (typeof rec['role'] === 'string') {
      const role = rec['role'].toLowerCase();
      if (role === 'system') continue;
      const blocks = extractStructuredBlocks(rec['content'], 'kimi_call');
      const toolCalls: NormalizedToolCall[] = [...blocks.toolCalls];
      if (Array.isArray(rec['tool_calls'])) {
        for (let ci = 0; ci < rec['tool_calls'].length; ci += 1) {
          const tc = rec['tool_calls'][ci];
          if (!isRecord(tc)) continue;
          const fn = isRecord(tc['function']) ? tc['function'] : tc;
          toolCalls.push({
            id: String(tc['id'] ?? `kimi_call_${i}_${ci}`),
            name: String(fn['name'] ?? 'tool'),
            arguments: typeof fn['arguments'] === 'string' ? fn['arguments'] : JSON.stringify(fn['arguments'] ?? {}),
          });
        }
      }

      if (role === 'user' && blocks.text) {
        messages.push({ role: 'user', timestamp: ts, text: blocks.text });
      } else if (role === 'assistant' && (blocks.text || blocks.reasoning || toolCalls.length > 0)) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: blocks.text,
          reasoning: blocks.reasoning || undefined,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          model: typeof rec['model'] === 'string' ? rec['model'] : model,
          provider: 'imported-kimi-code',
        });
      } else if (role === 'tool') {
        const callId = String(rec['tool_call_id'] ?? '');
        if (callId) {
          messages.push({
            role: 'tool',
            timestamp: ts,
            text: '',
            toolResults: [{ callId, output: blocks.text || stringifyContent(rec['content']) }],
          });
        }
      }
      continue;
    }

    // Case B: `wire.jsonl` Kimi CLI / Kimi Code event envelope
    const msg = isRecord(rec['message']) ? rec['message'] : rec;
    const evType = String(msg['type'] ?? rec['event'] ?? rec['type'] ?? '');
    const payload = isRecord(msg['payload']) ? msg['payload'] : isRecord(rec['payload']) ? rec['payload'] : msg;

    if (evType === 'TurnBegin' || evType === 'turn.prompt') {
      flushWireAssistant();
      const userText = stringifyContent(payload['user_input'] ?? payload['prompt'] ?? payload['text'] ?? payload['content']);
      if (userText) {
        messages.push({ role: 'user', timestamp: ts, text: userText });
      }
    } else if (evType === 'context.append_message') {
      flushWireAssistant();
      const m = isRecord(payload['message']) ? payload['message'] : payload;
      const role = String(m['role'] ?? '').toLowerCase();
      const blocks = extractStructuredBlocks(m['content']);
      if (role === 'user' && blocks.text) {
        messages.push({ role: 'user', timestamp: ts, text: blocks.text });
      } else if (role === 'assistant' && (blocks.text || blocks.reasoning || blocks.toolCalls.length > 0)) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: blocks.text,
          reasoning: blocks.reasoning || undefined,
          toolCalls: blocks.toolCalls.length > 0 ? blocks.toolCalls : undefined,
          model,
          provider: 'imported-kimi-code',
        });
      }
    } else if (evType === 'ContentPart' || evType === 'context.append_loop_event') {
      const part = isRecord(payload['part'])
        ? payload['part']
        : isRecord(payload['content']) && isRecord(payload['content']['part'])
          ? (payload['content']['part'] as Record<string, unknown>)
          : payload;
      const pType = String(part['type'] ?? '').toLowerCase();
      wireAssistantTs = wireAssistantTs || ts;
      if (pType === 'think' || pType === 'thinking' || pType === 'reasoning') {
        const chunk = stringifyContent(part['think'] ?? part['thinking'] ?? part['text']);
        if (chunk) wireAssistantReasoning += chunk;
      } else if (pType === 'text' || typeof part['text'] === 'string') {
        const chunk = stringifyContent(part['text']);
        if (chunk) wireAssistantText += chunk;
      }
    } else if (evType === 'ToolCall') {
      wireAssistantTs = wireAssistantTs || ts;
      const fn = isRecord(payload['function']) ? payload['function'] : payload;
      wireToolCalls.push({
        id: String(payload['id'] ?? `kimi_wire_${i}`),
        name: String(fn['name'] ?? payload['name'] ?? 'tool'),
        arguments:
          typeof fn['arguments'] === 'string'
            ? fn['arguments']
            : JSON.stringify(fn['arguments'] ?? payload['args'] ?? {}),
      });
    } else if (evType === 'ToolResult') {
      flushWireAssistant();
      const callId = String(payload['tool_call_id'] ?? payload['call_id'] ?? payload['id'] ?? '');
      const retVal = isRecord(payload['return_value']) ? payload['return_value'] : payload;
      if (callId) {
        messages.push({
          role: 'tool',
          timestamp: ts,
          text: '',
          toolResults: [
            {
              callId,
              output: stringifyContent(retVal['output'] ?? retVal['message'] ?? retVal['content']),
              isError: retVal['is_error'] === true,
            },
          ],
        });
      }
    } else if (evType === 'TurnEnd' || evType === 'StepEnd') {
      flushWireAssistant();
    }
  }

  flushWireAssistant();

  return buildNormalizedSession({
    harnessId: 'kimi-code',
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

export const kimiCodeAdapter: HarnessAdapter = {
  id: 'kimi-code',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolveKimiRoots(ctx);
    if (roots.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const maps = await readKimiWorkDirMap(roots);
    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();

    for (const root of roots) {
      const searchDirs = dedupeExistingPaths([
        path.join(root, 'sessions'),
        path.join(root, 'daimon-share', 'daimon', 'agents'),
        root,
      ]).filter((p) => isDirectorySync(p));

      for (const dir of searchDirs) {
        const files = await walkFiles(dir, {
          maxDepth: 5,
          filter: (name) =>
            name === 'wire.jsonl' ||
            name === 'context.jsonl' ||
            (name.endsWith('.jsonl') && name !== 'session_index.jsonl'),
        });
        // Prefer `context.jsonl` over `wire.jsonl` when both exist in the same session dir
        files.sort((a, b) => {
          const aCtx = path.basename(a) === 'context.jsonl' ? 0 : 1;
          const bCtx = path.basename(b) === 'context.jsonl' ? 0 : 1;
          return aCtx - bCtx;
        });

        for (const file of files) {
          const parsed = await parseKimiSessionFile(file, maps);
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

  async loadSession(ctx: HarnessAdapterContext, record: DiscoveredSessionRecord): Promise<NormalizedSession | null> {
    const roots = resolveKimiRoots(ctx);
    const maps = await readKimiWorkDirMap(roots);
    return parseKimiSessionFile(record.sourcePath, maps);
  },
};
