import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  decodeFileUri,
  dedupeExistingPaths,
  expandTilde,
  isDirectorySync,
  isFileSync,
  normalizeTimestamp,
  readJsonlRecords,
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
import { buildNormalizedSession, isRecord, stringifyContent, stripToSummary } from './shared.js';

function resolveAntigravityRoots(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    candidates.push(expandTilde(ctx.customPath, ctx.homeDir));
  }
  if (ctx.env['ANTIGRAVITY_HOME']) {
    candidates.push(expandTilde(ctx.env['ANTIGRAVITY_HOME'], ctx.homeDir));
  }
  candidates.push(path.join(ctx.homeDir, '.gemini', 'antigravity'));
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
}

function readAnnotationTitle(root: string, convId: string): string | null {
  const pbtxtPath = path.join(root, 'annotations', `${convId}.pbtxt`);
  if (!isFileSync(pbtxtPath)) return null;
  try {
    const content = fs.readFileSync(pbtxtPath, 'utf8');
    const match = /title:\s*"((?:\\.|[^"\\])*)"/.exec(content);
    if (!match?.[1]) return null;
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return null;
  }
}

function extractAntigravityCwd(root: string, convId: string): string | null {
  const dbPath = path.join(root, 'conversations', `${convId}.db`);
  if (!isFileSync(dbPath)) return null;
  const handle = openReadOnlySqlite(dbPath);
  if (!handle) return null;
  try {
    if (!handle.tableExists('trajectory_metadata_blob')) return null;
    const row = handle.get<{ data?: Uint8Array | Buffer }>('SELECT data FROM trajectory_metadata_blob LIMIT 1');
    if (!row?.data) return null;
    const text = Buffer.from(row.data).toString('utf8');
    const match = /file:\/\/\/[^\x00-\x1f"<>|]+/.exec(text);
    if (!match?.[0]) return null;
    // Trim any trailing protobuf field bytes after the workspace URI
    const cleanedUri = match[0].replace(/[\u0080-\uffff].*$/, '').trim();
    const decoded = decodeFileUri(cleanedUri);
    return cleanWorkspacePath(decoded);
  } catch {
    return null;
  } finally {
    handle.close();
  }
}

function cleanAntigravityUserText(raw: string): string {
  const match = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(raw);
  if (match?.[1]) return match[1].trim();
  return raw
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .trim();
}

async function parseAntigravityConversation(
  root: string,
  convId: string,
  transcriptPath: string,
): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(transcriptPath);
  } catch {
    return null;
  }
  const records = await readJsonlRecords(transcriptPath);
  if (records.length === 0) return null;

  const title = readAnnotationTitle(root, convId);
  const cwd = extractAntigravityCwd(root, convId);
  let model: string | undefined;
  let createdAt: number | undefined;
  let updatedAt: number | undefined;

  const messages: NormalizedMessage[] = [];
  let callCounter = 0;

  for (const rec of records) {
    const type = typeof rec['type'] === 'string' ? rec['type'] : '';
    const source = typeof rec['source'] === 'string' ? rec['source'] : '';
    const ts = normalizeTimestamp(rec['created_at'] ?? rec['timestamp'], stat.mtimeMs);
    if (createdAt === undefined || ts < createdAt) createdAt = ts;
    if (updatedAt === undefined || ts > updatedAt) updatedAt = ts;

    if (typeof rec['model'] === 'string' && rec['model'].trim()) {
      model = rec['model'].trim();
    }

    if (type === 'USER_INPUT' || source === 'USER_EXPLICIT') {
      const text = cleanAntigravityUserText(stringifyContent(rec['content'] ?? rec['text']));
      if (text) {
        messages.push({ role: 'user', timestamp: ts, text });
      }
      continue;
    }

    if (type === 'PLANNER_RESPONSE') {
      const text = stringifyContent(rec['response'] ?? rec['content'] ?? rec['text']);
      const reasoning = stringifyContent(rec['thinking'] ?? rec['thought'] ?? rec['reasoning']);
      const toolCalls: NormalizedToolCall[] = [];
      if (Array.isArray(rec['tool_calls'])) {
        for (const tc of rec['tool_calls']) {
          if (!isRecord(tc)) continue;
          callCounter += 1;
          const id = String(tc['id'] ?? `ag_call_${rec['step_index'] ?? 0}_${callCounter}`);
          const name = String(tc['name'] ?? 'tool');
          const rawArgs = tc['args'] ?? tc['arguments'] ?? {};
          toolCalls.push({
            id,
            name,
            arguments: typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs),
          });
        }
      }
      if (text || reasoning || toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text,
          reasoning: reasoning || undefined,
          toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          model: typeof rec['model'] === 'string' ? rec['model'] : model,
          provider: 'imported-antigravity',
        });
      }
      continue;
    }

    // Tool result steps (GENERIC / RUN_COMMAND / VIEW_FILE / etc. following a PLANNER_RESPONSE with tool_calls)
    if (source === 'MODEL' && type !== 'CHECKPOINT' && type !== 'EPHEMERAL_MESSAGE') {
      const output = stringifyContent(rec['content'] ?? rec['output'] ?? rec['result']);
      if (!output) continue;
      // Attach to the most recent unmatched tool call from the previous assistant message
      const prevAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0);
      if (prevAssistant?.toolCalls) {
        const matchedCallIds = new Set(
          messages
            .filter((m) => m.role === 'tool' && m.toolResults)
            .flatMap((m) => m.toolResults!.map((r) => r.callId)),
        );
        const nextCall = prevAssistant.toolCalls.find((c) => !matchedCallIds.has(c.id));
        if (nextCall) {
          messages.push({
            role: 'tool',
            timestamp: ts,
            text: '',
            toolResults: [
              {
                callId: nextCall.id,
                name: nextCall.name,
                output,
                isError: rec['status'] === 'ERROR' || rec['status'] === 'FAILED',
              },
            ],
          });
        }
      }
    }
  }

  return buildNormalizedSession({
    harnessId: 'antigravity',
    sourceSessionId: convId,
    sourcePath: transcriptPath,
    cwd,
    title,
    createdAt: createdAt ?? stat.mtimeMs,
    updatedAt: updatedAt ?? stat.mtimeMs,
    model,
    messages,
    locator: { root, convId },
  });
}

