import {
  cleanWorkspacePath,
  deriveProjectName,
  makeSnippet,
  normalizeTimestamp,
} from '../paths.js';
import type {
  DiscoveredSessionRecord,
  HarnessId,
  NormalizedMessage,
  NormalizedSession,
  NormalizedToolCall,
  NormalizedToolResult,
} from '../types.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function stringifyContent(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (const item of value) {
      if (typeof item === 'string') {
        if (item.trim()) parts.push(item);
      } else if (isRecord(item)) {
        if (typeof item['text'] === 'string') parts.push(item['text']);
        else if (typeof item['content'] === 'string') parts.push(item['content']);
        else if (typeof item['output'] === 'string') parts.push(item['output']);
        else if (item['type'] === 'image' || item['type'] === 'image_url') parts.push('[Image]');
      }
    }
    return parts.join('\n').trim();
  }
  if (isRecord(value)) {
    if (typeof value['text'] === 'string') return value['text'];
    if (typeof value['content'] === 'string') return value['content'];
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export interface ExtractedBlocks {
  readonly text: string;
  readonly reasoning: string;
  readonly toolCalls: NormalizedToolCall[];
  readonly toolResults: NormalizedToolResult[];
}

/**
 * Parse Anthropic / Claude / Qoder / WorkBuddy / Pi / OpenAI-compatible message content
 * (either a plain string or an array of structured blocks).
 */
export function extractStructuredBlocks(rawContent: unknown, fallbackCallPrefix = 'call'): ExtractedBlocks {
  if (typeof rawContent === 'string') {
    return { text: rawContent, reasoning: '', toolCalls: [], toolResults: [] };
  }
  if (!Array.isArray(rawContent)) {
    return {
      text: stringifyContent(rawContent),
      reasoning: '',
      toolCalls: [],
      toolResults: [],
    };
  }

  const texts: string[] = [];
  const reasonings: string[] = [];
  const toolCalls: NormalizedToolCall[] = [];
  const toolResults: NormalizedToolResult[] = [];
  let callCounter = 0;

  for (const item of rawContent) {
    if (typeof item === 'string') {
      if (item.trim()) texts.push(item);
      continue;
    }
    if (!isRecord(item)) continue;
    const type = typeof item['type'] === 'string' ? item['type'].toLowerCase() : '';

    if (type === 'text' || type === 'input_text' || type === 'output_text' || type === 'markdown') {
      const t = typeof item['text'] === 'string'
        ? item['text']
        : typeof item['content'] === 'string'
          ? item['content']
          : '';
      if (t) texts.push(t);
    } else if (type === 'thinking' || type === 'reasoning' || type === 'thought') {
      const r = typeof item['thinking'] === 'string'
        ? item['thinking']
        : typeof item['text'] === 'string'
          ? item['text']
          : typeof item['summary'] === 'string'
            ? item['summary']
            : '';
      if (r.trim()) reasonings.push(r);
    } else if (type === 'tool_use' || type === 'tool-call' || type === 'tool_call' || type === 'toolcall' || type === 'function_call') {
      callCounter += 1;
      const id = String(item['id'] ?? item['call_id'] ?? item['callId'] ?? `${fallbackCallPrefix}_${callCounter}`);
      const name = String(item['name'] ?? item['toolName'] ?? 'tool');
      const rawArgs = item['input'] ?? item['arguments'] ?? item['args'] ?? {};
      const argsStr = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? {});
      toolCalls.push({ id, name, arguments: argsStr });
    } else if (type === 'tool_result' || type === 'tool-result' || type === 'toolresult') {
      const callId = String(item['tool_use_id'] ?? item['call_id'] ?? item['callId'] ?? item['id'] ?? '');
      const output = stringifyContent(item['content'] ?? item['output'] ?? item['result'] ?? '');
      const isError = item['is_error'] === true || item['isError'] === true;
      if (callId) {
        toolResults.push({
          callId,
          name: typeof item['name'] === 'string' ? item['name'] : undefined,
          output,
          isError,
        });
      }
    } else if (type === 'image' || type === 'image_url') {
      texts.push('[Image attachment]');
    } else if (typeof item['text'] === 'string' && item['text'].trim()) {
      texts.push(item['text']);
    }
  }

  return {
    text: texts.join('\n').trim(),
    reasoning: reasonings.join('\n\n').trim(),
    toolCalls,
    toolResults,
  };
}

