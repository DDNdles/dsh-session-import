import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ALL_HARNESS_IDS,
  DEFAULT_IMPORT_SETTINGS,
  type HarnessAdapterScanResult,
  type HarnessId,
  type ImportRecord,
  type ImportSettings,
  type TitlePrefixMode,
} from '../core/types.js';

const HARNESS_SET = new Set<string>(ALL_HARNESS_IDS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function writeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await fs.rename(temp, filePath);
}

export function sanitizeImportSettings(raw: unknown): ImportSettings {
  if (!isRecord(raw)) return { ...DEFAULT_IMPORT_SETTINGS, customPaths: {} };

  const customPaths: Partial<Record<HarnessId, string>> = {};
  if (isRecord(raw['customPaths'])) {
    for (const [k, v] of Object.entries(raw['customPaths'])) {
      if (HARNESS_SET.has(k) && typeof v === 'string' && v.trim().length > 0) {
        customPaths[k as HarnessId] = v.trim();
      }
    }
  }

  const titlePrefixMode: TitlePrefixMode = raw['titlePrefixMode'] === 'harness' ? 'harness' : 'none';

  return {
    customPaths,
    includeToolCalls:
      typeof raw['includeToolCalls'] === 'boolean'
        ? raw['includeToolCalls']
        : DEFAULT_IMPORT_SETTINGS.includeToolCalls,
    includeReasoning:
      typeof raw['includeReasoning'] === 'boolean'
        ? raw['includeReasoning']
        : DEFAULT_IMPORT_SETTINGS.includeReasoning,
    autoCreateWorkspaces:
      typeof raw['autoCreateWorkspaces'] === 'boolean'
        ? raw['autoCreateWorkspaces']
        : DEFAULT_IMPORT_SETTINGS.autoCreateWorkspaces,
    skipAlreadyImported:
      typeof raw['skipAlreadyImported'] === 'boolean'
        ? raw['skipAlreadyImported']
        : DEFAULT_IMPORT_SETTINGS.skipAlreadyImported,
    titlePrefixMode,
  };
}

export class ImportSettingsStore {
  private readonly filePath: string;
  private cached: ImportSettings | null = null;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'settings.json');
  }

  async load(): Promise<ImportSettings> {
    if (this.cached) return this.cached;
    try {
      const raw = JSON.parse(await fs.readFile(this.filePath, 'utf8'));
      this.cached = sanitizeImportSettings(raw);
    } catch {
      this.cached = { ...DEFAULT_IMPORT_SETTINGS, customPaths: {} };
    }
    return this.cached;
  }

  async update(patch: Partial<ImportSettings>): Promise<ImportSettings> {
    const current = await this.load();
    const mergedCustomPaths: Partial<Record<HarnessId, string>> = { ...current.customPaths };
    if (patch.customPaths && isRecord(patch.customPaths)) {
      for (const [k, v] of Object.entries(patch.customPaths)) {
        if (!HARNESS_SET.has(k)) continue;
        if (typeof v === 'string' && v.trim().length > 0) {
          mergedCustomPaths[k as HarnessId] = v.trim();
        } else {
          delete mergedCustomPaths[k as HarnessId];
        }
      }
    }

    const next = sanitizeImportSettings({
      ...current,
      ...patch,
      customPaths: mergedCustomPaths,
    });
    this.cached = next;
    await writeJsonAtomic(this.filePath, next);
    return next;
  }
}

interface PersistedImportState {
  readonly version: 1;
  readonly records: Record<string, ImportRecord>;
}

