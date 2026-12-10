import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  decodeEncodedProjectDir,
  dedupeExistingPaths,
  expandTilde,
  isDirectorySync,
  readJsonlRecords,
} from '../paths.js';
import type {
  DiscoveredSessionRecord,
  HarnessAdapter,
  HarnessAdapterContext,
  HarnessAdapterScanResult,
  NormalizedSession,
} from '../types.js';
import { parseClaudeStyleJsonl, stripToSummary } from './shared.js';

function createQoderAdapter(variant: 'qoder' | 'qodercn'): HarnessAdapter {
  const isCn = variant === 'qodercn';

  function resolveRoots(ctx: HarnessAdapterContext): string[] {
    const candidates: string[] = [];
    if (ctx.customPath) {
      const custom = expandTilde(ctx.customPath, ctx.homeDir);
      candidates.push(path.join(custom, 'projects'), custom);
    }
    const envVar = isCn ? 'QODER_CN_CONFIG_DIR' : 'QODER_CONFIG_DIR';
    if (ctx.env[envVar]) {
      const envDir = expandTilde(ctx.env[envVar]!, ctx.homeDir);
      candidates.push(path.join(envDir, 'projects'), envDir);
    }
    if (isCn) {
      candidates.push(path.join(ctx.homeDir, '.qoder-cn', 'projects'));
    } else {
      candidates.push(
        path.join(ctx.homeDir, '.qoder', 'projects'),
        path.join(ctx.homeDir, '.qoder-cli', 'projects'),
      );
    }
    return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
  }

  async function parseQoderFile(filePath: string, encodedDirName: string): Promise<NormalizedSession | null> {
    let stat: fs.Stats;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      return null;
    }
    const records = await readJsonlRecords(filePath);
    if (records.length === 0) return null;

    const fallbackSessionId = path.basename(filePath, '.jsonl');
    const fallbackCwd = decodeEncodedProjectDir(encodedDirName);

    return parseClaudeStyleJsonl(records, {
      harnessId: variant,
      fallbackSessionId,
      sourcePath: filePath,
      fallbackCwd,
      fileMtimeMs: stat.mtimeMs,
      skipSidechain: true,
    });
  }

  return {
    id: variant,

    async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
      const roots = resolveRoots(ctx);
      if (roots.length === 0) {
        return { detected: false, detectedRoots: [], sessions: [] };
      }

      const sessions: DiscoveredSessionRecord[] = [];
      const seen = new Set<string>();

      for (const root of roots) {
        let entries: fs.Dirent[];
        try {
          entries = await fsp.readdir(root, { withFileTypes: true });
        } catch {
          continue;
        }

        for (const entry of entries) {
          if (entry.isFile() && entry.name.endsWith('.jsonl')) {
            const full = path.join(root, entry.name);
            const parsed = await parseQoderFile(full, path.basename(root));
            if (parsed && !seen.has(parsed.sourceSessionId)) {
              seen.add(parsed.sourceSessionId);
              sessions.push(stripToSummary(parsed));
            }
            continue;
          }
          if (!entry.isDirectory()) continue;
          const projDir = path.join(root, entry.name);
          let files: fs.Dirent[];
          try {
            files = await fsp.readdir(projDir, { withFileTypes: true });
          } catch {
            continue;
          }
          for (const jf of files) {
            if (!jf.isFile() || !jf.name.endsWith('.jsonl')) continue;
            const full = path.join(projDir, jf.name);
            const parsed = await parseQoderFile(full, entry.name);
            if (parsed && !seen.has(parsed.sourceSessionId)) {
              seen.add(parsed.sourceSessionId);
              sessions.push(stripToSummary(parsed));
            }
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
      return parseQoderFile(record.sourcePath, path.basename(path.dirname(record.sourcePath)));
    },
  };
}

export const qoderAdapter: HarnessAdapter = createQoderAdapter('qoder');
export const qoderCnAdapter: HarnessAdapter = createQoderAdapter('qodercn');