export function buildNormalizedSession(input: {
  readonly harnessId: HarnessId;
  readonly sourceSessionId: string;
  readonly sourcePath: string;
  readonly cwd?: string | null;
  readonly title?: string | null;
  readonly createdAt?: unknown;
  readonly updatedAt?: unknown;
  readonly model?: string;
  readonly messages: readonly NormalizedMessage[];
  readonly locator?: Record<string, unknown>;
}): NormalizedSession | null {
  const messages = input.messages.filter(
    (m) =>
      m.text.trim().length > 0 ||
      Boolean(m.reasoning?.trim()) ||
      (m.toolCalls && m.toolCalls.length > 0) ||
      (m.toolResults && m.toolResults.length > 0),
  );
  const hasVisibleConversation = messages.some(
    (m) =>
      (m.role === 'user' && m.text.trim().length > 0) ||
      (m.role === 'assistant' && (m.text.trim().length > 0 || (m.toolCalls?.length ?? 0) > 0)),
  );
  if (!hasVisibleConversation) return null;

  const firstUser = messages.find((m) => m.role === 'user' && m.text.trim().length > 0);
  const firstVisible = firstUser ?? messages[0]!;
  const fallbackNow = Date.now();
  const firstTs = normalizeTimestamp(messages[0]?.timestamp, fallbackNow);
  const lastTs = normalizeTimestamp(messages[messages.length - 1]?.timestamp, firstTs);
  const createdAt = normalizeTimestamp(input.createdAt, firstTs);
  const updatedAt = Math.max(createdAt, normalizeTimestamp(input.updatedAt, lastTs));

  const cleanedCwd = cleanWorkspacePath(input.cwd);
  const titleCandidate = (input.title?.trim() || firstVisible.text.trim() || input.sourceSessionId).replace(/\s+/g, ' ');
  const title = titleCandidate.length > 100 ? `${titleCandidate.slice(0, 99).trimEnd()}…` : titleCandidate;

  let turnCount = 0;
  let toolCallCount = 0;
  let detectedModel = input.model;
  for (const msg of messages) {
    if (msg.role === 'user' && msg.text.trim().length > 0) turnCount += 1;
    if (msg.toolCalls) toolCallCount += msg.toolCalls.length;
    if (!detectedModel && msg.model) detectedModel = msg.model;
  }
  if (turnCount === 0) turnCount = 1;

  return {
    harnessId: input.harnessId,
    sourceSessionId: input.sourceSessionId,
    sourceKey: `${input.harnessId}:${input.sourceSessionId}`,
    title,
    cwd: cleanedCwd,
    projectName: deriveProjectName(cleanedCwd),
    createdAt,
    updatedAt,
    model: detectedModel,
    messageCount: messages.length,
    turnCount,
    toolCallCount,
    sourcePath: input.sourcePath,
    previewSnippet: makeSnippet(firstVisible.text || title, 150),
    locator: input.locator,
    messages,
  };
}

export function stripToSummary(session: NormalizedSession): DiscoveredSessionRecord {
  const { messages: _omit, ...summary } = session;
  return summary;
}

/**
 * Shared parser for Claude-Code-compatible JSONL session logs
 * (used by Claude Code, Qoder, Qoder CN, WorkBuddy, and WorkBuddy International).
 */
