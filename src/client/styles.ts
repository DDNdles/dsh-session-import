/**
 * Native DSH settings stylesheet strictly using `--dsw-alias-*` tokens
 * and `@deepseek-ai/dsh-client-ui-primitives` controls.
 */
export const SESSION_IMPORT_CSS = `
.dsi {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding-bottom: 28px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
  box-sizing: border-box;
}

.dsi *,
.dsi *::before,
.dsi *::after {
  box-sizing: border-box;
}

.dsi-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 14px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.dsi-header-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.dsi-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  color: var(--dsw-alias-label-primary);
}

.dsi-desc {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
}

.dsi-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.dsi-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  padding: 14px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

@media (max-width: 680px) {
  .dsi-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.dsi-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
}

.dsi-stat-value {
  font-size: 18px;
  font-weight: 600;
  line-height: 24px;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}

.dsi-stat-label {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.dsi-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  margin-top: 12px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  font-size: 13px;
  line-height: 19px;
}

.dsi-alert--error {
  color: var(--dsw-alias-state-error-primary);
}

.dsi-alert--success {
  color: var(--dsw-alias-state-success-primary, var(--dsw-alias-label-primary));
}

.dsi-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.dsi-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.dsi-section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.dsi-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.dsi-harness-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-right: 6px;
  flex-shrink: 0;
}

.dsi-pill-count {
  margin-left: 5px;
  opacity: 0.72;
  font-variant-numeric: tabular-nums;
}

.dsi-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dsi-search {
  flex: 1 1 220px;
  min-width: 180px;
}

.dsi-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
}

.dsi-row-border {
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.dsi-row-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dsi-row-title {
  font-size: 14px;
  color: var(--dsw-alias-label-primary);
}

.dsi-row-hint {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.dsi-selector {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  height: 34px;
  padding: 0 12px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  font: inherit;
  font-size: 13px;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  white-space: nowrap;
  max-width: 280px;
  transition: background-color 140ms ease;
}

.dsi-selector:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}

.dsi-selector-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dsi-projects {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
}

.dsi-project {
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  overflow: hidden;
}

.dsi-project-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: transparent;
}

.dsi-project-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font: inherit;
}

.dsi-project-heading {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.dsi-project-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dsi-project-name {
  font-size: 14px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dsi-project-path {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
}

.dsi-project-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.dsi-sessions {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.dsi-session {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 12px 9px 30px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-page, transparent);
}

.dsi-session:first-child {
  border-top: none;
}

.dsi-session-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.dsi-session-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dsi-session-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.dsi-session-snippet {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dsi-session-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}

.dsi-import-bar {
  position: sticky;
  bottom: 0;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding: 12px 14px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
}

.dsi-import-summary {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
}

.dsi-import-buttons {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dsi-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
}

.dsi-custom-paths {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}

.dsi-path-row {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

@media (max-width: 640px) {
  .dsi-path-row {
    grid-template-columns: 1fr;
  }
}

.dsi-path-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.dsi-preview-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 56vh;
  overflow-y: auto;
  padding-right: 4px;
}

.dsi-preview-msg {
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dsi-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.dsi-preview-body {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 13px;
  line-height: 19px;
  color: var(--dsw-alias-label-primary);
}

.dsi-preview-reasoning {
  margin: 0;
  padding: 6px 8px;
  border-left: 2px solid var(--dsw-alias-border-l2);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  white-space: pre-wrap;
  word-break: break-word;
}
`;
