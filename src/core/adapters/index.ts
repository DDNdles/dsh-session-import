import { ALL_HARNESS_IDS, type HarnessAdapter, type HarnessId } from '../types.js';
import { antigravityAdapter } from './antigravity.js';
import { claudeCodeAdapter } from './claude-code.js';
import { codexAdapter } from './codex.js';
import { cursorAdapter } from './cursor.js';
import { hermesAdapter } from './hermes.js';
import { kimiCodeAdapter } from './kimi-code.js';
import { kiroAdapter } from './kiro.js';
import { opencodeAdapter } from './opencode.js';
import { piAdapter } from './pi.js';
import { qoderAdapter, qoderCnAdapter } from './qoder.js';
import { workbuddyAdapter, workbuddyIntlAdapter } from './workbuddy.js';
import { zcodeAdapter } from './zcode.js';

export const HARNESS_ADAPTERS: Readonly<Record<HarnessId, HarnessAdapter>> = {
  codex: codexAdapter,
  zcode: zcodeAdapter,
  qoder: qoderAdapter,
  qodercn: qoderCnAdapter,
  workbuddy: workbuddyAdapter,
  'workbuddy-intl': workbuddyIntlAdapter,
  'claude-code': claudeCodeAdapter,
  pi: piAdapter,
  hermes: hermesAdapter,
  antigravity: antigravityAdapter,
  cursor: cursorAdapter,
  opencode: opencodeAdapter,
  kiro: kiroAdapter,
  'kimi-code': kimiCodeAdapter,
};

export function getAllAdapters(): readonly HarnessAdapter[] {
  return ALL_HARNESS_IDS.map((id) => HARNESS_ADAPTERS[id]);
}

export function getAdapter(id: HarnessId): HarnessAdapter {
  return HARNESS_ADAPTERS[id];
}
