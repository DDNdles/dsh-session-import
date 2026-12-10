import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SessionImportService } from '../src/host/service.js';
import { ImportSettingsStore, ImportStateStore, ScanCacheStore } from '../src/host/storage.js';
import type { HostSessionPersistence, HostWorkspace, HostWorkspaceRegistry } from '../src/host/dsh.d.ts';
import { HARNESS_METADATA, type SessionEventRecord, type SessionHeaderData } from '../src/core/types.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function createMockRuntime(initialWorkspaces: Array<{ id: string; path: string; title: string }>) {
  const storedSessions = new Map<string, { header: SessionHeaderData; events: SessionEventRecord[] }>();
  const attachedByWorkspace = new Map<string, string[]>();
  const workspaces: HostWorkspace[] = [];

  const makeWorkspace = (id: string, wsPath: string, title: string): HostWorkspace => {
    attachedByWorkspace.set(id, []);
    return {
      id,
      path: wsPath,
      title,
      async attachSession(sessionId: string) {
        attachedByWorkspace.get(id)!.push(sessionId);
      },
    };
  };

  for (const w of initialWorkspaces) {
    workspaces.push(makeWorkspace(w.id, w.path, w.title));
  }

  const persistence: HostSessionPersistence = {
    async create(header) {
      const entry = { header, events: [] as SessionEventRecord[] };
      storedSessions.set(header.id, entry);
      return {
        header,
        async append(events) {
          entry.events.push(...events);
        },
        async flush() {},
        async close() {},
      };
    },
  };

  let createdCounter = 0;
  const registry: HostWorkspaceRegistry = {
    get: (id) => workspaces.find((w) => w.id === id),
    list: () => workspaces,
    async resolveByPath(targetPath) {
      const norm = path.resolve(targetPath).toLowerCase();
      return workspaces.find((w) => path.resolve(w.path).toLowerCase() === norm);
    },
    async create(wsPath, title) {
      createdCounter += 1;
      const ws = makeWorkspace(`ws-new-${createdCounter}`, wsPath, title || path.basename(wsPath));
      workspaces.push(ws);
      return ws;
    },
  };

  return { storedSessions, attachedByWorkspace, workspaces, persistence, registry };
}