export function parseClaudeStyleJsonl(
  records: readonly Record<string, unknown>[],
  options: {
    readonly harnessId: HarnessId;
    readonly fallbackSessionId: string;
    readonly sourcePath: string;
    readonly fallbackCwd: string | null;
    readonly fallbackTitle?: string | null;
    readonly fileMtimeMs: number;
    readonly skipSidechain?: boolean;
  },
): NormalizedSession | null {
  let sessionId = options.fallbackSessionId;
  let cwd: string | null = options.fallbackCwd;
  let title: string | null = options.fallbackTitle ?? null;
  let model: string | undefined;
  let createdAt: number | undefined;
  let updatedAt: number | undefined;

  const messages: NormalizedMessage[] = [];

  for (const rec of records) {
    const type = typeof rec['type'] === 'string' ? rec['type'] : '';

    if (typeof rec['sessionId'] === 'string' && rec['sessionId'].trim()) {
      sessionId = rec['sessionId'].trim();
    }
    if (typeof rec['cwd'] === 'string' && rec['cwd'].trim()) {
      cwd = cleanWorkspacePath(rec['cwd']) ?? cwd;
    }

    // Qoder / Qoder CN `workspace-directories` & `runtime-config`
    if (type === 'workspace-directories' && Array.isArray(rec['directories'])) {
      const firstDir = rec['directories'].find((d) => typeof d === 'string' && d.trim());
      if (typeof firstDir === 'string') cwd = cleanWorkspacePath(firstDir) ?? cwd;
      continue;
    }
    if (type === 'runtime-config') {
      if (typeof rec['model'] === 'string' && rec['model'].trim()) model = rec['model'].trim();
      continue;
    }

    // Claude Code `summary` / `custom-title` / `last-prompt`
    if (type === 'summary' && typeof rec['summary'] === 'string' && rec['summary'].trim()) {
      title = rec['summary'].trim();
      continue;
    }
    if (type === 'custom-title' && typeof rec['customTitle'] === 'string' && rec['customTitle'].trim()) {
      title = rec['customTitle'].trim();
      continue;
    }
    if (type === 'session-meta' || type === 'session_meta') {
      if (typeof rec['title'] === 'string' && rec['title'].trim()) title = rec['title'].trim();
      continue;
    }

    if (options.skipSidechain !== false && rec['isSidechain'] === true) continue;
    if (rec['isMeta'] === true) continue;

    // WorkBuddy / CodeBuddy OpenAI-Responses-style JSONL events (`type: 'reasoning' | 'function_call' | 'function_call_output'`)
    if (type === 'reasoning') {
      const ts = normalizeTimestamp(rec['timestamp'], options.fileMtimeMs);
      if (createdAt === undefined || ts < createdAt) createdAt = ts;
      if (updatedAt === undefined || ts > updatedAt) updatedAt = ts;
      const rawBlocks = Array.isArray(rec['rawContent']) ? rec['rawContent'] : Array.isArray(rec['content']) ? rec['content'] : [];
      const rText = rawBlocks
        .map((b) => (isRecord(b) && typeof b['text'] === 'string' ? b['text'] : ''))
        .filter((s) => s.trim())
        .join('\n\n');
      const pd = isRecord(rec['providerData']) ? rec['providerData'] : null;
      const recModel = typeof pd?.['model'] === 'string' ? pd['model'] : model;
      if (recModel && !model) model = recModel;
      if (rText) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: '',
          reasoning: rText,
          model: recModel,
          provider: `imported-${options.harnessId}`,
        });
      }
      continue;
    }

    if (type === 'function_call' || type === 'custom_tool_call') {
      const ts = normalizeTimestamp(rec['timestamp'], options.fileMtimeMs);
      const callId = String(rec['call_id'] ?? rec['callId'] ?? rec['id'] ?? `call_${messages.length}`);
      const name = String(rec['name'] ?? 'tool');
      const rawArgs = rec['arguments'] ?? rec['input'] ?? '{}';
      messages.push({
        role: 'assistant',
        timestamp: ts,
        text: '',
        toolCalls: [{ id: callId, name, arguments: typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs) }],
        model,
        provider: `imported-${options.harnessId}`,
      });
      continue;
    }

    if (type === 'function_call_output' || type === 'custom_tool_call_output') {
      const ts = normalizeTimestamp(rec['timestamp'], options.fileMtimeMs);
      const callId = String(rec['call_id'] ?? rec['callId'] ?? rec['id'] ?? '');
      if (callId) {
        messages.push({
          role: 'tool',
          timestamp: ts,
          text: '',
          toolResults: [
            {
              callId,
              output: stringifyContent(rec['output'] ?? rec['content'] ?? rec['result']),
              isError: rec['is_error'] === true || rec['isError'] === true,
            },
          ],
        });
      }
      continue;
    }

    if (type !== 'user' && type !== 'assistant' && type !== 'message') continue;

    const msgObj = isRecord(rec['message']) && type !== 'message' ? rec['message'] : rec;
    const rawRole = typeof msgObj['role'] === 'string' ? msgObj['role'] : type;
    if (rawRole !== 'user' && rawRole !== 'assistant') continue;
    const ts = normalizeTimestamp(rec['timestamp'] ?? msgObj['timestamp'], options.fileMtimeMs);
    if (createdAt === undefined || ts < createdAt) createdAt = ts;
    if (updatedAt === undefined || ts > updatedAt) updatedAt = ts;

    const blocks = extractStructuredBlocks(msgObj['content']);
    const pd = isRecord(rec['providerData']) ? rec['providerData'] : null;
    const recModel =
      (typeof msgObj['model'] === 'string' ? msgObj['model'] : undefined) ??
      (typeof pd?.['model'] === 'string' ? pd['model'] : undefined) ??
      model;
    if (recModel && !model) model = recModel;

    if (rawRole === 'user') {
      // Skip purely internal command/meta wrappers like `<local-command-caveat>` when there is no real prompt
      const cleanedText = stripInternalPromptTags(blocks.text);
      if (blocks.toolResults.length > 0 && !cleanedText) {
        messages.push({
          role: 'tool',
          timestamp: ts,
          text: '',
          toolResults: blocks.toolResults,
        });
      } else if (cleanedText || blocks.toolResults.length > 0) {
        messages.push({
          role: 'user',
          timestamp: ts,
          text: cleanedText,
          toolResults: blocks.toolResults.length > 0 ? blocks.toolResults : undefined,
        });
      }
    } else if (rawRole === 'assistant') {
      if (blocks.text || blocks.reasoning || blocks.toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          timestamp: ts,
          text: blocks.text,
          reasoning: blocks.reasoning || undefined,
          toolCalls: blocks.toolCalls.length > 0 ? blocks.toolCalls : undefined,
          model: recModel,
          provider: `imported-${options.harnessId}`,
        });
      }
    }
  }

  return buildNormalizedSession({
    harnessId: options.harnessId,
    sourceSessionId: sessionId,
    sourcePath: options.sourcePath,
    cwd,
    title,
    createdAt: createdAt ?? options.fileMtimeMs,
    updatedAt: updatedAt ?? options.fileMtimeMs,
    model,
    messages,
  });
}

function stripInternalPromptTags(text: string): string {
  let out = text.trim();
  if (!out) return '';
  // WorkBuddy wraps the real user message inside `<user_query>...</user_query>`
  const uqMatch = /<user_query>\s*([\s\S]*?)\s*<\/user_query>/i.exec(out);
  if (uqMatch?.[1]) {
    return uqMatch[1].trim();
  }
  if (/^<(?:local-command-caveat|command-name|local-command-stdout|system-reminder)\b/i.test(out)) {
    const stripped = out
      .replace(/<local-command-caveat[^>]*>[\s\S]*?<\/local-command-caveat>/gi, '')
      .replace(/<system-reminder[^>]*>[\s\S]*?<\/system-reminder>/gi, '')
      .trim();
    if (!stripped) return '';
    out = stripped;
  }
  return out;
}
