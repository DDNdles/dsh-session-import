import { Remote, RemoteError, TypertRemoteService, type RemoteErrorCode } from '@deepseek-ai/dsh-typert-protocol';
import { ALL_HARNESS_IDS, type HarnessId, type ImportSelectionRequest, type ImportSettings } from '../core/types.js';
import type { SessionImportService } from './service.js';

declare module '@deepseek-ai/dsh-typert-protocol/types' {
  interface RemoteErrorDetailsMap {
    'session-import/unauthorized': Record<string, unknown>;
    'session-import/invalid': Record<string, unknown>;
    'session-import/error': Record<string, unknown>;
  }
}

type Payload = Record<string, unknown>;

const MUTATING_ENDPOINTS = new Set([
  'importSelection',
  'importProjects',
  'updateSettings',
  'clearImportHistory',
]);

const HARNESS_SET = new Set<string>(ALL_HARNESS_IDS);

function assertAuthorized(endpoint: string, peer: any): void {
  if (!MUTATING_ENDPOINTS.has(endpoint)) return;
  if (!peer) return;
  const principalKind = peer?.principal?.kind;
  const interactions = peer?.interactions;
  if (principalKind !== undefined && principalKind !== 'owner') {
    throw new RemoteError(
      'session-import/unauthorized' as RemoteErrorCode,
      'Only the session owner may import sessions or modify settings.',
      { endpoint },
    );
  }
  if (interactions !== undefined && interactions !== 'answer') {
    throw new RemoteError(
      'session-import/unauthorized' as RemoteErrorCode,
      'This connection does not have permission to perform session imports.',
      { endpoint },
    );
  }
}

export class SessionImportRpcService extends TypertRemoteService {
  constructor(
    ctx: any,
    private readonly service: SessionImportService,
  ) {
    super(ctx, 'dshSessionImport');
  }

  private async invoke(endpoint: string, payload: Payload = {}, signal?: AbortSignal): Promise<unknown> {
    assertAuthorized(endpoint, (this.ctx as any)?.invocation?.peer);
    try {
      switch (endpoint) {
        case 'scan': {
          const rawHarnesses = Array.isArray(payload['harnesses']) ? payload['harnesses'] : undefined;
          const harnesses = rawHarnesses
            ?.filter((h): h is HarnessId => typeof h === 'string' && HARNESS_SET.has(h));
          const force = payload['force'] === true;
          return await this.service.scan({
            ...(harnesses && harnesses.length > 0 ? { harnesses } : {}),
            ...(force ? { force: true } : {}),
          });
        }
        case 'previewSession': {
          const harnessId = typeof payload['harnessId'] === 'string' ? payload['harnessId'] : '';
          const sourceSessionId = typeof payload['sourceSessionId'] === 'string' ? payload['sourceSessionId'] : '';
          if (!HARNESS_SET.has(harnessId) || !sourceSessionId.trim()) {
            throw new RemoteError(
              'session-import/invalid' as RemoteErrorCode,
              'Both harnessId and sourceSessionId are required.',
              { endpoint },
            );
          }
          return await this.service.previewSession(harnessId as HarnessId, sourceSessionId.trim());
        }
        case 'importSelection': {
          const rawItems = Array.isArray(payload['items']) ? payload['items'] : [];
          const items = rawItems
            .filter(
              (item): item is { harnessId: HarnessId; sourceSessionId: string } =>
                typeof item === 'object' &&
                item !== null &&
                typeof (item as any).harnessId === 'string' &&
                HARNESS_SET.has((item as any).harnessId) &&
                typeof (item as any).sourceSessionId === 'string' &&
                (item as any).sourceSessionId.trim().length > 0,
            )
            .map((item) => ({
              harnessId: item.harnessId,
              sourceSessionId: item.sourceSessionId.trim(),
            }));

          const request: ImportSelectionRequest = {
            items,
            targetMode: payload['targetMode'] === 'workspace' ? 'workspace' : 'auto',
            targetWorkspaceId:
              typeof payload['targetWorkspaceId'] === 'string' ? payload['targetWorkspaceId'] : null,
            createMissingWorkspaces:
              typeof payload['createMissingWorkspaces'] === 'boolean'
                ? payload['createMissingWorkspaces']
                : undefined,
            includeToolCalls:
              typeof payload['includeToolCalls'] === 'boolean' ? payload['includeToolCalls'] : undefined,
            includeReasoning:
              typeof payload['includeReasoning'] === 'boolean' ? payload['includeReasoning'] : undefined,
            forceReimport: payload['forceReimport'] === true,
            titlePrefixMode: payload['titlePrefixMode'] === 'harness' ? 'harness' : undefined,
          };
          return await this.service.importSelection(request, signal);
        }
        case 'importProjects': {
          const paths = Array.isArray(payload['paths'])
            ? payload['paths'].filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
            : [];
          return await this.service.importProjects(paths);
        }
        case 'getSettings':
          return await this.service.getSettings();
        case 'updateSettings':
          return await this.service.updateSettings(payload as Partial<ImportSettings>);
        case 'clearImportHistory': {
          const sourceKeys = Array.isArray(payload['sourceKeys'])
            ? payload['sourceKeys'].filter((k): k is string => typeof k === 'string')
            : undefined;
          return await this.service.clearImportHistory(sourceKeys);
        }
        default:
          throw new RemoteError(
            'session-import/invalid' as RemoteErrorCode,
            `Unknown dshSessionImport endpoint "${endpoint}".`,
            { endpoint },
          );
      }
    } catch (error) {
      if ((error as any)?.isDSHRemoteError) throw error;
      throw new RemoteError(
        'session-import/error' as RemoteErrorCode,
        error instanceof Error ? error.message : String(error),
        { endpoint },
        { cause: error },
      );
    }
  }

  @Remote
  async call(endpoint: string, payload: Payload, signal: AbortSignal) {
    return this.invoke(endpoint, payload, signal);
  }

  @Remote
  async scan(payload: Payload, signal: AbortSignal) {
    return this.invoke('scan', payload, signal);
  }

  @Remote
  async previewSession(payload: Payload, signal: AbortSignal) {
    return this.invoke('previewSession', payload, signal);
  }

  @Remote
  async importSelection(payload: Payload, signal: AbortSignal) {
    return this.invoke('importSelection', payload, signal);
  }

  @Remote
  async importProjects(payload: Payload, signal: AbortSignal) {
    return this.invoke('importProjects', payload, signal);
  }

  @Remote
  async getSettings(payload: Payload, signal: AbortSignal) {
    return this.invoke('getSettings', payload, signal);
  }

  @Remote
  async updateSettings(payload: Payload, signal: AbortSignal) {
    return this.invoke('updateSettings', payload, signal);
  }

  @Remote
  async clearImportHistory(payload: Payload, signal: AbortSignal) {
    return this.invoke('clearImportHistory', payload, signal);
  }
}
