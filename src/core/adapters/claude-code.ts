import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  cleanWorkspacePath,
  decodeEncodedProjectDir,
  dedupeExistingPaths,
  expandTilde,
  isDirectorySync,
  readJsonlRecords,
  safeReadJson,
} from '../paths.js';
import type {
  DiscoveredSessionRecord,
  HarnessAdapter,
  HarnessAdapterContext,
  HarnessAdapterScanResult,
  NormalizedSession,
} from '../types.js';
import { isRecord, parseClaudeStyleJsonl, stripToSummary } from './shared.js';

function resolveClaudeRoots(ctx: HarnessAdapterContext): string[] {
  const candidates: string[] = [];
  if (ctx.customPath) {
    const custom = expandTilde(ctx.customPath, ctx.homeDir);
    candidates.push(path.join(custom, 'projects'), custom);
  }
  if (ctx.env['CLAUDE_CONFIG_DIR']) {
    const envDir = expandTilde(ctx.env['CLAUDE_CONFIG_DIR'], ctx.homeDir);
    candidates.push(path.join(envDir, 'projects'), envDir);
  }
  candidates.push(path.join(ctx.homeDir, '.claude', 'projects'));
  return dedupeExistingPaths(candidates).filter((p) => isDirectorySync(p));
}

async function readSessionsIndex(projectDir: string): Promise<Map<string, { title?: string; cwd?: string }>> {
  const map = new Map<string, { title?: string; cwd?: string }>();
  const idxPath = path.join(projectDir, 'sessions-index.json');
  const raw = await safeReadJson(idxPath);
  if (!raw) return map;
  const entries = Array.isArray(raw['entries']) ? raw['entries'] : Array.isArray(raw) ? raw : [];
  for (const item of entries) {
    if (!isRecord(item)) continue;
    const id = typeof item['sessionId'] === 'string' ? item['sessionId'] : typeof item['id'] === 'string' ? item['id'] : '';
    if (!id) continue;
    const title =
      typeof item['customTitle'] === 'string' && item['customTitle'].trim()
        ? item['customTitle'].trim()
        : typeof item['summary'] === 'string' && item['summary'].trim()
          ? item['summary'].trim()
          : typeof item['firstPrompt'] === 'string' && item['firstPrompt'].trim()
            ? item['firstPrompt'].trim()
            : undefined;
    const cwd = typeof item['projectPath'] === 'string' ? item['projectPath'] : undefined;
    map.set(id, { title, cwd });
  }
  return map;
}

async function parseClaudeFile(
  filePath: string,
  encodedDirName: string,
  indexEntry?: { title?: string; cwd?: string },
): Promise<NormalizedSession | null> {
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return null;
  }
  const records = await readJsonlRecords(filePath);
  if (records.length === 0) return null;

  const fallbackSessionId = path.basename(filePath, '.jsonl');
  const fallbackCwd = cleanWorkspacePath(indexEntry?.cwd) ?? decodeEncodedProjectDir(encodedDirName);

  return parseClaudeStyleJsonl(records, {
    harnessId: 'claude-code',
    fallbackSessionId,
    sourcePath: filePath,
    fallbackCwd,
    fallbackTitle: indexEntry?.title ?? null,
    fileMtimeMs: stat.mtimeMs,
    skipSidechain: true,
  });
}

export const claudeCodeAdapter: HarnessAdapter = {
  id: 'claude-code',

  async scan(ctx: HarnessAdapterContext): Promise<HarnessAdapterScanResult> {
    const roots = resolveClaudeRoots(ctx);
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
          const parsed = await parseClaudeFile(full, path.basename(root));
          if (parsed && !seen.has(parsed.sourceSessionId)) {
            seen.add(parsed.sourceSessionId);
            sessions.push(stripToSummary(parsed));
          }
          continue;
        }
        if (!entry.isDirectory()) continue;
        // Skip arbitrary non-encoded nested directories that don't contain session jsonl files at top level
        const projectDir = path.join(root, entry.name);
        let files: fs.Dirent[];
        try {
          files = await fsp.readdir(projectDir, { withFileTypes: true });
        } catch {
          continue;
        }
        const jsonls = files.filter((f) => f.isFile() && f.name.endsWith('.jsonl') && !f.name.startsWith('agent-'));
        if (jsonls.length === 0) continue;

        const indexMap = await readSessionsIndex(projectDir);
        for (const jf of jsonls) {
          const full = path.join(projectDir, jf.name);
          const id = path.basename(jf.name, '.jsonl');
          const parsed = await parseClaudeFile(full, entry.name, indexMap.get(id));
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
    const projectDir = path.dirname(record.sourcePath);
    const indexMap = await readSessionsIndex(projectDir);
    return parseClaudeFile(record.sourcePath, path.basename(projectDir), indexMap.get(record.sourceSessionId));
  },
};
