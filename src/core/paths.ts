import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { HarnessAdapterContext } from './types.js';

export function getDefaultAdapterContext(
  customPath?: string,
  overrides?: Partial<HarnessAdapterContext>,
): HarnessAdapterContext {
  return {
    homeDir: overrides?.homeDir ?? os.homedir(),
    platform: overrides?.platform ?? process.platform,
    env: overrides?.env ?? process.env,
    customPath: customPath?.trim() || undefined,
  };
}

export function getRoamingAppData(ctx: HarnessAdapterContext): string {
  if (ctx.platform === 'win32') {
    return ctx.env['APPDATA'] || path.join(ctx.homeDir, 'AppData', 'Roaming');
  }
  if (ctx.platform === 'darwin') {
    return path.join(ctx.homeDir, 'Library', 'Application Support');
  }
  return ctx.env['XDG_CONFIG_HOME'] || path.join(ctx.homeDir, '.config');
}

export function getLocalAppData(ctx: HarnessAdapterContext): string {
  if (ctx.platform === 'win32') {
    return ctx.env['LOCALAPPDATA'] || path.join(ctx.homeDir, 'AppData', 'Local');
  }
  if (ctx.platform === 'darwin') {
    return path.join(ctx.homeDir, 'Library', 'Application Support');
  }
  return ctx.env['XDG_DATA_HOME'] || path.join(ctx.homeDir, '.local', 'share');
}

export function getXdgDataHome(ctx: HarnessAdapterContext): string {
  return ctx.env['XDG_DATA_HOME'] || path.join(ctx.homeDir, '.local', 'share');
}

export function expandTilde(input: string, homeDir: string): string {
  const trimmed = input.trim();
  if (trimmed === '~') return homeDir;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(homeDir, trimmed.slice(2));
  }
  return trimmed;
}

export function dedupeExistingPaths(candidates: readonly (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    if (!raw || !raw.trim()) continue;
    const resolved = path.resolve(raw);
    const key = canonicalPathKey(resolved);
    if (seen.has(key)) continue;
    if (pathExistsSync(resolved)) {
      seen.add(key);
      out.push(resolved);
    }
  }
  return out;
}

export function pathExistsSync(target: string): boolean {
  try {
    fs.accessSync(target);
    return true;
  } catch {
    return false;
  }
}

