import type { SessionEventRecord, SessionHeaderData } from '../core/types.js';

export interface HostSessionHandle {
  readonly header: SessionHeaderData;
  append(events: readonly SessionEventRecord[]): Promise<void>;
  flush(): Promise<void>;
  close(): Promise<void>;
}

export interface HostSessionPersistence {
  create(header: SessionHeaderData, options?: { signal?: AbortSignal }): Promise<HostSessionHandle>;
  stat?(id: string, options?: { signal?: AbortSignal }): Promise<unknown>;
}

export interface HostSessionStore {
  readonly messageProjections?: readonly unknown[];
}

export interface HostSessionProjectionCache {
  coldSnapshot(header: SessionHeaderData, offset: number, events: readonly SessionEventRecord[]): void;
}

export interface HostWorkspace {
  readonly id: string;
  readonly path: string;
  readonly title?: string;
  attachSession(id: string): Promise<void>;
}

export interface HostWorkspaceRegistry {
  get(id: string): HostWorkspace | undefined;
  list(): readonly HostWorkspace[];
  resolveByPath?(workspacePath: string): Promise<HostWorkspace | undefined>;
  create?(workspacePath: string, title?: string): Promise<HostWorkspace>;
}
