import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Context } from '@deepseek-ai/cordis';

const tarball = process.env['DSH_SESSION_IMPORT_TARBALL'];
const repoRoot = process.env['DSH_SESSION_IMPORT_REPO_ROOT'] ?? process.cwd();

describe('Packed tarball install-context verification', () => {
  it('activates dist/host/index.js cleanly in a minimal Cordis Context', async () => {
    let entryPath: string;
    let tempExtract: string | null = null;

    if (tarball && fs.existsSync(tarball)) {
      tempExtract = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-si-ctx-'));
      execFileSync('tar', ['-xzf', tarball, '-C', tempExtract]);
      const pkgDir = path.join(tempExtract, 'package');
      expect(fs.existsSync(path.join(pkgDir, 'dist', 'client.js'))).toBe(true);
      expect(fs.existsSync(path.join(pkgDir, 'locale', 'zh.json'))).toBe(true);
      expect(fs.existsSync(path.join(pkgDir, 'locale', 'en.json'))).toBe(true);
      entryPath = path.join(pkgDir, 'dist', 'host', 'index.js');
    } else {
      entryPath = path.join(repoRoot, 'dist', 'host', 'index.js');
    }

    try {
      const mod = await import(pathToFileURL(entryPath).href);
      expect(mod.name).toBe('dsh-session-import');
      expect(typeof mod.apply).toBe('function');

      const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-si-data-'));
      const ctx = new Context();
      (ctx as any).provide?.('typertGateway', { register: () => () => {} });
      (ctx as any).typertGateway = { register: () => () => {} };

      mod.apply(ctx, { dataDir });
      await (ctx as any).stop?.();
      fs.rmSync(dataDir, { recursive: true, force: true });
    } finally {
      if (tempExtract) fs.rmSync(tempExtract, { recursive: true, force: true });
    }
  });
});
