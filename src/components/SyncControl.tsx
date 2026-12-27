import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  buildExportPayloads,
  countUnsyncedChanges,
  createEmptyLocalDelta,
  loadLocalDelta,
  saveLocalDelta,
} from '../lib/storage';
import type {
  ActivityEntry,
  LocalDeltaState,
  Prediction,
  ProfileData,
  SkillNode,
} from '../lib/types';
import { showToast } from './Toast';

export const HUB_DELTA_UPDATED_EVENT = 'hub-delta-updated';

export function dispatchHubDeltaUpdated(): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(new CustomEvent(HUB_DELTA_UPDATED_EVENT));
}

export interface SyncControlProps {
  profile: ProfileData;
  activity: ActivityEntry[];
  skills: SkillNode[];
  predictions: Prediction[];
}

type ExportFileKey = 'profile' | 'activity' | 'skills' | 'predictions';

interface ExportFileMeta {
  key: ExportFileKey;
  filename: string;
  repoPath: string;
  label: string;
}

const EXPORT_FILES: ExportFileMeta[] = [
  {
    key: 'profile',
    filename: 'profile.json',
    repoPath: 'src/data/profile.json',
    label: '能力画像与评测记录',
  },
  {
    key: 'activity',
    filename: 'activity.json',
    repoPath: 'src/data/activity.json',
    label: '每日学习与打卡记录',
  },
  {
    key: 'skills',
    filename: 'skills.json',
    repoPath: 'src/data/skills.json',
    label: '能力图谱节点状态',
  },
  {
    key: 'predictions',
    filename: 'predictions.json',
    repoPath: 'src/data/predictions.json',
    label: '前沿判断与校准日志',
  },
];

export function SyncControl({ profile, activity, skills, predictions }: SyncControlProps) {
  const [delta, setDelta] = useState<LocalDeltaState>(() => createEmptyLocalDelta());
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const refreshDelta = () => {
    setDelta(loadLocalDelta());
  };

  useEffect(() => {
    refreshDelta();

    const handleUpdate = () => refreshDelta();
    window.addEventListener(HUB_DELTA_UPDATED_EVENT, handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener(HUB_DELTA_UPDATED_EVENT, handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const unsyncedCount = useMemo(() => countUnsyncedChanges(delta), [delta]);

  const payloads = useMemo(
    () =>
      buildExportPayloads(
        {
          profile,
          activity,
          skills,
          predictions,
        },
        delta
      ),
    [profile, activity, skills, predictions, delta]
  );

  const fileChangeCounts: Record<ExportFileKey, number> = {
    profile: delta.evalRecords.length,
    activity: delta.activity.length,
    skills: Object.keys(delta.skillOverrides).length,
    predictions: delta.predictions.length,
  };

  const handleCopyJson = async (file: ExportFileMeta) => {
    try {
      const text = `${JSON.stringify(payloads[file.key], null, 2)}\n`;
      await navigator.clipboard.writeText(text);
      showToast(`已复制 ${file.filename} 到剪贴板`, 'success');
    } catch {
      showToast(`复制 ${file.filename} 失败，请改用下载功能`, 'error');
    }
  };

  const handleDownloadJson = (file: ExportFileMeta) => {
    try {
      const text = `${JSON.stringify(payloads[file.key], null, 2)}\n`;
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      showToast(`已导出 ${file.filename}`, 'success');
    } catch {
      showToast(`导出 ${file.filename} 失败`, 'error');
    }
  };

  const handleClearDelta = () => {
    saveLocalDelta(createEmptyLocalDelta());
    dispatchHubDeltaUpdated();
    setConfirmClear(false);
    showToast('已清空本地未同步增量', 'success');
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          refreshDelta();
          setOpen(true);
        }}
        title="查看并导出本地未同步数据"
        className="btn-press inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
      >
        <svg
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
        <span className="hidden sm:inline">数据同步</span>
        {unsyncedCount > 0 && (
          <span className="tabular-nums inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-semibold text-[var(--accent-foreground)]">
            {unsyncedCount}
          </span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="本地数据同步与导出"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setOpen(false);
              }
            }}
          >
            <div
              style={{ animationDuration: '200ms' }}
              className="animate-surface-enter max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-elevated)] shadow-[var(--shadow-md)]"
            >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">本地增量同步与导出</h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  纯静态站点架构：交互改动暂存于浏览器，可一键导出合并后的 JSON 写回仓库。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭同步面板"
                className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                关闭
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {[
                  { label: '评测记录', count: delta.evalRecords.length },
                  { label: '打卡记录', count: delta.activity.length },
                  { label: '技能状态', count: Object.keys(delta.skillOverrides).length },
                  { label: '前沿预测', count: delta.predictions.length },
                  { label: '面试掌握', count: Object.keys(delta.interviewMastery).length },
                  { label: '收件箱', count: Object.keys(delta.inboxStatusOverrides).length },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-2 text-center"
                  >
                    <div className="tabular-nums text-base font-semibold text-[var(--text)]">
                      {stat.count}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{stat.label}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                {EXPORT_FILES.map((file) => {
                  const changed = fileChangeCounts[file.key];
                  return (
                    <div
                      key={file.key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[var(--text)]">
                            {file.filename}
                          </span>
                          {changed > 0 && (
                            <span className="tabular-nums rounded-full bg-[var(--status-info-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-info)]">
                              +{changed} 项本地变更
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                          {file.label} · 对应仓库路径 <code>{file.repoPath}</code>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyJson(file)}
                          className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
                        >
                          复制 JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadJson(file)}
                          className="btn-press rounded-[var(--radius-sm)] bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-foreground)]"
                        >
                          下载
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3">
              <div className="tabular-nums text-xs text-[var(--text-muted)]">
                当前待同步变更总计：{unsyncedCount} 项
              </div>

              {!confirmClear ? (
                <button
                  type="button"
                  disabled={unsyncedCount === 0}
                  onClick={() => setConfirmClear(true)}
                  className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--status-danger)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  清空本地增量
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[var(--status-danger)]">确认清空未同步数据？</span>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="btn-press rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDelta}
                    className="btn-press rounded-[var(--radius-sm)] bg-[var(--status-danger)] px-2.5 py-1 text-xs font-medium text-white"
                  >
                    确认清空
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

export default SyncControl;