export function isDirectorySync(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

export function isFileSync(target: string): boolean {
  try {
    return fs.statSync(target).isFile();
  } catch {
    return false;
  }
}

export function canonicalPathKey(input: string): string {
  const normalized = path.normalize(input).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

export function cleanWorkspacePath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;
  if (value.startsWith('file://')) {
    value = decodeFileUri(value);
  }
  if (!value) return null;
  // Normalize forward/backward slashes cleanly on current OS while preserving valid Windows/POSIX paths.
  if (/^\/[A-Za-z]:[\\/]/.test(value)) {
    value = value.slice(1);
  }
  if (/^[A-Za-z]:[\\/]/.test(value)) {
    const drive = value[0]!.toUpperCase();
    const rest = value.slice(2).replace(/[\\/]+/g, path.sep);
    return `${drive}:${rest}`.replace(/[\\/]+$/, '') || `${drive}:${path.sep}`;
  }
  if (value.startsWith('/')) {
    return value.replace(/\/+$/, '') || '/';
  }
  return value;
}

export function decodeFileUri(uri: string): string {
  try {
    let raw = uri.trim();
    if (!raw.startsWith('file://')) return raw;
    raw = raw.slice('file://'.length);
    // Remove optional localhost prefix
    if (raw.startsWith('localhost/')) raw = raw.slice('localhost'.length);
    const decoded = decodeURIComponent(raw);
    if (/^\/[A-Za-z]:/.test(decoded)) {
      return decoded.slice(1).replace(/\//g, '\\');
    }
    return decoded;
  } catch {
    return uri;
  }
}

/**
 * Decode Claude Code / Qoder / Pi / WorkBuddy munged directory names such as:
 * - `C--Users-30959--claude-projects-bin-MCM` -> `C:\Users\30959\.claude\projects\bin\MCM`
 * - `--C-Users-30959-repo--` -> `C:\Users\30959\repo`
 * - `-Users-alice-projects-demo` -> `/Users/alice/projects/demo`
 * Uses greedy filesystem matching when available so hyphenated directory names stay intact!
 */
export function decodeEncodedProjectDir(encoded: string): string | null {
  const raw = encoded.trim();
  if (!raw) return null;

  // Strip `--...--` wrapper (Pi / DSH style)
  let body = raw;
  if (body.startsWith('--') && body.endsWith('--') && body.length > 4) {
    body = body.slice(2, -2);
  }

  // Detect Windows drive prefix (`C--...` or `C-...`)
  let prefix = '';
  let remainder = body;
  const winMatch = /^([A-Za-z])--(.*)$/.exec(body) ?? /^([A-Za-z])-(.*)$/.exec(body);
  if (winMatch) {
    prefix = `${winMatch[1]!.toUpperCase()}:\\`;
    remainder = winMatch[2]!;
  } else if (body.startsWith('-')) {
    prefix = '/';
    remainder = body.slice(1);
  } else {
    return null;
  }

  if (!remainder) return prefix;

  // Try greedy filesystem resolution so hyphenated/dot folders like `Better-DeepSeek-Harness` or `.claude` match accurately.
  const sep = prefix.includes('\\') ? '\\' : '/';
  const resolved = greedyResolveEncodedPath(prefix, remainder, sep);
  if (resolved) return resolved;

  // Fallback heuristic: `--` represents `/.` (hidden dir), `-` represents path separator.
  const heuristic = remainder.replace(/--/g, `${sep}.`).replace(/-/g, sep);
  return `${prefix}${heuristic}`;
}

function greedyResolveEncodedPath(root: string, remainder: string, sep: string): string | null {
  if (!isDirectorySync(root)) return null;
  const tokens = remainder.split('-');
  let current = root;
  let index = 0;

  while (index < tokens.length) {
    let entries: string[];
    try {
      entries = fs.readdirSync(current);
    } catch {
      return null;
    }

    // Empty token happens on `--` which often encodes a leading dot (e.g. `.claude`)
    const leadingDot = tokens[index] === '';
    if (leadingDot) index += 1;
    if (index >= tokens.length) break;

    let matchedEntry: string | null = null;
    let matchedEnd = index;

    // Try longest contiguous span first so names containing `-` or `.` win over shorter splits.
    const maxEnd = Math.min(tokens.length, index + 12);
    for (let end = maxEnd; end > index; end -= 1) {
      const slice = tokens.slice(index, end);
      const joinedDash = (leadingDot ? '.' : '') + slice.join('-');
      const joinedDot = (leadingDot ? '.' : '') + slice.join('.');
      const joinedSpace = (leadingDot ? '.' : '') + slice.join(' ');
      const joinedUnderscore = (leadingDot ? '.' : '') + slice.join('_');
      const candidates = new Set([
        joinedDash.toLowerCase(),
        joinedDot.toLowerCase(),
        joinedSpace.toLowerCase(),
        joinedUnderscore.toLowerCase(),
      ]);
      const found = entries.find((entry) => candidates.has(entry.toLowerCase()));
      if (found) {
        matchedEntry = found;
        matchedEnd = end;
        break;
      }
    }

    if (!matchedEntry) return null;
    current = current.endsWith(sep) ? `${current}${matchedEntry}` : `${current}${sep}${matchedEntry}`;
    index = matchedEnd;
  }

  return current;
}

export function deriveProjectName(cwd: string | null, fallback = 'General'): string {
  if (!cwd) return fallback;
  const trimmed = cwd.replace(/[\\/]+$/, '');
  if (!trimmed || /^[A-Za-z]:$/.test(trimmed)) return trimmed || fallback;
  const base = path.basename(trimmed);
  return base || trimmed;
}

export function makeSnippet(text: string, maxChars = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

export function normalizeTimestamp(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw <= 0) return fallback;
    // Detect Unix seconds vs milliseconds
    return raw < 1e11 ? Math.trunc(raw * 1000) : Math.trunc(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum < 1e11 ? Math.trunc(asNum * 1000) : Math.trunc(asNum);
    }
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) return Math.trunc(parsed);
  }
  return fallback;
}

export async function readJsonlRecords(filePath: string, maxBytes = 64 * 1024 * 1024): Promise<Record<string, unknown>[]> {
  const stat = await fsp.stat(filePath);
  if (stat.size === 0 || stat.size > maxBytes) {
    if (stat.size === 0) return [];
  }
  const text = await fsp.readFile(filePath, 'utf8');
  return parseJsonlText(text);
}

export function parseJsonlText(text: string): Record<string, unknown>[] {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = clean.split(/\r?\n/);
  const out: Record<string, unknown>[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line[0] !== '{') continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        out.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Skip malformed partial lines cleanly
    }
  }
  return out;
}

export async function safeReadJson<T = Record<string, unknown>>(filePath: string): Promise<T | null> {
  try {
    const text = await fsp.readFile(filePath, 'utf8');
    const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    return JSON.parse(clean) as T;
  } catch {
    return null;
  }
}

export async function walkFiles(
  rootDir: string,
  options: {
    readonly maxDepth?: number;
    readonly filter?: (entryName: string, fullPath: string) => boolean;
  } = {},
): Promise<string[]> {
  const maxDepth = options.maxDepth ?? 6;
  const results: string[] = [];

  async function visit(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        await visit(full, depth + 1);
      } else if (entry.isFile()) {
        if (!options.filter || options.filter(entry.name, full)) {
          results.push(full);
        }
      }
    }
  }

  await visit(rootDir, 0);
  return results;
}
