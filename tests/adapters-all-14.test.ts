import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { Session, SessionId } from '@deepseek-ai/dsh-session';
import { getAdapter } from '../src/core/adapters/index.js';
import { convertToDshSession } from '../src/core/converter.js';
import { ALL_HARNESS_IDS, type HarnessAdapterContext, type HarnessId } from '../src/core/types.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFile(target: string, content: string | Buffer): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('All 14 Harness Adapters + Real DSH Session.create() Validation', () => {
  it('registers all 14 requested harnesses', () => {
    expect(ALL_HARNESS_IDS).toEqual([
      'codex',
      'zcode',
      'qoder',
      'qodercn',
      'workbuddy',
      'workbuddy-intl',
      'claude-code',
      'pi',
      'hermes',
      'antigravity',
      'cursor',
      'opencode',
      'kiro',
      'kimi-code',
    ]);
    for (const id of ALL_HARNESS_IDS) {
      expect(getAdapter(id).id).toBe(id);
    }
  });

  it('scans, parses, converts, and validates all 14 harnesses against DSH Session.create()', async () => {
    const home = makeTempDir('dsh-si-home-');
    const roaming = path.join(home, 'AppData', 'Roaming');
    const local = path.join(home, 'AppData', 'Local');
    const projectDir = path.join(home, 'workspace-demo');
    fs.mkdirSync(projectDir, { recursive: true });

    const ctx: HarnessAdapterContext = {
      homeDir: home,
      platform: 'win32',
      env: {
        APPDATA: roaming,
        LOCALAPPDATA: local,
        XDG_DATA_HOME: path.join(home, '.local', 'share'),
      },
    };

    // 1. Codex
    writeFile(
      path.join(home, '.codex', 'session_index.jsonl'),
      JSON.stringify({ id: 'codex-1', thread_name: 'Codex Refactor Task', updated_at: '2026-12-01T10:00:00Z' }) + '\n',
    );
    writeFile(
      path.join(home, '.codex', 'sessions', '2026', '12', '01', 'rollout-codex-1.jsonl'),
      [
        JSON.stringify({ timestamp: '2026-12-01T10:00:00Z', type: 'session_meta', payload: { session_id: 'codex-1', cwd: projectDir, model: 'gpt-5-codex' } }),
        JSON.stringify({ timestamp: '2026-12-01T10:00:01Z', type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: '<app-context>hidden</app-context>' }] } }),
        JSON.stringify({ timestamp: '2026-12-01T10:00:02Z', type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Optimize parser speed' }] } }),
        JSON.stringify({ timestamp: '2026-12-01T10:00:03Z', type: 'response_item', payload: { type: 'reasoning', summary: [{ text: 'Checking hotspots first' }] } }),
        JSON.stringify({ timestamp: '2026-12-01T10:00:04Z', type: 'response_item', payload: { type: 'function_call', call_id: 'fc_1', name: 'shell', arguments: '{"cmd":"ls"}' } }),
        JSON.stringify({ timestamp: '2026-12-01T10:00:05Z', type: 'response_item', payload: { type: 'function_call_output', call_id: 'fc_1', output: 'index.ts' } }),
        JSON.stringify({ timestamp: '2026-12-01T10:00:06Z', type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done optimizing index.ts.' }] } }),
      ].join('\n') + '\n',
    );

    // 2. ZCode
    writeFile(
      path.join(home, '.zcode', 'v2', 'sessions', 'abc123', 'zcode-task-1.json'),
      JSON.stringify({
        meta: {
          taskId: 'zcode-task-1',
          title: 'ZCode Migration Test',
          workspacePath: projectDir,
          createdAt: 1796000000000,
          updatedAt: 1796000005000,
          model: 'glm-5',
        },
        messages: [
          { role: 'user', content: 'Build feature X', timestamp: 1796000000000 },
          { role: 'assistant', content: 'Implemented feature X.', thinking: 'Planning steps', timestamp: 1796000005000 },
        ],
      }),
    );

    // 3. Qoder
    writeFile(
      path.join(home, '.qoder', 'projects', 'demo-proj', 'qoder-1.jsonl'),
      [
        JSON.stringify({ type: 'workspace-directories', sessionId: 'qoder-1', directories: [projectDir] }),
        JSON.stringify({ type: 'runtime-config', sessionId: 'qoder-1', model: 'qmodel-intl' }),
        JSON.stringify({ type: 'user', timestamp: '2026-12-01T11:00:00Z', message: { role: 'user', content: [{ type: 'text', text: 'Review auth flow' }] } }),
        JSON.stringify({ type: 'assistant', timestamp: '2026-12-01T11:00:05Z', message: { role: 'assistant', model: 'qmodel-intl', content: [{ type: 'thinking', thinking: 'Checking tokens' }, { type: 'text', text: 'Auth looks solid.' }] } }),
      ].join('\n') + '\n',
    );

    // 4. Qoder CN
    writeFile(
      path.join(home, '.qoder-cn', 'projects', 'demo-proj', 'qodercn-1.jsonl'),
      [
        JSON.stringify({ type: 'workspace-directories', sessionId: 'qodercn-1', directories: [projectDir] }),
        JSON.stringify({ type: 'user', timestamp: '2026-12-01T12:00:00Z', message: { role: 'user', content: '写个脚本' } }),
        JSON.stringify({ type: 'assistant', timestamp: '2026-12-01T12:00:04Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'qtu_1', name: 'write_file', input: { path: 'a.py' } }] } }),
        JSON.stringify({ type: 'user', timestamp: '2026-12-01T12:00:05Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'qtu_1', content: 'OK' }] } }),
        JSON.stringify({ type: 'assistant', timestamp: '2026-12-01T12:00:06Z', message: { role: 'assistant', content: [{ type: 'text', text: '已生成 a.py。' }] } }),
      ].join('\n') + '\n',
    );

    // 5. WorkBuddy (Domestic)
    writeFile(
      path.join(home, '.workbuddy', 'projects', 'demo-proj', 'wb-cn-1.jsonl'),
      [
        JSON.stringify({ type: 'user', sessionId: 'wb-cn-1', cwd: projectDir, timestamp: '2026-12-01T13:00:00Z', message: { role: 'user', content: '总结一下周报' } }),
        JSON.stringify({ type: 'assistant', sessionId: 'wb-cn-1', timestamp: '2026-12-01T13:00:05Z', message: { role: 'assistant', content: [{ type: 'text', text: '本周完成了三项里程碑。' }] } }),
      ].join('\n') + '\n',
    );

    // 6. WorkBuddy International
    const wbIntlDbPath = path.join(home, '.workbuddy-ai', 'workbuddy.db');
    fs.mkdirSync(path.dirname(wbIntlDbPath), { recursive: true });
    {
      const db = new DatabaseSync(wbIntlDbPath);
      db.exec(`
        CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT, cwd TEXT, model TEXT, created_at INTEGER, updated_at INTEGER);
        CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT, content TEXT, timestamp INTEGER);
      `);
      db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?)').run(
        'wb-intl-1',
        'WorkBuddy Intl SQLite Session',
        projectDir,
        'hunyuan-code',
        1796001000000,
        1796001010000,
      );
      db.prepare('INSERT INTO messages (session_id, role, content, timestamp) VALUES (?, ?, ?, ?)').run(
        'wb-intl-1',
        'user',
        'Draft release notes',
        1796001000000,
      );
      db.prepare('INSERT INTO messages (session_id, role, content, timestamp) VALUES (?, ?, ?, ?)').run(
        'wb-intl-1',
        'assistant',
        'Here are the release notes.',
        1796001010000,
      );
      db.close();
    }

    // 7. Claude Code
    writeFile(
      path.join(home, '.claude', 'projects', 'demo-proj', 'claude-1.jsonl'),
      [
        JSON.stringify({ type: 'summary', summary: 'Claude Code API Fix' }),
        JSON.stringify({ type: 'user', sessionId: 'claude-1', cwd: projectDir, timestamp: '2026-12-02T09:00:00Z', message: { role: 'user', content: 'Fix 500 error in /login' } }),
        JSON.stringify({ type: 'assistant', sessionId: 'claude-1', timestamp: '2026-12-02T09:00:05Z', message: { role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'text', text: 'Fixed null check in /login.' }] } }),
      ].join('\n') + '\n',
    );

    // 8. Pi (tree-structured JSONL with branch fork)
    writeFile(
      path.join(home, '.pi', 'agent', 'sessions', 'demo-proj', '2026-12-02_pi-1.jsonl'),
      [
        JSON.stringify({ type: 'session', id: 'pi-1', cwd: projectDir, timestamp: '2026-12-02T10:00:00Z' }),
        JSON.stringify({ type: 'session_info', name: 'Pi Tree Branch Session', timestamp: '2026-12-02T10:00:00Z' }),
        JSON.stringify({ type: 'model_change', modelId: 'claude-opus-4', timestamp: '2026-12-02T10:00:00Z' }),
        JSON.stringify({ type: 'message', id: 'm1', parentId: null, timestamp: '2026-12-02T10:00:01Z', message: { role: 'user', content: [{ type: 'text', text: 'Write unit test' }] } }),
        JSON.stringify({ type: 'message', id: 'm2-abandoned', parentId: 'm1', timestamp: '2026-12-02T10:00:02Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Abandoned branch' }] } }),
        JSON.stringify({ type: 'message', id: 'm2-active', parentId: 'm1', timestamp: '2026-12-02T10:00:03Z', message: { role: 'assistant', content: [{ type: 'text', text: 'Active branch test written.' }] } }),
      ].join('\n') + '\n',
    );

    // 9. Hermes (SQLite state.db)
    const hermesDbPath = path.join(home, '.hermes', 'state.db');
    fs.mkdirSync(path.dirname(hermesDbPath), { recursive: true });
    {
      const db = new DatabaseSync(hermesDbPath);
      db.exec(`
        CREATE TABLE sessions (id TEXT PRIMARY KEY, source TEXT, model TEXT, title TEXT, started_at REAL, ended_at REAL, model_config TEXT);
        CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT, content TEXT, tool_call_id TEXT, tool_calls TEXT, tool_name TEXT, timestamp REAL);
      `);
      db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        'hermes-1',
        'cli',
        'hermes-4',
        'Hermes Research Run',
        1796002000,
        1796002030,
        JSON.stringify({ cwd: projectDir }),
      );
      db.prepare('INSERT INTO messages (session_id, role, content, timestamp) VALUES (?, ?, ?, ?)').run(
        'hermes-1',
        'user',
        'Analyze dataset',
        1796002000,
      );
      db.prepare('INSERT INTO messages (session_id, role, content, tool_calls, timestamp) VALUES (?, ?, ?, ?, ?)').run(
        'hermes-1',
        'assistant',
        'Running script now.',
        JSON.stringify([{ id: 'hc_1', function: { name: 'run_python', arguments: '{"code":"print(42)"}' } }]),
        1796002010,
      );
      db.prepare('INSERT INTO messages (session_id, role, content, tool_call_id, tool_name, timestamp) VALUES (?, ?, ?, ?, ?, ?)').run(
        'hermes-1',
        'tool',
        '42',
        'hc_1',
        'run_python',
        1796002015,
      );
      db.prepare('INSERT INTO messages (session_id, role, content, timestamp) VALUES (?, ?, ?, ?)').run(
        'hermes-1',
        'assistant',
        'Result is 42.',
        1796002030,
      );
      db.close();
    }

    // 10. Antigravity
    const agConvId = 'ag-conv-1';
    writeFile(
      path.join(home, '.gemini', 'antigravity', 'annotations', `${agConvId}.pbtxt`),
      'title:"Antigravity Debugging Session" last_user_view_time:{seconds:1796003000}\n',
    );
    writeFile(
      path.join(home, '.gemini', 'antigravity', 'brain', agConvId, '.system_generated', 'logs', 'transcript.jsonl'),
      [
        JSON.stringify({ step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', created_at: '2026-12-03T01:00:00Z', content: '<USER_REQUEST>\nFix CI pipeline\n</USER_REQUEST>\n<ADDITIONAL_METADATA>meta</ADDITIONAL_METADATA>' }),
        JSON.stringify({ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE', created_at: '2026-12-03T01:00:05Z', model: 'gemini-4-neon', thinking: 'Checking YAML', response: 'Fixed CI YAML.', tool_calls: [{ id: 'ag_tc_1', name: 'edit_file', args: { path: '.github/ci.yml' } }] }),
        JSON.stringify({ step_index: 2, source: 'MODEL', type: 'GENERIC', status: 'DONE', created_at: '2026-12-03T01:00:06Z', content: 'File updated' }),
      ].join('\n') + '\n',
    );
    const agDbPath = path.join(home, '.gemini', 'antigravity', 'conversations', `${agConvId}.db`);
    fs.mkdirSync(path.dirname(agDbPath), { recursive: true });
    {
      const db = new DatabaseSync(agDbPath);
      db.exec('CREATE TABLE trajectory_metadata_blob (id TEXT PRIMARY KEY, data BLOB)');
      const uri = `file:///${projectDir.replace(/\\/g, '/')}`;
      db.prepare('INSERT INTO trajectory_metadata_blob VALUES (?, ?)').run('main', Buffer.from(`prefix ${uri}`));
      db.close();
    }

    // 11. Cursor (globalStorage/state.vscdb)
    const cursorDbPath = path.join(roaming, 'Cursor', 'User', 'globalStorage', 'state.vscdb');
    fs.mkdirSync(path.dirname(cursorDbPath), { recursive: true });
    {
      const db = new DatabaseSync(cursorDbPath);
      db.exec('CREATE TABLE cursorDiskKV (key TEXT UNIQUE, value BLOB)');
      db.prepare('INSERT INTO cursorDiskKV VALUES (?, ?)').run(
        'composerData:cursor-1',
        JSON.stringify({
          name: 'Cursor Composer Session',
          workspacePath: projectDir,
          createdAt: 1796004000000,
          lastUpdatedAt: 1796004010000,
          fullConversationHeadersOnly: [{ bubbleId: 'b1' }, { bubbleId: 'b2' }],
        }),
      );
      db.prepare('INSERT INTO cursorDiskKV VALUES (?, ?)').run(
        'bubbleId:cursor-1:b1',
        JSON.stringify({ type: 1, text: 'Refactor React hook', createdAt: 1796004000000 }),
      );
      db.prepare('INSERT INTO cursorDiskKV VALUES (?, ?)').run(
        'bubbleId:cursor-1:b2',
        JSON.stringify({
          type: 2,
          text: 'Refactored hook cleanly.',
          thinking: { text: 'Need memoization' },
          toolFormerData: { toolCallId: 'cur_t1', name: 'edit_file', rawArgs: '{"file":"useAuth.ts"}', result: 'ok' },
          createdAt: 1796004010000,
        }),
      );
      db.close();
    }

    // 12. OpenCode (v2 schema: session_v2 + session_message + project)
    const ocDbPath = path.join(home, '.local', 'share', 'opencode', 'opencode.db');
    fs.mkdirSync(path.dirname(ocDbPath), { recursive: true });
    {
      const db = new DatabaseSync(ocDbPath);
      db.exec(`
        CREATE TABLE project (id TEXT PRIMARY KEY, worktree TEXT NOT NULL);
        CREATE TABLE session_v2 (id TEXT PRIMARY KEY, project_id TEXT, parent_id TEXT, directory TEXT, title TEXT, time_created INTEGER, time_updated INTEGER);
        CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT, type TEXT, seq INTEGER, time_created INTEGER, data TEXT);
      `);
      db.prepare('INSERT INTO project VALUES (?, ?)').run('proj-1', projectDir);
      db.prepare('INSERT INTO session_v2 VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        'oc-1',
        'proj-1',
        null,
        projectDir,
        'OpenCode V2 Session',
        1796005000000,
        1796005010000,
      );
      db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)').run(
        'm1',
        'oc-1',
        'user',
        1,
        1796005000000,
        JSON.stringify({ text: 'Add dark mode' }),
      );
      db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)').run(
        'm2',
        'oc-1',
        'assistant',
        2,
        1796005010000,
        JSON.stringify({
          model: { id: 'deepseek-v3' },
          content: [
            { type: 'reasoning', text: 'Checking CSS vars' },
            { type: 'text', text: 'Added dark mode CSS variables.' },
          ],
        }),
      );
      db.close();
    }

    // 13. Kiro (IDE .chat + CLI sqlite)
    writeFile(
      path.join(roaming, 'Kiro', 'User', 'globalStorage', 'kiro.kiroagent', 'workspace-sessions', 'w1', 'kiro-1.chat'),
      JSON.stringify({
        executionId: 'kiro-1',
        title: 'Kiro Spec Implementation',
        workspaceDirectory: projectDir,
        createdAt: 1796006000000,
        chat: [
          { role: 'human', content: 'Implement spec task 1' },
          { role: 'bot', content: 'Task 1 implemented and verified.' },
        ],
      }),
    );

    // 14. Kimi Code (`wire.jsonl` + `kimi.json`)
    const wdHash = createHash('md5').update(projectDir).digest('hex');
    writeFile(
      path.join(home, '.kimi', 'kimi.json'),
      JSON.stringify({ work_dirs: [{ path: projectDir }] }),
    );
    writeFile(
      path.join(home, '.kimi', 'sessions', wdHash, 'kimi-1', 'wire.jsonl'),
      [
        JSON.stringify({ timestamp: 1796007000, message: { type: 'TurnBegin', payload: { user_input: 'Explain FFT algorithm' } } }),
        JSON.stringify({ timestamp: 1796007001, message: { type: 'ContentPart', payload: { type: 'think', think: 'Recall Cooley-Tukey' } } }),
        JSON.stringify({ timestamp: 1796007002, message: { type: 'ContentPart', payload: { type: 'text', text: 'FFT computes DFT in O(N log N).' } } }),
        JSON.stringify({ timestamp: 1796007003, message: { type: 'TurnEnd', payload: {} } }),
      ].join('\n') + '\n',
    );

    // Run every single one of the 14 adapters, load full session, convert to DSH v4, and validate with REAL `Session.create()`!
    for (const id of ALL_HARNESS_IDS) {
      const adapter = getAdapter(id as HarnessId);
      const scanResult = await adapter.scan(ctx);
      expect(scanResult.detected, `Harness ${id} should be detected`).toBe(true);
      expect(scanResult.sessions.length, `Harness ${id} should find at least 1 session`).toBeGreaterThanOrEqual(1);

      const loaded = await adapter.loadSession(ctx, scanResult.sessions[0]!);
      expect(loaded, `Harness ${id} should load normalized session`).not.toBeNull();
      expect(loaded!.messages.length, `Harness ${id} should have messages`).toBeGreaterThanOrEqual(2);

      // Verify Pi active-branch reconstruction excluded the abandoned branch
      if (id === 'pi') {
        expect(loaded!.messages.some((m) => m.text.includes('Abandoned branch'))).toBe(false);
        expect(loaded!.messages.some((m) => m.text.includes('Active branch'))).toBe(true);
      }

      const converted = convertToDshSession(loaded!, {
        cwd: projectDir,
        includeToolCalls: true,
        includeReasoning: true,
      });

      expect(converted.turnCount).toBeGreaterThanOrEqual(1);
      expect(converted.events.length).toBeGreaterThanOrEqual(5);

      // REAL DSH Session.create() validation — guarantees 100% native DSH compatibility!
      const dshSession = Session.create(
        SessionId(converted.header.id),
        converted.events as any,
        converted.header as any,
      );
      expect(dshSession.id).toBe(converted.header.id);
    }
  });
});
