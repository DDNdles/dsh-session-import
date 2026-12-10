import { randomUUID } from 'node:crypto';
import { MessageId, ToolCallId } from '@deepseek-ai/dsh-llm';
import { SESSION_FORMAT_VERSION, SessionId, SessionSeq } from '@deepseek-ai/dsh-session';
import {
  DEFAULT_MAX_MESSAGE_TEXT_CHARS,
  DEFAULT_MAX_TITLE_BYTES,
  DEFAULT_MAX_TOOL_OUTPUT_CHARS,
  HARNESS_METADATA,
  type NormalizedMessage,
  type NormalizedSession,
  type NormalizedToolCall,
  type NormalizedToolResult,
  type SessionEventRecord,
  type SessionHeaderData,
  type TitlePrefixMode,
} from './types.js';

export interface ConvertSessionOptions {
  readonly sessionId?: string;
  readonly cwd: string;
  readonly includeToolCalls?: boolean;
  readonly includeReasoning?: boolean;
  readonly titlePrefixMode?: TitlePrefixMode;
  readonly maxTitleBytes?: number;
  readonly maxToolOutputChars?: number;
  readonly maxMessageTextChars?: number;
  readonly createId?: () => string;
}

export interface ConvertedDshSession {
  readonly header: SessionHeaderData;
  readonly events: readonly SessionEventRecord[];
  readonly title: string | null;
  readonly turnCount: number;
  readonly eventCount: number;
}

/**
 * Normalize a session title identically to DSH's native `session-title` service:
 * collapse whitespace, trim, and bound UTF-8 byte length cleanly at code-point boundaries.
 */