export const antigravityAdapter: HarnessAdapter = {
  id: 'antigravity',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolveAntigravityRoots(ctx);
    if (roots.length === 0) {
      return { detected: false, detectedRoots: [], sessions: [] };
    }

    const sessions: DiscoveredSessionRecord[] = [];
    const seen = new Set<string>();

    for (const root of roots) {
      const brainDir = path.join(root, 'brain');
      if (!isDirectorySync(brainDir)) continue;
      let entries: fs.Dirent[];
      try {
        entries = await fsp.readdir(brainDir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const convId = entry.name;
        if (seen.has(convId)) continue;
        const compactPath = path.join(brainDir, convId, '.system_generated', 'logs', 'transcript.jsonl');
        const fullPath = path.join(brainDir, convId, '.system_generated', 'logs', 'transcript_full.jsonl');
        const target = isFileSync(compactPath) ? compactPath : isFileSync(fullPath) ? fullPath : null;
        if (!target) continue;

        const parsed = await parseAntigravityConversation(root, convId, target);
        if (parsed) {
          seen.add(convId);
          sessions.push(stripToSummary(parsed));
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
    const root = typeof record.locator?.['root'] === 'string'
      ? record.locator['root']
      : path.resolve(record.sourcePath, '..', '..', '..', '..', '..');
    const convId = typeof record.locator?.['convId'] === 'string' ? record.locator['convId'] : record.sourceSessionId;
    return parseAntigravityConversation(root, convId, record.sourcePath);
  },
};
