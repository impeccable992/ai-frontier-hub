import { useEffect, useMemo, useState } from 'react';
import {
  createEmptyLocalDelta,
  loadLocalDelta,
  mergeSkills,
  saveLocalDelta,
} from '../lib/storage';
import {
  DIMENSION_KEYS,
  DIMENSION_LABELS,
  type DimensionKey,
  type LocalDeltaState,
  type SkillNode,
  type SkillStatus,
} from '../lib/types';
import { dispatchHubDeltaUpdated, HUB_DELTA_UPDATED_EVENT } from './SyncControl';
import { showToast } from './Toast';

export interface LinkedNoteMeta {
  slug: string;
  title: string;
}

export interface LinkedChallengeMeta {
  id: string;
  title: string;
}

export interface LinkedInterviewMeta {
  id: string;
  question: string;
}

export interface SkillTreeBoardProps {
  skills: SkillNode[];
  noteMap: Record<string, LinkedNoteMeta>;
  challengeMap: Record<string, LinkedChallengeMeta>;
  interviewMap: Record<string, LinkedInterviewMeta>;
}

const SHORT_DIMENSION_LABELS: Record<DimensionKey, string> = {
  coding: '核心编码',
  architecture: '系统架构',
  domain: '专题深度',
  frontier: '前沿判断',
};

const STATUS_LABEL: Record<SkillStatus, string> = {
  todo: '待学',
  learning: '学习中',
  mastered: '已掌握',
};

const NEXT_STATUS: Record<SkillStatus, SkillStatus> = {
  todo: 'learning',
  learning: 'mastered',
  mastered: 'todo',
};

function getStatusPillClasses(status: SkillStatus): string {
  if (status === 'mastered') {
    return 'border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]';
  }
  if (status === 'learning') {
    return 'border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]';
  }
  return 'border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]';
}

