import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Session, SessionId, SessionLogOffset } from '@deepseek-ai/dsh-session';
import { getAdapter, getAllAdapters } from '../core/adapters/index.js';
import { convertToDshSession } from '../core/converter.js';
import {
  canonicalPathKey,
  cleanWorkspacePath,
  deriveProjectName,
  getDefaultAdapterContext,
  isDirectorySync,
} from '../core/paths.js';
import {
  ALL_HARNESS_IDS,
  HARNESS_METADATA,
  type DiscoveredSessionRecord,
  type DshWorkspaceSummary,
  type HarnessAdapterContext,
  type HarnessAdapterScanResult,
  type HarnessId,
  type HarnessScanSummary,
  type ImportedSessionOutcome,
  type ImportProjectsResult,
  type ImportSelectionRequest,
  type ImportSelectionResult,
  type ImportSettings,
  type PreviewMessageItem,
  type ProjectGroupItem,
  type ScanSnapshot,
  type SessionListItem,
  type SessionPreviewResult,
} from '../core/types.js';
import type {
  HostSessionPersistence,
  HostSessionProjectionCache,
  HostSessionStore,
  HostWorkspace,
  HostWorkspaceRegistry,
} from './dsh.d.ts';
import type { ImportSettingsStore, ImportStateStore, PersistedScanCache, ScanCacheStore } from './storage.js';

export interface SessionImportServiceDeps {
  readonly settingsStore: ImportSettingsStore;
  readonly stateStore: ImportStateStore;
  readonly scanCacheStore?: ScanCacheStore;
  readonly getPersistence: () => HostSessionPersistence | undefined;
  readonly getWorkspaceRegistry: () => HostWorkspaceRegistry | undefined;
  readonly getProjectionCache?: () => HostSessionProjectionCache | undefined;
  readonly getSessionStore?: () => HostSessionStore | undefined;
  readonly adapterContextOverrides?: Partial<HarnessAdapterContext>;
  readonly warn?: (message: string) => void;
}

const PREVIEW_MESSAGE_LIMIT = 80;

function customPathsEqual(
  a: Readonly<Partial<Record<HarnessId, string>>>,
  b: Readonly<Partial<Record<HarnessId, string>>>,
): boolean {
  for (const id of ALL_HARNESS_IDS) {
    if ((a[id] ?? '').trim() !== (b[id] ?? '').trim()) return false;
  }
  return true;
}

export class SessionImportService {
  private readonly discoveredByKey = new Map<string, DiscoveredSessionRecord>();
  private scanCache: PersistedScanCache | null = null;
  private lastScanAt = 0;
  private importing = false;

  constructor(private readonly deps: SessionImportServiceDeps) {}

  private buildAdapterContext(harnessId: HarnessId, settings: ImportSettings): HarnessAdapterContext {
    return getDefaultAdapterContext(settings.customPaths[harnessId], this.deps.adapterContextOverrides);
  }

  private listWorkspaces(): readonly HostWorkspace[] {
    try {
      return this.deps.getWorkspaceRegistry()?.list() ?? [];
    } catch {
      return [];
    }
  }

  private listWorkspaceSummaries(): DshWorkspaceSummary[] {
    return this.listWorkspaces().map((ws) => ({
      id: ws.id,
      path: ws.path,
      title: ws.title?.trim() || deriveProjectName(ws.path),
    }));
  }

  private findMatchingWorkspace(
    cwd: string | null,
    workspaces: readonly HostWorkspace[],
  ): HostWorkspace | undefined {
    if (!cwd) return undefined;
    const key = canonicalPathKey(cwd);
    return workspaces.find((ws) => canonicalPathKey(ws.path) === key);
  }

  async getSettings(): Promise<ImportSettings> {
    return this.deps.settingsStore.load();
  }

  async updateSettings(patch: Partial<ImportSettings>): Promise<ImportSettings> {
    const prev = await this.deps.settingsStore.load();
    const next = await this.deps.settingsStore.update(patch);
    if (!customPathsEqual(prev.customPaths, next.customPaths)) {
      this.scanCache = null;
      await this.deps.scanCacheStore?.clear();
    }
    return next;
  }

