export const ALL_HARNESS_IDS = [
  'codex',
  'zcode',
  'qoder',
  'qodercn',
  'workbuddy',
  'workbuddy-intl',
  'claude-code',
  'pi',
  'hermes',
  'antigravity',
  'cursor',
  'opencode',
  'kiro',
  'kimi-code',
] as const;

export type HarnessId = (typeof ALL_HARNESS_IDS)[number];

export type HarnessCategory = 'cli' | 'ide' | 'desktop' | 'agent';

export interface HarnessMetadata {
  readonly id: HarnessId;
  readonly name: string;
  readonly shortName: string;
  readonly category: HarnessCategory;
  readonly envVars: readonly string[];
  readonly defaultHint: string;
  readonly accent: string;
}

export const HARNESS_METADATA: Readonly<Record<HarnessId, HarnessMetadata>> = {
  codex: {
    id: 'codex',
    name: 'OpenAI Codex',
    shortName: 'Codex',
    category: 'cli',
    envVars: ['CODEX_HOME'],
    defaultHint: '~/.codex/sessions',
    accent: '#10A37F',
  },
  zcode: {
    id: 'zcode',
    name: 'ZCode',
    shortName: 'ZCode',
    category: 'desktop',
    envVars: ['ZCODE_HOME'],
    defaultHint: '~/.zcode/v2/sessions',
    accent: '#3A7BE0',
  },
  qoder: {
    id: 'qoder',
    name: 'Qoder',
    shortName: 'Qoder',
    category: 'ide',
    envVars: ['QODER_CONFIG_DIR'],
    defaultHint: '~/.qoder/projects',
    accent: '#6366F1',
  },
  qodercn: {
    id: 'qodercn',
    name: 'Qoder CN',
    shortName: 'Qoder CN',
    category: 'ide',
    envVars: ['QODER_CN_CONFIG_DIR'],
    defaultHint: '~/.qoder-cn/projects',
    accent: '#4F46E5',
  },
  workbuddy: {
    id: 'workbuddy',
    name: 'WorkBuddy',
    shortName: 'WorkBuddy',
    category: 'desktop',
    envVars: ['WORKBUDDY_CONFIG_DIR', 'CODEBUDDY_CONFIG_DIR'],
    defaultHint: '~/.workbuddy · ~/.codebuddy',
    accent: '#0EA5E9',
  },
  'workbuddy-intl': {
    id: 'workbuddy-intl',
    name: 'WorkBuddy AI',
    shortName: 'WorkBuddy AI',
    category: 'desktop',
    envVars: ['WORKBUDDY_INTL_CONFIG_DIR'],
    defaultHint: '~/.workbuddy-ai',
    accent: '#0284C7',
  },
  'claude-code': {
    id: 'claude-code',
    name: 'Claude Code',
    shortName: 'Claude Code',
    category: 'cli',
    envVars: ['CLAUDE_CONFIG_DIR'],
    defaultHint: '~/.claude/projects',
    accent: '#D97757',
  },
  pi: {
    id: 'pi',
    name: 'Pi Coding Agent',
    shortName: 'Pi',
    category: 'cli',
    envVars: ['PI_CODING_AGENT_DIR'],
    defaultHint: '~/.pi/agent/sessions',
    accent: '#8B5CF6',
  },
  hermes: {
    id: 'hermes',
    name: 'Hermes Agent',
    shortName: 'Hermes',
    category: 'agent',
    envVars: ['HERMES_HOME'],
    defaultHint: '~/.hermes/state.db',
    accent: '#F59E0B',
  },
  antigravity: {
    id: 'antigravity',
    name: 'Antigravity',
    shortName: 'Antigravity',
    category: 'ide',
    envVars: ['ANTIGRAVITY_HOME'],
    defaultHint: '~/.gemini/antigravity/brain',
    accent: '#4285F4',
  },
  cursor: {
    id: 'cursor',
    name: 'Cursor',
    shortName: 'Cursor',
    category: 'ide',
    envVars: ['CURSOR_USER_DATA_DIR'],
    defaultHint: 'Cursor/User/globalStorage/state.vscdb',
    accent: '#111827',
  },
  opencode: {
    id: 'opencode',
    name: 'OpenCode',
    shortName: 'OpenCode',
    category: 'cli',
    envVars: ['OPENCODE_DATA_DIR', 'XDG_DATA_HOME'],
    defaultHint: '~/.local/share/opencode/opencode.db',
    accent: '#14B8A6',
  },
  kiro: {
    id: 'kiro',
    name: 'Kiro',
    shortName: 'Kiro',
    category: 'ide',
    envVars: ['KIRO_HOME'],
    defaultHint: 'Kiro/User/globalStorage/kiro.kiroagent · ~/.kiro',
    accent: '#7C3AED',
  },
  'kimi-code': {
    id: 'kimi-code',
    name: 'Kimi Code',
    shortName: 'Kimi Code',
    category: 'cli',
    envVars: ['KIMI_CODE_HOME', 'KIMI_DATA_DIR'],
    defaultHint: '~/.kimi/sessions · ~/.kimi-code/sessions',
    accent: '#EC4899',
  },
};