export class ImportStateStore {
  private readonly filePath: string;
  private records: Map<string, ImportRecord> | null = null;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'state.json');
  }

  private async ensureLoaded(): Promise<Map<string, ImportRecord>> {
    if (this.records) return this.records;
    const map = new Map<string, ImportRecord>();
    try {
      const raw = JSON.parse(await fs.readFile(this.filePath, 'utf8')) as Partial<PersistedImportState>;
      if (raw && isRecord(raw.records)) {
        for (const [key, value] of Object.entries(raw.records)) {
          if (isRecord(value) && typeof value['dshSessionId'] === 'string') {
            map.set(key, value as unknown as ImportRecord);
          }
        }
      }
    } catch {
      // Fresh state
    }
    this.records = map;
    return map;
  }

  private async persist(): Promise<void> {
    const map = await this.ensureLoaded();
    const payload: PersistedImportState = {
      version: 1,
      records: Object.fromEntries(map.entries()),
    };
    await writeJsonAtomic(this.filePath, payload);
  }

  async getAll(): Promise<ReadonlyMap<string, ImportRecord>> {
    return this.ensureLoaded();
  }

  async get(sourceKey: string): Promise<ImportRecord | undefined> {
    return (await this.ensureLoaded()).get(sourceKey);
  }

  async record(entry: ImportRecord): Promise<void> {
    const map = await this.ensureLoaded();
    map.set(entry.sourceKey, entry);
    await this.persist();
  }

  async clear(sourceKeys?: readonly string[]): Promise<number> {
    const map = await this.ensureLoaded();
    let removed = 0;
    if (!sourceKeys || sourceKeys.length === 0) {
      removed = map.size;
      map.clear();
    } else {
      for (const key of sourceKeys) {
        if (map.delete(key)) removed += 1;
      }
    }
    if (removed > 0) await this.persist();
    return removed;
  }
}

export interface PersistedScanCache {
  readonly version: 1;
  readonly scannedAt: number;
  readonly customPaths: Readonly<Partial<Record<HarnessId, string>>>;
  readonly results: Readonly<Partial<Record<HarnessId, HarnessAdapterScanResult>>>;
}

export class ScanCacheStore {
  private readonly filePath: string;
  private cached: PersistedScanCache | null | undefined = undefined;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'scan-cache.json');
  }

  async load(): Promise<PersistedScanCache | null> {
    if (this.cached !== undefined) return this.cached;
    try {
      const raw = JSON.parse(await fs.readFile(this.filePath, 'utf8')) as Partial<PersistedScanCache>;
      if (
        raw &&
        raw.version === 1 &&
        typeof raw.scannedAt === 'number' &&
        Number.isFinite(raw.scannedAt) &&
        isRecord(raw.results)
      ) {
        const customPaths: Partial<Record<HarnessId, string>> = {};
        if (isRecord(raw.customPaths)) {
          for (const [k, v] of Object.entries(raw.customPaths)) {
            if (HARNESS_SET.has(k) && typeof v === 'string' && v.trim().length > 0) {
              customPaths[k as HarnessId] = v.trim();
            }
          }
        }
        const results: Partial<Record<HarnessId, HarnessAdapterScanResult>> = {};
        for (const [k, v] of Object.entries(raw.results)) {
          if (HARNESS_SET.has(k) && isRecord(v) && Array.isArray(v['sessions'])) {
            results[k as HarnessId] = {
              detected: v['detected'] === true,
              detectedRoots: Array.isArray(v['detectedRoots'])
                ? v['detectedRoots'].filter((r): r is string => typeof r === 'string')
                : [],
              sessions: v['sessions'] as HarnessAdapterScanResult['sessions'],
              warning: typeof v['warning'] === 'string' ? v['warning'] : undefined,
            };
          }
        }
        this.cached = {
          version: 1,
          scannedAt: raw.scannedAt,
          customPaths,
          results,
        };
        return this.cached;
      }
    } catch {
      // No cache yet or corrupted cache
    }
    this.cached = null;
    return null;
  }

  async save(cache: PersistedScanCache): Promise<void> {
    this.cached = cache;
    await writeJsonAtomic(this.filePath, cache);
  }

  async clear(): Promise<void> {
    this.cached = null;
    try {
      await fs.unlink(this.filePath);
    } catch {
      // ignore if missing
    }
  }
}
