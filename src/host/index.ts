import path from 'node:path';
import Schema from '@deepseek-ai/schemastery';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import type {
  HostSessionPersistence,
  HostSessionProjectionCache,
  HostSessionStore,
  HostWorkspaceRegistry,
} from './dsh.d.ts';
import { SessionImportRpcService } from './rpc.js';
import { SessionImportService } from './service.js';
import { ImportSettingsStore, ImportStateStore, ScanCacheStore } from './storage.js';

export const name = 'dsh-session-import';
export const inject = ['typertGateway'];

export interface Config {
  dataDir?: string;
}

export const Config: Schema<Config> = Schema.object({
  dataDir: Schema.string().default(''),
});

export function apply(ctx: any, config: Config = {}): void {
  const dataDir =
    config.dataDir && config.dataDir.trim().length > 0
      ? path.resolve(config.dataDir)
      : path.join(resolveDshHome(), 'dsh-session-import');

  const settingsStore = new ImportSettingsStore(dataDir);
  const stateStore = new ImportStateStore(dataDir);
  const scanCacheStore = new ScanCacheStore(dataDir);

  const service = new SessionImportService({
    settingsStore,
    stateStore,
    scanCacheStore,
    getPersistence: () => ctx.get?.('sessionPersistence') as HostSessionPersistence | undefined,
    getWorkspaceRegistry: () => ctx.get?.('workspaceRegistry') as HostWorkspaceRegistry | undefined,
    getProjectionCache: () => ctx.get?.('sessionProjectionCache') as HostSessionProjectionCache | undefined,
    getSessionStore: () => ctx.get?.('sessions') as HostSessionStore | undefined,
    warn: (message) => ctx.logger?.warn?.(message),
  });

  new SessionImportRpcService(ctx, service);
  ctx.logger?.info?.('[dsh-session-import] active (14 harnesses ready for local scan & native import)');
}

export { SessionImportService } from './service.js';
export { ImportSettingsStore, ImportStateStore, ScanCacheStore, sanitizeImportSettings } from './storage.js';
export { SessionImportRpcService } from './rpc.js';