export interface NormalizedToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: string;
}

export interface NormalizedToolResult {
  readonly callId: string;
  readonly name?: string;
  readonly output: string;
  readonly isError?: boolean;
}

export interface NormalizedMessage {
  readonly role: 'user' | 'assistant' | 'tool';
  readonly timestamp: number;
  readonly text: string;
  readonly reasoning?: string;
  readonly toolCalls?: readonly NormalizedToolCall[];
  readonly toolResults?: readonly NormalizedToolResult[];
  readonly model?: string;
  readonly provider?: string;
}

export interface DiscoveredSessionRecord {
  readonly harnessId: HarnessId;
  readonly sourceSessionId: string;
  readonly sourceKey: string;
  readonly title: string;
  readonly cwd: string | null;
  readonly projectName: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly model?: string;
  readonly messageCount: number;
  readonly turnCount: number;
  readonly toolCallCount: number;
  readonly sourcePath: string;
  readonly previewSnippet: string;
  /** Optional opaque adapter payload for lazy full-session parsing. */
  readonly locator?: Record<string, unknown>;
}

export interface NormalizedSession extends DiscoveredSessionRecord {
  readonly messages: readonly NormalizedMessage[];
}

export interface HarnessScanSummary {
  readonly id: HarnessId;
  readonly name: string;
  readonly shortName: string;
  readonly category: HarnessCategory;
  readonly accent: string;
  readonly defaultHint: string;
  readonly detected: boolean;
  readonly detectedRoots: readonly string[];
  readonly customPath: string;
  readonly projectCount: number;
  readonly sessionCount: number;
  readonly importedCount: number;
  readonly warning?: string;
}

export interface SessionListItem extends DiscoveredSessionRecord {
  readonly imported: boolean;
  readonly importedDshSessionId?: string;
  readonly importedWorkspaceId?: string;
  readonly importedAt?: number;
}

export interface ProjectGroupItem {
  readonly projectKey: string;
  readonly name: string;
  readonly cwd: string | null;
  readonly cwdExists: boolean;
  readonly matchedWorkspaceId: string | null;
  readonly matchedWorkspaceTitle: string | null;
  readonly harnesses: readonly HarnessId[];
  readonly sessionCount: number;
  readonly importedCount: number;
  readonly updatedAt: number;
  readonly sessions: readonly SessionListItem[];
}

export interface DshWorkspaceSummary {
  readonly id: string;
  readonly path: string;
  readonly title: string;
}

export type TitlePrefixMode = 'none' | 'harness';
export type TargetMode = 'auto' | 'workspace';

export interface ImportSettings {
  readonly customPaths: Readonly<Partial<Record<HarnessId, string>>>;
  readonly includeToolCalls: boolean;
  readonly includeReasoning: boolean;
  readonly autoCreateWorkspaces: boolean;
  readonly skipAlreadyImported: boolean;
  readonly titlePrefixMode: TitlePrefixMode;
}

export const DEFAULT_IMPORT_SETTINGS: ImportSettings = {
  customPaths: {},
  includeToolCalls: true,
  includeReasoning: true,
  autoCreateWorkspaces: true,
  skipAlreadyImported: true,
  titlePrefixMode: 'none',
};

export interface ImportRecord {
  readonly sourceKey: string;
  readonly harnessId: HarnessId;
  readonly sourceSessionId: string;
  readonly dshSessionId: string;
  readonly workspaceId: string;
  readonly workspacePath: string;
  readonly title: string;
  readonly importedAt: number;
  readonly sourceUpdatedAt: number;
}