  async clearImportHistory(sourceKeys?: readonly string[]): Promise<{ removed: number }> {
    const removed = await this.deps.stateStore.clear(sourceKeys);
    return { removed };
  }

  private async getValidCache(settings: ImportSettings): Promise<PersistedScanCache | null> {
    if (!this.scanCache && this.deps.scanCacheStore) {
      this.scanCache = await this.deps.scanCacheStore.load();
    }
    if (!this.scanCache) return null;
    if (!customPathsEqual(this.scanCache.customPaths, settings.customPaths)) {
      return null;
    }
    const hasAll = ALL_HARNESS_IDS.every((id) => this.scanCache!.results[id] !== undefined);
    return hasAll ? this.scanCache : null;
  }

  async scan(options?: {
    readonly harnesses?: readonly HarnessId[];
    readonly force?: boolean;
  }): Promise<ScanSnapshot> {
    const settings = await this.deps.settingsStore.load();
    const importedMap = await this.deps.stateStore.getAll();
    const workspaces = this.listWorkspaces();
    const workspaceSummaries = this.listWorkspaceSummaries();

    const targetIds: readonly HarnessId[] =
      options?.harnesses && options.harnesses.length > 0
        ? options.harnesses.filter((id): id is HarnessId => ALL_HARNESS_IDS.includes(id))
        : ALL_HARNESS_IDS;
    const isFullScan = targetIds.length === ALL_HARNESS_IDS.length;

    let scanResults: Array<{ id: HarnessId; result: HarnessAdapterScanResult }>;
    let scannedAt: number;
    let fromCache = false;

    const cached = !options?.force && isFullScan ? await this.getValidCache(settings) : null;
    if (cached) {
      fromCache = true;
      scannedAt = cached.scannedAt;
      scanResults = ALL_HARNESS_IDS.map((id) => ({
        id,
        result: cached.results[id] ?? { detected: false, detectedRoots: [], sessions: [] },
      }));
    } else {
      scanResults = await Promise.all(
        targetIds.map(async (id) => {
          const adapter = getAdapter(id);
          const ctx = this.buildAdapterContext(id, settings);
          try {
            const result = await adapter.scan(ctx);
            return { id, result };
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.deps.warn?.(`dsh-session-import: scan failed for ${id}: ${message}`);
            return {
              id,
              result: {
                detected: false,
                detectedRoots: [],
                sessions: [],
                warning: message,
              },
            };
          }
        }),
      );
      scannedAt = Date.now();

      if (isFullScan) {
        const resultsRecord: Partial<Record<HarnessId, HarnessAdapterScanResult>> = {};
        for (const { id, result } of scanResults) {
          resultsRecord[id] = result;
        }
        const nextCache: PersistedScanCache = {
          version: 1,
          scannedAt,
          customPaths: { ...settings.customPaths },
          results: resultsRecord,
        };
        this.scanCache = nextCache;
        try {
          await this.deps.scanCacheStore?.save(nextCache);
        } catch (error) {
          this.deps.warn?.(
            `dsh-session-import: failed to persist scan cache: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      } else if (this.scanCache && customPathsEqual(this.scanCache.customPaths, settings.customPaths)) {
        const mergedResults: Partial<Record<HarnessId, HarnessAdapterScanResult>> = { ...this.scanCache.results };
        for (const { id, result } of scanResults) {
          mergedResults[id] = result;
        }
        const updatedCache: PersistedScanCache = {
          ...this.scanCache,
          scannedAt,
          results: mergedResults,
        };
        this.scanCache = updatedCache;
        try {
          await this.deps.scanCacheStore?.save(updatedCache);
        } catch {
          // ignore cache save failure
        }
      }
    }

    if (isFullScan) {
      this.discoveredByKey.clear();
    }

    const harnessSummaries: HarnessScanSummary[] = [];
    const projectMap = new Map<
      string,
      {
        projectKey: string;
        name: string;
        cwd: string | null;
        cwdExists: boolean;
        matchedWorkspaceId: string | null;
        matchedWorkspaceTitle: string | null;
        harnesses: Set<HarnessId>;
        sessions: SessionListItem[];
      }
    >();

    let totalSessions = 0;
    let totalImported = 0;
    let detectedHarnesses = 0;

    for (const { id, result } of scanResults) {
      const meta = HARNESS_METADATA[id];
      const projectKeysForHarness = new Set<string>();
      let harnessImported = 0;

      if (result.detected) detectedHarnesses += 1;

      for (const rec of result.sessions) {
        this.discoveredByKey.set(rec.sourceKey, rec);
        const importRec = importedMap.get(rec.sourceKey);
        const imported = importRec !== undefined;
        if (imported) {
          harnessImported += 1;
          totalImported += 1;
        }
        totalSessions += 1;

        const sessionItem: SessionListItem = {
          ...rec,
          imported,
          importedDshSessionId: importRec?.dshSessionId,
          importedWorkspaceId: importRec?.workspaceId,
          importedAt: importRec?.importedAt,
        };

        const projectKey = rec.cwd ? `path:${canonicalPathKey(rec.cwd)}` : `ungrouped:${rec.harnessId}`;
        projectKeysForHarness.add(projectKey);

        let group = projectMap.get(projectKey);
        if (!group) {
          const matchedWs = this.findMatchingWorkspace(rec.cwd, workspaces);
          group = {
            projectKey,
            name: rec.cwd ? deriveProjectName(rec.cwd) : `${meta.shortName} (No Project Path)`,
            cwd: rec.cwd,
            cwdExists: rec.cwd ? isDirectorySync(rec.cwd) : false,
            matchedWorkspaceId: matchedWs?.id ?? null,
            matchedWorkspaceTitle: matchedWs ? matchedWs.title?.trim() || deriveProjectName(matchedWs.path) : null,
            harnesses: new Set<HarnessId>(),
            sessions: [],
          };
          projectMap.set(projectKey, group);
        }
        group.harnesses.add(rec.harnessId);
        group.sessions.push(sessionItem);
      }

      harnessSummaries.push({
        id,
        name: meta.name,
        shortName: meta.shortName,
        category: meta.category,
        accent: meta.accent,
        defaultHint: meta.defaultHint,
        detected: result.detected,
        detectedRoots: result.detectedRoots,
        customPath: settings.customPaths[id] ?? '',
        projectCount: projectKeysForHarness.size,
        sessionCount: result.sessions.length,
        importedCount: harnessImported,
        warning: result.warning,
      });
    }

    const projects: ProjectGroupItem[] = [...projectMap.values()]
      .map((group) => {
        group.sessions.sort((a, b) => b.updatedAt - a.updatedAt);
        const importedCount = group.sessions.filter((s) => s.imported).length;
        const updatedAt = group.sessions[0]?.updatedAt ?? 0;
        return {
          projectKey: group.projectKey,
          name: group.name,
          cwd: group.cwd,
          cwdExists: group.cwdExists,
          matchedWorkspaceId: group.matchedWorkspaceId,
          matchedWorkspaceTitle: group.matchedWorkspaceTitle,
          harnesses: [...group.harnesses],
          sessionCount: group.sessions.length,
          importedCount,
          updatedAt,
          sessions: group.sessions,
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    // Sort harness cards: detected with sessions first, then detected empty, then undetected in canonical order.
    harnessSummaries.sort((a, b) => {
      if (a.sessionCount !== b.sessionCount) return b.sessionCount - a.sessionCount;
      if (a.detected !== b.detected) return a.detected ? -1 : 1;
      return ALL_HARNESS_IDS.indexOf(a.id) - ALL_HARNESS_IDS.indexOf(b.id);
    });

    this.lastScanAt = scannedAt;
    return {
      scannedAt: this.lastScanAt,
      fromCache,
      harnesses: harnessSummaries,
      projects,
      workspaces: workspaceSummaries,
      settings,
      totals: {
        detectedHarnesses,
        totalHarnesses: getAllAdapters().length,
        projects: projects.length,
        sessions: totalSessions,
        imported: totalImported,
      },
    };
  }

  private async resolveDiscoveredRecord(
    harnessId: HarnessId,
    sourceSessionId: string,
  ): Promise<DiscoveredSessionRecord | undefined> {
    const key = `${harnessId}:${sourceSessionId}`;
    let found = this.discoveredByKey.get(key);
    if (!found) {
      await this.scan({ harnesses: [harnessId] });
      found = this.discoveredByKey.get(key);
    }
    return found;
  }

  async previewSession(harnessId: HarnessId, sourceSessionId: string): Promise<SessionPreviewResult> {
    const record = await this.resolveDiscoveredRecord(harnessId, sourceSessionId);
    if (!record) {
      throw new Error(`Session "${harnessId}:${sourceSessionId}" was not found. Try re-scanning.`);
    }

    const settings = await this.deps.settingsStore.load();
    const adapter = getAdapter(harnessId);
    const loaded = await adapter.loadSession(this.buildAdapterContext(harnessId, settings), record);
    if (!loaded) {
      throw new Error(`Could not load transcript for "${record.sourceKey}".`);
    }

    const importRec = await this.deps.stateStore.get(record.sourceKey);
    const workspaces = this.listWorkspaces();
    const matchedWs = this.findMatchingWorkspace(loaded.cwd, workspaces);

    const previewMessages: PreviewMessageItem[] = loaded.messages
      .slice(0, PREVIEW_MESSAGE_LIMIT)
      .map((m) => ({
        role: m.role,
        timestamp: m.timestamp,
        text: m.text.length > 2000 ? `${m.text.slice(0, 2000)}…` : m.text,
        reasoning: m.reasoning ? (m.reasoning.length > 1000 ? `${m.reasoning.slice(0, 1000)}…` : m.reasoning) : undefined,
        toolCallNames: m.toolCalls?.map((tc) => tc.name),
        toolError: m.toolResults?.some((r) => r.isError === true) || undefined,
        model: m.model,
      }));

    return {
      summary: {
        ...record,
        imported: importRec !== undefined,
        importedDshSessionId: importRec?.dshSessionId,
        importedWorkspaceId: importRec?.workspaceId,
        importedAt: importRec?.importedAt,
      },
      matchedWorkspaceId: matchedWs?.id ?? null,
      matchedWorkspaceTitle: matchedWs ? matchedWs.title?.trim() || deriveProjectName(matchedWs.path) : null,
      cwdExists: loaded.cwd ? isDirectorySync(loaded.cwd) : false,
      messages: previewMessages,
      truncatedMessages: Math.max(0, loaded.messages.length - PREVIEW_MESSAGE_LIMIT),
    };
  }

  private async resolveOrCreateWorkspace(
    cwd: string | null,
    targetMode: 'auto' | 'workspace',
    targetWorkspaceId: string | null | undefined,
    createMissingWorkspaces: boolean,
  ): Promise<{ workspace: HostWorkspace; created: boolean }> {
    const registry = this.deps.getWorkspaceRegistry();
    if (!registry) {
      throw new Error('DSH workspaceRegistry service is unavailable.');
    }

    if (targetMode === 'workspace') {
      if (!targetWorkspaceId) {
        throw new Error('Please choose a target DSH workspace.');
      }
      const ws = registry.get(targetWorkspaceId);
      if (!ws) {
        throw new Error(`Target workspace "${targetWorkspaceId}" was not found.`);
      }
      return { workspace: ws, created: false };
    }

    // Auto mode: match existing workspace by canonical path first
    if (cwd) {
      const normalized = path.resolve(cwd);
      if (typeof registry.resolveByPath === 'function') {
        try {
          const direct = await registry.resolveByPath(normalized);
          if (direct) return { workspace: direct, created: false };
        } catch {
          // fallback to list comparison
        }
      }
      const matched = this.findMatchingWorkspace(normalized, registry.list());
      if (matched) return { workspace: matched, created: false };

      if (createMissingWorkspaces && isDirectorySync(normalized) && typeof registry.create === 'function') {
        const created = await registry.create(normalized, deriveProjectName(normalized));
        return { workspace: created, created: true };
      }
    }

    // Fallback to explicit fallback workspace or first registered workspace
    if (targetWorkspaceId) {
      const ws = registry.get(targetWorkspaceId);
      if (ws) return { workspace: ws, created: false };
    }
    const existing = registry.list()[0];
    if (existing) return { workspace: existing, created: false };

    throw new Error(
      cwd
        ? `Project directory "${cwd}" does not exist locally and no fallback DSH workspace is registered.`
        : 'No target DSH workspace is available. Create a workspace in DSH first.',
    );
  }

  async importProjects(rawPaths: readonly string[]): Promise<ImportProjectsResult> {
    const registry = this.deps.getWorkspaceRegistry();
    if (!registry) {
      throw new Error('DSH workspaceRegistry service is unavailable.');
    }

    let created = 0;
    let existing = 0;
    let failed = 0;
    const items: ImportProjectsResult['items'][number][] = [];

    for (const raw of rawPaths) {
      const cleaned = cleanWorkspacePath(raw);
      if (!cleaned) {
        failed += 1;
        items.push({ cwd: String(raw), status: 'failed', reason: 'Invalid project path.' });
        continue;
      }
      const resolved = path.resolve(cleaned);
      const matched = this.findMatchingWorkspace(resolved, registry.list());
      if (matched) {
        existing += 1;
        items.push({
          cwd: resolved,
          status: 'existing',
          workspaceId: matched.id,
          title: matched.title?.trim() || deriveProjectName(matched.path),
        });
        continue;
      }
      if (!isDirectorySync(resolved)) {
        failed += 1;
        items.push({ cwd: resolved, status: 'failed', reason: 'Directory does not exist on disk.' });
        continue;
      }
      if (typeof registry.create !== 'function') {
        failed += 1;
        items.push({ cwd: resolved, status: 'failed', reason: 'DSH host does not support workspace creation.' });
        continue;
      }
      try {
        const ws = await registry.create(resolved, deriveProjectName(resolved));
        created += 1;
        items.push({
          cwd: resolved,
          status: 'created',
          workspaceId: ws.id,
          title: ws.title?.trim() || deriveProjectName(ws.path),
        });
      } catch (error) {
        failed += 1;
        items.push({
          cwd: resolved,
          status: 'failed',
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return { created, existing, failed, items };
  }

  async importSelection(
    request: ImportSelectionRequest,
    signal?: AbortSignal,
  ): Promise<ImportSelectionResult> {
    if (this.importing) {
      throw new Error('Another import operation is currently in progress.');
    }
    if (!Array.isArray(request.items) || request.items.length === 0) {
      return { imported: 0, skipped: 0, failed: 0, createdWorkspaces: 0, outcomes: [] };
    }

    const persistence = this.deps.getPersistence();
    if (!persistence) {
      throw new Error('DSH sessionPersistence service is unavailable.');
    }
    const projectionCache = this.deps.getProjectionCache?.();
    const sessionStore = this.deps.getSessionStore?.();

    const settings = await this.deps.settingsStore.load();
    const targetMode = request.targetMode ?? 'auto';
    const createMissingWorkspaces = request.createMissingWorkspaces ?? settings.autoCreateWorkspaces;
    const includeToolCalls = request.includeToolCalls ?? settings.includeToolCalls;
    const includeReasoning = request.includeReasoning ?? settings.includeReasoning;
    const forceReimport = request.forceReimport === true;
    const titlePrefixMode = request.titlePrefixMode ?? settings.titlePrefixMode;

    this.importing = true;
    const outcomes: ImportedSessionOutcome[] = [];
    let imported = 0;
    let skipped = 0;
    let failed = 0;
    let createdWorkspaces = 0;

    try {
      for (const item of request.items) {
        signal?.throwIfAborted();
        const sourceKey = `${item.harnessId}:${item.sourceSessionId}`;

        if (!forceReimport && settings.skipAlreadyImported) {
          const prev = await this.deps.stateStore.get(sourceKey);
          if (prev) {
            skipped += 1;
            outcomes.push({
              sourceKey,
              harnessId: item.harnessId,
              sourceSessionId: item.sourceSessionId,
              status: 'skipped',
              dshSessionId: prev.dshSessionId,
              workspaceId: prev.workspaceId,
              title: prev.title,
              reason: 'Already imported',
            });
            continue;
          }
        }

        try {
          const record = await this.resolveDiscoveredRecord(item.harnessId, item.sourceSessionId);
          if (!record) {
            throw new Error('Session not found in scan cache; please re-scan.');
          }

          const adapter = getAdapter(item.harnessId);
          const loaded = await adapter.loadSession(this.buildAdapterContext(item.harnessId, settings), record);
          if (!loaded) {
            throw new Error('Session transcript could not be parsed or contains no messages.');
          }

          const { workspace, created } = await this.resolveOrCreateWorkspace(
            loaded.cwd,
            targetMode,
            request.targetWorkspaceId,
            createMissingWorkspaces,
          );
          if (created) createdWorkspaces += 1;

          const newSessionId = `session-${randomUUID()}`;
          const converted = convertToDshSession(loaded, {
            sessionId: newSessionId,
            cwd: workspace.path,
            includeToolCalls,
            includeReasoning,
            titlePrefixMode,
          });

          // Validate against DSH's real Session.create() BEFORE writing anything to disk.
          Session.create(
            SessionId(converted.header.id),
            converted.events as any,
            converted.header as any,
            undefined,
            sessionStore?.messageProjections as any,
          );

          signal?.throwIfAborted();
          const handle = await persistence.create(converted.header, { signal });
          try {
            if (converted.events.length > 0) {
              await handle.append(converted.events);
            }
            await handle.flush();
          } finally {
            await handle.close();
          }

          try {
            projectionCache?.coldSnapshot(
              converted.header,
              SessionLogOffset(0) as number,
              converted.events,
            );
          } catch (error) {
            this.deps.warn?.(
              `dsh-session-import: projection cache warmup skipped for ${converted.header.id}: ${error instanceof Error ? error.message : String(error)}`,
            );
          }

          await workspace.attachSession(converted.header.id);

          const finalTitle = converted.title ?? loaded.title;
          await this.deps.stateStore.record({
            sourceKey,
            harnessId: item.harnessId,
            sourceSessionId: item.sourceSessionId,
            dshSessionId: converted.header.id,
            workspaceId: workspace.id,
            workspacePath: workspace.path,
            title: finalTitle,
            importedAt: Date.now(),
            sourceUpdatedAt: loaded.updatedAt,
          });

          imported += 1;
          outcomes.push({
            sourceKey,
            harnessId: item.harnessId,
            sourceSessionId: item.sourceSessionId,
            status: 'imported',
            dshSessionId: converted.header.id,
            workspaceId: workspace.id,
            workspaceTitle: workspace.title?.trim() || deriveProjectName(workspace.path),
            createdWorkspace: created,
            title: finalTitle,
            turnCount: converted.turnCount,
            eventCount: converted.eventCount,
          });
        } catch (error) {
          if (signal?.aborted) throw error;
          failed += 1;
          outcomes.push({
            sourceKey,
            harnessId: item.harnessId,
            sourceSessionId: item.sourceSessionId,
            status: 'failed',
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
    } finally {
      this.importing = false;
    }

    return {
      imported,
      skipped,
      failed,
      createdWorkspaces,
      outcomes,
    };
  }
}