export function SkillTreeBoard({
  skills,
  noteMap,
  challengeMap,
  interviewMap,
}: SkillTreeBoardProps) {
  const [delta, setDelta] = useState<LocalDeltaState>(() => createEmptyLocalDelta());
  const [activeDimension, setActiveDimension] = useState<'all' | DimensionKey>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SkillStatus>('all');

  useEffect(() => {
    const sync = () => setDelta(loadLocalDelta());
    sync();

    window.addEventListener(HUB_DELTA_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(HUB_DELTA_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const baselineStatusMap = useMemo(() => {
    const map = new Map<string, SkillStatus>();
    for (const skill of skills) {
      map.set(skill.id, skill.status);
    }
    return map;
  }, [skills]);

  const mergedSkills = useMemo(
    () => mergeSkills(skills, delta.skillOverrides),
    [skills, delta.skillOverrides]
  );

  const dimensionStats = useMemo(() => {
    const stats = {} as Record<
      DimensionKey,
      { total: number; mastered: number; learning: number }
    >;
    for (const dim of DIMENSION_KEYS) {
      const items = mergedSkills.filter((s) => s.dimension === dim);
      stats[dim] = {
        total: items.length,
        mastered: items.filter((s) => s.status === 'mastered').length,
        learning: items.filter((s) => s.status === 'learning').length,
      };
    }
    return stats;
  }, [mergedSkills]);

  const totalMastered = useMemo(
    () => mergedSkills.filter((s) => s.status === 'mastered').length,
    [mergedSkills]
  );

  const totalLearning = useMemo(
    () => mergedSkills.filter((s) => s.status === 'learning').length,
    [mergedSkills]
  );

  const handleCycleStatus = (skill: SkillNode) => {
    const nextStatus = NEXT_STATUS[skill.status];
    const baselineStatus = baselineStatusMap.get(skill.id);

    const currentDelta = loadLocalDelta();
    const nextOverrides: Record<string, SkillStatus> = { ...currentDelta.skillOverrides };

    if (baselineStatus && nextStatus === baselineStatus) {
      delete nextOverrides[skill.id];
    } else {
      nextOverrides[skill.id] = nextStatus;
    }

    saveLocalDelta({
      ...currentDelta,
      skillOverrides: nextOverrides,
    });
    dispatchHubDeltaUpdated();

    showToast(`「${skill.title}」已切换为：${STATUS_LABEL[nextStatus]}`, 'success');
  };

  const visibleDimensions =
    activeDimension === 'all' ? DIMENSION_KEYS : ([activeDimension] as readonly DimensionKey[]);

  return (
    <div className="space-y-6">
      {/* 4-Dimension Mastery Overview */}
      <section className="surface-card p-5 space-y-4" aria-label="四维掌握进度总览">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">四维能力掌握进度</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              点击任意节点的状态标签即可在「待学 → 学习中 → 已掌握」间循环切换并自动暂存本地
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="tabular-nums rounded-full bg-[var(--status-success-bg)] px-2.5 py-1 font-semibold text-[var(--status-success)]">
              已掌握 {totalMastered} / {mergedSkills.length}
            </span>
            <span className="tabular-nums rounded-full bg-[var(--status-warning-bg)] px-2.5 py-1 font-medium text-[var(--status-warning)]">
              学习中 {totalLearning}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DIMENSION_KEYS.map((dim) => {
            const stat = dimensionStats[dim];
            const pct = stat.total > 0 ? Math.round((stat.mastered / stat.total) * 100) : 0;
            const selected = activeDimension === dim;

            return (
              <button
                key={dim}
                type="button"
                onClick={() => setActiveDimension(selected ? 'all' : dim)}
                className={`btn-press text-left rounded-[var(--radius-md)] border p-3.5 ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--surface-subtle)]'
                    : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text)]">
                    {SHORT_DIMENSION_LABELS[dim]}
                  </span>
                  <span className="tabular-nums text-[11px] font-medium text-[var(--text-secondary)]">
                    {stat.mastered} / {stat.total} 已掌握
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                  <div
                    className="h-full rounded-full bg-[var(--status-success)] transition-[width] duration-[220ms] [transition-timing-function:var(--ease-out)]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="tabular-nums">掌握率 {pct}%</span>
                  <span className="tabular-nums">学习中 {stat.learning}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="按维度筛选">
          <button
            type="button"
            role="tab"
            aria-selected={activeDimension === 'all'}
            onClick={() => setActiveDimension('all')}
            className={`btn-press rounded-full border px-3 py-1 text-xs font-medium ${
              activeDimension === 'all'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
            }`}
          >
            全部维度
          </button>
          {DIMENSION_KEYS.map((dim) => (
            <button
              key={dim}
              type="button"
              role="tab"
              aria-selected={activeDimension === dim}
              onClick={() => setActiveDimension(dim)}
              className={`btn-press rounded-full border px-3 py-1 text-xs font-medium ${
                activeDimension === dim
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
              }`}
            >
              {SHORT_DIMENSION_LABELS[dim]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5" role="group" aria-label="按掌握状态筛选">
          {(
            [
              { key: 'all', label: '全部状态' },
              { key: 'todo', label: '待学' },
              { key: 'learning', label: '学习中' },
              { key: 'mastered', label: '已掌握' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`btn-press rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium ${
                statusFilter === item.key
                  ? 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dimension Groups */}
      <div className="space-y-8">
        {visibleDimensions.map((dim) => {
          const dimNodes = mergedSkills
            .filter((node) => node.dimension === dim)
            .filter((node) => statusFilter === 'all' || node.status === statusFilter)
            .sort((a, b) => a.level - b.level);

          const stat = dimensionStats[dim];
          const pct = stat.total > 0 ? Math.round((stat.mastered / stat.total) * 100) : 0;

          return (
            <section key={dim} className="space-y-3.5" aria-labelledby={`dim-heading-${dim}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
                <div className="flex items-center gap-2.5">
                  <h2 id={`dim-heading-${dim}`} className="text-base font-semibold text-[var(--text)]">
                    {DIMENSION_LABELS[dim]}
                  </h2>
                  <span className="tabular-nums rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    {stat.mastered} / {stat.total} 已掌握（{pct}%）
                  </span>
                </div>
              </div>

              {dimNodes.length === 0 ? (
                <div className="surface-card p-5 text-xs text-[var(--text-muted)]">
                  该维度在当前状态筛选下暂无节点。
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5">
                  {dimNodes.map((skill) => {
                    const isLocallyModified = Boolean(delta.skillOverrides[skill.id]);
                    const linkedChallenges = skill.linkedChallenges ?? [];
                    const linkedNotes = skill.linkedNotes ?? [];
                    const linkedInterviews = skill.linkedInterviews ?? [];
                    const hasReverseLinks =
                      linkedChallenges.length > 0 ||
                      linkedNotes.length > 0 ||
                      linkedInterviews.length > 0;

                    return (
                      <article
                        key={skill.id}
                        id={`skill-${skill.id}`}
                        className="surface-card scroll-mt-20 p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="tabular-nums mt-0.5 inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text)]">
                              L{skill.level}
                            </span>
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-[var(--text)]">
                                {skill.title}
                              </h3>
                              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                                {skill.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {isLocallyModified && (
                              <span
                                title="与仓库基线不同，待导出同步"
                                className="rounded-full bg-[var(--status-info-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--status-info)]"
                              >
                                本地已改
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCycleStatus(skill)}
                              title={`点击切换为「${STATUS_LABEL[NEXT_STATUS[skill.status]]}」`}
                              className={`btn-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${getStatusPillClasses(
                                skill.status
                              )}`}
                            >
                              <span>{STATUS_LABEL[skill.status]}</span>
                              <span aria-hidden="true" className="text-[10px] opacity-70">
                                ↻
                              </span>
                            </button>
                          </div>
                        </div>

                        {hasReverseLinks && (
                          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-3">
                            {linkedChallenges.map((cid) => {
                              const meta = challengeMap[cid];
                              return (
                                <a
                                  key={`c-${cid}`}
                                  href={`/eval/${cid}`}
                                  className="btn-press inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                                >
                                  <span className="font-semibold text-[var(--text)]">实战</span>
                                  <span className="max-w-[200px] truncate">
                                    {meta ? meta.title : cid}
                                  </span>
                                </a>
                              );
                            })}

                            {linkedNotes.map((slug) => {
                              const meta = noteMap[slug];
                              return (
                                <a
                                  key={`n-${slug}`}
                                  href={`/garden/${slug}`}
                                  className="btn-press inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                                >
                                  <span className="font-semibold text-[var(--text)]">笔记</span>
                                  <span className="max-w-[200px] truncate">
                                    {meta ? meta.title : slug}
                                  </span>
                                </a>
                              );
                            })}

                            {linkedInterviews.map((iid) => {
                              const meta = interviewMap[iid];
                              return (
                                <a
                                  key={`i-${iid}`}
                                  href={`/interview?q=${encodeURIComponent(iid)}`}
                                  className="btn-press inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                                >
                                  <span className="font-semibold text-[var(--text)]">面试</span>
                                  <span className="max-w-[180px] truncate">
                                    {meta ? meta.question : iid}
                                  </span>
                                </a>
                              );
                            })}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

export default SkillTreeBoard;
