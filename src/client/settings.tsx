import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  IconCheckCircleOutlineRegular,
  IconChevronDownOutlineRegular,
  IconFolderCloseRegular,
  IconFolderOpenOutlineRegular,
  IconSearchOutlineRegular,
  IconWarningOutlineRegular,
  Input,
  Menu,
  Modal,
  Pill,
  SegmentedControl,
  Switch,
  Tag,
  type MenuItem,
} from '@deepseek-ai/dsh-client-ui-primitives';
import {
  DEFAULT_IMPORT_SETTINGS,
  type HarnessId,
  type ImportProjectsResult,
  type ImportSelectionResult,
  type ImportSettings,
  type ProjectGroupItem,
  type ScanSnapshot,
  type SessionListItem,
  type SessionPreviewResult,
  type TargetMode,
} from '../core/types.js';
import { rpc } from './rpc.js';

type Translator = (key: string, params?: Record<string, unknown>) => string;
type SortOrder = 'newest' | 'oldest';

function formatRelativeOrDate(ts: number, locale: string): string {
  if (!Number.isFinite(ts) || ts <= 0) return '—';
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function SessionImportSettingsSection({ ctx, t }: { ctx: any; t: Translator }) {
  const [snapshot, setSnapshot] = useState<ScanSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters & controls
  const [activeHarness, setActiveHarness] = useState<'all' | HarnessId>('all');
  const [showAllHarnesses, setShowAllHarnesses] = useState(false);
  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [hideImported, setHideImported] = useState(false);
  const [targetMode, setTargetMode] = useState<TargetMode>('auto');
  const [targetWorkspaceId, setTargetWorkspaceId] = useState<string>('');
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customPathDrafts, setCustomPathDrafts] = useState<Record<string, string>>({});

  // Selection & expansion state
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(() => new Set());

  // Preview modal
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<SessionPreviewResult | null>(null);

  const sortId = useId();
  const targetModeId = useId();
  const activeLocale: string = ctx?.locale?.getSnapshot?.()?.active ?? 'zh';

  const runScan = useCallback(
    async (signal?: AbortSignal) => {
      setScanning(true);
      setError('');
      try {
        const data = await rpc<ScanSnapshot>(ctx, 'scan', {}, signal);
        if (signal?.aborted) return;
        setSnapshot(data);
        setCustomPathDrafts(() => {
          const drafts: Record<string, string> = {};
          for (const h of data.harnesses) {
            drafts[h.id] = h.customPath || '';
          }
          return drafts;
        });
        setTargetWorkspaceId((prev) => prev || data.workspaces[0]?.id || '');
        setExpandedProjects((prev) => {
          if (prev.size > 0) return prev;
          return new Set(data.projects.slice(0, 3).map((p) => p.projectKey));
        });
      } catch (cause) {
        if (signal?.aborted) return;
        setError(cause instanceof Error ? cause.message : t('errors.scan'));
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setScanning(false);
        }
      }
    },
    [ctx, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    void runScan(controller.signal);
    return () => controller.abort();
  }, [runScan]);

  const settings: ImportSettings = snapshot?.settings ?? DEFAULT_IMPORT_SETTINGS;
  const workspaces = snapshot?.workspaces ?? [];
  const harnesses = snapshot?.harnesses ?? [];
  const harnessNameMap = useMemo(() => {
    const map = new Map<HarnessId, { shortName: string; accent: string }>();
    for (const h of harnesses) map.set(h.id, { shortName: h.shortName, accent: h.accent });
    return map;
  }, [harnesses]);

  const visibleHarnesses = useMemo(() => {
    if (showAllHarnesses) return harnesses;
    const detected = harnesses.filter((h) => h.detected || h.sessionCount > 0 || h.customPath);
    return detected.length > 0 ? detected : harnesses;
  }, [harnesses, showAllHarnesses]);

  const hiddenHarnessCount = Math.max(0, harnesses.length - visibleHarnesses.length);

  const filteredProjects = useMemo<ProjectGroupItem[]>(() => {
    if (!snapshot) return [];
    const needle = query.trim().toLowerCase();
    const out: ProjectGroupItem[] = [];

    for (const project of snapshot.projects) {
      const projectMatch =
        !needle ||
        project.name.toLowerCase().includes(needle) ||
        (project.cwd?.toLowerCase().includes(needle) ?? false);

      const sessions = project.sessions.filter((s) => {
        if (activeHarness !== 'all' && s.harnessId !== activeHarness) return false;
        if (hideImported && s.imported) return false;
        if (!needle || projectMatch) return true;
        return (
          s.title.toLowerCase().includes(needle) ||
          s.previewSnippet.toLowerCase().includes(needle) ||
          (s.model?.toLowerCase().includes(needle) ?? false)
        );
      });

      if (sessions.length === 0) continue;
      const ordered = [...sessions].sort((a, b) =>
        sortOrder === 'newest' ? b.updatedAt - a.updatedAt : a.updatedAt - b.updatedAt,
      );
      out.push({
        ...project,
        sessions: ordered,
        sessionCount: ordered.length,
        importedCount: ordered.filter((s) => s.imported).length,
        updatedAt: ordered[0]?.updatedAt ?? project.updatedAt,
      });
    }

    out.sort((a, b) => (sortOrder === 'newest' ? b.updatedAt - a.updatedAt : a.updatedAt - b.updatedAt));
    return out;
  }, [activeHarness, hideImported, query, snapshot, sortOrder]);

  const visibleSessions = useMemo(
    () => filteredProjects.flatMap((p) => p.sessions),
    [filteredProjects],
  );

  const toggleSession = useCallback((sourceKey: string, checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(sourceKey);
      else next.delete(sourceKey);
      return next;
    });
  }, []);

  const toggleProject = useCallback((project: ProjectGroupItem, checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const s of project.sessions) {
        if (checked) next.add(s.sourceKey);
        else next.delete(s.sourceKey);
      }
      return next;
    });
  }, []);

  const toggleExpandProject = useCallback((projectKey: string) => {
    setExpandedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(projectKey)) next.delete(projectKey);
      else next.add(projectKey);
      return next;
    });
  }, []);

  const selectAllVisibleUnimported = useCallback(() => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const s of visibleSessions) {
        if (!s.imported) next.add(s.sourceKey);
      }
      return next;
    });
  }, [visibleSessions]);

  const clearSelection = useCallback(() => {
    setSelectedKeys(new Set());
  }, []);

  const patchSettings = useCallback(
    async (patch: Partial<ImportSettings>, rescanAfter = false) => {
      setError('');
      try {
        const updated = await rpc<ImportSettings>(ctx, 'updateSettings', patch as Record<string, unknown>);
        setSnapshot((prev) => (prev ? { ...prev, settings: updated } : prev));
        if (rescanAfter) {
          await runScan();
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('errors.save'));
      }
    },
    [ctx, runScan, t],
  );

  const refreshHostCatalogs = useCallback(async () => {
    try {
      const sessionsSvc = ctx?.get?.('sessions') ?? ctx?.sessions;
      const workspacesSvc = ctx?.get?.('workspaces') ?? ctx?.workspaces;
      await Promise.allSettled([
        sessionsSvc?.refresh?.(),
        workspacesSvc?.refresh?.(),
      ]);
    } catch {
      // ignore optional refresh errors
    }
  }, [ctx]);

  const handleImportProjectOnly = useCallback(
    async (cwd: string) => {
      setImporting(true);
      setError('');
      setNotice('');
      try {
        const res = await rpc<ImportProjectsResult>(ctx, 'importProjects', { paths: [cwd] });
        if (res.created > 0) {
          setNotice(t('feedback.projectCreated', { count: res.created }));
          await refreshHostCatalogs();
          await runScan();
        } else if (res.failed > 0) {
          setError(res.items[0]?.reason || t('errors.import'));
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('errors.import'));
      } finally {
        setImporting(false);
      }
    },
    [ctx, refreshHostCatalogs, runScan, t],
  );

  const handleImportSelected = useCallback(async () => {
    if (!snapshot || selectedKeys.size === 0) return;

    const allSessionsByKey = new Map<string, SessionListItem>();
    for (const p of snapshot.projects) {
      for (const s of p.sessions) allSessionsByKey.set(s.sourceKey, s);
    }

    const items = [...selectedKeys]
      .map((key) => allSessionsByKey.get(key))
      .filter((s): s is SessionListItem => s !== undefined)
      .map((s) => ({ harnessId: s.harnessId, sourceSessionId: s.sourceSessionId }));

    if (items.length === 0) return;

    setImporting(true);
    setError('');
    setNotice('');
    try {
      const res = await rpc<ImportSelectionResult>(ctx, 'importSelection', {
        items,
        targetMode,
        targetWorkspaceId: targetWorkspaceId || null,
        createMissingWorkspaces: settings.autoCreateWorkspaces,
        includeToolCalls: settings.includeToolCalls,
        includeReasoning: settings.includeReasoning,
        titlePrefixMode: settings.titlePrefixMode,
        forceReimport: !settings.skipAlreadyImported,
      });

      const summaryText = t('feedback.importDone', {
        imported: res.imported,
        workspaces: res.createdWorkspaces,
        skipped: res.skipped,
        failed: res.failed,
      });

      if (res.failed > 0 && res.imported === 0) {
        const firstReason = res.outcomes.find((o) => o.status === 'failed')?.reason;
        setError(firstReason ? `${summaryText} — ${firstReason}` : summaryText);
      } else {
        setNotice(summaryText);
      }

      setSelectedKeys(new Set());
      await refreshHostCatalogs();
      await runScan();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('errors.import'));
    } finally {
      setImporting(false);
    }
  }, [
    ctx,
    refreshHostCatalogs,
    runScan,
    selectedKeys,
    settings.autoCreateWorkspaces,
    settings.includeReasoning,
    settings.includeToolCalls,
    settings.skipAlreadyImported,
    settings.titlePrefixMode,
    snapshot,
    t,
    targetMode,
    targetWorkspaceId,
  ]);

  const handlePreview = useCallback(
    async (session: SessionListItem) => {
      setPreviewLoading(true);
      setPreviewData(null);
      setError('');
      try {
        const data = await rpc<SessionPreviewResult>(ctx, 'previewSession', {
          harnessId: session.harnessId,
          sourceSessionId: session.sourceSessionId,
        });
        setPreviewData(data);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('errors.preview'));
      } finally {
        setPreviewLoading(false);
      }
    },
    [ctx, t],
  );

  const handleClearHistory = useCallback(async () => {
    setError('');
    setNotice('');
    try {
      const res = await rpc<{ removed: number }>(ctx, 'clearImportHistory', {});
      setNotice(t('feedback.historyCleared', { count: res.removed }));
      await runScan();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('errors.save'));
    }
  }, [ctx, runScan, t]);

  const workspaceMenuItems = useMemo<MenuItem[]>(
    () =>
      workspaces.map((ws) => ({
        id: ws.id,
        label: `${ws.title} (${ws.path})`,
      })),
    [workspaces],
  );

  const selectedWorkspace = workspaces.find((w) => w.id === targetWorkspaceId) ?? workspaces[0];

  const selectedStats = useMemo(() => {
    if (!snapshot || selectedKeys.size === 0) return { sessions: 0, newProjects: 0 };
    const newProjKeys = new Set<string>();
    let count = 0;
    for (const p of snapshot.projects) {
      let hasSelected = false;
      for (const s of p.sessions) {
        if (selectedKeys.has(s.sourceKey)) {
          count += 1;
          hasSelected = true;
        }
      }
      if (hasSelected && !p.matchedWorkspaceId && p.cwdExists && targetMode === 'auto' && settings.autoCreateWorkspaces) {
        newProjKeys.add(p.projectKey);
      }
    }
    return { sessions: count, newProjects: newProjKeys.size };
  }, [selectedKeys, settings.autoCreateWorkspaces, snapshot, targetMode]);

  return (
    <div className="dsi">
      <header className="dsi-header">
        <div className="dsi-header-copy">
          <h2 className="dsi-title">{t('settings.title')}</h2>
          <p className="dsi-desc">{t('settings.description')}</p>
        </div>
        <div className="dsi-header-actions">
          <Button variant="outline" size="sm" disabled={scanning || importing} onClick={() => void runScan()}>
            {scanning ? t('actions.scanning') : t('actions.rescan')}
          </Button>
        </div>
      </header>

      {error && (
        <div className="dsi-alert dsi-alert--error" role="alert">
          <IconWarningOutlineRegular size={16} aria-hidden />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="dsi-alert dsi-alert--success" role="status">
          <IconCheckCircleOutlineRegular size={16} aria-hidden />
          <span>{notice}</span>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="dsi-empty" role="status">{t('status.scanning')}</div>
      ) : snapshot ? (
        <>
          <div className="dsi-stats">
            <div className="dsi-stat">
              <span className="dsi-stat-value">
                {snapshot.totals.detectedHarnesses}/{snapshot.totals.totalHarnesses}
              </span>
              <span className="dsi-stat-label">{t('stats.harnesses')}</span>
            </div>
            <div className="dsi-stat">
              <span className="dsi-stat-value">{snapshot.totals.projects}</span>
              <span className="dsi-stat-label">{t('stats.projects')}</span>
            </div>
            <div className="dsi-stat">
              <span className="dsi-stat-value">{snapshot.totals.sessions}</span>
              <span className="dsi-stat-label">{t('stats.sessions')}</span>
            </div>
            <div className="dsi-stat">
              <span className="dsi-stat-value">{snapshot.totals.imported}</span>
              <span className="dsi-stat-label">{t('stats.imported')}</span>
            </div>
          </div>

          <section className="dsi-section">
            <div className="dsi-section-head">
              <span className="dsi-section-title">{t('harnesses.heading')}</span>
              {hiddenHarnessCount > 0 || showAllHarnesses ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAllHarnesses((v) => !v)}
                >
                  {showAllHarnesses
                    ? t('harnesses.showDetectedOnly')
                    : t('harnesses.showAll', { count: hiddenHarnessCount })}
                </Button>
              ) : null}
            </div>
            <div className="dsi-pills">
              <Pill
                active={activeHarness === 'all'}
                onClick={() => setActiveHarness('all')}
              >
                {t('harnesses.all')}
                <span className="dsi-pill-count">{snapshot.totals.sessions}</span>
              </Pill>
              {visibleHarnesses.map((h) => (
                <Pill
                  key={h.id}
                  active={activeHarness === h.id}
                  title={h.detectedRoots[0] || h.defaultHint}
                  onClick={() => setActiveHarness(h.id)}
                >
                  <span className="dsi-harness-dot" style={{ backgroundColor: h.detected ? h.accent : '#9CA3AF' }} />
                  {h.shortName}
                  <span className="dsi-pill-count">{h.sessionCount}</span>
                </Pill>
              ))}
            </div>
          </section>

          <section className="dsi-section">
            <div className="dsi-toolbar">
              <Input
                type="search"
                className="dsi-search"
                aria-label={t('toolbar.search')}
                placeholder={t('toolbar.searchPlaceholder')}
                icon={<IconSearchOutlineRegular size={16} aria-hidden />}
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
              />
              <SegmentedControl<SortOrder>
                id={sortId}
                label={t('toolbar.sort')}
                value={sortOrder}
                onChange={setSortOrder}
                options={[
                  { value: 'newest', label: t('toolbar.newest') },
                  { value: 'oldest', label: t('toolbar.oldest') },
                ]}
              />
              <Button variant="ghost" size="sm" onClick={selectAllVisibleUnimported}>
                {t('actions.selectUnimported')}
              </Button>
              {selectedKeys.size > 0 && (
                <Button variant="ghost" size="sm" onClick={clearSelection}>
                  {t('actions.clearSelection')}
                </Button>
              )}
            </div>

            <div className="dsi-row">
              <div className="dsi-row-copy">
                <span className="dsi-row-title">{t('target.heading')}</span>
                <span className="dsi-row-hint">
                  {targetMode === 'auto' ? t('target.autoHint') : t('target.manualHint')}
                </span>
              </div>
              <div className="dsi-header-actions">
                <SegmentedControl<TargetMode>
                  id={targetModeId}
                  label={t('target.heading')}
                  value={targetMode}
                  onChange={setTargetMode}
                  options={[
                    { value: 'auto', label: t('target.auto') },
                    { value: 'workspace', label: t('target.manual') },
                  ]}
                />
                {workspaces.length > 0 && (
                  <Menu
                    open={wsMenuOpen}
                    onClose={() => setWsMenuOpen(false)}
                    portal
                    align="end"
                    selectedId={selectedWorkspace?.id}
                    items={workspaceMenuItems}
                    onSelect={(id) => {
                      setWsMenuOpen(false);
                      setTargetWorkspaceId(id);
                    }}
                    anchor={
                      <button
                        type="button"
                        className="dsi-selector"
                        onClick={() => setWsMenuOpen((o) => !o)}
                        title={selectedWorkspace?.path}
                      >
                        <span className="dsi-selector-label">
                          {selectedWorkspace ? selectedWorkspace.title : t('target.noWorkspace')}
                        </span>
                        <IconChevronDownOutlineRegular size={14} aria-hidden />
                      </button>
                    }
                  />
                )}
              </div>
            </div>

            <div className="dsi-row dsi-row-border">
              <div className="dsi-row-copy">
                <span className="dsi-row-title">{t('options.hideImported')}</span>
              </div>
              <Switch
                checked={hideImported}
                onChange={setHideImported}
                label={t('options.hideImported')}
              />
            </div>
          </section>

          <section className="dsi-section">
            <div className="dsi-section-head">
              <span className="dsi-section-title">
                {t('projects.heading', {
                  projects: filteredProjects.length,
                  sessions: visibleSessions.length,
                })}
              </span>
            </div>

            {filteredProjects.length === 0 ? (
              <div className="dsi-empty" role="status">
                {snapshot.totals.sessions === 0 ? t('empty.noneDetected') : t('empty.noMatches')}
              </div>
            ) : (
              <div className="dsi-projects">
                {filteredProjects.map((project) => {
                  const expanded = expandedProjects.has(project.projectKey);
                  const selectedInProject = project.sessions.filter((s) => selectedKeys.has(s.sourceKey)).length;
                  const allSelected = selectedInProject > 0 && selectedInProject === project.sessions.length;

                  return (
                    <article className="dsi-project" key={project.projectKey}>
                      <header className="dsi-project-header">
                        <Checkbox
                          checked={allSelected}
                          onChange={(checked) => toggleProject(project, checked)}
                          title={t('projects.selectGroup')}
                        />
                        <button
                          type="button"
                          className="dsi-project-toggle"
                          aria-expanded={expanded}
                          onClick={() => toggleExpandProject(project.projectKey)}
                        >
                          {expanded ? (
                            <IconFolderOpenOutlineRegular size={17} aria-hidden />
                          ) : (
                            <IconFolderCloseRegular size={17} aria-hidden />
                          )}
                          <div className="dsi-project-heading">
                            <div className="dsi-project-name-row">
                              <span className="dsi-project-name">{project.name}</span>
                              <Tag tone="quiet">{project.sessionCount}</Tag>
                              {selectedInProject > 0 && (
                                <Tag tone="info">{t('projects.selectedCount', { count: selectedInProject })}</Tag>
                              )}
                              {project.matchedWorkspaceId ? (
                                <Tag tone="success">{t('projects.wsMatched')}</Tag>
                              ) : project.cwdExists ? (
                                <Tag tone="outline">{t('projects.wsWillCreate')}</Tag>
                              ) : (
                                <Tag tone="warning">{t('projects.wsMissing')}</Tag>
                              )}
                            </div>
                            {project.cwd && (
                              <div className="dsi-project-path" title={project.cwd}>
                                {project.cwd}
                              </div>
                            )}
                          </div>
                        </button>
                        <div className="dsi-project-actions">
                          {!project.matchedWorkspaceId && project.cwd && project.cwdExists && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={importing}
                              onClick={() => void handleImportProjectOnly(project.cwd!)}
                            >
                              {t('actions.addProject')}
                            </Button>
                          )}
                        </div>
                      </header>

                      {expanded && (
                        <ul className="dsi-sessions">
                          {project.sessions.map((session) => {
                            const hInfo = harnessNameMap.get(session.harnessId);
                            const isChecked = selectedKeys.has(session.sourceKey);
                            return (
                              <li className="dsi-session" key={session.sourceKey}>
                                <Checkbox
                                  checked={isChecked}
                                  onChange={(checked) => toggleSession(session.sourceKey, checked)}
                                />
                                <div className="dsi-session-main">
                                  <div className="dsi-session-title-row">
                                    <Tag tone="outline">{hInfo?.shortName ?? session.harnessId}</Tag>
                                    <span className="dsi-session-title" title={session.title}>
                                      {session.title}
                                    </span>
                                    {session.imported && <Tag tone="success">{t('status.imported')}</Tag>}
                                  </div>
                                  {session.previewSnippet && (
                                    <div className="dsi-session-snippet" title={session.previewSnippet}>
                                      {session.previewSnippet}
                                    </div>
                                  )}
                                  <div className="dsi-session-meta">
                                    <span>{t('session.turns', { count: session.turnCount })}</span>
                                    <span>{t('session.messages', { count: session.messageCount })}</span>
                                    {session.toolCallCount > 0 && (
                                      <span>{t('session.tools', { count: session.toolCallCount })}</span>
                                    )}
                                    {session.model && <span>{session.model}</span>}
                                    <span>{formatRelativeOrDate(session.updatedAt, activeLocale)}</span>
                                  </div>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={previewLoading}
                                  onClick={() => void handlePreview(session)}
                                >
                                  {t('actions.preview')}
                                </Button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="dsi-section">
            <div className="dsi-section-head">
              <span className="dsi-section-title">{t('options.heading')}</span>
              <Button variant="ghost" size="sm" onClick={() => setShowAdvanced((v) => !v)}>
                {showAdvanced ? t('options.hideAdvanced') : t('options.showAdvanced')}
              </Button>
            </div>

            <div className="dsi-row">
              <div className="dsi-row-copy">
                <span className="dsi-row-title">{t('options.autoCreateWorkspaces')}</span>
                <span className="dsi-row-hint">{t('options.autoCreateWorkspacesDesc')}</span>
              </div>
              <Switch
                checked={settings.autoCreateWorkspaces}
                onChange={(val) => void patchSettings({ autoCreateWorkspaces: val })}
                label={t('options.autoCreateWorkspaces')}
              />
            </div>

            <div className="dsi-row dsi-row-border">
              <div className="dsi-row-copy">
                <span className="dsi-row-title">{t('options.includeToolCalls')}</span>
                <span className="dsi-row-hint">{t('options.includeToolCallsDesc')}</span>
              </div>
              <Switch
                checked={settings.includeToolCalls}
                onChange={(val) => void patchSettings({ includeToolCalls: val })}
                label={t('options.includeToolCalls')}
              />
            </div>

            <div className="dsi-row dsi-row-border">
              <div className="dsi-row-copy">
                <span className="dsi-row-title">{t('options.includeReasoning')}</span>
                <span className="dsi-row-hint">{t('options.includeReasoningDesc')}</span>
              </div>
              <Switch
                checked={settings.includeReasoning}
                onChange={(val) => void patchSettings({ includeReasoning: val })}
                label={t('options.includeReasoning')}
              />
            </div>

            <div className="dsi-row dsi-row-border">
              <div className="dsi-row-copy">
                <span className="dsi-row-title">{t('options.prefixTitle')}</span>
                <span className="dsi-row-hint">{t('options.prefixTitleDesc')}</span>
              </div>
              <Switch
                checked={settings.titlePrefixMode === 'harness'}
                onChange={(val) => void patchSettings({ titlePrefixMode: val ? 'harness' : 'none' })}
                label={t('options.prefixTitle')}
              />
            </div>

            <div className="dsi-row dsi-row-border">
              <div className="dsi-row-copy">
                <span className="dsi-row-title">{t('options.skipImported')}</span>
                <span className="dsi-row-hint">{t('options.skipImportedDesc')}</span>
              </div>
              <Switch
                checked={settings.skipAlreadyImported}
                onChange={(val) => void patchSettings({ skipAlreadyImported: val })}
                label={t('options.skipImported')}
              />
            </div>

            {showAdvanced && (
              <div className="dsi-custom-paths">
                <div className="dsi-row dsi-row-border">
                  <div className="dsi-row-copy">
                    <span className="dsi-row-title">{t('options.customPaths')}</span>
                    <span className="dsi-row-hint">{t('options.customPathsDesc')}</span>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => void handleClearHistory()}>
                    {t('actions.clearHistory')}
                  </Button>
                </div>
                {harnesses.map((h) => (
                  <div className="dsi-path-row" key={h.id}>
                    <span className="dsi-path-label">{h.shortName}</span>
                    <Input
                      value={customPathDrafts[h.id] ?? ''}
                      placeholder={h.defaultHint}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        setCustomPathDrafts((prev) => ({ ...prev, [h.id]: val }));
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void patchSettings(
                          { customPaths: { [h.id]: (customPathDrafts[h.id] ?? '').trim() } },
                          true,
                        )
                      }
                    >
                      {t('actions.applyPath')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="dsi-import-bar">
            <div className="dsi-import-summary">
              <strong>{t('importBar.selected', { count: selectedStats.sessions })}</strong>
              <span className="dsi-row-hint">
                {selectedStats.newProjects > 0
                  ? t('importBar.willCreateWorkspaces', { count: selectedStats.newProjects })
                  : t('importBar.readyHint')}
              </span>
            </div>
            <div className="dsi-import-buttons">
              <Button
                variant="primary"
                size="md"
                disabled={importing || selectedStats.sessions === 0}
                onClick={() => void handleImportSelected()}
              >
                {importing
                  ? t('actions.importing')
                  : t('actions.importSelected', { count: selectedStats.sessions })}
              </Button>
            </div>
          </div>
        </>
      ) : null}

      <Modal
        open={previewData !== null}
        onClose={() => setPreviewData(null)}
        title={previewData?.summary.title ?? t('preview.title')}
        closeLabel={t('actions.close')}
        description={
          previewData
            ? `${harnessNameMap.get(previewData.summary.harnessId)?.shortName ?? previewData.summary.harnessId} · ${previewData.summary.cwd ?? t('preview.noCwd')}`
            : undefined
        }
        footer={
          previewData ? (
            <div className="dsi-header-actions">
              <Button variant="ghost" size="sm" onClick={() => setPreviewData(null)}>
                {t('actions.close')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  toggleSession(previewData.summary.sourceKey, true);
                  setPreviewData(null);
                }}
              >
                {t('actions.selectForImport')}
              </Button>
            </div>
          ) : null
        }
      >
        {previewData && (
          <div className="dsi-preview-list">
            {previewData.messages.map((msg, idx) => (
              <div className="dsi-preview-msg" key={idx}>
                <div className="dsi-preview-head">
                  <Tag tone={msg.role === 'user' ? 'info' : msg.role === 'assistant' ? 'outline' : 'quiet'}>
                    {msg.role}
                  </Tag>
                  <span>
                    {msg.toolCallNames && msg.toolCallNames.length > 0
                      ? `${t('preview.toolsUsed')}: ${msg.toolCallNames.join(', ')}`
                      : msg.model || ''}
                  </span>
                </div>
                {msg.reasoning && <pre className="dsi-preview-reasoning">{msg.reasoning}</pre>}
                {msg.text && <pre className="dsi-preview-body">{msg.text}</pre>}
              </div>
            ))}
            {previewData.truncatedMessages > 0 && (
              <div className="dsi-empty">
                {t('preview.truncated', { count: previewData.truncatedMessages })}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