export function normalizeTitle(raw: string, maxBytes: number = DEFAULT_MAX_TITLE_BYTES): string | null {
  const collapsed = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  const encoder = new TextEncoder();
  if (encoder.encode(collapsed).byteLength <= maxBytes) return collapsed;
  let out = '';
  let used = 0;
  for (const ch of collapsed) {
    const size = encoder.encode(ch).byteLength;
    if (used + size > maxBytes) break;
    out += ch;
    used += size;
  }
  const trimmed = out.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function clampText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n… [truncated ${text.length - maxChars} chars on import]`;
}

function safeJsonArguments(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '{}';
  try {
    JSON.parse(trimmed);
    return trimmed;
  } catch {
    return JSON.stringify({ raw: trimmed });
  }
}

interface TurnBucket {
  userText: string;
  readonly userTime: number;
  readonly assistantSteps: AssistantStepBucket[];
}

interface AssistantStepBucket {
  readonly timestamp: number;
  readonly model: string;
  readonly provider: string;
  readonly reasoning: string[];
  readonly texts: string[];
  readonly toolCalls: NormalizedToolCall[];
  readonly toolResults: Map<string, NormalizedToolResult>;
}

function groupMessagesIntoTurns(
  messages: readonly NormalizedMessage[],
  fallbackProvider: string,
  fallbackModel: string,
  includeToolCalls: boolean,
  includeReasoning: boolean,
): TurnBucket[] {
  const turns: TurnBucket[] = [];
  let currentTurn: TurnBucket | null = null;
  let currentStep: AssistantStepBucket | null = null;

  const ensureTurn = (timestamp: number, fallbackUser = '(Continued imported session)'): TurnBucket => {
    if (!currentTurn) {
      currentTurn = {
        userText: fallbackUser,
        userTime: timestamp,
        assistantSteps: [],
      };
      turns.push(currentTurn);
    }
    return currentTurn;
  };

  for (const msg of messages) {
    const ts = Number.isFinite(msg.timestamp) && msg.timestamp > 0 ? Math.trunc(msg.timestamp) : Date.now();
    const text = msg.text?.trim() ?? '';

    if (msg.role === 'user') {
      // Some harnesses emit tool_result messages under role='user'. Attach to the open assistant step when possible.
      if (msg.toolResults && msg.toolResults.length > 0 && !text && currentStep) {
        if (includeToolCalls) {
          for (const res of msg.toolResults) {
            currentStep.toolResults.set(res.callId, res);
          }
        }
        continue;
      }

      if (!text) continue;
      // Merge consecutive user prompts with no assistant response yet only if current turn has no assistant steps.
      const lastTurn = turns[turns.length - 1];
      if (lastTurn && lastTurn.assistantSteps.length === 0) {
        lastTurn.userText = `${lastTurn.userText}\n\n${text}`;
        currentTurn = lastTurn;
      } else {
        currentTurn = {
          userText: text,
          userTime: ts,
          assistantSteps: [],
        };
        turns.push(currentTurn);
      }
      currentStep = null;
      continue;
    }

    if (msg.role === 'tool') {
      if (!includeToolCalls) continue;
      if (currentStep && msg.toolResults && msg.toolResults.length > 0) {
        for (const res of msg.toolResults) {
          currentStep.toolResults.set(res.callId, res);
        }
      }
      continue;
    }

    if (msg.role === 'assistant') {
      const reasoningText = includeReasoning ? (msg.reasoning?.trim() ?? '') : '';
      const calls = includeToolCalls ? (msg.toolCalls ?? []) : [];
      const inlineResults = includeToolCalls ? (msg.toolResults ?? []) : [];

      if (!text && !reasoningText && calls.length === 0) continue;

      const turn = ensureTurn(ts);
      const step: AssistantStepBucket = {
        timestamp: ts,
        provider: msg.provider || fallbackProvider,
        model: msg.model || fallbackModel,
        reasoning: reasoningText ? [reasoningText] : [],
        texts: text ? [text] : [],
        toolCalls: [...calls],
        toolResults: new Map(),
      };
      for (const res of inlineResults) {
        step.toolResults.set(res.callId, res);
      }
      turn.assistantSteps.push(step);
      currentStep = step;
    }
  }

  return turns;
}

/**
 * Convert a normalized external harness session into a 100% canonical DSH v4 session
 * (mirroring official `@deepseek-ai/dsh-deepseek-chat-import`'s `LogBuilder`) so the
 * imported session validates cleanly via `Session.create()` and can be resumed natively in DSH.
 */
export function convertToDshSession(
  session: NormalizedSession,
  options: ConvertSessionOptions,
): ConvertedDshSession {
  const createId = options.createId ?? (() => randomUUID());
  const includeToolCalls = options.includeToolCalls ?? true;
  const includeReasoning = options.includeReasoning ?? true;
  const maxToolOutputChars = options.maxToolOutputChars ?? DEFAULT_MAX_TOOL_OUTPUT_CHARS;
  const maxMessageTextChars = options.maxMessageTextChars ?? DEFAULT_MAX_MESSAGE_TEXT_CHARS;
  const maxTitleBytes = options.maxTitleBytes ?? DEFAULT_MAX_TITLE_BYTES;

  const harnessMeta = HARNESS_METADATA[session.harnessId];
  const fallbackProvider = `imported-${session.harnessId}`;
  const fallbackModel = session.model || `${harnessMeta.shortName.toLowerCase().replace(/\s+/g, '-')}-imported`;

  const turns = groupMessagesIntoTurns(
    session.messages,
    fallbackProvider,
    fallbackModel,
    includeToolCalls,
    includeReasoning,
  );

  if (turns.length === 0) {
    throw new Error(`Session "${session.sourceKey}" contains no importable user or assistant messages.`);
  }

  const rawTitle = session.title?.trim() || turns[0]!.userText.slice(0, 80);
  const prefixedTitle =
    options.titlePrefixMode === 'harness' ? `[${harnessMeta.shortName}] ${rawTitle}` : rawTitle;
  const normalizedTitle = normalizeTitle(prefixedTitle, maxTitleBytes);

  const sessionId = options.sessionId ?? `session-${createId()}`;
  const events: SessionEventRecord[] = [];
  let clock = Math.max(
    1,
    Math.trunc(
      Number.isFinite(session.createdAt) && session.createdAt > 0
        ? session.createdAt
        : turns[0]!.userTime || Date.now(),
    ),
  );

  const advanceTo = (time: number): void => {
    if (Number.isFinite(time) && time > clock) {
      clock = Math.trunc(time);
    }
  };

  const pushEvent = (event: Omit<SessionEventRecord, 'seq' | 'time'>): number => {
    const seq = SessionSeq(events.length) as number;
    events.push({
      ...event,
      seq,
      time: clock,
    });
    return seq;
  };

  for (let turnIndex = 0; turnIndex < turns.length; turnIndex += 1) {
    const turnNumber = turnIndex + 1;
    const bucket = turns[turnIndex]!;
    advanceTo(bucket.userTime);

    pushEvent({
      type: 'turn/start',
      data: { turn: turnNumber },
    });

    let stepNumber = 1;
    pushEvent({
      type: 'step/start',
      data: { turn: turnNumber, step: stepNumber },
    });

    if (turnNumber === 1) {
      pushEvent({
        type: 'system/message',
        data: {
          turn: turnNumber,
          step: stepNumber,
          message: {
            id: MessageId(createId()),
            role: 'system',
            content: [],
            source: { kind: 'system-prompt' },
          },
        },
        surfaceOp: 'append',
      });
    }

    pushEvent({
      type: 'user/message',
      data: {
        id: MessageId(createId()),
        role: 'user',
        content: [{ type: 'text', text: clampText(bucket.userText, maxMessageTextChars) }],
        source: { kind: 'user' },
      },
      surfaceOp: 'append',
    });

    if (bucket.assistantSteps.length === 0) {
      pushEvent({
        type: 'step/end',
        data: { turn: turnNumber, step: stepNumber },
      });
      pushEvent({
        type: 'turn/end',
        data: {
          turn: turnNumber,
          reason: { kind: 'completed' },
        },
      });
    } else {
      for (let pos = 0; pos < bucket.assistantSteps.length; pos += 1) {
        const step = bucket.assistantSteps[pos]!;
        if (pos > 0) {
          stepNumber += 1;
          pushEvent({
            type: 'step/start',
            data: { turn: turnNumber, step: stepNumber },
          });
        }
        advanceTo(step.timestamp);

        const contentBlocks: Array<Record<string, unknown>> = [];
        for (const r of step.reasoning) {
          if (r.trim()) {
            contentBlocks.push({
              type: 'reasoning',
              text: clampText(r, maxMessageTextChars),
            });
          }
        }
        for (const t of step.texts) {
          if (t.trim()) {
            contentBlocks.push({
              type: 'text',
              text: clampText(t, maxMessageTextChars),
            });
          }
        }

        const preparedCalls: Array<{
          readonly originalId: string;
          readonly callId: ReturnType<typeof ToolCallId>;
          readonly name: string;
          readonly arguments: string;
        }> = [];
        const usedCallIds = new Set<string>();

        for (const call of step.toolCalls) {
          let rawId = call.id?.trim() || `call_${createId()}`;
          if (usedCallIds.has(rawId)) {
            rawId = `${rawId}_${createId().slice(0, 6)}`;
          }
          usedCallIds.add(rawId);
          const brandedCallId = ToolCallId(rawId);
          const safeName = call.name?.trim() || 'tool';
          const safeArgs = safeJsonArguments(call.arguments || '{}');
          contentBlocks.push({
            type: 'tool-call',
            id: brandedCallId,
            name: safeName,
            arguments: safeArgs,
          });
          preparedCalls.push({
            originalId: call.id,
            callId: brandedCallId,
            name: safeName,
            arguments: safeArgs,
          });
        }

        if (contentBlocks.length === 0) {
          contentBlocks.push({ type: 'text', text: '' });
        }

        pushEvent({
          type: 'assistant/message',
          data: {
            turn: turnNumber,
            step: stepNumber,
            message: {
              id: MessageId(createId()),
              role: 'assistant',
              content: contentBlocks,
              source: {
                kind: 'model',
                provider: step.provider,
                model: step.model,
              },
            },
            stream: [],
          },
          surfaceOp: 'append',
        });

        const callSeqs = preparedCalls.map((call) =>
          pushEvent({
            type: 'tool/call',
            data: {
              turn: turnNumber,
              step: stepNumber,
              callId: call.callId,
              name: call.name,
              arguments: call.arguments,
            },
          }),
        );

        for (let ci = 0; ci < preparedCalls.length; ci += 1) {
          const call = preparedCalls[ci]!;
          const result = step.toolResults.get(call.originalId) ?? step.toolResults.get(call.callId);
          const outputText = result
            ? clampText(result.output || '(no output)', maxToolOutputChars)
            : '(Tool output not recorded in source harness)';
          pushEvent({
            type: 'tool/result',
            data: {
              turn: turnNumber,
              step: stepNumber,
              message: {
                id: MessageId(createId()),
                role: 'tool',
                content: [{ type: 'text', text: outputText }],
                isError: result?.isError === true,
                source: {
                  kind: 'tool',
                  callId: call.callId,
                },
                toolCallId: call.callId,
              },
            },
            surfaceOp: 'append',
            sourceEventSeqs: [callSeqs[ci]!],
          });
        }

        if (pos < bucket.assistantSteps.length - 1) {
          pushEvent({
            type: 'step/end',
            data: { turn: turnNumber, step: stepNumber },
          });
        }
      }

      pushEvent({
        type: 'step/end',
        data: { turn: turnNumber, step: stepNumber },
      });
      pushEvent({
        type: 'turn/end',
        data: {
          turn: turnNumber,
          reason: { kind: 'completed' },
        },
      });
    }

    if (turnNumber === 1 && normalizedTitle) {
      pushEvent({
        type: 'session/title',
        data: {
          title: normalizedTitle,
          messageSeqs: [],
          source: { kind: 'user' },
        },
      });
    }
  }

  const header: SessionHeaderData = {
    type: 'session',
    version: SESSION_FORMAT_VERSION,
    id: SessionId(sessionId),
    createdAt: events[0]!.time,
    cwd: options.cwd,
    isSeeded: false,
    delegationDepth: 0,
  };

  return {
    header,
    events,
    title: normalizedTitle,
    turnCount: turns.length,
    eventCount: events.length,
  };
}