describe('SessionImportService end-to-end migration', () => {
  it('scans projects, auto-creates missing workspaces, deduplicates re-imports, and supports previews', async () => {
    const home = makeTempDir('dsh-si-svc-home-');
    const dataDir = makeTempDir('dsh-si-svc-data-');
    const existingProj = path.join(home, 'existing-repo');
    const newProj = path.join(home, 'new-external-repo');
    fs.mkdirSync(existingProj, { recursive: true });
    fs.mkdirSync(newProj, { recursive: true });

    // Seed two ZCode sessions: one for existingProj, one for newProj
    const zDir = path.join(home, '.zcode', 'v2', 'sessions', 'hash1');
    fs.mkdirSync(zDir, { recursive: true });
    fs.writeFileSync(
      path.join(zDir, 's1.json'),
      JSON.stringify({
        meta: { taskId: 's1', title: 'Existing Project Chat', workspacePath: existingProj, createdAt: 1796000001000 },
        messages: [
          { role: 'user', content: 'Hello existing repo', timestamp: 1796000001000 },
          { role: 'assistant', content: 'Hi from existing repo!', timestamp: 1796000002000 },
        ],
      }),
    );
    fs.writeFileSync(
      path.join(zDir, 's2.json'),
      JSON.stringify({
        meta: { taskId: 's2', title: 'New Project Chat', workspacePath: newProj, createdAt: 1796000003000 },
        messages: [
          { role: 'user', content: 'Bootstrap new repo', timestamp: 1796000003000 },
          { role: 'assistant', content: 'Bootstrapped!', timestamp: 1796000004000 },
        ],
      }),
    );

    const runtime = createMockRuntime([{ id: 'ws-existing', path: existingProj, title: 'existing-repo' }]);
    const service = new SessionImportService({
      settingsStore: new ImportSettingsStore(dataDir),
      stateStore: new ImportStateStore(dataDir),
      getPersistence: () => runtime.persistence,
      getWorkspaceRegistry: () => runtime.registry,
      adapterContextOverrides: {
        homeDir: home,
        platform: 'win32',
        env: { APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') },
      },
    });

    const scan1 = await service.scan({ harnesses: ['zcode'] });
    expect(scan1.totals.sessions).toBe(2);
    expect(scan1.projects.length).toBe(2);

    const existingGroup = scan1.projects.find((p) => p.cwd === existingProj);
    const newGroup = scan1.projects.find((p) => p.cwd === newProj);
    expect(existingGroup?.matchedWorkspaceId).toBe('ws-existing');
    expect(newGroup?.matchedWorkspaceId).toBeNull();
    expect(newGroup?.cwdExists).toBe(true);

    // Preview s2
    const preview = await service.previewSession('zcode', 's2');
    expect(preview.messages.length).toBe(2);
    expect(preview.summary.title).toBe('New Project Chat');

    // Import both with auto workspace creation
    const res1 = await service.importSelection({
      items: [
        { harnessId: 'zcode', sourceSessionId: 's1' },
        { harnessId: 'zcode', sourceSessionId: 's2' },
      ],
      targetMode: 'auto',
      createMissingWorkspaces: true,
    });
    expect(res1.imported).toBe(2);
    expect(res1.createdWorkspaces).toBe(1);
    expect(res1.failed).toBe(0);
    expect(runtime.workspaces.length).toBe(2);
    expect(runtime.storedSessions.size).toBe(2);
    expect(runtime.attachedByWorkspace.get('ws-existing')?.length).toBe(1);
    expect(runtime.attachedByWorkspace.get('ws-new-1')?.length).toBe(1);

    // Re-importing the same selection skips duplicates automatically
    const res2 = await service.importSelection({
      items: [{ harnessId: 'zcode', sourceSessionId: 's1' }],
    });
    expect(res2.imported).toBe(0);
    expect(res2.skipped).toBe(1);

    // Clearing history allows fresh re-import
    const cleared = await service.clearImportHistory();
    expect(cleared.removed).toBe(2);
    const res3 = await service.importSelection({
      items: [{ harnessId: 'zcode', sourceSessionId: 's1' }],
      titlePrefixMode: 'harness',
    });
    expect(res3.imported).toBe(1);
    expect(res3.outcomes[0]?.title).toBe('[ZCode] Existing Project Chat');
  });

  it('persists scan cache across instances, avoids repeated disk scans, and refreshes on force: true', async () => {
    const home = makeTempDir('dsh-si-cache-home-');
    const dataDir = makeTempDir('dsh-si-cache-data-');
    const projDir = path.join(home, 'cached-repo');
    fs.mkdirSync(projDir, { recursive: true });

    const zDir = path.join(home, '.zcode', 'v2', 'sessions', 'hash1');
    fs.mkdirSync(zDir, { recursive: true });
    fs.writeFileSync(
      path.join(zDir, 'c1.json'),
      JSON.stringify({
        meta: { taskId: 'c1', title: 'Initial Cached Session', workspacePath: projDir, createdAt: 1796000001000 },
        messages: [
          { role: 'user', content: 'Hello cache', timestamp: 1796000001000 },
          { role: 'assistant', content: 'Cached reply', timestamp: 1796000002000 },
        ],
      }),
    );

    const env = {
      APPDATA: path.join(home, 'AppData', 'Roaming'),
      LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
      XDG_DATA_HOME: path.join(home, '.local', 'share'),
    };
    const runtime = createMockRuntime([{ id: 'ws-1', path: projDir, title: 'cached-repo' }]);

    const createService = () =>
      new SessionImportService({
        settingsStore: new ImportSettingsStore(dataDir),
        stateStore: new ImportStateStore(dataDir),
        scanCacheStore: new ScanCacheStore(dataDir),
        getPersistence: () => runtime.persistence,
        getWorkspaceRegistry: () => runtime.registry,
        adapterContextOverrides: { homeDir: home, platform: 'win32', env },
      });

    const svc1 = createService();
    const first = await svc1.scan();
    expect(first.fromCache).toBe(false);
    expect(first.totals.sessions).toBe(1);

    // Add a second session on disk AFTER the first scan
    fs.writeFileSync(
      path.join(zDir, 'c2.json'),
      JSON.stringify({
        meta: { taskId: 'c2', title: 'Added After Cache', workspacePath: projDir, createdAt: 1796000005000 },
        messages: [
          { role: 'user', content: 'New prompt', timestamp: 1796000005000 },
          { role: 'assistant', content: 'New reply', timestamp: 1796000006000 },
        ],
      }),
    );

    // Second scan on same instance hits memory cache (still 1 session, no disk rescan)
    const second = await svc1.scan();
    expect(second.fromCache).toBe(true);
    expect(second.totals.sessions).toBe(1);
    expect(second.scannedAt).toBe(first.scannedAt);

    // New service instance loads persistent disk cache (still 1 session, no disk rescan)
    const svc2 = createService();
    const third = await svc2.scan();
    expect(third.fromCache).toBe(true);
    expect(third.totals.sessions).toBe(1);

    // Live import state updates immediately on cached scan without disk rescan
    const importRes = await svc2.importSelection({
      items: [{ harnessId: 'zcode', sourceSessionId: 'c1' }],
    });
    expect(importRes.imported).toBe(1);
    const afterImport = await svc2.scan();
    expect(afterImport.fromCache).toBe(true);
    expect(afterImport.totals.imported).toBe(1);

    // Explicit force: true performs a fresh disk scan and picks up c2
    const forced = await svc2.scan({ force: true });
    expect(forced.fromCache).toBe(false);
    expect(forced.totals.sessions).toBe(2);
    expect(forced.totals.imported).toBe(1);

    // Verify WorkBuddy AI official naming
    expect(HARNESS_METADATA['workbuddy-intl'].shortName).toBe('WorkBuddy AI');
    expect(HARNESS_METADATA['workbuddy-intl'].name).toBe('WorkBuddy AI');
  });
});