export interface ScanSnapshot {
  readonly scannedAt: number;
  readonly fromCache?: boolean;
  readonly harnesses: readonly HarnessScanSummary[];
  readonly projects: readonly ProjectGroupItem[];
  readonly workspaces: readonly DshWorkspaceSummary[];
  readonly settings: ImportSettings;
  readonly totals: {
    readonly detectedHarnesses: number;
    readonly totalHarnesses: number;
    readonly projects: number;
    readonly sessions: number;
    readonly imported: number;
  };
}

export interface PreviewMessageItem {
  readonly role: 'user' | 'assistant' | 'tool';
  readonly timestamp: number;
  readonly text: string;
  readonly reasoning?: string;
  readonly toolCallNames?: readonly string[];
  readonly toolError?: boolean;
  readonly model?: string;
}

export interface SessionPreviewResult {
  readonly summary: SessionListItem;
  readonly matchedWorkspaceId: string | null;
  readonly matchedWorkspaceTitle: string | null;
  readonly cwdExists: boolean;
  readonly messages: readonly PreviewMessageItem[];
  readonly truncatedMessages: number;
}

export interface ImportSelectionItem {
  readonly harnessId: HarnessId;
  readonly sourceSessionId: string;
}

export interface ImportSelectionRequest {
  readonly items: readonly ImportSelectionItem[];
  readonly targetMode?: TargetMode;
  readonly targetWorkspaceId?: string | null;
  readonly createMissingWorkspaces?: boolean;
  readonly includeToolCalls?: boolean;
  readonly includeReasoning?: boolean;
  readonly forceReimport?: boolean;
  readonly titlePrefixMode?: TitlePrefixMode;
}

export interface ImportedSessionOutcome {
  readonly sourceKey: string;
  readonly harnessId: HarnessId;
  readonly sourceSessionId: string;
  readonly status: 'imported' | 'skipped' | 'failed';
  readonly dshSessionId?: string;
  readonly workspaceId?: string;
  readonly workspaceTitle?: string;
  readonly createdWorkspace?: boolean;
  readonly title?: string;
  readonly turnCount?: number;
  readonly eventCount?: number;
  readonly reason?: string;
}

export interface ImportSelectionResult {
  readonly imported: number;
  readonly skipped: number;
  readonly failed: number;
  readonly createdWorkspaces: number;
  readonly outcomes: readonly ImportedSessionOutcome[];
}

export interface ImportProjectsResult {
  readonly created: number;
  readonly existing: number;
  readonly failed: number;
  readonly items: readonly {
    readonly cwd: string;
    readonly status: 'created' | 'existing' | 'failed';
    readonly workspaceId?: string;
    readonly title?: string;
    readonly reason?: string;
  }[];
}

export interface SessionHeaderData {
  readonly type?: 'session';
  readonly version: number;
  readonly id: string;
  readonly createdAt: number;
  readonly cwd?: string;
  readonly parentSession?: string;
  readonly isSeeded: boolean;
  readonly origin?: 'subagent';
  readonly delegationDepth?: number;
  readonly agentPreset?: string;
}

export interface SessionEventRecord {
  readonly type: string;
  readonly seq: number;
  readonly time: number;
  readonly data: unknown;
  readonly surfaceOp?: 'append' | { readonly op: 'replace'; readonly startSeq: number; readonly endSeq: number };
  readonly sourceEventSeqs?: readonly number[];
  readonly ignorable?: true;
}

export interface HarnessAdapterContext {
  readonly homeDir: string;
  readonly platform: NodeJS.Platform;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly customPath?: string;
}

export interface HarnessAdapterScanResult {
  readonly detected: boolean;
  readonly detectedRoots: readonly string[];
  readonly sessions: readonly DiscoveredSessionRecord[];
  readonly warning?: string;
}

export interface HarnessAdapter {
  readonly id: HarnessId;
  scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult>;
  loadSession(
    ctx: HarnessAdapterContext,
    record: DiscoveredSessionRecord,
  ): Promise<NormalizedSession | null>;
}

export const DEFAULT_MAX_TITLE_BYTES = 80;
export const DEFAULT_MAX_TOOL_OUTPUT_CHARS = 64 * 1024;
export const DEFAULT_MAX_MESSAGE_TEXT_CHARS = 256 * 1024;
